import { db } from "./database.js";

const MIN_COMPARISONS = 5;
const REVIEW_WINDOW = 12;
const HIGH_DISAGREEMENT = 0.18;
const STRONG_AGREEMENT = 0.06;

/**
 * Adjust the user's escalation threshold using recent Tier 1/Tier 2 comparisons.
 * A larger threshold escalates more responses; a smaller threshold saves judge calls.
 */
export function adaptEscalationThreshold(userId) {
  const settings = db.prepare("SELECT escalation_threshold, adaptive_threshold FROM settings WHERE user_id = ?").get(userId);
  if (!settings || !settings.adaptive_threshold) return { changed: false, sampleSize: 0 };

  const comparisons = db.prepare(`SELECT disagreement FROM evaluations
    WHERE user_id = ? AND tier = 2 AND disagreement IS NOT NULL
    ORDER BY created_at DESC, rowid DESC LIMIT ?`).all(userId, REVIEW_WINDOW);
  if (comparisons.length < MIN_COMPARISONS) return { changed: false, sampleSize: comparisons.length };

  const meanDisagreement = comparisons.reduce((sum, row) => sum + row.disagreement, 0) / comparisons.length;
  const direction = meanDisagreement >= HIGH_DISAGREEMENT ? 1 : meanDisagreement <= STRONG_AGREEMENT ? -1 : 0;
  if (!direction) return { changed: false, sampleSize: comparisons.length, meanDisagreement };

  const step = direction > 0 ? 0.02 : 0.01;
  const next = Math.max(0.3, Math.min(0.95, Math.round((settings.escalation_threshold + direction * step) * 100) / 100));
  if (next === settings.escalation_threshold) return { changed: false, sampleSize: comparisons.length, meanDisagreement };

  db.prepare("UPDATE settings SET escalation_threshold = ? WHERE user_id = ?").run(next, userId);
  return { changed: true, sampleSize: comparisons.length, meanDisagreement, threshold: next };
}
