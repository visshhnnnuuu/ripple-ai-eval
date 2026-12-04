import jwt from "jsonwebtoken";
import { db } from "../database.js";

function sessionSecret() {
  const configured = process.env.RIPPLE_SESSION_SECRET;
  if (process.env.NODE_ENV === "production") {
    if (!configured || configured.trim().length < 32 || configured.trim() === "replace-this-with-a-long-random-secret") {
      throw new Error("Set a unique RIPPLE_SESSION_SECRET of at least 32 characters before starting RIPPLE in production.");
    }
    return configured;
  }
  if (configured) return configured;
  return "ripple-local-development-secret-change-me";
}

const SESSION_SECRET = sessionSecret();

function cookieOptions() {
  const secure = process.env.COOKIE_SECURE !== "false";
  return {
    httpOnly: true,
    sameSite: secure ? "none" : "lax",
    secure,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  };
}

export function signSession(res, user) {
  const current = db.prepare("SELECT session_version FROM users WHERE id = ?").get(user.id);
  const token = jwt.sign({ sub: user.id, sv: current?.session_version || 0 }, SESSION_SECRET, { expiresIn: "7d" });
  res.cookie("ripple_token", token, cookieOptions());
}

export function clearSession(res) {
  const { maxAge: _maxAge, ...options } = cookieOptions();
  res.clearCookie("ripple_token", options);
}

export function requireAuth(req, res, next) {
  const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : null;
  const token = req.cookies.ripple_token || bearer;
  if (!token) return res.status(401).json({ error: "Please sign in to continue." });
  try {
    const payload = jwt.verify(token, SESSION_SECRET);
    const user = db.prepare("SELECT id, name, email, created_at, session_version FROM users WHERE id = ?").get(payload.sub);
    if (!user) return res.status(401).json({ error: "Your session is no longer valid." });
    if (payload.sv !== undefined && payload.sv !== user.session_version) {
      clearSession(res);
      return res.status(401).json({ error: "Your session ended after a password change. Please sign in again." });
    }
    delete user.session_version;
    req.user = user;
    next();
  } catch {
    clearSession(res);
    return res.status(401).json({ error: "Your session has expired. Please sign in again." });
  }
}
