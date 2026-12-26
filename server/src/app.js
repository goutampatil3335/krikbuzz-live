// The Express app: API routes, the built React app, and one error handler.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import { ZodError } from "zod";
import { authRoutes } from "./auth.js";
import { matchRoutes } from "./routes.js";

const dist = fileURLToPath(new URL("../../client/dist", import.meta.url));

export const app = express();
app.set("trust proxy", 1); // the host's load balancer is in front of us
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
  });
  next();
});
app.use(express.json({ limit: "10kb" }));

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api/auth", authRoutes);
app.use("/api/matches", matchRoutes);
app.use("/api", (_req, res) => res.status(404).json({ error: "No such route" }));

if (existsSync(dist)) {
  // Vite puts a hash in the names under /assets, so those can be cached for ever.
  app.use("/assets", express.static(`${dist}/assets`, { immutable: true, maxAge: "1y", fallthrough: false }));
  app.use(express.static(dist, { setHeaders: (res) => res.set("Cache-Control", "no-cache") }));
}

app.use((error, _req, res, _next) => {
  if (error instanceof ZodError) return res.status(422).json({ error: error.issues[0].message });
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? "The server had a problem. Try again." : error.message });
});
