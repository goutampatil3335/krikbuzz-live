// One small client for any OpenAI-style chat API, with fallback between models.
//
// If a model is rate limited or failing it is rested and the next one is tried.
// If none works, complete() returns null and the caller uses its non-AI path.
import { config } from "./config.js";

const models = [
  ...(config.groqKey ? config.groqModels.map((name) => ({ name, url: config.groqUrl, key: config.groqKey, restUntil: 0 })) : []),
  ...(config.geminiKey ? config.geminiModels.map((name) => ({ name, url: config.geminiUrl, key: config.geminiKey, restUntil: 0 })) : []),
];

// Tests replace this function to play a wrong, rude or missing model.
export const llm = {
  available: () => models.some((m) => m.restUntil <= Date.now()),
  complete,
};

async function complete(system, user, { maxTokens = 400, timeout = 5000 } = {}) {
  const deadline = Date.now() + timeout;
  for (const m of models) {
    const left = deadline - Date.now();
    if (m.restUntil > Date.now() || left < 300) continue;
    const body = {
      model: m.name, max_tokens: maxTokens, temperature: 0.7,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    };
    if (m.name.includes("gpt-oss")) body.reasoning_effort = "low";
    try {
      const res = await fetch(m.url, {
        method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(left),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${m.key}` },
      });
      if (!res.ok) {
        const wait = res.status === 429 ? Math.min(Math.max(Number(res.headers.get("retry-after")) || 60, 5), 3600) : 60;
        m.restUntil = Date.now() + wait * 1000;
        console.warn(`${m.name} answered ${res.status}, resting it for ${wait} s`);
        continue;
      }
      const text = (await res.json()).choices?.[0]?.message?.content?.trim();
      if (text) return text;
    } catch (e) {
      m.restUntil = Date.now() + 15000;
      console.warn(`${m.name} failed: ${e.name}`);
    }
  }
  return null;
}

export async function completeJson(system, user, options) {
  const text = await llm.complete(`${system}\nReply with one JSON object and nothing else.`, user, options);
  const found = text?.match(/\{[\s\S]*\}/);
  if (!found) return null;
  try { return JSON.parse(found[0]); } catch { return null; }
}
