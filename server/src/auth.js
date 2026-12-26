// Sign up, log in, and the middleware that checks who is asking.
import bcrypt from "bcryptjs";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "./config.js";
import { HttpError } from "./errors.js";
import { allow } from "./hub.js";
import { User, isDuplicate } from "./models.js";
import { isUserId } from "./match.js";

const ROUNDS = 10;
// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", ROUNDS);

const email = z.string().trim().toLowerCase().max(254).regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "Enter a valid email address");
const signupBody = z.object({
  email,
  // bcrypt reads only the first 72 bytes, so longer passwords are refused.
  password: z.string().min(6, "Use at least 6 characters").refine((p) => Buffer.byteLength(p) <= 72, "That password is too long"),
  name: z.string().trim().min(1, "Enter your name").max(60),
});
const loginBody = z.object({ email, password: z.string().max(200) });

const userView = (u) => ({ id: String(u._id), email: u.email, name: u.name, role: u.role });
const session = (u) => ({
  token: jwt.sign({ sub: String(u._id) }, config.jwtSecret, { algorithm: "HS256", expiresIn: "24h" }),
  user: userView(u),
});

export async function requireUser(req, _res, next) {
  const [scheme, token] = (req.get("authorization") || "").split(" ");
  let id = null;
  if (scheme?.toLowerCase() === "bearer" && token) {
    try { id = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] }).sub; } catch { /* bad or expired */ }
  }
  // The role is read from the database every time, never from the token.
  req.user = isUserId(id) ? await User.findById(id).lean() : null;
  if (!req.user) throw new HttpError(401, "Log in first");
  next();
}
export function requireAdmin(req, _res, next) {
  if (req.user.role !== "admin") throw new HttpError(403, "Admins only");
  next();
}

export async function seedAdmin() {
  if (!config.adminEmail || !config.adminPassword) return;
  try {
    await User.updateOne({ email: config.adminEmail }, {
      $setOnInsert: { name: "Admin", role: "admin", passwordHash: await bcrypt.hash(config.adminPassword, ROUNDS) },
    }, { upsert: true });
  } catch (e) { if (!isDuplicate(e)) throw e; } // another server created it first
}

export const authRoutes = Router();

authRoutes.post("/signup", async (req, res) => {
  const { email: address, password, name } = signupBody.parse(req.body);
  try {
    // Role is never read from the request: everyone who signs up is a fan.
    const user = await User.create({ email: address, name, passwordHash: await bcrypt.hash(password, ROUNDS) });
    res.status(201).json(session(user));
  } catch (e) {
    if (isDuplicate(e)) throw new HttpError(409, "That email already has an account");
    throw e;
  }
});

authRoutes.post("/login", async (req, res) => {
  const { email: address, password } = loginBody.parse(req.body);
  if (!await allow(`login:${address}`, 10, 60)) throw new HttpError(429, "Too many tries. Wait a minute.");
  const user = await User.findOne({ email: address }).lean();
  const ok = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, "Wrong email or password");
  res.json(session(user));
});

authRoutes.get("/me", requireUser, (req, res) => res.json({ user: userView(req.user) }));
