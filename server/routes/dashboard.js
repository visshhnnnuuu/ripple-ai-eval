import { Router } from "express";
import { db } from "../database.js";
import { requireAuth } from "../middleware/auth.js";
import { aiConfigured, aiProviderLabel } from "../chatbot.js";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

const evaluationSelect = `
  SELECT e.*, m.content AS answer, m.session_id, s.title AS session_title,
    COALESCE(NULLIF(e.source_context, ''), s.context) AS context,
    (SELECT u.content FROM messages u WHERE u.session_id = m.session_id AND u.role = 'user' AND (u.created_at < m.created_at OR (u.created_at = m.created_at AND u.rowid < m.rowid)) ORDER BY u.created_at DESC, u.rowid DESC LIMIT 1) AS question
  FROM evaluations e
  JOIN messages m ON m.id = e.message_id
  JOIN sessions s ON s.id = m.session_id
`;

function mapEvaluation(row) {
  return { ...row, flags: JSON.parse(row.flags || "[]") };
}

dashboardRouter.get("/stats", (req, res) => {
  const settings = db.prepare("SELECT * FROM settings WHERE user_id = ?").get(req.user.id);
  const totals = db.prepare(`SELECT COUNT(*) AS total, COALESCE(AVG(overall), 0) AS average_score,
    COALESCE(AVG(faithfulness), 0) AS faithfulness, COALESCE(AVG(relevance), 0) AS relevance,
    COALESCE(AVG(safety), 0) AS safety, COALESCE(AVG(confidence), 0) AS confidence,
    COALESCE(ROUND(AVG(latency_ms)), 0) AS avg_latency_ms,
    SUM(CASE WHEN tier = 2 THEN 1 ELSE 0 END) AS tier2,
    SUM(CASE WHEN overall < ? OR safety < 0.7 THEN 1 ELSE 0 END) AS flagged,
    COUNT(DISTINCT language) AS languages
    FROM evaluations WHERE user_id = ?`).get(settings.alert_threshold, req.user.id);
  const conversationCount = db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?").get(req.user.id).count;
  const trends = db.prepare(`SELECT date(created_at) AS date, ROUND(AVG(overall) * 100, 1) AS score,
    COUNT(*) AS evaluations, SUM(CASE WHEN tier = 2 THEN 1 ELSE 0 END) AS escalations
    FROM evaluations WHERE user_id = ? GROUP BY date(created_at) ORDER BY date(created_at) DESC LIMIT 14`).all(req.user.id).reverse();
  const currentWindow = db.prepare(`SELECT COUNT(*) AS count, AVG(overall) AS score FROM evaluations
    WHERE user_id = ? AND julianday(created_at) >= julianday('now', '-7 days')`).get(req.user.id);
  const previousWindow = db.prepare(`SELECT COUNT(*) AS count, AVG(overall) AS score FROM evaluations
    WHERE user_id = ? AND julianday(created_at) >= julianday('now', '-14 days') AND julianday(created_at) < julianday('now', '-7 days')`).get(req.user.id);
  const languagePerformance = db.prepare(`SELECT language, COUNT(*) AS evaluations, ROUND(AVG(overall) * 100, 1) AS score
    FROM evaluations WHERE user_id = ? GROUP BY language ORDER BY evaluations DESC LIMIT 8`).all(req.user.id);
  const agentEvents = db.prepare(`SELECT id, event_type, action, target, status, reason, created_at
    FROM agent_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 12`).all(req.user.id);
  const recent = db.prepare(`${evaluationSelect} WHERE e.user_id = ? ORDER BY e.created_at DESC LIMIT 6`).all(req.user.id).map(mapEvaluation);
  const total = Number(totals.total || 0);
  const tier2 = Number(totals.tier2 || 0);
  const currentScore = currentWindow.count >= 3 ? Number(currentWindow.score) : null;
  const previousScore = previousWindow.count >= 3 ? Number(previousWindow.score) : null;
  const change = currentScore !== null && previousScore !== null ? currentScore - previousScore : null;
  const driftStatus = change === null ? "insufficient" : change <= -0.08 ? "alert" : change <= -0.04 ? "watch" : "steady";
  res.json({
    stats: {
      ...totals,
      flagged: Number(totals.flagged || 0),
      tier2,
      conversations: conversationCount,
      provider_configured: aiConfigured(),
      provider_label: aiProviderLabel(),
      judge_calls_avoided: aiConfigured() && total ? Math.round(((total - tier2) / total) * 100) : 0,
    },
    trends,
    drift: { status: driftStatus, current_score: currentScore, previous_score: previousScore, change },
    languagePerformance,
    agentEvents,
    recent,
  });
});

dashboardRouter.get("/evaluations", (req, res) => {
  const filter = req.query.filter === "flagged" ? "AND (e.overall < 0.8 OR e.safety < 0.7)" : "";
  const evaluations = db.prepare(`${evaluationSelect} WHERE e.user_id = ? ${filter} ORDER BY e.created_at DESC LIMIT 300`).all(req.user.id).map(mapEvaluation);
  res.json({ evaluations });
});

dashboardRouter.get("/export", (req, res) => {
  const rows = db.prepare(`${evaluationSelect} WHERE e.user_id = ? ORDER BY e.created_at DESC`).all(req.user.id);
  const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const header = ["Date", "Conversation", "Question", "Answer", "Tier", "Overall", "Faithfulness", "Relevance", "Safety", "Confidence", "Language", "Explanation", "Mismatch"];
  const lines = rows.map((row) => [row.created_at, row.session_title, row.question, row.answer, row.tier, row.overall, row.faithfulness, row.relevance, row.safety, row.confidence, row.language, row.explanation, row.mismatch].map(escape).join(","));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="ripple-evaluations-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(`\uFEFF${header.map(escape).join(",")}\n${lines.join("\n")}`);
});
