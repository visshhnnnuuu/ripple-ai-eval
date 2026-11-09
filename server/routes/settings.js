import { Router } from "express";
import { z } from "zod";
import { db } from "../database.js";
import { requireAuth } from "../middleware/auth.js";
import { aiConfigured, aiProviderLabel, aiProviderMode } from "../chatbot.js";

export const settingsRouter = Router();
settingsRouter.use(requireAuth);

function currentConfiguration(userId) {
  const settings = db.prepare("SELECT escalation_threshold, auto_escalate, adaptive_threshold, alert_threshold FROM settings WHERE user_id = ?").get(userId);
  const cascade = db.prepare("SELECT low_threshold, high_threshold, agreement_rate, window_size, updated_at FROM cascade_config WHERE user_id = ?").get(userId)
    || { low_threshold: 0.35, high_threshold: 0.75, agreement_rate: 1, window_size: 100, updated_at: null };
  return { settings, cascade };
}

function runtimeStatus() {
  return {
    aiConfigured: aiConfigured(),
    model: aiProviderLabel(),
    providerMode: aiProviderMode(),
    database: "SQLite · local file",
    tier1: "Active",
  };
}

settingsRouter.get("/", (req, res) => {
  const { settings, cascade } = currentConfiguration(req.user.id);
  res.json({ settings, cascade, runtime: runtimeStatus() });
});

settingsRouter.patch("/", (req, res) => {
  const parsed = z.object({
    low_threshold: z.number().min(0.3).max(0.85).optional(),
    high_threshold: z.number().min(0.4).max(0.95).optional(),
    // Keep accepting the previous single-boundary request during a client upgrade.
    escalation_threshold: z.number().min(0.3).max(0.95).optional(),
    auto_escalate: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
    adaptive_threshold: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
    alert_threshold: z.number().min(0.3).max(0.95).optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Cascade boundaries must be between 0.30 and 0.95; the uncertain band must remain at least 0.10 wide." });

  const { settings: current, cascade: currentCascade } = currentConfiguration(req.user.id);
  const low = parsed.data.low_threshold ?? Number(currentCascade.low_threshold);
  const high = parsed.data.high_threshold ?? parsed.data.escalation_threshold ?? Number(currentCascade.high_threshold);
  if (low >= high - 0.099) return res.status(400).json({ error: "Keep at least 0.10 between the low and high cascade boundaries." });

  const autoEscalate = parsed.data.auto_escalate === undefined ? current.auto_escalate : (parsed.data.auto_escalate ? 1 : 0);
  const adaptiveThreshold = parsed.data.adaptive_threshold === undefined ? current.adaptive_threshold : (parsed.data.adaptive_threshold ? 1 : 0);
  db.prepare("UPDATE settings SET escalation_threshold = ?, auto_escalate = ?, adaptive_threshold = ?, alert_threshold = ? WHERE user_id = ?")
    .run(high, autoEscalate, adaptiveThreshold, parsed.data.alert_threshold ?? current.alert_threshold, req.user.id);
  db.prepare(`UPDATE cascade_config SET low_threshold = ?, high_threshold = ?, updated_at = CURRENT_TIMESTAMP
    WHERE user_id = ?`).run(low, high, req.user.id);

  const updated = currentConfiguration(req.user.id);
  res.json({ ...updated, runtime: runtimeStatus() });
});
