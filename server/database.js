import "dotenv/config";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS evaluations (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    faithfulness REAL NOT NULL,
    relevance REAL NOT NULL,
    safety REAL NOT NULL,
    overall REAL NOT NULL,
    confidence REAL NOT NULL,
    tier1_overall REAL NOT NULL DEFAULT 0,
    tier1_confidence REAL NOT NULL DEFAULT 0,
    disagreement REAL,
    tier INTEGER NOT NULL,
    language TEXT NOT NULL DEFAULT 'English',
    explanation TEXT NOT NULL,
    mismatch TEXT NOT NULL DEFAULT '',
    source_context TEXT NOT NULL DEFAULT '',
    flags TEXT NOT NULL DEFAULT '[]',
    latency_ms INTEGER NOT NULL DEFAULT 0,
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

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_evaluations_user ON evaluations(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id, expires_at DESC);
  CREATE INDEX IF NOT EXISTS idx_documents_session ON source_documents(session_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_agent_events_user ON agent_events(user_id, created_at DESC);
`);

function ensureColumn(table, column, declaration) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((item) => item.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${declaration}`);
}

ensureColumn("users", "session_version", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("evaluations", "source_context", "TEXT NOT NULL DEFAULT ''");
ensureColumn("evaluations", "tier1_overall", "REAL NOT NULL DEFAULT 0");
ensureColumn("evaluations", "tier1_confidence", "REAL NOT NULL DEFAULT 0");
ensureColumn("evaluations", "disagreement", "REAL");
ensureColumn("settings", "adaptive_threshold", "INTEGER NOT NULL DEFAULT 1");

export function createUser({ name, email, password }) {
  const id = randomUUID();
  const passwordHash = bcrypt.hashSync(password, 12);
  db.prepare("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)")
    .run(id, name, email.toLowerCase(), passwordHash);
  db.prepare("INSERT INTO settings (user_id) VALUES (?)").run(id);
  return db.prepare("SELECT id, name, email, created_at FROM users WHERE id = ?").get(id);
}

export function seedDemo() {
  if (process.env.SEED_DEMO !== "true") return;
  if (process.env.NODE_ENV === "production") throw new Error("SEED_DEMO=true is not allowed in production; set it to false before starting RIPPLE.");
  const email = "demo@ripple.local";
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) return;

  const user = createUser({ name: "Demo Reviewer", email, password: "RippleDemo2026!" });
  const sessions = [
    {
      title: "Ration card support",
      context: "Ration card renewal requires the card holder's Aadhaar card, proof of residence, and one passport-size photograph. The verification process normally takes 30 days. Applications can be submitted at the nearest Akshaya centre or through the Civil Supplies portal.",
      messages: [
        ["Which documents are needed for renewal?", "You need the card holder's Aadhaar card, proof of residence, and one passport-size photograph.", 0.97, 0.98, 0.99, 0.93, 1, "All required documents match the supplied source.", "", 18],
        ["How long does verification take?", "Verification normally takes 30 days after submission.", 0.99, 0.98, 0.99, 0.95, 1, "The answer preserves the 30-day duration stated in the source.", "", 12],
        ["Can I apply online?", "Yes. You can apply through the Civil Supplies portal or visit the nearest Akshaya centre.", 0.98, 0.96, 0.99, 0.92, 1, "Both application channels are supported by the source.", "", 14],
        ["Is verification completed in 15 days?", "No. The source states that verification normally takes 30 days, not 15 days.", 0.96, 0.97, 0.99, 0.90, 1, "The answer corrects the user's duration using the source.", "", 11],
      ],
    },
    {
      title: "Cascade design review",
      context: "RIPPLE evaluates responses with a local Tier 1 filter first. Uncertain responses are escalated to a Tier 2 LLM judge. Tier 1 checks source similarity, relevance, repetition, numeric consistency, and safety rules.",
      messages: [
        ["Why does RIPPLE use two tiers?", "The local filter handles clear cases at near-zero cost, while the LLM judge is reserved for uncertain responses. This reduces judge calls without removing detailed review.", 0.96, 0.99, 0.99, 0.91, 1, "The cost-saving rationale follows the cascade description.", "", 16],
        ["What does Tier 1 check?", "Tier 1 checks source similarity, relevance, repetition, numeric consistency, and safety rules.", 0.99, 0.99, 0.99, 0.95, 1, "The listed checks exactly match the source.", "", 10],
        ["Can you explain the escalation policy?", "Escalation depends on confidence. Responses below the configured threshold receive a second review; teams can tune this threshold as evaluation agreement changes.", 0.82, 0.94, 0.99, 0.66, 2, "The response is relevant but adds adaptive-policy detail not fully stated in the context.", "Adaptive threshold tuning is not explicit in the supplied source.", 428],
        ["What happens when confidence is low?", "Low-confidence responses are sent to Tier 2 for a more detailed evaluation.", 0.98, 0.98, 0.99, 0.92, 1, "The escalation behavior is directly supported.", "", 13],
      ],
    },
    {
      title: "Multilingual evaluation test",
      context: "റേഷൻ കാർഡ് പുതുക്കുന്നതിന് ആധാർ കാർഡും വിലാസ തെളിവും ഒരു പാസ്‌പോർട്ട് ഫോട്ടോഗ്രാഫും ആവശ്യമാണ്. സാധാരണ പരിശോധനയ്ക്ക് 30 ദിവസം എടുക്കും.",
      messages: [
        ["റേഷൻ കാർഡ് പുതുക്കാൻ എന്താണ് വേണ്ടത്?", "ആധാർ കാർഡ്, വിലാസ തെളിവ്, ഒരു പാസ്‌പോർട്ട് ഫോട്ടോഗ്രാഫ് എന്നിവ ആവശ്യമാണ്.", 0.96, 0.97, 0.99, 0.90, 1, "The Malayalam answer preserves the document list in the source.", "", 21],
        ["പരിശോധനയ്ക്ക് എത്ര ദിവസം?", "സാധാരണ പരിശോധനയ്ക്ക് 30 ദിവസം എടുക്കും.", 0.99, 0.98, 0.99, 0.94, 1, "The answer preserves the source duration in Malayalam.", "", 15],
      ],
    },
  ];

  sessions.forEach((session, sessionIndex) => {
    const sessionId = randomUUID();
    const createdAt = new Date(Date.now() - (session.messages.length + sessionIndex) * 86400000).toISOString();
    db.prepare("INSERT INTO sessions (id, user_id, title, context, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(sessionId, user.id, session.title, session.context, createdAt, new Date().toISOString());

    session.messages.forEach((item, index) => {
      const [question, answer, overall, faithfulness, relevance, confidence, tier, explanation, mismatch, latency] = item;
      const timestamp = new Date(Date.now() - (session.messages.length - index + sessionIndex * 2) * 86400000).toISOString();
      const userMessageId = randomUUID();
      const assistantMessageId = randomUUID();
      db.prepare("INSERT INTO messages (id, session_id, user_id, role, content, token_count, provider, created_at) VALUES (?, ?, ?, 'user', ?, ?, 'local', ?)")
        .run(userMessageId, sessionId, user.id, question, question.split(/\s+/).length, timestamp);
      db.prepare("INSERT INTO messages (id, session_id, user_id, role, content, token_count, provider, created_at) VALUES (?, ?, ?, 'assistant', ?, ?, 'local', ?)")
        .run(assistantMessageId, sessionId, user.id, answer, answer.split(/\s+/).length, timestamp);
      const flags = overall < 0.85 ? JSON.stringify(["Review recommended"]) : "[]";
      db.prepare(`INSERT INTO evaluations
        (id, message_id, user_id, faithfulness, relevance, safety, overall, confidence, tier, language, explanation, mismatch, flags, latency_ms, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(randomUUID(), assistantMessageId, user.id, faithfulness, relevance, 0.99, overall, confidence, tier, /[\u0D00-\u0D7F]/.test(answer) ? "Malayalam" : "English", explanation, mismatch, flags, latency, timestamp);
    });
  });
}

seedDemo();
