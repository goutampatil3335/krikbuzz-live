# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed with commentary, over predictions with a leaderboard, moderated fan chat, and "Ask the match".

**Stack:** MongoDB, Express, React, Node.js, with `ws` for WebSockets. Redis is optional, for more than one server.

Live link: https://krikbuzz-live-3s9g.onrender.com

## Run it

You need Node 22 or newer and a MongoDB: installed locally, or a free MongoDB Atlas cluster.

```bash
npm run setup
copy .env.example .env      # Mac/Linux: cp. Then fill it in
npm run dev
```

Open http://localhost:5173. React runs there and passes API calls to Express on port 8000. The demo match starts by itself.

To run it the way it is deployed: `npm run build`, then `npm start`, then open http://localhost:8000.

```bash
npm test                                   # 30 tests (downloads a test MongoDB the first time)
npm run load -- http://localhost:8000      # 50 fans, plus reconnect. The app must be running
```

To test against a MongoDB you already have, set `TEST_MONGODB_URI=mongodb://127.0.0.1:27017`.

## How it fits together

```
simulator ──► match.js ──► MongoDB          (ball stored with its seq)
                 │
                 ├──► hub.js ──► [Redis] ──► live.js (WebSocket) ──► every fan
                 └──► ai.js (not awaited) ──► commentary event
```

| File | Job |
|---|---|
| `server/src/engine.js` | Cricket rules only, no database or network |
| `server/src/match.js` | Stores balls, scores predictions, runs the simulator |
| `server/src/live.js` | The `/ws` endpoint: replay, then live |
| `server/src/hub.js` | Fan-out, Redis pub/sub, rate limits, simulator lock |
| `server/src/ai.js`, `llm.js` | Commentary, Ask, summaries, moderation; model fallback |
| `server/src/auth.js`, `routes.js`, `models.js` | Login and roles, API routes, Mongoose schemas |
| `client/src/useMatch.js` | React hook with the live connection and match state |
| `client/src/components/` | One component per part of the screen |

## Main decisions

- **Two balls can't share a `seq`.** A unique index on `{matchId, seq}` enforces it. If another server took the number, this one loads that ball and bowls the next.
- **One prediction per fan per over** is also a unique index, not just an `if`.
- **Late predictions are caught without a transaction.** We save the prediction, then check whether the over's first ball exists. If it does, the prediction is removed and the fan gets 409.
- **The AI never supplies a number.** For Ask, the model only picks the question type and code reads the answer from stored balls. For commentary it writes lines with `{batter}` and `{bowler}` slots that code fills. Innings summaries are rejected if they contain a number that isn't in the facts.
- **Commentary works within free AI quotas.** A ball every 2.5 seconds is about 34,000 a day; Groq's free plan allows 100 requests a day per model. So the AI writes a bank of lines, and live calls are kept for wickets and sixes. Each ball records its source: `ai-live`, `ai-bank` or `built-in` (used when no model is available).

## API notes beyond the required contract

- `over` is 1-based: the first over is 1. Wides and no-balls have their own `seq` but do not advance `overs`.
- The demo match loops. `seq` never resets; `game` goes up by one each loop. The leaderboard adds up across loops.
- Any over that hasn't started in the current match can be predicted. Overs that are never bowled become `void`.
- Balls older than 3 days are deleted.
- Errors look like `{ "error": "..." }`: 401 not logged in, 403 not an admin, 409 locked or repeated prediction, 422 blocked message or bad input, 429 rate limited.
- `POST /simulate` takes an optional `{"balls": 1-60}`.
- Extra routes: `GET /api/matches/:id`, `/chat`, `/predictions/me`, `GET /api/auth/me`.

## Deploy: MongoDB Atlas and Render

1. **Atlas:** create a free cluster in or near Singapore, and a database user. Under Network Access allow `0.0.0.0/0`, because Render's free servers have no fixed address. Copy the connection string and add a database name: `...mongodb.net/krikbuzz?...`
2. **Render:** push to GitHub, choose New, then Blueprint, and pick the repo. It reads `render.yaml`.
3. Enter `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and at least one of `GROQ_API_KEY` or `GEMINI_API_KEY`.
4. A free server sleeps after 15 minutes without traffic, which stops the demo match. Add a free uptime monitor that opens `/api/health` every 5 minutes.
5. Check it: `npm run load -- https://YOUR-APP.onrender.com`

Two servers with Redis: `docker compose up --build`, then open ports 8001 and 8002.

## Bonus features

- **Works offline:** open it once, or install it. Without network it shows the last scorecard, then catches up on reconnect.
- **Voice "Ask the match":** the microphone button, in browsers with speech recognition such as Chrome.

## Known limits

- The simulator runs inside the web server. With real traffic it would be its own service.
- Without an AI key, moderation relies on a word list.

## AI assistance

Built with help from Claude (Anthropic). Teams and players are invented.
