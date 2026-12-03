import "dotenv/config";

process.env.API_PORT ||= "5000";
process.env.NODE_ENV ||= "development";
if (process.env.NODE_ENV !== "production") process.env.SEED_DEMO ??= "true";
await import("./index.js");
