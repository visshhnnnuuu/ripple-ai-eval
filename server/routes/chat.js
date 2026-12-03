import { Router } from "express";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { db } from "../database.js";
import { requireAuth } from "../middleware/auth.js";
import { detectLanguage, detectLanguageCode, evaluateTier1, shouldEscalate } from "../evaluator.js";
import { generateChatResponse, streamChatResponse, judgeWithTier2, aiConfigured } from "../chatbot.js";
import { extractDocument, upload, MAX_SESSION_SOURCE_CHARS } from "../documents.js";
import { adaptEscalationThreshold } from "../adaptive.js";
import { summarizeDrift } from "../drift.js";
import { needsFreshSearch, searchWeb, linkCitations } from "../web-search.js";

export const chatRouter = Router();
chatRouter.use(requireAuth);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const uploadsRoot = path.join(projectRoot, "data", "uploads");

const sessionInput = z.object({
  title: z.string().trim().min(1).max(120).default("New evaluation"),
  context: z.string().trim().max(20000).default(""),
  web_search_enabled: z.boolean().optional(),
});

function ownedSession(id, userId) {
  return db.prepare("SELECT * FROM sessions WHERE id = ? AND user_id = ?").get(id, userId);
}

function parseStringArray(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function parseSourceLinks(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string" && typeof item.filename === "string")
      .map(({ id, filename }) => ({ id, filename, url: `/api/chat/documents/${encodeURIComponent(id)}/content` })) : [];
  } catch {
    return [];
  }
}

function saveEvaluation(messageId, userId, evaluation, sourceContext, tier1Evaluation, sourceDocumentIds, sourceDocumentLinks) {
  const id = randomUUID();
  const evaluationLatencyMs = Number.isFinite(evaluation.latencyMs) ? evaluation.latencyMs : null;
  db.prepare(`INSERT INTO evaluations
    (id, message_id, user_id, faithfulness, faithfulness_measured, relevance, safety, overall, confidence, tier,
     tier1_overall, tier1_confidence, disagreement, tier1_score, eval_cost_estimate,
     judge_prompt_tokens, judge_completion_tokens, judge_model_name, judge_provider, judge_latency_ms,
     judge_attempted, language, language_code, source_document_id, source_document_ids, source_document_links,
     explanation, mismatch, source_context, flags, latency_ms, evaluation_latency_ms)
    VALUES (@id, @messageId, @userId, @faithfulness, @faithfulnessMeasured, @relevance, @safety, @overall, @confidence, @tier,
     @tier1Overall, @tier1Confidence, @disagreement, @tier1Score, @evalCostEstimate,
     @judgePromptTokens, @judgeCompletionTokens, @judgeModelName, @judgeProvider, @judgeLatencyMs,
     @judgeAttempted, @language, @languageCode, @sourceDocumentId, @sourceDocumentIds, @sourceDocumentLinks,
     @explanation, @mismatch, @sourceContext, @flags, @latencyMs, @evaluationLatencyMs)`)
    .run({
      id, messageId, userId, faithfulness: evaluation.faithfulness ?? 0, faithfulnessMeasured: evaluation.faithfulness === null ? 0 : 1, relevance: evaluation.relevance,
      safety: evaluation.safety, overall: evaluation.overall, confidence: evaluation.confidence, tier: evaluation.tier,
      tier1Overall: tier1Evaluation.overall, tier1Confidence: tier1Evaluation.confidence,
      disagreement: evaluation.tier === 2 ? Math.abs(tier1Evaluation.overall - evaluation.overall) : null,
      tier1Score: tier1Evaluation.overall,
      evalCostEstimate: evaluation.tier2Attempted ? evaluation.judgeCostEstimate ?? null : 0,
      judgePromptTokens: evaluation.judgePromptTokens ?? null,
      judgeCompletionTokens: evaluation.judgeCompletionTokens ?? null,
      judgeModelName: evaluation.judgeModelName ?? null,
      judgeProvider: evaluation.judgeProvider ?? null,
      judgeLatencyMs: evaluation.judgeLatencyMs ?? null,
      judgeAttempted: evaluation.tier2Attempted ? 1 : 0,
      language: evaluation.language,
      languageCode: evaluation.languageCode || tier1Evaluation.languageCode || detectLanguageCode(evaluation.language),
      sourceDocumentId: sourceDocumentIds[0] || null,
      sourceDocumentIds: JSON.stringify(sourceDocumentIds),
      sourceDocumentLinks: JSON.stringify(sourceDocumentLinks),
      explanation: evaluation.explanation, mismatch: evaluation.mismatch, sourceContext,
      flags: JSON.stringify(evaluation.flags), latencyMs: evaluationLatencyMs ?? 0, evaluationLatencyMs,
    });
  return db.prepare("SELECT * FROM evaluations WHERE id = ?").get(id);
}

function listDocuments(sessionId, userId) {
  return db.prepare(`SELECT id, session_id, filename, mime_type, size_bytes, text_length, language, language_code, storage_path, created_at
    FROM source_documents WHERE session_id = ? AND user_id = ? ORDER BY created_at ASC`).all(sessionId, userId).map((row) => ({
    id: row.id,
    session_id: row.session_id,
    filename: row.filename,
    source_url: `/api/chat/documents/${encodeURIComponent(row.id)}/content`,
    mime_type: row.mime_type,
    size_bytes: row.size_bytes,
    text_length: row.text_length,
    language: row.language,
    language_code: row.language_code,
    kind: row.storage_path ? "image" : "document",
    created_at: row.created_at,
    ...(row.storage_path ? { preview_url: `/api/chat/documents/${row.id}/content` } : {}),
  }));
}

function persistQualityDropAlert(userId, alertThreshold) {
  const current = db.prepare(`SELECT overall FROM evaluations WHERE user_id = ?
    AND julianday(created_at) >= julianday('now', '-7 days') ORDER BY created_at DESC`).all(userId).map((row) => Number(row.overall));
  const previous = db.prepare(`SELECT overall FROM evaluations WHERE user_id = ?
    AND julianday(created_at) >= julianday('now', '-14 days')
    AND julianday(created_at) < julianday('now', '-7 days') ORDER BY created_at DESC`).all(userId).map((row) => Number(row.overall));
  const drift = summarizeDrift(previous, current);
  if (drift.status !== "alert") return;
  const alreadyRecorded = db.prepare(`SELECT id FROM drift_alerts WHERE user_id = ? AND metric = 'overall'
    AND date(created_at) = date('now') LIMIT 1`).get(userId);
  if (alreadyRecorded) return;
  const flaggedCount = current.filter((score) => score < alertThreshold).length;
  db.prepare(`INSERT INTO drift_alerts
    (id, user_id, metric, baseline_value, current_value, drop_percentage, window_start, flagged_response_count, notified_via)
    VALUES (?, ?, 'overall', ?, ?, ?, ?, ?, 'dashboard')`)
    .run(randomUUID(), userId, drift.baseline_score, drift.current_score, drift.drop_percentage,
      new Date(Date.now() - 7 * 86400000).toISOString(), flaggedCount);
}

function sourceContextFor(session, userId) {
  const sections = [];
  if (session.context?.trim()) sections.push(`[Pasted source context]\n${session.context.trim()}`);
  const rows = db.prepare(`SELECT filename, extracted_text, storage_path FROM source_documents
    WHERE session_id = ? AND user_id = ? ORDER BY created_at ASC`).all(session.id, userId);
  for (const row of rows) {
    if (row.extracted_text) sections.push(`[Uploaded source: ${row.filename}]\n${row.extracted_text}`);
    else if (row.storage_path) sections.push(`[Attached image: ${row.filename}; visual analysis requires a configured vision-capable provider.]`);
  }
  return sections.join("\n\n").slice(0, MAX_SESSION_SOURCE_CHARS);
}

function imageInputsFor(sessionId, userId) {
  const rows = db.prepare(`SELECT mime_type, storage_path FROM source_documents
    WHERE session_id = ? AND user_id = ? AND storage_path <> '' ORDER BY created_at DESC LIMIT 4`).all(sessionId, userId);
  let bytesUsed = 0;
  return rows.flatMap((row) => {
    const userDirectory = path.resolve(uploadsRoot, userId);
    const fullPath = path.resolve(userDirectory, row.storage_path);
    if (path.dirname(fullPath) !== userDirectory || !fs.existsSync(fullPath)) return [];
    const buffer = fs.readFileSync(fullPath);
    if (bytesUsed + buffer.length > 4 * 1024 * 1024) return [];
    bytesUsed += buffer.length;
    return [`data:${row.mime_type};base64,${buffer.toString("base64")}`];
  });
}

function removeStoredImage(userId, storagePath) {
  if (!storagePath) return;
  const userDirectory = path.resolve(uploadsRoot, userId);
  const fullPath = path.resolve(userDirectory, storagePath);
  if (path.dirname(fullPath) === userDirectory) fs.rmSync(fullPath, { force: true });
}

chatRouter.get("/sessions", (req, res) => {
  const sessions = db.prepare(`
    SELECT s.*,
      (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id AND m.role = 'user') AS message_count,
      (SELECT e.overall FROM evaluations e JOIN messages m ON m.id = e.message_id WHERE m.session_id = s.id ORDER BY e.created_at DESC LIMIT 1) AS latest_score
    FROM sessions s WHERE s.user_id = ? ORDER BY s.updated_at DESC
  `).all(req.user.id);
  res.json({ sessions });
});

chatRouter.post("/sessions", (req, res) => {
  const parsed = sessionInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a session title and keep source context under 20,000 characters." });
  const id = randomUUID();
  db.prepare("INSERT INTO sessions (id, user_id, title, context) VALUES (?, ?, ?, ?)")
    .run(id, req.user.id, parsed.data.title, parsed.data.context);
  res.status(201).json({ session: ownedSession(id, req.user.id) });
});

chatRouter.get("/sessions/:id", (req, res) => {
  const session = ownedSession(req.params.id, req.user.id);
  if (!session) return res.status(404).json({ error: "Conversation not found." });
  const sourceDocuments = listDocuments(session.id, req.user.id);
  const sourceDocumentById = new Map(sourceDocuments.map((document) => [document.id, document]));
  const rows = db.prepare(`
    SELECT m.*, e.id AS evaluation_id, e.faithfulness, e.faithfulness_measured, e.relevance, e.safety, e.overall,
      e.confidence, e.tier, e.language AS evaluation_language, e.language_code AS evaluation_language_code,
      e.explanation, e.mismatch, e.flags, e.evaluation_latency_ms,
      e.tier1_score, e.eval_cost_estimate, e.judge_prompt_tokens, e.judge_completion_tokens,
      e.judge_model_name, e.judge_provider, e.judge_latency_ms, e.judge_attempted,
      e.source_document_id AS evaluation_source_document_id,
      e.source_document_ids AS evaluation_source_document_ids,
      e.source_document_links AS evaluation_source_document_links,
      e.created_at AS evaluated_at, e.source_context AS evaluation_context
    FROM messages m LEFT JOIN evaluations e ON e.message_id = m.id
    WHERE m.session_id = ? ORDER BY m.created_at ASC, m.rowid ASC
  `).all(session.id);
  const messages = rows.map((row) => {
    const sourceIds = parseStringArray(row.evaluation_source_document_ids);
    const sourceLinks = parseSourceLinks(row.evaluation_source_document_links);
    return {
      id: row.id,
      role: row.role,
      content: row.content,
      provider: row.provider,
      token_count: row.token_count,
      language: row.language,
      language_code: row.language_code,
      citations: JSON.parse(row.citations || "[]"),
      web_search_status: row.web_search_status || "not_needed",
      attempted_provider: row.attempted_provider,
      attempted_model_name: row.attempted_model_name,
      prompt_tokens: row.prompt_tokens,
      completion_tokens: row.completion_tokens,
      latency_ms: row.latency_ms,
      model_name: row.model_name,
      cost_estimate: row.cost_estimate,
      source_document_id: row.source_document_id,
      source_document_ids: parseStringArray(row.source_document_ids),
      source_document_links: parseSourceLinks(row.source_document_links),
      created_at: row.created_at,
      evaluation: row.evaluation_id ? {
        id: row.evaluation_id,
        faithfulness: row.faithfulness_measured === 0 ? null : row.faithfulness,
        faithfulness_measured: row.faithfulness_measured !== 0,
        relevance: row.relevance,
        safety: row.safety,
        overall: row.overall,
        confidence: row.confidence,
        tier: row.tier,
        language: row.evaluation_language,
        language_code: row.evaluation_language_code,
        explanation: row.explanation,
        mismatch: row.mismatch,
        context: row.evaluation_context || session.context || "",
        flags: JSON.parse(row.flags || "[]"),
        latency_ms: row.evaluation_latency_ms,
        evaluation_latency_ms: row.evaluation_latency_ms,
        tier1_score: row.tier1_score,
        eval_cost_estimate: row.eval_cost_estimate,
        judge_attempted: Boolean(row.judge_attempted),
        judge_prompt_tokens: row.judge_prompt_tokens,
        judge_completion_tokens: row.judge_completion_tokens,
        judge_model_name: row.judge_model_name,
        judge_provider: row.judge_provider,
        judge_latency_ms: row.judge_latency_ms,
        response_provider: row.provider,
        response_model_name: row.model_name,
        response_attempted_provider: row.attempted_provider,
        response_attempted_model_name: row.attempted_model_name,
        response_prompt_tokens: row.prompt_tokens,
        response_completion_tokens: row.completion_tokens,
        response_latency_ms: row.latency_ms,
        response_cost_estimate: row.cost_estimate,
        source_document_id: row.evaluation_source_document_id,
        source_document_ids: sourceIds,
        source_document_links: sourceLinks,
        source_documents: sourceLinks.length ? sourceLinks : sourceIds.map((id) => sourceDocumentById.get(id)).filter(Boolean).map(({ id, filename }) => ({ id, filename, url: `/api/chat/documents/${encodeURIComponent(id)}/content` })),
        created_at: row.evaluated_at,
      } : null,
    };
  });
  res.json({ session, messages });
});

chatRouter.patch("/sessions/:id", (req, res) => {
  const session = ownedSession(req.params.id, req.user.id);
  if (!session) return res.status(404).json({ error: "Conversation not found." });
  const parsed = sessionInput.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid conversation details." });
  if (parsed.data.context !== undefined) {
    const documentChars = db.prepare("SELECT COALESCE(SUM(text_length), 0) AS total FROM source_documents WHERE session_id = ? AND user_id = ?").get(session.id, req.user.id).total;
    if (parsed.data.context.length + documentChars > MAX_SESSION_SOURCE_CHARS) {
      return res.status(413).json({ error: "Pasted context and uploaded text must stay within the 100,000-character evidence limit for one conversation." });
    }
  }
  db.prepare("UPDATE sessions SET title = ?, context = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
    .run(parsed.data.title ?? session.title, parsed.data.context ?? session.context, session.id);
  if (parsed.data.web_search_enabled !== undefined) {
    db.prepare("UPDATE sessions SET web_search_enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .run(parsed.data.web_search_enabled ? 1 : 0, session.id);
  }
  res.json({ session: ownedSession(session.id, req.user.id) });
});

chatRouter.delete("/sessions/:id", (req, res) => {
  const session = ownedSession(req.params.id, req.user.id);
  if (!session) return res.status(404).json({ error: "Conversation not found." });
  const images = db.prepare("SELECT storage_path FROM source_documents WHERE session_id = ? AND user_id = ? AND storage_path <> ''").all(session.id, req.user.id);
  images.forEach((image) => removeStoredImage(req.user.id, image.storage_path));
  db.prepare("DELETE FROM sessions WHERE id = ?").run(session.id);
  res.json({ ok: true });
});

chatRouter.get("/sessions/:id/documents", (req, res) => {
  const session = ownedSession(req.params.id, req.user.id);
  if (!session) return res.status(404).json({ error: "Conversation not found." });
  res.json({ documents: listDocuments(session.id, req.user.id) });
});

chatRouter.post("/sessions/:id/documents", upload.single("file"), async (req, res, next) => {
  try {
    const session = ownedSession(req.params.id, req.user.id);
    if (!session) return res.status(404).json({ error: "Conversation not found." });
    if (!req.file) return res.status(400).json({ error: "Choose a PDF, PPTX, DOCX, TXT, Markdown, CSV, PNG, JPG, or WEBP file." });
    const count = db.prepare("SELECT COUNT(*) AS count FROM source_documents WHERE session_id = ? AND user_id = ?").get(session.id, req.user.id).count;
    if (count >= 12) return res.status(409).json({ error: "A conversation can contain up to 12 source files. Remove one before adding another." });

    let extracted;
    try {
      extracted = await extractDocument(req.file);
    } catch (error) {
      if (!error.status) error.status = 422;
      throw error;
    }
    const latestSession = ownedSession(req.params.id, req.user.id);
    if (!latestSession) return res.status(404).json({ error: "Conversation not found." });
    const latestCount = db.prepare("SELECT COUNT(*) AS count FROM source_documents WHERE session_id = ? AND user_id = ?").get(latestSession.id, req.user.id).count;
    if (latestCount >= 12) return res.status(409).json({ error: "A conversation can contain up to 12 source files. Remove one before adding another." });
    const previousChars = db.prepare("SELECT COALESCE(SUM(text_length), 0) AS total FROM source_documents WHERE session_id = ? AND user_id = ?").get(latestSession.id, req.user.id).total;
    if (previousChars + extracted.text.length + latestSession.context.length > MAX_SESSION_SOURCE_CHARS) {
      return res.status(413).json({ error: "This source would exceed the 100,000-character evidence limit for one conversation. Remove another source or shorten the pasted context." });
    }

    const id = randomUUID();
    const filename = path.basename(req.file.originalname).replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 160) || "uploaded-file";
    let storagePath = "";
    if (extracted.kind === "image") {
      const userDirectory = path.join(uploadsRoot, req.user.id);
      fs.mkdirSync(userDirectory, { recursive: true, mode: 0o700 });
      storagePath = `${id}${path.extname(filename).toLowerCase()}`;
      fs.writeFileSync(path.join(userDirectory, storagePath), req.file.buffer, { mode: 0o600, flag: "wx" });
    }

    db.prepare(`INSERT INTO source_documents
      (id, session_id, user_id, filename, mime_type, size_bytes, extracted_text, text_length,
       title, content, language, language_code, uploaded_at, storage_path)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, session.id, req.user.id, filename, extracted.mimeType, req.file.size, extracted.text, extracted.text.length,
        filename.replace(/\.[^.]+$/, "") || filename, extracted.text,
        extracted.text ? detectLanguage(extracted.text) : "und",
        extracted.text ? detectLanguageCode(extracted.text) : null,
        new Date().toISOString(), storagePath);
    const document = listDocuments(session.id, req.user.id).find((item) => item.id === id);
    res.status(201).json({ document, truncated: extracted.truncated, message: extracted.kind === "image" ? "Image added to this conversation." : "Text extracted and added as source evidence." });
  } catch (error) {
    next(error);
  }
});

chatRouter.delete("/sessions/:id/documents/:documentId", (req, res) => {
  const session = ownedSession(req.params.id, req.user.id);
  if (!session) return res.status(404).json({ error: "Conversation not found." });
  const document = db.prepare(`SELECT id, storage_path FROM source_documents
    WHERE id = ? AND session_id = ? AND user_id = ?`).get(req.params.documentId, session.id, req.user.id);
  if (!document) return res.status(404).json({ error: "Source file not found." });
  removeStoredImage(req.user.id, document.storage_path);
  db.prepare("DELETE FROM source_documents WHERE id = ? AND user_id = ?").run(document.id, req.user.id);
  res.json({ ok: true });
});

chatRouter.get("/documents/:documentId/content", (req, res) => {
  const document = db.prepare("SELECT filename, mime_type, storage_path, extracted_text FROM source_documents WHERE id = ? AND user_id = ?")
    .get(req.params.documentId, req.user.id);
  if (!document) return res.status(404).json({ error: "Source file not found." });
  const safeFilename = path.basename(document.filename).replace(/[\"\r\n]/g, "_");
  if (!document.storage_path) {
    res.type("text/plain; charset=utf-8").setHeader("Content-Disposition", `inline; filename="${safeFilename}"`);
    return res.send(document.extracted_text || "");
  }
  const userDirectory = path.resolve(uploadsRoot, req.user.id);
  const fullPath = path.resolve(userDirectory, document.storage_path);
  if (path.dirname(fullPath) !== userDirectory || !fs.existsSync(fullPath)) return res.status(404).json({ error: "Image not found." });
  res.type(document.mime_type).setHeader("Content-Disposition", `inline; filename="${safeFilename}"`);
  res.sendFile(fullPath);
});

chatRouter.post("/sessions/:id/messages", async (req, res, next) => {
  try {
  const session = ownedSession(req.params.id, req.user.id);
  if (!session) return res.status(404).json({ error: "Conversation not found." });
  const parsed = z.object({ message: z.string().trim().min(1, "Write a message first.").max(8000) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Write a message between 1 and 8,000 characters." });

  const message = parsed.data.message;
  const history = db.prepare("SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 8").all(session.id).reverse();
  const userMessageId = randomUUID();
  const questionLanguage = detectLanguage(message);
  const questionLanguageCode = detectLanguageCode(message);
  db.prepare(`INSERT INTO messages (id, session_id, user_id, role, content, token_count, language, language_code)
    VALUES (?, ?, ?, 'user', ?, ?, ?, ?)`)
    .run(userMessageId, session.id, req.user.id, message, Math.ceil(message.length / 4), questionLanguage, questionLanguageCode);

  const context = sourceContextFor(session, req.user.id);
  const images = imageInputsFor(session.id, req.user.id);
  const sourceDocumentLinks = listDocuments(session.id, req.user.id).map(({ id, filename, source_url }) => ({ id, filename, url: source_url }));
  const sourceDocumentIds = sourceDocumentLinks.map((source) => source.id);
  const searchRequired = needsFreshSearch(message);
  const search = searchRequired
    ? (Number(session.web_search_enabled) === 1
      ? await searchWeb(message)
      : { status: "disabled", citations: [], note: "Web search is turned off, so current information could not be verified." })
    : { status: "not_needed", citations: [] };
  const generationStarted = performance.now();
  const reply = await generateChatResponse({ message, context, history, images, search });
  const answer = linkCitations(reply.content, search.citations || []);
  const responseLatencyMs = Math.max(1, Math.round(performance.now() - generationStarted));
  const assistantMessageId = randomUUID();
  const answerLanguage = detectLanguage(`${message} ${answer}`);
  const answerLanguageCode = detectLanguageCode(`${message} ${answer}`);
  db.prepare(`INSERT INTO messages
    (id, session_id, user_id, role, content, token_count, provider, language, language_code,
     prompt_tokens, completion_tokens, latency_ms, model_name, cost_estimate,
     attempted_provider, attempted_model_name, source_document_id, source_document_ids, source_document_links,
     citations, web_search_status)
    VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(assistantMessageId, session.id, req.user.id, answer, reply.tokenCount, reply.provider,
      answerLanguage, answerLanguageCode, reply.promptTokens, reply.completionTokens, responseLatencyMs,
      reply.modelName, reply.costEstimate, reply.attemptedProvider || null, reply.attemptedModelName || null,
      sourceDocumentIds[0] || null, JSON.stringify(sourceDocumentIds), JSON.stringify(sourceDocumentLinks),
      JSON.stringify(search.citations || []), search.status);

  const tier1Evaluation = evaluateTier1({ question: message, answer, context });
  let evaluation = tier1Evaluation;
  const settings = db.prepare("SELECT * FROM settings WHERE user_id = ?").get(req.user.id);
  const cascadeConfig = db.prepare("SELECT low_threshold, high_threshold FROM cascade_config WHERE user_id = ?").get(req.user.id)
    || { low_threshold: 0.35, high_threshold: 0.75 };
  if (shouldEscalate(evaluation, settings, cascadeConfig)) {
    if (aiConfigured()) {
      evaluation = await judgeWithTier2({ question: message, answer, context, tier1: evaluation });
    } else {
      evaluation = {
        ...evaluation,
        flags: [...evaluation.flags, "Review recommended"],
        explanation: `${evaluation.explanation} Confidence is below the escalation threshold; configure a Tier 2 provider for a second review.`,
      };
    }
  } else if (settings?.auto_escalate && evaluation.overall <= cascadeConfig.low_threshold) {
    evaluation = {
      ...evaluation,
      flags: [...evaluation.flags, "Tier 1 score below low-quality boundary"],
      explanation: `${evaluation.explanation} The Tier 1 trust score is at or below the low boundary (${Number(cascadeConfig.low_threshold).toFixed(2)}), so this response is flagged without an additional judge call.`,
    };
  }
  const savedEvaluation = {
    ...saveEvaluation(assistantMessageId, req.user.id, evaluation, context, tier1Evaluation, sourceDocumentIds, sourceDocumentLinks),
    flags: evaluation.flags,
    context,
    response_provider: reply.provider,
    response_model_name: reply.modelName,
    response_attempted_provider: reply.attemptedProvider || null,
    response_attempted_model_name: reply.attemptedModelName || null,
    response_prompt_tokens: reply.promptTokens,
    response_completion_tokens: reply.completionTokens,
    response_latency_ms: responseLatencyMs,
    response_cost_estimate: reply.costEstimate,
    source_document_ids: sourceDocumentIds,
    source_document_links: sourceDocumentLinks,
    source_documents: sourceDocumentLinks,
  };
  if (evaluation.tier === 2) adaptEscalationThreshold(req.user.id);
  persistQualityDropAlert(req.user.id, settings.alert_threshold);
  db.prepare("UPDATE sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(session.id);

  res.status(201).json({
    userMessage: { id: userMessageId, role: "user", content: message, language: questionLanguage, language_code: questionLanguageCode, created_at: new Date().toISOString(), evaluation: null },
    assistantMessage: {
      id: assistantMessageId, role: "assistant", content: answer, provider: reply.provider,
      token_count: reply.tokenCount, prompt_tokens: reply.promptTokens, completion_tokens: reply.completionTokens,
      latency_ms: responseLatencyMs, model_name: reply.modelName, cost_estimate: reply.costEstimate,
      attempted_provider: reply.attemptedProvider || null, attempted_model_name: reply.attemptedModelName || null,
      source_document_ids: sourceDocumentIds, source_document_links: sourceDocumentLinks,
      citations: search.citations || [], web_search_status: search.status,
      language: answerLanguage, language_code: answerLanguageCode,
      created_at: new Date().toISOString(), evaluation: savedEvaluation,
    },
  });
  } catch (error) {
    next(error);
  }
});

// End of authenticated chat route handlers.

// End of authenticated chat route handlers.
