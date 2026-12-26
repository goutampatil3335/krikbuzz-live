// Guardrails: what happens when the model is wrong, rude or down.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

process.env.NODE_ENV = "test";
const ai = await import("../src/ai.js");
const { llm } = await import("../src/llm.js");
const { MatchState } = await import("../src/engine.js");

const real = { ...llm };
afterEach(() => Object.assign(llm, real));
const modelSays = (reply) => Object.assign(llm, { complete: async () => reply, available: () => true });

const state = new MatchState();
for (let n = 0; n < 80; n++) state.apply(state.nextBall());
const six = { batter: "Neel Varghese", bowler: "Tejas Barua", wicket: null, extraType: null, runsBat: 6 };

test("invented commentary is replaced", async () => {
  for (const line of ["Neel Varghese reaches 87 with that six!", "Neel Varghese brings up his fifty with a six!", "Neel Varghese is bowled!", null]) {
    modelSays(line);
    const { text, source } = await ai.commentary(six, true);
    assert.notEqual(text, line);
    assert.notEqual(source, "ai-live");
  }
});
test("good commentary is kept", async () => {
  modelSays("Neel Varghese sends Tejas Barua sailing away for six!");
  assert.equal((await ai.commentary(six, true)).source, "ai-live");
});
test("built-in lines pass their own rules, bad bank lines do not", () => {
  for (const [kind, lines] of Object.entries(ai.BUILT_IN)) for (const l of lines) assert.ok(ai.usableLine(l, kind), l);
  assert.ok(!ai.usableLine("{batter} moves to {score} with that", "one"));
  assert.ok(!ai.usableLine("{batter} moves to 45 with a single", "one"));
});
test("ask ignores numbers from the model", async () => {
  modelSays('{"intent": "top_scorer", "answer": "Someone made 999"}');
  const answer = ai.answerFromData(await ai.routeQuestion("sabse zyada run kisne banaye?"), state);
  const best = Math.max(...state.innings.flatMap((i) => [...i.batters.values()].map((b) => b.runs)));
  assert.ok(!answer.includes("999") && answer.includes(String(best)));
});
test("every intent has an answer, before and during a match", () => {
  for (const intent of Object.keys(ai.INTENTS)) {
    for (const s of [state, new MatchState()]) {
      const answer = ai.answerFromData({ intent, player: "Neel", over: 2 }, s);
      assert.ok(answer && !/undefined|NaN|null/.test(answer), answer);
    }
  }
});
test("keyword fallback", () => {
  const expected = {
    "who is the top scorer?": "top_scorer", "what is the score": "score", "who has the most wickets": "top_wicket_taker",
    "how many runs in over 3": "over", "current run rate?": "run_rate", "how many sixes": "boundaries",
    "how is Neel doing": "player", "who will win?": "unsupported", "what is the target": "chase",
    "what happened in the last over": "over", "what was the biggest over?": "best_over", "capital of France": "unsupported",
  };
  for (const [q, intent] of Object.entries(expected)) assert.equal(ai.keywordRoute(q).intent, intent, q);
});
test("a summary with an invented number is rejected", async () => {
  const facts = ai.inningsFacts(state);
  modelSays('{"summary": "They made 9999.", "highlights": ["a", "b", "c"]}');
  assert.equal((await ai.inningsSummary(facts)).source, "built-in");
  modelSays(`{"summary": "They made ${facts.runs}.", "highlights": ["a", "b", "c"]}`);
  assert.equal((await ai.inningsSummary(facts)).source, "ai");
});
test("moderation", async () => {
  for (const bad of ["you are such an idiot", "f u c k off", "chutiya umpire"]) assert.ok(ai.wordListBlocks(bad), bad);
  for (const ok of ["what a killer shot", "he smashed it!", "that was a stupid run", "class innings"]) assert.ok(!ai.wordListBlocks(ok), ok);
  modelSays('{"abusive": true}');
  assert.equal(await ai.isAbusive("some cleverly hidden insult"), true);
});
