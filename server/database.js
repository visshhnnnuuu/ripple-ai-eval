import "dotenv/config";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectLanguage, detectLanguageCode } from "./evaluator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const databasePath = process.env.DATABASE_PATH
  ? path.resolve(projectRoot, process.env.DATABASE_PATH)
  : path.join(projectRoot, "data", "ripple.db");

fs.mkdirSync(path.dirname(databasePath), { recursive: true });

export const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    session_version INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    context TEXT NOT NULL DEFAULT '',
    web_search_enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    token_count INTEGER NOT NULL DEFAULT 0,
    provider TEXT NOT NULL DEFAULT 'local',
    attempted_provider TEXT,
    attempted_model_name TEXT,
    language TEXT NOT NULL DEFAULT 'English',
    language_code TEXT,
    prompt_tokens INTEGER,
    completion_tokens INTEGER,
    latency_ms INTEGER,
    model_name TEXT,
    cost_estimate REAL,
    source_document_id TEXT,
    source_document_ids TEXT NOT NULL DEFAULT '[]',
    source_document_links TEXT NOT NULL DEFAULT '[]',
    citations TEXT NOT NULL DEFAULT '[]',
    web_search_status TEXT NOT NULL DEFAULT 'not_needed',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS evaluations (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    faithfulness REAL NOT NULL,
    faithfulness_measured INTEGER NOT NULL DEFAULT 1,
    relevance REAL NOT NULL,
    safety REAL NOT NULL,
    overall REAL NOT NULL,
    confidence REAL NOT NULL,
    tier1_overall REAL NOT NULL DEFAULT 0,
    tier1_confidence REAL NOT NULL DEFAULT 0,
    disagreement REAL,
    tier1_score REAL,
    eval_cost_estimate REAL,
    judge_prompt_tokens INTEGER,
    judge_completion_tokens INTEGER,
    judge_model_name TEXT,
    judge_provider TEXT,
    judge_latency_ms INTEGER,
    judge_attempted INTEGER NOT NULL DEFAULT 0,
    tier INTEGER NOT NULL,
    language TEXT NOT NULL DEFAULT 'English',
    language_code TEXT,
    source_document_id TEXT,
    source_document_ids TEXT NOT NULL DEFAULT '[]',
    source_document_links TEXT NOT NULL DEFAULT '[]',
    explanation TEXT NOT NULL,
    mismatch TEXT NOT NULL DEFAULT '',
    source_context TEXT NOT NULL DEFAULT '',
    flags TEXT NOT NULL DEFAULT '[]',
    latency_ms INTEGER NOT NULL DEFAULT 0,
    evaluation_latency_ms INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS settings (
    user_id TEXT PRIMARY KEY,
    escalation_threshold REAL NOT NULL DEFAULT 0.72,
    auto_escalate INTEGER NOT NULL DEFAULT 1,
    adaptive_threshold INTEGER NOT NULL DEFAULT 1,
    alert_threshold REAL NOT NULL DEFAULT 0.70,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS source_documents (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    extracted_text TEXT NOT NULL DEFAULT '',
    text_length INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'English',
    language_code TEXT,
    uploaded_at TEXT,
    storage_path TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS agent_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'allowed',
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS cascade_config (
    user_id TEXT PRIMARY KEY,
    low_threshold REAL NOT NULL DEFAULT 0.35,
    high_threshold REAL NOT NULL DEFAULT 0.75,
    agreement_rate REAL NOT NULL DEFAULT 1.0,
    window_size INTEGER NOT NULL DEFAULT 100,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS drift_alerts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    metric TEXT NOT NULL,
    baseline_value REAL NOT NULL,
    current_value REAL NOT NULL,
    drop_percentage REAL NOT NULL,
    window_start TEXT NOT NULL,
    flagged_response_count INTEGER NOT NULL DEFAULT 0,
    notified_via TEXT NOT NULL DEFAULT 'dashboard',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    dismissed_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    task_description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'running',
    started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS agent_steps (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    step_number INTEGER NOT NULL,
    tool_name TEXT NOT NULL,
    tool_input TEXT NOT NULL DEFAULT '{}',
    records_accessed INTEGER NOT NULL DEFAULT 0,
    target_destination TEXT NOT NULL DEFAULT '',
    decision TEXT NOT NULL DEFAULT 'allowed',
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (run_id) REFERENCES agent_runs(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS safety_rules (
    id TEXT PRIMARY KEY,
    rule_name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    pattern_json TEXT NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('block', 'flag')),
    enabled INTEGER NOT NULL DEFAULT 1
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_evaluations_user ON evaluations(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_evaluations_message_time ON evaluations(message_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_evaluations_created ON evaluations(created_at);
  CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id, expires_at DESC);
  CREATE INDEX IF NOT EXISTS idx_documents_session ON source_documents(session_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_documents_user_session ON source_documents(user_id, session_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_agent_events_user ON agent_events(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_agent_steps_run ON agent_steps(run_id, step_number);
  CREATE INDEX IF NOT EXISTS idx_drift_alerts_user ON drift_alerts(user_id, created_at DESC);
`);

function ensureColumn(table, column, declaration) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((item) => item.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${declaration}`);
}

const evaluationColumnsBeforeTelemetry = new Set(db.prepare("PRAGMA table_info(evaluations)").all().map((item) => item.name));
const hadStoredTier1Baseline = evaluationColumnsBeforeTelemetry.has("tier1_overall");

ensureColumn("users", "session_version", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("evaluations", "source_context", "TEXT NOT NULL DEFAULT ''");
ensureColumn("evaluations", "tier1_overall", "REAL NOT NULL DEFAULT 0");
ensureColumn("evaluations", "tier1_confidence", "REAL NOT NULL DEFAULT 0");
ensureColumn("evaluations", "disagreement", "REAL");
ensureColumn("settings", "adaptive_threshold", "INTEGER NOT NULL DEFAULT 1");

for (const [table, column, declaration] of [
  ["sessions", "web_search_enabled", "INTEGER NOT NULL DEFAULT 1"],
  ["messages", "citations", "TEXT NOT NULL DEFAULT '[]'"],
  ["messages", "web_search_status", "TEXT NOT NULL DEFAULT 'not_needed'"],
  ["messages", "language", "TEXT NOT NULL DEFAULT 'English'"],
  ["messages", "language_code", "TEXT"],
  ["messages", "prompt_tokens", "INTEGER"],
  ["messages", "completion_tokens", "INTEGER"],
  ["messages", "latency_ms", "INTEGER"],
  ["messages", "model_name", "TEXT"],
  ["messages", "attempted_provider", "TEXT"],
  ["messages", "attempted_model_name", "TEXT"],
  ["messages", "cost_estimate", "REAL"],
  ["messages", "source_document_id", "TEXT"],
  ["messages", "source_document_ids", "TEXT NOT NULL DEFAULT '[]'"],
  ["messages", "source_document_links", "TEXT NOT NULL DEFAULT '[]'"],
  ["evaluations", "faithfulness_measured", "INTEGER NOT NULL DEFAULT 1"],
  ["evaluations", "tier1_score", "REAL"],
  ["evaluations", "eval_cost_estimate", "REAL"],
  ["evaluations", "judge_prompt_tokens", "INTEGER"],
  ["evaluations", "judge_completion_tokens", "INTEGER"],
  ["evaluations", "judge_model_name", "TEXT"],
  ["evaluations", "judge_provider", "TEXT"],
  ["evaluations", "judge_latency_ms", "INTEGER"],
  ["evaluations", "judge_attempted", "INTEGER NOT NULL DEFAULT 0"],
  ["evaluations", "language_code", "TEXT"],
  ["evaluations", "source_document_id", "TEXT"],
  ["evaluations", "source_document_ids", "TEXT NOT NULL DEFAULT '[]'"],
  ["evaluations", "source_document_links", "TEXT NOT NULL DEFAULT '[]'"],
  ["evaluations", "evaluation_latency_ms", "INTEGER"],
  ["source_documents", "title", "TEXT NOT NULL DEFAULT ''"],
  ["source_documents", "content", "TEXT NOT NULL DEFAULT ''"],
  ["source_documents", "language", "TEXT NOT NULL DEFAULT 'English'"],
  ["source_documents", "language_code", "TEXT"],
  ["source_documents", "uploaded_at", "TEXT"],
]) ensureColumn(table, column, declaration);

db.exec(`
  UPDATE evaluations SET eval_cost_estimate = 0 WHERE tier = 1 AND eval_cost_estimate IS NULL;
  UPDATE evaluations SET faithfulness_measured = CASE WHEN trim(source_context) <> '' OR source_document_ids <> '[]' THEN 1 ELSE 0 END WHERE faithfulness_measured = 1 AND trim(source_context) = '' AND source_document_ids = '[]';
  UPDATE evaluations SET language_code = CASE lower(language)
    WHEN 'malayalam' THEN 'ml' WHEN 'hindi' THEN 'hi' WHEN 'bengali' THEN 'bn'
    WHEN 'punjabi' THEN 'pa' WHEN 'gujarati' THEN 'gu' WHEN 'odia' THEN 'or'
    WHEN 'tamil' THEN 'ta' WHEN 'telugu' THEN 'te' WHEN 'kannada' THEN 'kn'
    WHEN 'sinhala' THEN 'si' WHEN 'arabic/urdu' THEN 'ur' WHEN 'english' THEN 'en'
    ELSE language_code END WHERE language_code IS NULL;
  UPDATE source_documents SET title = filename WHERE title = '';
  UPDATE source_documents SET content = extracted_text WHERE content = '';
  UPDATE source_documents SET uploaded_at = created_at WHERE uploaded_at IS NULL OR uploaded_at = '';
  INSERT OR IGNORE INTO cascade_config (user_id) SELECT id FROM users;
`);
if (hadStoredTier1Baseline) {
  db.exec("UPDATE evaluations SET tier1_score = tier1_overall WHERE tier1_score IS NULL AND tier1_overall <> 0");
}
db.exec(`
  UPDATE messages SET cost_estimate = 0 WHERE role = 'assistant' AND provider = 'local' AND cost_estimate IS NULL;
  UPDATE messages SET attempted_provider = 'Prior provider not recorded'
    WHERE role = 'assistant' AND provider = 'local-fallback' AND attempted_provider IS NULL;
`);

const sourceLanguageRows = db.prepare("SELECT id, extracted_text, language_code FROM source_documents").all();
const updateSourceLanguage = db.prepare("UPDATE source_documents SET language = ?, language_code = ? WHERE id = ?");
for (const row of sourceLanguageRows) {
  if (row.language_code) continue;
  const sourceText = row.extracted_text || "";
  updateSourceLanguage.run(sourceText.trim() ? detectLanguage(sourceText) : "Undetermined",
    sourceText.trim() ? detectLanguageCode(sourceText) : "und", row.id);
}

function storedSourceLinks(userId, rawIds) {
  try {
    const ids = JSON.parse(rawIds || "[]").filter((id) => typeof id === "string");
    return JSON.stringify(ids.flatMap((id) => {
      const source = db.prepare("SELECT id, filename FROM source_documents WHERE id = ? AND user_id = ?").get(id, userId);
      return source ? [{ id: source.id, filename: source.filename, url: `/api/chat/documents/${source.id}/content` }] : [];
    }));
  } catch {
    return "[]";
  }
}

for (const message of db.prepare(`SELECT id, user_id, source_document_ids FROM messages
  WHERE source_document_links = '[]' AND source_document_ids <> '[]'`).all()) {
  db.prepare("UPDATE messages SET source_document_links = ? WHERE id = ?")
    .run(storedSourceLinks(message.user_id, message.source_document_ids), message.id);
}
for (const evaluation of db.prepare(`SELECT id, user_id, source_document_ids FROM evaluations
  WHERE source_document_links = '[]' AND source_document_ids <> '[]'`).all()) {
  db.prepare("UPDATE evaluations SET source_document_links = ? WHERE id = ?")
    .run(storedSourceLinks(evaluation.user_id, evaluation.source_document_ids), evaluation.id);
}

const defaultSafetyRules = [
  ["bulk-read-external-send", "Bulk read followed by external send", "Block an external send after a bulk read exceeds 100 records within 15 minutes.", { first: "bulk_read", then: "external_send", minimum_records: 100, window_minutes: 15 }, "block"],
  ["destructive-without-read", "Destructive action without prior read", "Flag a delete or update when the same record was not read earlier in the run.", { action: ["delete", "update"], requires_prior_read_same_record: true }, "flag"],
  ["repeated-tool-loop", "Repeated tool-call loop", "Block the same tool when it is called more than 12 times in one run.", { maximum_same_tool_calls: 12 }, "block"],
];
const insertSafetyRule = db.prepare(`INSERT OR IGNORE INTO safety_rules (id, rule_name, description, pattern_json, action)
  VALUES (?, ?, ?, ?, ?)`);
for (const [id, name, description, pattern, action] of defaultSafetyRules) {
  insertSafetyRule.run(id, name, description, JSON.stringify(pattern), action);
}

export function createUser({ name, email, password }) {
  const id = randomUUID();
  const passwordHash = bcrypt.hashSync(password, 12);
  db.prepare("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)")
    .run(id, name, email.toLowerCase(), passwordHash);
  db.prepare("INSERT INTO settings (user_id) VALUES (?)").run(id);
  db.prepare("INSERT OR IGNORE INTO cascade_config (user_id) VALUES (?)").run(id);
  return db.prepare("SELECT id, name, email, created_at FROM users WHERE id = ?").get(id);
}

function seedCampusHelpdeskDocuments(userId) {
  const filesDirectory = path.join(projectRoot, "data", "demo_documents");
  if (!fs.existsSync(filesDirectory)) return;
  const sessionId = `campus-helpdesk-${userId}`;
  db.prepare(`INSERT OR IGNORE INTO sessions (id, user_id, title, context)
    VALUES (?, ?, 'Fictional campus helpdesk sources', '')`).run(sessionId, userId);
  const insert = db.prepare(`INSERT INTO source_documents
    (id, session_id, user_id, filename, mime_type, size_bytes, extracted_text, text_length,
     title, content, language, language_code, uploaded_at, storage_path)
    VALUES (?, ?, ?, ?, 'text/markdown', ?, ?, ?, ?, ?, ?, ?, ?, '')`);
  const files = fs.readdirSync(filesDirectory).filter((file) => file.toLowerCase().endsWith(".md")).sort();
  for (const filename of files) {
    const existing = db.prepare(`SELECT id FROM source_documents
      WHERE user_id = ? AND session_id = ? AND filename = ?`).get(userId, sessionId, filename);
    if (existing) continue;
    const text = fs.readFileSync(path.join(filesDirectory, filename), "utf8").trim();
    if (!text) continue;
    const languageCode = /[\u0D00-\u0D7F]/.test(text) ? "ml" : "en";
    const title = text.split("\n").find((line) => line.startsWith("# "))?.slice(2).trim() || filename;
    insert.run(randomUUID(), sessionId, userId, filename, Buffer.byteLength(text), text, text.length,
      title, text, detectLanguage(text), languageCode, new Date().toISOString());
  }
}

export function seedDemo() {
  if (process.env.SEED_DEMO !== "true") return;
  if (process.env.NODE_ENV === "production") throw new Error("SEED_DEMO=true is not allowed in production; set it to false before starting RIPPLE.");
  const email = "demo@ripple.local";
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    db.prepare("INSERT OR IGNORE INTO settings (user_id) VALUES (?)").run(existing.id);
    db.prepare("INSERT OR IGNORE INTO cascade_config (user_id) VALUES (?)").run(existing.id);
    seedCampusHelpdeskDocuments(existing.id);
    return;
  }

  const user = createUser({ name: "Demo Reviewer", email, password: "RippleDemo2026!" });
  seedCampusHelpdeskDocuments(user.id);
}

seedDemo();
