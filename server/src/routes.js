// /api/matches routes.
import { Router } from "express";
import { z } from "zod";
import * as ai from "./ai.js";
import { requireAdmin, requireUser } from "./auth.js";
import { config } from "./config.js";
import { BUCKETS } from "./engine.js";
import { HttpError } from "./errors.js";
import { allow, publish } from "./hub.js";
import { ballsAfter, matches } from "./match.js";
import { ChatMessage } from "./models.js";

const text = z.string().trim().min(1, "This can't be empty").max(300, "Keep it under 300 characters");
const predictionBody = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(config.overs),
  bucket: z.enum(BUCKETS),
});
const chatBody = z.object({ text });
const askBody = z.object({ question: text });
const simulateBody = z.object({ balls: z.number().int().min(1).max(60).default(1) });
const sinceQuery = z.coerce.number().int().min(0).default(0);

const chatView = (m) => ({ id: String(m._id), userId: String(m.user), name: m.name, text: m.text, at: m.createdAt });

export const matchRoutes = Router();

matchRoutes.param("id", (req, _res, next, id) => {
  req.match = matches.get(id);
  next(req.match ? undefined : new HttpError(404, "No such match"));
});

matchRoutes.get("/", async (_req, res) => {
  const views = await Promise.all([...matches.values()].map((m) => m.view()));
  res.json({ matches: views.map(({ scorecard, ...rest }) => rest) });
});

matchRoutes.get("/:id", async (req, res) => {
  res.json({ ...(await req.match.view()), summaries: await req.match.summaries() });
});

matchRoutes.get("/:id/balls", async (req, res) => {
  res.json({ balls: await ballsAfter(req.match.id, sinceQuery.parse(req.query.since)) });
});

matchRoutes.post("/:id/predictions", requireUser, async (req, res) => {
  const body = predictionBody.parse(req.body);
  res.status(201).json({ prediction: await req.match.predict(req.user._id, body) });
});
matchRoutes.get("/:id/predictions/me", requireUser, async (req, res) => {
  res.json({ predictions: await req.match.myPredictions(req.user._id) });
});
matchRoutes.get("/:id/leaderboard", async (req, res) => {
  res.json({ leaderboard: await req.match.leaderboard() });
});

matchRoutes.get("/:id/chat", async (req, res) => {
  const rows = await ChatMessage.find({ matchId: req.match.id }).sort({ _id: -1 }).limit(50).lean();
  res.json({ messages: rows.reverse().map(chatView) });
});
matchRoutes.post("/:id/chat", requireUser, async (req, res) => {
  const body = chatBody.parse(req.body);
  if (!await allow(`chat:${req.match.id}:${req.user._id}`, 5, 10)) {
    res.set("Retry-After", "10");
    throw new HttpError(429, "Slow down: 5 messages every 10 seconds");
  }
  if (await ai.isAbusive(body.text)) throw new HttpError(422, "Message blocked: keep it friendly");
  const saved = await ChatMessage.create({ matchId: req.match.id, user: req.user._id, name: req.user.name, text: body.text });
  const message = chatView(saved);
  await publish(req.match.id, { type: "chat", message });
  res.status(201).json({ message });
});

matchRoutes.post("/:id/ask", async (req, res) => {
  const { question } = askBody.parse(req.body);
  if (!await allow(`ask:${req.ip}`, 20, 60)) throw new HttpError(429, "Too many questions. Wait a minute.");
  const route = await ai.routeQuestion(question);
  // The model has finished; now read the numbers from the newest score.
  res.json({ answer: await req.match.read((st) => ai.answerFromData(route, st)), intent: route.intent });
});

matchRoutes.post("/:id/simulate", requireUser, requireAdmin, async (req, res) => {
  const { balls } = simulateBody.parse(req.body ?? {});
  const bowled = [];
  for (let n = 0; n < balls; n++) bowled.push(await req.match.bowl());
  res.json({ balls: bowled });
});
