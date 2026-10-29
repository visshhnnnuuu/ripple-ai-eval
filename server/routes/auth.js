import { Router } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { db, createUser } from "../database.js";
import { clearSession, requireAuth, signSession } from "../middleware/auth.js";

export const authRouter = Router();

const credentials = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  email: z.string().trim().email().max(320),
  password: z.string().min(8).max(128),
});
const authAttemptLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: "draft-8", legacyHeaders: false });
const resetRequestLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false });
const genericResetMessage = "If an account exists, reset instructions will be sent when email recovery is configured.";
const hashToken = (token) => createHash("sha256").update(token).digest("hex");

function resetEmailConfigured() {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !process.env.APP_BASE_URL) return false;
  try {
    const base = new URL(process.env.APP_BASE_URL);
    return process.env.NODE_ENV !== "production" || base.protocol === "https:";
  } catch {
    return false;
  }
}

function cleanEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function resetLinkFor(token) {
  if (process.env.NODE_ENV === "production" || process.env.DEV_PASSWORD_RESET_LINKS !== "true") return null;
  return `/#resetToken=${encodeURIComponent(token)}`;
}

async function deliverResetEmail(email, token) {
  const apiKey = process.env.RESEND_API_KEY;
  const sender = process.env.EMAIL_FROM;
  const appBaseUrl = process.env.APP_BASE_URL;
  if (!apiKey || !sender || !appBaseUrl) return false;

  let resetUrl;
  try {
    const base = new URL(appBaseUrl);
    if (base.protocol !== "https:" && process.env.NODE_ENV === "production") return false;
    resetUrl = new URL("/", base);
    resetUrl.hash = new URLSearchParams({ resetToken: token }).toString();
  } catch {
    return false;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: sender,
        to: [email],
        subject: "Reset your RIPPLE password",
        text: `Use this one-time link to set a new RIPPLE password. It expires in 60 minutes.\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

authRouter.post("/register", authAttemptLimiter, (req, res) => {
  const parsed = credentials.extend({ name: z.string().trim().min(2, "Enter your full name.").max(80) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Check your registration details." });
  const { name, email, password } = parsed.data;
  if (db.prepare("SELECT id FROM users WHERE email = ?").get(cleanEmail(email))) {
    return res.status(409).json({ error: "An account with this email already exists." });
  }
  const user = createUser({ name, email: cleanEmail(email), password });
  signSession(res, user);
  return res.status(201).json({ user });
});

authRouter.post("/login", authAttemptLimiter, (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and a password of at least 8 characters." });
  const { email, password } = parsed.data;
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(cleanEmail(email));
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  const safeUser = { id: user.id, name: user.name, email: user.email, created_at: user.created_at };
  signSession(res, safeUser);
  return res.json({ user: safeUser });
});

authRouter.post("/forgot-password", resetRequestLimiter, (req, res) => {
  const email = cleanEmail(req.body?.email);
  const emailDeliveryAvailable = resetEmailConfigured();
  if (!z.string().email().max(320).safeParse(email).success) {
    return res.status(200).json({ message: genericResetMessage, emailDeliveryAvailable });
  }

  const user = db.prepare("SELECT id, email FROM users WHERE email = ?").get(email);
  const token = randomBytes(32).toString("base64url");
  if (user) {
    db.prepare("DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL").run(user.id);
    db.prepare("INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)")
      .run(randomUUID(), user.id, hashToken(token), Date.now() + 60 * 60 * 1000);
    if (emailDeliveryAvailable) void deliverResetEmail(user.email, token);
  }

  // Optional local-only links help developers test without exposing account existence. Unknown
  // accounts receive an opaque decoy token with the same response shape.
  const resetUrl = resetLinkFor(user ? token : randomBytes(32).toString("base64url"));
  res.json({ message: genericResetMessage, emailDeliveryAvailable, ...(resetUrl ? { resetUrl } : {}) });
});

authRouter.post("/reset-password", authAttemptLimiter, (req, res) => {
  const parsed = z.object({
    token: z.string().min(32).max(256),
    password: z.string().min(8).max(128),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "The reset link is invalid or has expired. Request a new one." });

  const tokenHash = hashToken(parsed.data.token);
  const reset = db.prepare("SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?").get(tokenHash);
  if (!reset || reset.used_at || reset.expires_at <= Date.now()) {
    return res.status(400).json({ error: "The reset link is invalid or has expired. Request a new one." });
  }

  const passwordHash = bcrypt.hashSync(parsed.data.password, 12);
  const now = Date.now();
  const completeReset = db.transaction(() => {
    const consumed = db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ?").run(now, reset.id, now);
    if (consumed.changes !== 1) return false;
    db.prepare("UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?").run(passwordHash, reset.user_id);
    db.prepare("DELETE FROM password_reset_tokens WHERE user_id = ? AND id <> ?").run(reset.user_id, reset.id);
    return true;
  });
  if (!completeReset()) return res.status(400).json({ error: "The reset link is invalid or has expired. Request a new one." });
  res.json({ ok: true, message: "Your password has been updated. Sign in with your new password." });
});

authRouter.post("/logout", (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

authRouter.get("/session", (req, res) => {
  if (!req.cookies.ripple_token) return res.json({ user: null });
  return requireAuth(req, res, () => res.json({ user: req.user }));
});

authRouter.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));
