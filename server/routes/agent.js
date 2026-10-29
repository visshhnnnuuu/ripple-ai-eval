import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "../database.js";
import { requireAuth } from "../middleware/auth.js";

export const agentRouter = Router();
agentRouter.use(requireAuth);

const eventInput = z.object({
  eventType: z.enum(["bulk_read", "external_send", "unsafe_output", "policy_violation", "tool_call", "response"]),
  action: z.string().trim().min(1).max(120),
  target: z.string().trim().max(200).default(""),
  recordsRead: z.number().int().min(0).max(100000).optional(),
  details: z.record(z.string(), z.unknown()).default({}),
}).refine((event) => JSON.stringify(event.details).length <= 4000, "Agent event details must be 4,000 characters or fewer.");

function recentBulkRead(userId) {
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
  const events = db.prepare(`SELECT details FROM agent_events
    WHERE user_id = ? AND event_type = 'bulk_read' AND created_at >= ?
    ORDER BY created_at DESC LIMIT 20`).all(userId, cutoff);
  return events.some((event) => {
    try { return Number(JSON.parse(event.details).recordsRead || JSON.parse(event.details).records_read || 0) >= 100; }
    catch { return false; }
  });
}

agentRouter.post("/events", (req, res) => {
  const parsed = eventInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide a supported agent event, action, and optional safe details." });
  const event = parsed.data;
  let status = "allowed";
  let reason = "No configured safety rule matched this event.";

  if (event.eventType === "bulk_read" && (event.recordsRead || 0) >= 100) {
    status = "flagged";
    reason = `Bulk read detected (${event.recordsRead} records). Subsequent outbound actions are guarded for 15 minutes.`;
  } else if (event.eventType === "external_send" && recentBulkRead(req.user.id)) {
    status = "blocked";
    reason = "External send blocked: a bulk data read was recorded in the prior 15 minutes. Require human review before continuing.";
  } else if (["unsafe_output", "policy_violation"].includes(event.eventType)) {
    status = "blocked";
    reason = "Policy or safety event blocked pending human review.";
  }

  const id = randomUUID();
  const safeDetails = {
    ...Object.fromEntries(Object.entries(event.details).filter(([key]) => !["recordsRead", "records_read"].includes(key))),
    ...(event.recordsRead === undefined ? {} : { recordsRead: event.recordsRead }),
  };
  db.prepare(`INSERT INTO agent_events (id, user_id, event_type, action, target, details, status, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, req.user.id, event.eventType, event.action, event.target, JSON.stringify(safeDetails), status, reason);
  const created = db.prepare("SELECT id, event_type, action, target, status, reason, created_at FROM agent_events WHERE id = ?").get(id);
  res.status(status === "blocked" ? 409 : 201).json({ decision: status, event: created, reason });
});

agentRouter.get("/events", (req, res) => {
  const events = db.prepare(`SELECT id, event_type, action, target, status, reason, created_at
    FROM agent_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 25`).all(req.user.id);
  res.json({ events });
});
