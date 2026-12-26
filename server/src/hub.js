// Sends every event of a match to every connected fan.
//
// One server: publish() sends straight to its own fans.
// Several servers: publish() goes through Redis, and every server (this one
// too) receives it and passes it to its own fans.
import { randomUUID } from "node:crypto";
import { createClient } from "redis";
import { config } from "./config.js";

const CHANNEL = "krikbuzz:events";
const LEADER_SECONDS = 6;
const serverId = randomUUID();
const rooms = new Map(); // matchId -> Set of clients, see live.js
const hits = new Map(); // rate limits when there is no Redis
let redis = null;
let subscriber = null;

export async function startHub() {
  if (!config.redisUrl) return;
  redis = createClient({ url: config.redisUrl });
  subscriber = redis.duplicate();
  for (const c of [redis, subscriber]) c.on("error", (e) => console.error("Redis:", e.message));
  await Promise.all([redis.connect(), subscriber.connect()]);
  await subscriber.subscribe(CHANNEL, (text) => {
    const { matchId, event } = JSON.parse(text);
    deliver(matchId, event);
  });
}

export async function stopHub() {
  if (!redis) return;
  try { // hand over at once instead of waiting for the lock to expire
    for await (const keys of redis.scanIterator({ MATCH: "krikbuzz:leader:*" })) {
      for (const key of [keys].flat()) if (await redis.get(key) === serverId) await redis.del(key);
    }
  } catch { /* the lock expires by itself */ }
  redis.destroy();
  subscriber.destroy();
  redis = subscriber = null;
}

export function join(matchId, client) {
  if (!rooms.has(matchId)) rooms.set(matchId, new Set());
  rooms.get(matchId).add(client);
}
export const leave = (matchId, client) => rooms.get(matchId)?.delete(client);
export const fans = (matchId) => rooms.get(matchId)?.size || 0;

export async function publish(matchId, event) {
  if (redis?.isReady) {
    try {
      await redis.publish(CHANNEL, JSON.stringify({ matchId, event }));
      return;
    } catch (e) { console.error("Redis publish failed, using local fans only:", e.message); }
  }
  deliver(matchId, event);
}

function deliver(matchId, event) {
  const text = JSON.stringify(event); // once, not once per fan
  const seq = event.type === "ball" ? event.seq : null;
  for (const client of rooms.get(matchId) || []) client.receive(seq, text);
}

/** Only one server may run the simulator. The lock expires if that server dies. */
export async function isLeader(matchId) {
  if (!redis) return true;
  const key = `krikbuzz:leader:${matchId}`;
  try {
    if (await redis.set(key, serverId, { NX: true, EX: LEADER_SECONDS })) return true;
    if (await redis.get(key) !== serverId) return false;
    await redis.expire(key, LEADER_SECONDS);
    return true;
  } catch { return true; } // the unique index on seq still protects the feed
}

/** Sliding-window rate limit. */
export async function allow(key, limit, seconds) {
  const now = Date.now();
  if (redis?.isReady) {
    try {
      const name = `krikbuzz:rate:${key}`;
      const [, , count] = await redis.multi()
        .zRemRangeByScore(name, 0, now - seconds * 1000)
        .zAdd(name, { score: now, value: randomUUID() })
        .zCard(name)
        .expire(name, seconds + 1)
        .exec();
      return count <= limit;
    } catch (e) { console.error("Redis rate limit failed, using memory:", e.message); }
  }
  if (hits.size > 5000) for (const [k, v] of hits) if (v.at(-1) < now - 600_000) hits.delete(k);
  const recent = (hits.get(key) || []).filter((t) => t > now - seconds * 1000);
  const ok = recent.length < limit;
  if (ok) recent.push(now);
  hits.set(key, recent);
  return ok;
}
