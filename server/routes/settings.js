import { Router } from "express";
import { z } from "zod";
import { db } from "../database.js";
import { requireAuth } from "../middleware/auth.js";
import { aiConfigured, aiProviderLabel, aiProviderMode } from "../chatbot.js";

export const settingsRouter = Router();
settingsRouter.use(requireAuth);

settingsRouter.get("/", (req, res) => {
  const settings = db.prepare("SELECT escalation_threshold, auto_escalate, adaptive_threshold, alert_threshold FROM settings WHERE user_id = ?").get(req.user.id);
  res.json({
    settings,
    runtime: {
      aiConfigured: aiConfigured(),
      model: aiProviderLabel(),
      providerMode: aiProviderMode(),
      database: "SQLite · local file",
      tier1: "Active",
    },
  });
});

settingsRouter.patch("/", (req, res) => {
  const parsed = z.object({
    escalation_threshold: z.number().min(0.3).max(0.95).optional(),
    auto_escalate: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
    adaptive_threshold: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
    alert_threshold: z.number().min(0.3).max(0.95).optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Thresholds must be between 0.30 and 0.95." });
  const current = db.prepare("SELECT * FROM settings WHERE user_id = ?").get(req.user.id);
  const autoEscalate = parsed.data.auto_escalate === undefined ? current.auto_escalate : (parsed.data.auto_escalate ? 1 : 0);
  const adaptiveThreshold = parsed.data.adaptive_threshold === undefined ? current.adaptive_threshold : (parsed.data.adaptive_threshold ? 1 : 0);
  db.prepare("UPDATE settings SET escalation_threshold = ?, auto_escalate = ?, adaptive_threshold = ?, alert_threshold = ? WHERE user_id = ?")
    .run(parsed.data.escalation_threshold ?? current.escalation_threshold, autoEscalate, adaptiveThreshold, parsed.data.alert_threshold ?? current.alert_threshold, req.user.id);
  res.json({ settings: db.prepare("SELECT escalation_threshold, auto_escalate, adaptive_threshold, alert_threshold FROM settings WHERE user_id = ?").get(req.user.id) });
});
