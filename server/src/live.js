// The /ws endpoint: replay missed balls, then live events.
import { WebSocketServer } from "ws";
import * as hub from "./hub.js";
import { ballsAfter, matches } from "./match.js";

const MAX_WAITING = 1000;             // events held while a replay runs
const MAX_BUFFER = 1024 * 1024;       // bytes a slow phone may fall behind

class Fan {
  constructor(ws, matchId) {
    Object.assign(this, { ws, matchId, last: 0, replaying: true, waiting: [] });
  }

  /** Called by the hub for every event. */
  receive(seq, text) {
    if (this.replaying) {
      this.waiting.push([seq, text]);
      if (this.waiting.length > MAX_WAITING) this.drop();
      return;
    }
    if (seq !== null) {
      if (seq <= this.last) return;         // already sent
      if (seq > this.last + 1) {            // a gap: the database has the missing balls
        this.catchUp().catch(() => this.ws.terminate());
        return;
      }
      this.last = seq;
    }
    this.send(text);
  }

  send(text) {
    if (this.ws.readyState !== 1) return;
    // A fan this slow is disconnected. They reconnect with their last seq and
    // catch up, and nobody else is slowed down.
    if (this.ws.bufferedAmount > MAX_BUFFER) return this.drop();
    this.ws.send(text);
  }
  drop() { this.ws.close(1013, "Too slow, reconnect with your last seq"); }

  /** Sends every stored ball after this.last, in order, then what arrived meanwhile. */
  async catchUp() {
    this.replaying = true;
    for (;;) {
      const batch = await ballsAfter(this.matchId, this.last, 500);
      if (!batch.length) break;
      for (const ball of batch) {
        // Wait for each send, so a long replay cannot fill the memory.
        await new Promise((resolve, reject) => this.ws.send(JSON.stringify(ball), (e) => (e ? reject(e) : resolve())));
        this.last = ball.seq;
      }
    }
    // No await below, so no event can arrive between these steps.
    this.replaying = false;
    const waiting = this.waiting;
    this.waiting = [];
    for (const [seq, text] of waiting) this.receive(seq, text);
  }
}

export function attachLive(server) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 });
  wss.on("connection", async (ws, req) => {
    ws.on("error", () => ws.terminate());
    const query = new URL(req.url, "http://localhost").searchParams;
    const matchId = query.get("matchId");
    const since = query.get("since");
    if (!matches.has(matchId)) return ws.close(4404, "No such match");
    if (since !== null && !/^\d{1,15}$/.test(since)) return ws.close(4400, "since must be a whole number");

    const fan = new Fan(ws, matchId);
    hub.join(matchId, fan); // join BEFORE reading history, so no ball falls in between
    ws.on("close", () => hub.leave(matchId, fan));
    ws.on("message", (data) => { if (data.toString() === "ping") fan.send('{"type":"pong"}'); });
    try {
      const newest = await matches.get(matchId).lastSeq();
      fan.last = since === null ? newest : Math.min(Number(since), newest);
      await fan.catchUp();
    } catch (e) {
      if (ws.readyState === 1) console.error("Replay failed:", e.message);
      ws.terminate();
    }
  });
  return wss;
}
