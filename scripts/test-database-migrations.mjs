import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import { pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ripple-migration-test-"));
const priorEnv = { DATABASE_PATH: process.env.DATABASE_PATH, SEED_DEMO: process.env.SEED_DEMO, NODE_ENV: process.env.NODE_ENV };
const requiredMessageColumns = ["language", "language_code", "prompt_tokens", "completion_tokens", "latency_ms", "model_name", "attempted_provider", "attempted_model_name", "cost_estimate", "source_document_id", "source_document_ids", "source_document_links", "citations", "web_search_status"];
const requiredEvaluationColumns = ["source_context", "faithfulness_measured", "tier1_score", "eval_cost_estimate", "judge_prompt_tokens", "judge_completion_tokens", "judge_model_name", "judge_provider", "judge_latency_ms", "judge_attempted", "language_code", "source_document_id", "source_document_ids", "source_document_links", "evaluation_latency_ms"];

function columns(db, table) {
  return new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((item) => item.name));
}
function verifyColumns(db, table, required) {
  const actual = columns(db, table);
  for (const column of required) assert.ok(actual.has(column), `${table}.${column} should exist after migrations`);
}
function createLegacyDatabase(file) {
  const legacy = new Database(file);
  legacy.pragma("foreign_keys = ON");
  legacy.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, context TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id));
    CREATE TABLE messages (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, token_count INTEGER NOT NULL DEFAULT 0, provider TEXT NOT NULL DEFAULT 'local', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (session_id) REFERENCES sessions(id));
    CREATE TABLE evaluations (id TEXT PRIMARY KEY, message_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, faithfulness REAL NOT NULL, relevance REAL NOT NULL, safety REAL NOT NULL, overall REAL NOT NULL, confidence REAL NOT NULL, tier1_overall REAL NOT NULL DEFAULT 0, tier1_confidence REAL NOT NULL DEFAULT 0, disagreement REAL, tier INTEGER NOT NULL, language TEXT NOT NULL DEFAULT 'English', explanation TEXT NOT NULL, mismatch TEXT NOT NULL DEFAULT '', flags TEXT NOT NULL DEFAULT '[]', latency_ms INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (message_id) REFERENCES messages(id));
    CREATE TABLE settings (user_id TEXT PRIMARY KEY, escalation_threshold REAL NOT NULL DEFAULT 0.72, auto_escalate INTEGER NOT NULL DEFAULT 1, alert_threshold REAL NOT NULL DEFAULT 0.70, FOREIGN KEY (user_id) REFERENCES users(id));
    CREATE TABLE source_documents (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, user_id TEXT NOT NULL, filename TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL DEFAULT 0, extracted_text TEXT NOT NULL DEFAULT '', text_length INTEGER NOT NULL DEFAULT 0, storage_path TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (session_id) REFERENCES sessions(id));
  `);
  legacy.prepare("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)").run("old-demo", "Existing Demo", "demo@ripple.local", "legacy-hash");
  legacy.prepare("INSERT INTO sessions (id, user_id, title, context) VALUES (?, ?, ?, ?)").run("old-session", "old-demo", "Existing chat", "old context");
  legacy.prepare("INSERT INTO messages (id, session_id, user_id, role, content, token_count, provider) VALUES (?, ?, ?, 'assistant', ?, ?, 'openai')").run("old-message", "old-session", "old-demo", "A legacy answer from an external model.", 8);
  legacy.prepare("INSERT INTO messages (id, session_id, user_id, role, content, provider) VALUES ('old-local', 'old-session', 'old-demo', 'assistant', 'A known local response.', 'local')").run();
  legacy.prepare("INSERT INTO messages (id, session_id, user_id, role, content, provider) VALUES ('old-fallback', 'old-session', 'old-demo', 'assistant', 'A legacy fallback response.', 'local-fallback')").run();
  legacy.prepare(`INSERT INTO evaluations (id, message_id, user_id, faithfulness, relevance, safety, overall, confidence, tier1_overall, tier1_confidence, tier, language, explanation, latency_ms)
    VALUES (?, ?, ?, 0.82, 0.9, 1, 0.85, 0.88, 0.82, 0.88, 1, 'English', 'legacy evidence', 9)`).run("old-evaluation", "old-message", "old-demo");
  legacy.prepare("INSERT INTO settings (user_id) VALUES (?)").run("old-demo");
  legacy.prepare(`INSERT INTO source_documents (id, session_id, user_id, filename, mime_type, extracted_text, text_length)
    VALUES (?, ?, ?, ?, 'text/plain', ?, ?)`).run("old-source", "old-session", "old-demo", "legacy-source.txt", "Term 1 classes run from 10 August through 4 December 2026.", 57);
  legacy.close();
}

async function loadApplicationDb(caseName, file) {
  process.env.DATABASE_PATH = file;
  process.env.SEED_DEMO = "true";
  process.env.NODE_ENV = "development";
  const moduleUrl = `${pathToFileURL(path.join(root, "server", "database.js")).href}?migration-test=${caseName}`;
  return import(moduleUrl);
}

async function verifyLegacyMigration() {
  const file = path.join(tempRoot, "legacy.db");
  createLegacyDatabase(file);
  const application = await loadApplicationDb("legacy", file);
  try {
    const { db, seedDemo } = application;
    verifyColumns(db, "messages", requiredMessageColumns);
    verifyColumns(db, "evaluations", requiredEvaluationColumns);
    verifyColumns(db, "source_documents", ["title", "content", "language", "language_code", "uploaded_at"]);
    verifyColumns(db, "sessions", ["web_search_enabled"]);
    verifyColumns(db, "users", ["session_version"]);
    verifyColumns(db, "settings", ["adaptive_threshold"]);

    const legacyMessage = db.prepare("SELECT cost_estimate, prompt_tokens, model_name, attempted_provider FROM messages WHERE id = 'old-message'").get();
    assert.equal(legacyMessage.cost_estimate, null, "legacy unmeasured costs must remain unknown, not fabricated zero");
    assert.equal(legacyMessage.prompt_tokens, null, "legacy token usage must remain unknown");
    assert.equal(legacyMessage.attempted_provider, null, "legacy successful provider name remains distinct from attempted fallback metadata");
    assert.equal(db.prepare("SELECT cost_estimate FROM messages WHERE id = 'old-local'").get().cost_estimate, 0, "a known local response has a truthful zero model cost");
    assert.equal(db.prepare("SELECT attempted_provider FROM messages WHERE id = 'old-fallback'").get().attempted_provider, "Prior provider not recorded", "a legacy fallback keeps unknown remote spend visible");
    const legacyEvaluation = db.prepare("SELECT tier1_score, eval_cost_estimate, latency_ms, evaluation_latency_ms FROM evaluations WHERE id = 'old-evaluation'").get();
    assert.equal(legacyEvaluation.tier1_score, 0.82, "legacy Tier 1 baseline is backfilled from its persisted score");
    assert.equal(legacyEvaluation.eval_cost_estimate, 0, "Tier 1 evaluation cost is deterministically zero");
    assert.equal(legacyEvaluation.latency_ms, 9, "legacy latency storage remains compatible");
    assert.equal(legacyEvaluation.evaluation_latency_ms, null, "unverified legacy latency stays unavailable rather than being presented as measured");
    assert.equal(db.prepare("SELECT faithfulness_measured FROM evaluations WHERE id = 'old-evaluation'").get().faithfulness_measured, 0, "source-free legacy evaluations do not claim measured faithfulness");
    const source = db.prepare("SELECT title, content, language, language_code, uploaded_at FROM source_documents WHERE id = 'old-source'").get();
    assert.equal(source.title, "legacy-source.txt");
    assert.match(source.content, /Term 1 classes/);
    assert.equal(source.language_code, "en");
    assert.ok(source.uploaded_at);

    const cascade = db.prepare("SELECT low_threshold, high_threshold, window_size FROM cascade_config WHERE user_id = 'old-demo'").get();
    assert.deepEqual(cascade, { low_threshold: 0.35, high_threshold: 0.75, window_size: 100 });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM safety_rules").get().n, 3);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM source_documents WHERE user_id = 'old-demo'").get().n, 8, "one old source plus seven campus sources are preserved and seeded");
    const sessionCount = db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = 'old-demo'").get().n;
    seedDemo();
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM source_documents WHERE user_id = 'old-demo'").get().n, 8, "repeat seeding must not duplicate campus docs");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = 'old-demo'").get().n, sessionCount, "repeat seeding must not duplicate a source session");
  } finally {
    application.db.close();
  }
}

async function verifyFreshSeed() {
  const file = path.join(tempRoot, "fresh.db");
  const application = await loadApplicationDb("fresh", file);
  try {
    const { db, seedDemo } = application;
    const user = db.prepare("SELECT id FROM users WHERE email = 'demo@ripple.local'").get();
    assert.ok(user, "fresh demo account should be created");
    const docCount = db.prepare("SELECT COUNT(*) AS n FROM source_documents WHERE user_id = ?").get(user.id).n;
    assert.equal(docCount, 7, "fresh demo account receives all seven campus source docs");
    const firstSessionCount = db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?").get(user.id).n;
    const firstMessageCount = db.prepare("SELECT COUNT(*) AS n FROM messages WHERE user_id = ?").get(user.id).n;
    assert.equal(firstSessionCount, 1, "fresh demo contains only the fictional campus source session, with no canned/sample conversations");
    assert.equal(firstMessageCount, 0, "fresh demo does not seed FAQ chatbot messages");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM evaluations WHERE user_id = ?").get(user.id).n, 0, "fresh demo does not seed sample evaluation history");
    seedDemo();
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM source_documents WHERE user_id = ?").get(user.id).n, 7);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?").get(user.id).n, firstSessionCount);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM messages WHERE user_id = ?").get(user.id).n, firstMessageCount);
    verifyColumns(db, "messages", requiredMessageColumns);
    verifyColumns(db, "evaluations", requiredEvaluationColumns);
  } finally {
    application.db.close();
  }
}

try {
  await verifyLegacyMigration();
  await verifyFreshSeed();
  console.log("Temporary SQLite migration checks passed: legacy rows preserved, new search metadata added idempotently, source-free faithfulness marked unmeasured, 3 safety rules seeded, and 7 campus sources added without FAQ chats.");
} finally {
  for (const [key, value] of Object.entries(priorEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
