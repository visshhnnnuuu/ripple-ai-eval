import { Router } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "../database.js";
import { requireAuth } from "../middleware/auth.js";
import { aiConfigured, aiProviderLabel } from "../chatbot.js";
import { summarizeDrift } from "../drift.js";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const evaluationSelect = `
  SELECT e.*, m.content AS answer, m.session_id, m.provider AS response_provider,
    m.attempted_provider AS response_attempted_provider, m.attempted_model_name AS response_attempted_model_name,
    m.model_name AS response_model_name, m.prompt_tokens AS response_prompt_tokens,
    m.completion_tokens AS response_completion_tokens, m.latency_ms AS response_latency_ms,
    m.cost_estimate AS response_cost_estimate, m.source_document_id AS response_source_document_id,
    m.source_document_ids AS response_source_document_ids, s.title AS session_title,
    COALESCE(NULLIF(e.source_context, ''), s.context) AS context,
    (SELECT u.content FROM messages u WHERE u.session_id = m.session_id AND u.role = 'user'
      AND (u.created_at < m.created_at OR (u.created_at = m.created_at AND u.rowid < m.rowid))
      ORDER BY u.created_at DESC, u.rowid DESC LIMIT 1) AS question
  FROM evaluations e
  JOIN messages m ON m.id = e.message_id
  JOIN sessions s ON s.id = m.session_id
`;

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
      .map(({ id, filename, url }) => ({ id, filename, url: typeof url === "string" ? url : `/api/chat/documents/${encodeURIComponent(id)}/content` })) : [];
  } catch {
    return [];
  }
}

function mapEvaluations(rows, userId) {
  const documents = db.prepare("SELECT id, filename FROM source_documents WHERE user_id = ?").all(userId);
  const documentById = new Map(documents.map((document) => [document.id, document]));
  return rows.map((row) => {
    const sourceIds = parseStringArray(row.source_document_ids);
    const sourceLinks = parseSourceLinks(row.source_document_links).filter((source) => documentById.has(source.id));
    const responseSourceIds = parseStringArray(row.response_source_document_ids);
    return {
      ...row,
      latency_ms: row.evaluation_latency_ms ?? null,
      evaluation_latency_ms: row.evaluation_latency_ms ?? null,
      flags: parseStringArray(row.flags),
      source_document_ids: sourceIds,
      source_document_links: sourceLinks,
      response_source_document_ids: responseSourceIds,
      source_documents: sourceLinks.length ? sourceLinks : sourceIds.map((id) => documentById.has(id) ? ({ ...documentById.get(id), url: `/api/chat/documents/${encodeURIComponent(id)}/content` }) : null).filter(Boolean),
    };
  });
}

function readModelUsage(userId) {
  const responseModels = db.prepare(`SELECT COALESCE(attempted_model_name, model_name) AS model_name,
      COALESCE(attempted_provider, provider) AS provider,
      COALESCE(attempted_model_name, model_name, attempted_provider, provider) AS label,
      COUNT(*) AS response_calls,
      SUM(COALESCE(prompt_tokens, 0)) AS prompt_tokens,
      SUM(COALESCE(completion_tokens, 0)) AS completion_tokens,
      SUM(CASE WHEN prompt_tokens IS NOT NULL OR completion_tokens IS NOT NULL THEN 1 ELSE 0 END) AS token_reported_calls,
      SUM(CASE WHEN cost_estimate IS NOT NULL THEN 1 ELSE 0 END) AS costed_calls,
      SUM(CASE WHEN cost_estimate IS NULL AND COALESCE(attempted_provider, provider) NOT IN ('local', 'local-fallback') THEN 1 ELSE 0 END) AS unpriced_calls,
      SUM(cost_estimate) AS known_cost_estimate
    FROM messages WHERE user_id = ? AND role = 'assistant'
    GROUP BY COALESCE(attempted_provider, provider), COALESCE(attempted_model_name, model_name)
    ORDER BY response_calls DESC, label ASC`).all(userId);
  const judgeModels = db.prepare(`SELECT COALESCE(judge_model_name, judge_provider, 'Tier 2 judge — model unreported') AS label,
      judge_model_name AS model_name, judge_provider AS provider,
      COUNT(*) AS judge_calls,
      SUM(COALESCE(judge_prompt_tokens, 0)) AS prompt_tokens,
      SUM(COALESCE(judge_completion_tokens, 0)) AS completion_tokens,
      SUM(CASE WHEN judge_prompt_tokens IS NOT NULL OR judge_completion_tokens IS NOT NULL THEN 1 ELSE 0 END) AS token_reported_calls,
      SUM(CASE WHEN eval_cost_estimate IS NOT NULL THEN 1 ELSE 0 END) AS costed_calls,
      SUM(CASE WHEN eval_cost_estimate IS NULL THEN 1 ELSE 0 END) AS unpriced_calls,
      SUM(eval_cost_estimate) AS known_cost_estimate
    FROM evaluations WHERE user_id = ? AND judge_attempted = 1
    GROUP BY COALESCE(judge_model_name, judge_provider, 'Tier 2 judge — model unreported'), judge_model_name, judge_provider
    ORDER BY judge_calls DESC, label ASC`).all(userId);
  return { responseModels, judgeModels };
}

dashboardRouter.get("/stats", (req, res) => {
  const settings = db.prepare("SELECT * FROM settings WHERE user_id = ?").get(req.user.id);
  const totals = db.prepare(`SELECT COUNT(*) AS total, COALESCE(AVG(overall), 0) AS average_score,
    COALESCE(AVG(faithfulness), 0) AS faithfulness, COALESCE(AVG(relevance), 0) AS relevance,
    COALESCE(AVG(safety), 0) AS safety, COALESCE(AVG(confidence), 0) AS confidence,
    SUM(CASE WHEN tier = 2 THEN 1 ELSE 0 END) AS tier2,
    SUM(CASE WHEN overall < ? OR safety < 0.7 THEN 1 ELSE 0 END) AS flagged,
    COUNT(DISTINCT language) AS languages
    FROM evaluations WHERE user_id = ?`).get(settings?.alert_threshold ?? 0.7, req.user.id);
  const response = db.prepare(`SELECT COUNT(*) AS response_calls,
    COALESCE(ROUND(AVG(latency_ms)), 0) AS avg_latency_ms,
    SUM(CASE WHEN latency_ms IS NOT NULL THEN 1 ELSE 0 END) AS latency_reported_calls,
    COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
    COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
    SUM(CASE WHEN prompt_tokens IS NOT NULL OR completion_tokens IS NOT NULL THEN 1 ELSE 0 END) AS token_reported_calls,
    SUM(CASE WHEN cost_estimate IS NOT NULL THEN 1 ELSE 0 END) AS costed_response_calls,
    SUM(CASE WHEN cost_estimate IS NULL AND COALESCE(attempted_provider, provider) NOT IN ('local', 'local-fallback') THEN 1 ELSE 0 END) AS unpriced_response_calls,
    SUM(cost_estimate) AS response_cost_estimate
    FROM messages WHERE user_id = ? AND role = 'assistant'`).get(req.user.id);
  const judge = db.prepare(`SELECT SUM(CASE WHEN judge_attempted = 1 THEN 1 ELSE 0 END) AS judge_calls,
    COALESCE(SUM(judge_prompt_tokens), 0) AS prompt_tokens,
    COALESCE(SUM(judge_completion_tokens), 0) AS completion_tokens,
    SUM(CASE WHEN judge_attempted = 1 AND (judge_prompt_tokens IS NOT NULL OR judge_completion_tokens IS NOT NULL) THEN 1 ELSE 0 END) AS token_reported_calls,
    SUM(CASE WHEN judge_attempted = 1 AND eval_cost_estimate IS NOT NULL THEN 1 ELSE 0 END) AS costed_calls,
    SUM(CASE WHEN judge_attempted = 1 AND eval_cost_estimate IS NULL THEN 1 ELSE 0 END) AS unpriced_calls,
    SUM(CASE WHEN judge_attempted = 1 THEN eval_cost_estimate ELSE 0 END) AS cost_estimate
    FROM evaluations WHERE user_id = ?`).get(req.user.id);
  const conversationCount = db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?").get(req.user.id).count;
  const trends = db.prepare(`SELECT date(created_at) AS date, ROUND(AVG(overall) * 100, 1) AS score,
    COUNT(*) AS evaluations, SUM(CASE WHEN judge_attempted = 1 THEN 1 ELSE 0 END) AS escalations
    FROM evaluations WHERE user_id = ? GROUP BY date(created_at) ORDER BY date(created_at) DESC LIMIT 14`).all(req.user.id).reverse();
  const currentScores = db.prepare(`SELECT overall FROM evaluations WHERE user_id = ?
    AND julianday(created_at) >= julianday('now', '-7 days') ORDER BY created_at DESC`).all(req.user.id).map((row) => Number(row.overall));
  const previousScores = db.prepare(`SELECT overall FROM evaluations WHERE user_id = ?
    AND julianday(created_at) >= julianday('now', '-14 days')
    AND julianday(created_at) < julianday('now', '-7 days') ORDER BY created_at DESC`).all(req.user.id).map((row) => Number(row.overall));
  const drift = summarizeDrift(previousScores, currentScores);
  const languagePerformance = db.prepare(`SELECT language, COUNT(*) AS evaluations, ROUND(AVG(overall) * 100, 1) AS score
    FROM evaluations WHERE user_id = ? GROUP BY language ORDER BY evaluations DESC LIMIT 8`).all(req.user.id);
  const agentEvents = db.prepare(`SELECT id, event_type, action, target, status, reason, created_at
    FROM agent_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 12`).all(req.user.id);
  const driftAlerts = db.prepare(`SELECT id, metric, baseline_value, current_value, drop_percentage,
    window_start, flagged_response_count, notified_via, created_at, dismissed_at
    FROM drift_alerts WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`).all(req.user.id);
  const recent = mapEvaluations(db.prepare(`${evaluationSelect} WHERE e.user_id = ? ORDER BY e.created_at DESC LIMIT 6`).all(req.user.id), req.user.id);
  const modelUsage = readModelUsage(req.user.id);
  const total = Number(totals.total || 0);
  const tier2Calls = Number(judge.judge_calls || 0);
  const responseCalls = Number(response.response_calls || 0);
  const totalModelCalls = responseCalls + tier2Calls;
  const unpricedCalls = Number(response.unpriced_response_calls || 0) + Number(judge.unpriced_calls || 0);
  const totalCostEstimate = totalModelCalls > 0 && unpricedCalls === 0
    ? Number(response.response_cost_estimate || 0) + Number(judge.cost_estimate || 0)
    : null;

  res.json({
    stats: {
      ...totals,
      total: Number(totals.total || 0),
      flagged: Number(totals.flagged || 0),
      tier2: Number(totals.tier2 || 0),
      conversations: conversationCount,
      avg_latency_ms: Number(response.avg_latency_ms || 0),
      latency_reported_calls: Number(response.latency_reported_calls || 0),
      response_calls: responseCalls,
      response_prompt_tokens: Number(response.prompt_tokens || 0),
      response_completion_tokens: Number(response.completion_tokens || 0),
      response_token_reported_calls: Number(response.token_reported_calls || 0),
      judge_calls: tier2Calls,
      judge_prompt_tokens: Number(judge.prompt_tokens || 0),
      judge_completion_tokens: Number(judge.completion_tokens || 0),
      judge_token_reported_calls: Number(judge.token_reported_calls || 0),
      response_cost_estimate: response.response_cost_estimate === null ? null : Number(response.response_cost_estimate),
      judge_cost_estimate: judge.cost_estimate === null ? null : Number(judge.cost_estimate),
      cost_estimate: totalCostEstimate,
      costed_calls: Number(response.costed_response_calls || 0) + Number(judge.costed_calls || 0),
      unpriced_calls: unpricedCalls,
      cost_estimate_complete: totalModelCalls > 0 && unpricedCalls === 0,
      provider_configured: aiConfigured(),
      provider_label: aiProviderLabel(),
      judge_calls_avoided: total ? Math.round(((total - tier2Calls) / total) * 100) : 0,
    },
    trends,
    drift: {
      status: drift.status,
      current_score: drift.current_score,
      previous_score: drift.baseline_score,
      change: drift.change,
      drop_percentage: drift.drop_percentage,
      current_count: drift.current_count,
      baseline_count: drift.baseline_count,
    },
    driftAlerts,
    languagePerformance,
    agentEvents,
    modelUsage,
    recent,
  });
});

dashboardRouter.get("/evaluations", (req, res) => {
  const filter = req.query.filter === "flagged" ? "AND (e.overall < 0.8 OR e.safety < 0.7)" : "";
  const rows = db.prepare(`${evaluationSelect} WHERE e.user_id = ? ${filter} ORDER BY e.created_at DESC LIMIT 300`).all(req.user.id);
  res.json({ evaluations: mapEvaluations(rows, req.user.id) });
});

dashboardRouter.get("/benchmarks", (req, res) => {
  try {
    const registryPath = path.join(projectRoot, "datasets", "benchmark-registry.json");
    const registry = JSON.parse(fs.readFileSync(registryPath, "utf8"));
    res.json({ registry });
  } catch (error) {
    console.error("Could not load benchmark registry:", error instanceof Error ? error.message : "unknown error");
    res.status(503).json({ error: "The benchmark registry is not available yet." });
  }
});

dashboardRouter.get("/export", (req, res) => {
  const rows = db.prepare(`${evaluationSelect} WHERE e.user_id = ? ORDER BY e.created_at DESC`).all(req.user.id);
  const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const header = ["Date", "Conversation", "Question", "Answer", "Tier", "Overall", "Faithfulness", "Relevance", "Safety", "Confidence", "Language", "Response provider", "Response model", "Response prompt tokens", "Response completion tokens", "Response latency ms", "Response cost estimate USD", "Tier 2 judge", "Judge model", "Judge prompt tokens", "Judge completion tokens", "Judge latency ms", "Judge cost estimate USD", "Source document IDs", "Explanation", "Mismatch"];
  const lines = rows.map((row) => [row.created_at, row.session_title, row.question, row.answer, row.tier, row.overall, row.faithfulness, row.relevance, row.safety, row.confidence, row.language, row.response_provider, row.response_model_name, row.response_prompt_tokens, row.response_completion_tokens, row.response_latency_ms, row.response_cost_estimate, row.judge_attempted ? "yes" : "no", row.judge_model_name, row.judge_prompt_tokens, row.judge_completion_tokens, row.judge_latency_ms, row.eval_cost_estimate, row.source_document_ids, row.explanation, row.mismatch].map(escape).join(","));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="ripple-evaluations-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(`\uFEFF${header.map(escape).join(",")}\n${lines.join("\n")}`);
});
