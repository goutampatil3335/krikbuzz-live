// 50 fans on one match: does every ball reach every fan within 1 second?
//   npm run load -- https://your-app.onrender.com
const base = (process.argv[2] || "http://localhost:8000").replace(/\/$/, "");
const seconds = Number(process.argv[3] || 30);
const CLIENTS = 50;
const wsUrl = `${base.replace(/^http/, "ws")}/ws?matchId=demo`;

function open(url, onBall) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error("Could not connect"));
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === "ball") onBall(m.seq); };
  });
}

await fetch(`${base}/api/health`); // wakes a sleeping free host
const fans = Array.from({ length: CLIENTS }, () => new Map());
const sockets = await Promise.all(fans.map((got) => open(wsUrl, (seq) => got.set(seq, performance.now()))));
await new Promise((r) => { setTimeout(r, seconds * 1000); });
sockets.forEach((ws) => ws.close());

// Only judge balls sent while everyone was connected.
const first = Math.max(...fans.map((g) => Math.min(...g.keys())));
const last = Math.min(...fans.map((g) => Math.max(...g.keys())));
let missing = 0, slowest = 0;
for (let seq = first; seq <= last; seq++) {
  const times = fans.filter((g) => g.has(seq)).map((g) => g.get(seq));
  missing += CLIENTS - times.length;
  slowest = Math.max(slowest, Math.max(...times) - Math.min(...times));
}
const fanOut = last >= first && missing === 0 && slowest < 1000;
console.log(`${CLIENTS} fans, ${last - first + 1} balls, ${missing} missing deliveries`);
console.log(`Slowest gap between first and last fan: ${slowest.toFixed(0)} ms`);
console.log(`Fan-out: ${fanOut ? "PASS" : "FAIL"}`);

const { lastSeq } = await (await fetch(`${base}/api/matches/demo`)).json();
const since = Math.max(0, lastSeq - 20), seqs = [];
const ok = await new Promise((resolve) => {
  const timer = setTimeout(() => resolve(false), 20000);
  open(`${wsUrl}&since=${since}`, (seq) => {
    seqs.push(seq);
    if (seqs.length === lastSeq - since + 2) { // the missed balls and then two live ones
      clearTimeout(timer);
      resolve(seqs.every((s, n) => s === since + 1 + n));
    }
  }).catch(() => resolve(false));
});
console.log(`Reconnect after missing ${lastSeq - since} balls: ${ok ? "PASS" : "FAIL"} (${seqs[0]} to ${seqs.at(-1)})`);
process.exit(fanOut && ok ? 0 : 1);
