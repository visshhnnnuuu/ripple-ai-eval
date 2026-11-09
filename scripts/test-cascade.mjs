import assert from "node:assert/strict";
import { shouldEscalate } from "../server/evaluator.js";

const settings = { auto_escalate: 1 };
const defaults = { low_threshold: 0.35, high_threshold: 0.75 };
const outcomes = [
  [0.30, false],
  [0.35, false],
  [0.36, true],
  [0.55, true],
  [0.74, true],
  [0.75, false],
  [0.90, false],
];
for (const [overall, expected] of outcomes) {
  assert.equal(shouldEscalate({ overall, confidence: 0.99 }, settings, defaults), expected, `trust score ${overall}`);
}
assert.equal(shouldEscalate({ overall: 0.55 }, { auto_escalate: 0 }, defaults), false, "disabled automatic escalation");
assert.equal(shouldEscalate({ overall: 0.55 }, settings, { low_threshold: 0.60, high_threshold: 0.50 }), false, "invalid band fails closed");
assert.equal(shouldEscalate({ overall: 0.50 }, settings), true, "legacy threshold fallback remains compatible");
console.log("Cascade decision checks passed (7 band edges, disabled state, invalid band, legacy fallback).");
