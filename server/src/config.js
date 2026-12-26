// All settings come from environment variables (see .env.example).
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const envFile = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envFile) && process.env.NODE_ENV !== "test") process.loadEnvFile(envFile);

const env = process.env;
const list = (text) => text.split(",").map((x) => x.trim()).filter(Boolean);

if (!env.JWT_SECRET) console.warn("JWT_SECRET is not set: logins will stop working after a restart");

export const config = {
  port: Number(env.PORT || 8000),
  mongoUrl: env.MONGODB_URI || "mongodb://127.0.0.1:27017/krikbuzz",
  redisUrl: env.REDIS_URL || "",
  jwtSecret: env.JWT_SECRET || randomBytes(32).toString("hex"),
  adminEmail: (env.ADMIN_EMAIL || "").trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || "",
  simulatorOn: env.SIMULATOR_ON !== "0",
  ballInterval: Number(env.BALL_INTERVAL_MS || 2500), // the brief asks for 3 s or less
  overs: Number(env.OVERS || 20),
  groqKey: env.GROQ_API_KEY || "",
  groqModels: list(env.GROQ_MODELS || "openai/gpt-oss-20b,openai/gpt-oss-120b"),
  groqUrl: env.GROQ_URL || "https://api.groq.com/openai/v1/chat/completions",
  geminiKey: env.GEMINI_API_KEY || "",
  geminiModels: list(env.GEMINI_MODELS || "gemini-3.5-flash-lite"),
  geminiUrl: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  // Live AI commentary is capped so chat moderation and Ask keep some quota.
  liveCommentaryPerDay: Number(env.LIVE_COMMENTARY_PER_DAY || 60),
};
