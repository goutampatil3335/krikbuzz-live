// Cricket rules, checked without a server.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MatchState, bucketFor, predictionPoints } from "../src/engine.js";

const plain = { runsBat: 0, extras: 0, extraType: null, wicket: null, playerOut: null, runs: 0, legal: true };
const ball = (state, changes = {}) => ({ ...state.nextBall(), ...plain, ...changes });
const wide = { extraType: "wide", extras: 1, runs: 1, legal: false };

function seeded(seed) { // the same "random" match every time
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("wides and no-balls do not count as legal balls", () => {
  const s = new MatchState();
  s.apply(ball(s, wide));
  s.apply(ball(s, { extraType: "noball", extras: 1, runsBat: 4, runs: 5, legal: false }));
  assert.equal(s.score().overs, "0.0");
  assert.equal(s.cur.runs, 6);
  for (let n = 0; n < 6; n++) s.apply(ball(s));
  assert.equal(s.score().overs, "1.0");
  assert.equal(s.cur.runRate, 6);
});

test("strike changes on odd runs and at the end of an over", () => {
  const s = new MatchState();
  const { striker, nonStriker } = s.cur;
  s.apply(ball(s, { runsBat: 1, runs: 1 }));
  assert.equal(s.cur.striker, nonStriker);
  for (let n = 0; n < 5; n++) s.apply(ball(s));
  assert.equal(s.cur.striker, striker);
});

test("a run out is not credited to the bowler", () => {
  const s = new MatchState();
  const b = ball(s, { wicket: "run out", playerOut: s.cur.striker });
  s.apply(b);
  assert.equal(s.cur.wickets, 1);
  assert.equal(s.cur.bowlers.get(b.bowler).wickets, 0);
});

test("buckets and points", () => {
  assert.deepEqual([0, 5, 6, 10, 11, 30].map(bucketFor), ["0-5", "0-5", "6-10", "6-10", "11+", "11+"]);
  assert.deepEqual(["0-5", "6-10", "11+"].map((b) => predictionPoints(b, 8)), [3, 10, 3]);
  assert.deepEqual(["0-5", "6-10", "11+"].map((b) => predictionPoints(b, 2)), [10, 3, 0]);
});

test("an over locks on its first ball, even a wide", () => {
  const s = new MatchState();
  assert.deepEqual(s.predictionSlot(1, 1), { game: 1, open: true });
  s.apply(ball(s, wide));
  assert.deepEqual(s.predictionSlot(1, 1), { game: 1, open: false });
  assert.deepEqual(s.nextOver(), { game: 1, innings: 1, over: 2 });
});

test("90 full matches add up when recounted from the raw balls", () => {
  for (let seed = 0; seed < 30; seed++) {
    const s = new MatchState(), random = seeded(seed);
    for (let finished = 0; finished < 3;) {
      s.apply(s.nextBall(random));
      for (const i of s.innings) {
        const mine = s.balls.filter((b) => b.innings === i.number);
        const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
        assert.equal(i.runs, sum(mine, (b) => b.runs));
        assert.equal(i.wickets, mine.filter((b) => b.wicket).length);
        assert.equal(i.legal, mine.filter((b) => b.legal).length);
        assert.ok(i.wickets <= 10 && i.legal <= 120);
        assert.equal(i.runs, sum([...i.batters.values()], (b) => b.runs) + i.extras);
        assert.equal(i.runs, sum([...i.overRuns.values()], (r) => r));
      }
      if (s.gameDone) {
        finished++;
        assert.ok(s.result);
        assert.ok(s.innings.every((i) => [...i.bowlers.values()].every((b) => b.legal <= 24)));
      }
    }
  }
});
