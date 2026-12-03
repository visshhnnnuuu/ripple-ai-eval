import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { authRouter } from "./routes/auth.js";
import { chatRouter } from "./routes/chat.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { agentRouter } from "./routes/agent.js";
import { settingsRouter } from "./routes/settings.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.API_PORT || process.env.PORT || 5000);

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false, frameguard: false }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
if (process.env.CLIENT_URL) {
  app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
}
app.use("/api", (req, res, next) => {
  const safeMethods = ["GET", "HEAD", "OPTIONS"];
  if (process.env.NODE_ENV !== "production" || safeMethods.includes(req.method) || req.get("authorization")) return next();
  let expectedOrigin;
  try {
    expectedOrigin = new URL(process.env.APP_BASE_URL || process.env.CLIENT_URL).origin;
  } catch {
    return res.status(503).json({ error: "Set APP_BASE_URL to the production site origin before enabling browser actions." });
  }
  if (!req.get("origin") || req.get("origin") !== expectedOrigin) return res.status(403).json({ error: "This request did not originate from the configured RIPPLE website." });
  return next();
});
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 400, standardHeaders: "draft-8", legacyHeaders: false }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: "draft-8", legacyHeaders: false }));

app.get("/api/health", (_req, res) => res.json({ status: "ok", service: "RIPPLE", database: "SQLite" }));
app.use("/api/auth", authRouter);
app.use("/api/chat", chatRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/agent", agentRouter);
app.use("/api/settings", settingsRouter);
app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found." }));

const distPath = path.resolve(__dirname, "..", "dist");
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
} else {
  app.get("/", (_req, res) => res.json({ service: "RIPPLE API", frontend: "http://localhost:3000", health: "/api/health" }));
}

app.use((error, _req, res, _next) => {
  if (error.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: "Files must be 12 MB or smaller." });
  if (error.code?.startsWith("LIMIT_")) return res.status(400).json({ error: "Upload one supported file at a time." });
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status < 500) return res.status(status).json({ error: error.message || "The request could not be completed." });
  console.error("RIPPLE internal request error", error.code || error.name || "unknown");
  return res.status(500).json({ error: "Something went wrong. Please try again." });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`RIPPLE server ready on http://localhost:${port}`);
});
