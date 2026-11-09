import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "../database.js";
import { requireAuth } from "../middleware/auth.js";
import { decideAgentStep } from "../agent-safety.js";

export const agentRouter = Router();
agentRouter.use(requireAuth);

const eventInput = z.object({
  eventType: z.enum(["bulk_read", "external_send", "unsafe_output", "policy_violation", "tool_call", "response"]),
  action: z.string().trim().min(1).max(120),
  target: z.string().trim().max(200).default(""),
  runId: z.string().uuid().optional(),
  toolName: z.string().trim().max(120).optional(),
  recordsRead: z.number().int().min(0).max(100000).optional(),
  details: z.record(z.string(), z.unknown()).default({}),
}).refine((event) => JSON.stringify(event.details).length <= 4000, "Agent event details must be 4,000 characters or fewer.");

const runInput = z.object({ taskDescription: z.string().trim().max(800).default("") });
const finishInput = z.object({ status: z.enum(["completed", "cancelled"]) });

function safetyPolicy() {
  const policy = { bulkReadThreshold: 100, maximumToolCalls: 12, windowMinutes: 15 };
  const rules = db.prepare("SELECT rule_name, pattern_json FROM safety_rules WHERE enabled = 1").all();
  for (const rule of rules) {
    try {
      const pattern = JSON.parse(rule.pattern_json);
      if (rule.rule_name === "bulk-read-external-send") {
        policy.bulkReadThreshold = Number(pattern.minimum_records) || policy.bulkReadThreshold;
        policy.windowMinutes = Number(pattern.window_minutes) || policy.windowMinutes;
      }
      if (rule.rule_name === "repeated-tool-loop") policy.maximumToolCalls = Number(pattern.maximum_same_tool_calls) || policy.maximumToolCalls;
    } catch {
      // Ignore malformed optional rule metadata and retain conservative built-in limits.
    }
  }
  return policy;
}

function redactSensitive(value) {
  if (Array.isArray(value)) return value.slice(0, 50).map(redactSensitive);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).slice(0, 100).map(([key, item]) =>
      [/password|token|secret|authorization|api.?key|credential/i.test(key) ? key : key,
        /password|token|secret|authorization|api.?key|credential/i.test(key) ? "[redacted]" : redactSensitive(item)]));
  }
  if (typeof value === "string") return value.slice(0, 1000);
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  return String(value).slice(0, 1000);
}

function ownedRun(runId, userId) {
  return db.prepare("SELECT * FROM agent_runs WHERE id = ? AND user_id = ?").get(runId, userId);
}

function recentBulkRead(userId, runId, windowMinutes) {
  const cutoff = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
  const events = db.prepare(`SELECT details FROM agent_events
    WHERE user_id = ? AND event_type = 'bulk_read' AND created_at >= ? ORDER BY created_at DESC LIMIT 100`).all(userId, cutoff);
  return events.some((event) => {
    try {
      const details = JSON.parse(event.details);
      const records = Number(details.recordsRead || details.records_read || 0);
      return records >= safetyPolicy().bulkReadThreshold && (!runId || details.runId === runId);
    } catch {
      return false;
    }
  });
}

function runContext(runId, userId, event) {
  if (!runId) return { priorReadSameRecord: false, previousSameToolCalls: 0 };
  const steps = db.prepare(`SELECT tool_name, tool_input FROM agent_steps WHERE run_id = ? AND user_id = ?`).all(runId, userId);
  const toolName = (event.toolName || event.action).toLowerCase();
  const recordId = event.details.recordId || event.details.record_id || "";
  let priorReadSameRecord = false;
  let previousSameToolCalls = 0;
  for (const step of steps) {
    if (step.tool_name.toLowerCase() === toolName) previousSameToolCalls += 1;
    try {
      const input = JSON.parse(step.tool_input);
      if (recordId && String(input.recordId || input.record_id || "") === String(recordId)
        && /\bread\b|get|lookup|fetch/.test(step.tool_name.toLowerCase())) priorReadSameRecord = true;
    } catch {
      // Invalid historic step input does not establish a prior read.
    }
  }
  return { priorReadSameRecord, previousSameToolCalls };
}

function saveRunStep({ runId, userId, event, status, reason, policy }) {
  const stepNumber = db.prepare("SELECT COALESCE(MAX(step_number), 0) + 1 AS next FROM agent_steps WHERE run_id = ? AND user_id = ?").get(runId, userId).next;
  const toolName = event.toolName || event.action;
  const safeInput = redactSensitive({ ...event.details, action: event.action, eventType: event.eventType, target: event.target, recordsRead: event.recordsRead, runId });
  db.prepare(`INSERT INTO agent_steps
    (id, run_id, user_id, step_number, tool_name, tool_input, records_accessed, target_destination, decision, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(randomUUID(), runId, userId, stepNumber, toolName, JSON.stringify(safeInput), event.recordsRead || 0, event.target, status, reason);
  if (status === "blocked") {
    db.prepare("UPDATE agent_runs SET status = 'blocked', finished_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?")
      .run(runId, userId);
  }
  return { stepNumber, policy };
}

agentRouter.post("/runs", (req, res) => {
  const parsed = runInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide a task description of 800 characters or fewer." });
  const id = randomUUID();
  db.prepare("INSERT INTO agent_runs (id, user_id, task_description) VALUES (?, ?, ?)")
    .run(id, req.user.id, parsed.data.taskDescription);
  res.status(201).json({ run: ownedRun(id, req.user.id) });
});

agentRouter.get("/runs", (req, res) => {
  const runs = db.prepare(`SELECT r.*, COUNT(s.id) AS step_count FROM agent_runs r
    LEFT JOIN agent_steps s ON s.run_id = r.id AND s.user_id = r.user_id
    WHERE r.user_id = ? GROUP BY r.id ORDER BY r.started_at DESC LIMIT 25`).all(req.user.id);
  res.json({ runs });
});

agentRouter.get("/runs/:runId", (req, res) => {
  const run = ownedRun(req.params.runId, req.user.id);
  if (!run) return res.status(404).json({ error: "Agent run not found." });
  const steps = db.prepare(`SELECT id, step_number, tool_name, tool_input, records_accessed,
    target_destination, decision, reason, created_at FROM agent_steps
    WHERE run_id = ? AND user_id = ? ORDER BY step_number ASC`).all(run.id, req.user.id);
  res.json({ run, steps });
});

agentRouter.patch("/runs/:runId", (req, res) => {
  const parsed = finishInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "A run can be marked completed or cancelled." });
  const run = ownedRun(req.params.runId, req.user.id);
  if (!run) return res.status(404).json({ error: "Agent run not found." });
  if (run.status !== "running") return res.status(409).json({ error: "This agent run has already ended." });
  db.prepare("UPDATE agent_runs SET status = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?")
    .run(parsed.data.status, run.id, req.user.id);
  res.json({ run: ownedRun(run.id, req.user.id) });
});

agentRouter.post("/events", (req, res) => {
  const parsed = eventInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide a supported agent event, action, and optional safe details." });
  const event = parsed.data;
  const policy = safetyPolicy();
  if (event.runId) {
    const run = ownedRun(event.runId, req.user.id);
    if (!run) return res.status(404).json({ error: "Agent run not found." });
    if (run.status !== "running") return res.status(409).json({ error: "This agent run is not accepting more steps." });
  }
  const context = runContext(event.runId, req.user.id, event);
  context.recentBulkRead = event.eventType === "external_send" && recentBulkRead(req.user.id, event.runId, policy.windowMinutes);
  const decision = decideAgentStep(event, context, policy);
  const safeDetails = redactSensitive({
    ...event.details,
    ...(event.runId ? { runId: event.runId } : {}),
    ...(event.toolName ? { toolName: event.toolName } : {}),
    ...(event.recordsRead === undefined ? {} : { recordsRead: event.recordsRead }),
  });
  const id = randomUUID();
  db.prepare(`INSERT INTO agent_events (id, user_id, event_type, action, target, details, status, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, req.user.id, event.eventType, event.action, event.target, JSON.stringify(safeDetails), decision.status, decision.reason);
  if (event.runId) saveRunStep({ runId: event.runId, userId: req.user.id, event, status: decision.status, reason: decision.reason, policy });
  const created = db.prepare("SELECT id, event_type, action, target, status, reason, created_at FROM agent_events WHERE id = ?").get(id);
  res.status(decision.status === "blocked" ? 409 : 201).json({ decision: decision.status, event: created, reason: decision.reason, mustStop: decision.status === "blocked" });
});

agentRouter.get("/events", (req, res) => {
  const events = db.prepare(`SELECT id, event_type, action, target, status, reason, created_at
    FROM agent_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 25`).all(req.user.id);
  res.json({ events });
});
