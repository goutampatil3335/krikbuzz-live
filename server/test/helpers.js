// Starts the real server on a free port with a real MongoDB.
import { WebSocket } from "ws";

process.env.NODE_ENV = "test";
Object.assign(process.env, {
  SIMULATOR_ON: "0", REDIS_URL: "", GROQ_API_KEY: "", GEMINI_API_KEY: "", OVERS: "20",
  JWT_SECRET: "test-secret", ADMIN_EMAIL: "admin@example.com", ADMIN_PASSWORD: "admin-pass",
});

export const M = "/api/matches/demo";
let base, server, memory, admin, fans = 0;

export async function startServer() {
  const { config } = await import("../src/config.js");
  if (process.env.TEST_MONGODB_URI) config.mongoUrl = `${process.env.TEST_MONGODB_URI}/test_${process.pid}_${Date.now()}`;
  else {
    const { MongoMemoryServer } = await import("mongodb-memory-server"); // downloads MongoDB once
    memory = await MongoMemoryServer.create();
    config.mongoUrl = memory.getUri();
  }
  const { start } = await import("../src/index.js");
  server = await start(0);
  base = `localhost:${server.port}`;
  admin = (await call("POST", "/api/auth/login", { email: "admin@example.com", password: "admin-pass" })).body.token;
}
export async function stopServer() {
  const { default: mongoose } = await import("mongoose");
  await mongoose.connection.dropDatabase();
  await server.stop();
  await memory?.stop();
}

export async function call(method, path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`http://${base}${path}`, { method, headers, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
export const get = (path, token) => call("GET", path, undefined, token);
export const post = (path, body, token) => call("POST", path, body, token);

export async function newFan() {
  const r = await post("/api/auth/signup", { email: `fan${++fans}@example.com`, password: "secret1", name: "Asha" });
  return r.body.token;
}
export async function bowl(balls = 1) {
  const r = await post(`${M}/simulate`, { balls }, admin);
  if (r.status !== 200) throw new Error(JSON.stringify(r));
  return r.body.balls;
}

/** A fan on the WebSocket. until(test) waits for a message that passes the test. */
export async function connect(query) {
  const ws = new WebSocket(`ws://${base}/ws?${query}`);
  const messages = [];
  const waiters = new Set();
  ws.on("message", (d) => { messages.push(JSON.parse(d)); waiters.forEach((check) => check()); });
  await new Promise((resolve, reject) => { ws.once("open", resolve); ws.once("error", reject); });
  return {
    ws, messages, close: () => ws.close(),
    until: (test) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => { waiters.delete(check); reject(new Error("Timed out waiting for a message")); }, 5000);
      const check = () => { if (test(messages)) { clearTimeout(timer); waiters.delete(check); resolve(messages); } };
      waiters.add(check);
      check();
    }),
  };
}
