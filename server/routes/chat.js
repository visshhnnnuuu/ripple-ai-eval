import { Router } from "express";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { db } from "../database.js";
import { requireAuth } from "../middleware/auth.js";
import { evaluateTier1, shouldEscalate } from "../evaluator.js";
import { generateChatResponse, judgeWithTier2, aiConfigured } from "../chatbot.js";
import { extractDocument, upload, MAX_SESSION_SOURCE_CHARS } from "../documents.js";
import { adaptEscalationThreshold } from "../adaptive.js";

export const chatRouter = Router();
chatRouter.use(requireAuth);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const uploadsRoot = path.join(projectRoot, "data", "uploads");

const sessionInput = z.object({
  title: z.string().trim().min(1).max(120).default("New evaluation"),
  context: z.string().trim().max(20000).default(""),
});

function ownedSession(id, userId) {
  return db.prepare("SELECT * FROM sessions WHERE id = ? AND user_id = ?").get(id, userId);
}

function saveEvaluation(messageId, userId, evaluation, sourceContext, tier1Evaluation) {
  const id = randomUUID();
  db.prepare(`INSERT INTO evaluations
    (id, message_id, user_id, faithfulness, relevance, safety, overall, confidence, tier, tier1_overall, tier1_confidence, disagreement, language, explanation, mismatch, source_context, flags, latency_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, messageId, userId, evaluation.faithfulness, evaluation.relevance, evaluation.safety, evaluation.overall, evaluation.confidence, evaluation.tier, tier1Evaluation.overall, tier1Evaluation.confidence, evaluation.tier === 2 ? Math.abs(tier1Evaluation.overall - evaluation.overall) : null, evaluation.language, evaluation.explanation, evaluation.mismatch, sourceContext, JSON.stringify(evaluation.flags), evaluation.latencyMs);
  return db.prepare("SELECT * FROM evaluations WHERE id = ?").get(id);
}

function listDocuments(sessionId, userId) {
  return db.prepare(`SELECT id, session_id, filename, mime_type, size_bytes, text_length, storage_path, created_at
    FROM source_documents WHERE session_id = ? AND user_id = ? ORDER BY created_at ASC`).all(sessionId, userId).map((row) => ({
    id: row.id,
    session_id: row.session_id,
    filename: row.filename,
    mime_type: row.mime_type,
    size_bytes: row.size_bytes,
    text_length: row.text_length,
    kind: row.storage_path ? "image" : "document",
    created_at: row.created_at,
    ...(row.storage_path ? { preview_url: `/api/chat/documents/${row.id}/content` } : {}),
  }));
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
  const rows = db.prepare(`
    SELECT m.*, e.id AS evaluation_id, e.faithfulness, e.relevance, e.safety, e.overall,
      e.confidence, e.tier, e.language, e.explanation, e.mismatch, e.flags, e.latency_ms,
      e.created_at AS evaluated_at, e.source_context AS evaluation_context
    FROM messages m LEFT JOIN evaluations e ON e.message_id = m.id
    WHERE m.session_id = ? ORDER BY m.created_at ASC, m.rowid ASC
  `).all(session.id);
  const messages = rows.map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    provider: row.provider,
    token_count: row.token_count,
    created_at: row.created_at,
    evaluation: row.evaluation_id ? {
      id: row.evaluation_id,
      faithfulness: row.faithfulness,
      relevance: row.relevance,
      safety: row.safety,
      overall: row.overall,
      confidence: row.confidence,
      tier: row.tier,
      language: row.language,
      explanation: row.explanation,
      mismatch: row.mismatch,
      context: row.evaluation_context || session.context || "",
      flags: JSON.parse(row.flags || "[]"),
      latency_ms: row.latency_ms,
      created_at: row.evaluated_at,
    } : null,
  }));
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
      (id, session_id, user_id, filename, mime_type, size_bytes, extracted_text, text_length, storage_path)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, session.id, req.user.id, filename, extracted.mimeType, req.file.size, extracted.text, extracted.text.length, storagePath);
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
  const document = db.prepare("SELECT filename, mime_type, storage_path FROM source_documents WHERE id = ? AND user_id = ?").get(req.params.documentId, req.user.id);
  if (!document?.storage_path) return res.status(404).json({ error: "Image not found." });
  const userDirectory = path.resolve(uploadsRoot, req.user.id);
  const fullPath = path.resolve(userDirectory, document.storage_path);
  if (path.dirname(fullPath) !== userDirectory || !fs.existsSync(fullPath)) return res.status(404).json({ error: "Image not found." });
  res.type(document.mime_type).setHeader("Content-Disposition", "inline");
  res.sendFile(fullPath);
});

chatRouter.post("/sessions/:id/messages", async (req, res) => {
  const session = ownedSession(req.params.id, req.user.id);
  if (!session) return res.status(404).json({ error: "Conversation not found." });
  const parsed = z.object({ message: z.string().trim().min(1, "Write a message first.").max(8000) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Write a message between 1 and 8,000 characters." });

  const message = parsed.data.message;
  const history = db.prepare("SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 8").all(session.id).reverse();
  const userMessageId = randomUUID();
  db.prepare("INSERT INTO messages (id, session_id, user_id, role, content, token_count) VALUES (?, ?, ?, 'user', ?, ?)")
    .run(userMessageId, session.id, req.user.id, message, Math.ceil(message.length / 4));

  const context = sourceContextFor(session, req.user.id);
  const images = imageInputsFor(session.id, req.user.id);
  const reply = await generateChatResponse({ message, context, history, images });
  const assistantMessageId = randomUUID();
  db.prepare("INSERT INTO messages (id, session_id, user_id, role, content, token_count, provider) VALUES (?, ?, ?, 'assistant', ?, ?, ?)")
    .run(assistantMessageId, session.id, req.user.id, reply.content, reply.tokenCount, reply.provider);

  const tier1Evaluation = evaluateTier1({ question: message, answer: reply.content, context });
  let evaluation = tier1Evaluation;
  const settings = db.prepare("SELECT * FROM settings WHERE user_id = ?").get(req.user.id);
  if (shouldEscalate(evaluation, settings)) {
    if (aiConfigured()) {
      evaluation = await judgeWithTier2({ question: message, answer: reply.content, context, tier1: evaluation });
    } else {
      evaluation = {
        ...evaluation,
        flags: [...evaluation.flags, "Review recommended"],
        explanation: `${evaluation.explanation} Confidence is below the escalation threshold; configure a Tier 2 provider for a second review.`,
      };
    }
  }
  const savedEvaluation = { ...saveEvaluation(assistantMessageId, req.user.id, evaluation, context, tier1Evaluation), flags: evaluation.flags, context };
  if (evaluation.tier === 2) adaptEscalationThreshold(req.user.id);
  db.prepare("UPDATE sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(session.id);

  res.status(201).json({
    userMessage: { id: userMessageId, role: "user", content: message, created_at: new Date().toISOString(), evaluation: null },
    assistantMessage: { id: assistantMessageId, role: "assistant", content: reply.content, provider: reply.provider, token_count: reply.tokenCount, created_at: new Date().toISOString(), evaluation: savedEvaluation },
  });
});
