import { db } from "./database.js";

const MIN_COMPARISONS = 5;
const HIGH_DISAGREEMENT = 0.18;
const STRONG_AGREEMENT = 0.06;
const MIN_LOW = 0.3;
const MAX_LOW = 0.85;
const MIN_HIGH = 0.4;
const MAX_HIGH = 0.95;
const MIN_BAND_WIDTH = 0.1;

/**
 * Adapt the user's low/high score band from Tier 1/Tier 2 comparisons.
 * Wider bands escalate more cases; narrow bands reserve the judge for more uncertain cases.
 */
export function adaptEscalationThreshold(userId) {
  const settings = db.prepare("SELECT adaptive_threshold FROM settings WHERE user_id = ?").get(userId);
  if (!settings || !settings.adaptive_threshold) return { changed: false, sampleSize: 0 };

  const config = db.prepare("SELECT low_threshold, high_threshold, window_size FROM cascade_config WHERE user_id = ?").get(userId);
  const configuredWindow = Number(config?.window_size) || 100;
  const reviewWindow = Math.min(500, Math.max(MIN_COMPARISONS, Math.floor(configuredWindow)));
  const comparisons = db.prepare(`SELECT disagreement FROM evaluations
    WHERE user_id = ? AND tier = 2 AND disagreement IS NOT NULL
    ORDER BY created_at DESC, rowid DESC LIMIT ?`).all(userId, reviewWindow);
  if (comparisons.length < MIN_COMPARISONS) return { changed: false, sampleSize: comparisons.length };

  const meanDisagreement = comparisons.reduce((sum, row) => sum + Number(row.disagreement), 0) / comparisons.length;
  const agreementRate = comparisons.filter((row) => Number(row.disagreement) <= 0.1).length / comparisons.length;
  let low = Number(config?.low_threshold) || 0.35;
  let high = Number(config?.high_threshold) || 0.75;
  const priorLow = low;
  const priorHigh = high;

  if (meanDisagreement >= HIGH_DISAGREEMENT) {
    low = Math.max(MIN_LOW, Math.round((low - 0.02) * 100) / 100);
    high = Math.min(MAX_HIGH, Math.round((high + 0.02) * 100) / 100);
  } else if (meanDisagreement <= STRONG_AGREEMENT) {
    low = Math.min(MAX_LOW, high - MIN_BAND_WIDTH, Math.round((low + 0.01) * 100) / 100);
    high = Math.max(MIN_HIGH, low + MIN_BAND_WIDTH, Math.round((high - 0.01) * 100) / 100);
  }
  low = Math.max(MIN_LOW, Math.min(MAX_LOW, low));
  high = Math.max(low + MIN_BAND_WIDTH, Math.min(MAX_HIGH, high));

  const changed = low !== priorLow || high !== priorHigh;
  db.prepare(`UPDATE cascade_config SET low_threshold = ?, high_threshold = ?, agreement_rate = ?,
    updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`).run(low, high, agreementRate, userId);
  // Keep the legacy single-threshold column aligned to the upper boundary for older clients.
  db.prepare("UPDATE settings SET escalation_threshold = ? WHERE user_id = ?").run(high, userId);

  return { changed, sampleSize: comparisons.length, meanDisagreement, agreementRate, lowThreshold: low, highThreshold: high };
}
