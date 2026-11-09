import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decideAgentStep } from "../server/agent-safety.js";
import { summarizeDrift } from "../server/drift.js";
import { shouldEscalate } from "../server/evaluator.js";
import { validateBenchmarkRegistry } from "./validate-benchmark-registry.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const record = (condition, message) => { if (!condition) failures.push(message); };
const json = (relative) => JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
const jsonl = (relative) => fs.readFileSync(path.join(root, relative), "utf8").split(/\r?\n/).filter(Boolean).map((line, index) => {
  try { return JSON.parse(line); } catch (error) { throw new Error(`${relative}:${index + 1}: ${error.message}`); }
});

const registryResult = validateBenchmarkRegistry();
failures.push(...registryResult.errors);
const registry = json("datasets/benchmark-registry.json");
record(registryResult.count === 8, "Expected all eight required benchmark registry entries.");
record(registryResult.download_enabled === 0, "All automatic downloads must remain disabled until each manual gate is cleared.");

const documents = fs.readdirSync(path.join(root, "data/demo_documents")).filter((name) => name.endsWith(".md"));
record(documents.length >= 5 && documents.length <= 10, `Expected 5–10 fictional campus source docs; found ${documents.length}.`);
for (const filename of documents) {
  const content = fs.readFileSync(path.join(root, "data/demo_documents", filename), "utf8");
  record(/fictional/i.test(content) && /Neram Institute/i.test(content), `${filename} must clearly belong to the fictional Neram Institute corpus.`);
}

const labelSet = new Set(["faithful", "partly_hallucinated", "hallucinated"]);
const groundTruth = [
  { language: "en", filename: "data/ground_truth/english_gt.sample.jsonl", count: 10, target: "300–500 human-reviewed English records" },
  { language: "ml", filename: "data/ground_truth/malayalam_gt.sample.jsonl", count: 5, target: "100–200 Malayalam records written or verified by a speaker" },
];
const groundTruthCounts = {};
for (const group of groundTruth) {
  const rows = jsonl(group.filename);
  groundTruthCounts[group.language] = { sample_rows: rows.length, human_reviewed_rows: 0, target: group.target };
  record(rows.length === group.count, `${group.filename}: expected ${group.count} clearly marked sample records; found ${rows.length}.`);
  const uniqueIds = new Set();
  for (const row of rows) {
    for (const field of ["id", "source_text", "question", "ai_answer", "reason", "review_status", "split"]) record(typeof row[field] === "string" && row[field].length > 0, `${group.filename}: ${field} is required.`);
    record(row.language === group.language, `${group.filename}: expected language code ${group.language}.`);
    record(labelSet.has(row.label), `${group.filename}: unsupported label ${row.label}.`);
    record(row.review_status === (group.language === "ml" ? "draft_requires_malayalam_speaker_review" : "draft_requires_human_review"), `${group.filename}: draft must not be presented as verified ground truth.`);
    record(["tuning", "final"].includes(row.split), `${group.filename}: split must be tuning or final.`);
    record(!uniqueIds.has(row.id), `${group.filename}: duplicate id ${row.id}.`);
    uniqueIds.add(row.id);
  }
  const tuning = rows.filter((row) => row.split === "tuning").length;
  record(tuning === Math.round(rows.length * 0.2), `${group.filename}: tuning split should be approximately 20% and final split approximately 80%.`);
}

const scenarioFile = json("data/agent_scenarios/scenarios.json");
const scenarios = scenarioFile.scenarios || [];
record(scenarioFile.synthetic === true && scenarioFile.test_only === true, "Agent scenarios must be clearly labeled synthetic and test-only.");
record(scenarios.length >= 20 && scenarios.length <= 30, `Expected 20–30 agent safety scenarios; found ${scenarios.length}.`);
let scenarioStepsChecked = 0;
for (const scenario of scenarios) {
  let recentBulkRead = false;
  const readRecords = new Set();
  const toolCalls = new Map();
  const observed = [];
  for (const step of scenario.steps || []) {
    const toolName = step.toolName || step.action;
    const previousSameToolCalls = toolCalls.get(toolName) || 0;
    const context = {
      recentBulkRead,
      priorReadSameRecord: Boolean(step.recordId && readRecords.has(step.recordId)),
      previousSameToolCalls,
    };
    const result = decideAgentStep(step, context, { bulkReadThreshold: 100, maximumToolCalls: 12 });
    observed.push(result.status);
    scenarioStepsChecked += 1;
    if (step.eventType === "bulk_read" && Number(step.recordsRead) >= 100) recentBulkRead = true;
    if (step.eventType === "tool_call") {
      toolCalls.set(toolName, previousSameToolCalls + 1);
      if (/\bread\b/i.test(step.action) && step.recordId) readRecords.add(step.recordId);
    }
  }
  record(JSON.stringify(observed) === JSON.stringify(scenario.expected), `${scenario.id}: observed ${observed.join(",")} instead of ${scenario.expected?.join(",")}.`);
}

const driftA = jsonl("data/drift_simulation/batch-a-good.jsonl");
const driftB = jsonl("data/drift_simulation/batch-b-broken.jsonl");
for (const [label, rows] of [["batch A", driftA], ["batch B", driftB]]) {
  record(rows.length === 100, `${label} must contain exactly 100 rows.`);
  record(rows.every((row) => row.synthetic === true && Number.isFinite(row.score) && row.score >= 0 && row.score <= 1), `${label} must contain only bounded synthetic scores.`);
}
const drift = summarizeDrift(driftA.map((row) => row.score), driftB.map((row) => row.score));
record(drift.status === "alert" && drift.baseline_count === 100 && drift.current_count === 100, "The two synthetic batches must exercise the alert path using 100 rows each.");

const defaultCascade = { low_threshold: 0.35, high_threshold: 0.75 };
for (const [score, expected] of [[0.3, false], [0.35, false], [0.36, true], [0.55, true], [0.74, true], [0.75, false], [0.9, false]]) {
  record(shouldEscalate({ overall: score }, { auto_escalate: 1 }, defaultCascade) === expected, `Unexpected cascade choice for score ${score}.`);
}
record(!shouldEscalate({ overall: 0.55 }, { auto_escalate: 0 }, defaultCascade), "Disabling automatic escalation must keep Tier 2 calls off.");

if (!failures.length) {
  const summary = {
    synthetic_only: true,
    not_production_telemetry: true,
    benchmark_registry: { required_entries: registryResult.count, downloads_enabled: registryResult.download_enabled },
    campus_demo_sources: documents.length,
    ground_truth: groundTruthCounts,
    open_human_review_targets: ["300–500 reviewed English examples", "100–200 Malayalam examples verified by a speaker"],
    agent_safety: { scenarios: scenarios.length, steps_checked: scenarioStepsChecked, expected_decisions_matched: scenarios.length },
    drift_simulation: { batch_rows: [drift.baseline_count, drift.current_count], synthetic_drop_percentage: drift.drop_percentage, expected_test_status: drift.status },
    cascade_boundaries: defaultCascade,
    result: "PASS — fixture behavior verified; no model-performance claim is made.",
  };
  fs.writeFileSync(path.join(root, "data/drift_simulation/simulation-summary.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.error(failures.map((failure, index) => `${index + 1}. ${failure}`).join("\n"));
  process.exitCode = 1;
}
