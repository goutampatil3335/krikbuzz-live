# Walkthrough notes

## How does a reconnecting fan get missed balls?
Files: `client/src/useMatch.js` (`connect`), `server/src/live.js` (`catchUp`).

1. The browser remembers the last `seq` it has and reconnects to `/ws?matchId=demo&since=<seq>`.
2. The server adds the fan to the hub **first**. New balls wait in that fan's `waiting` list.
3. It reads every ball after `since` from MongoDB and sends them in order.
4. Then it sends the waiting events, skipping any `seq` already sent. If a `seq` jumps, it reads the gap from MongoDB.

Why that order? If we read MongoDB first and joined second, a ball bowled in between would be lost.

## How do you stop the AI inventing stats?
File: `server/src/ai.js`.

- **Ask:** the model returns only a label such as `top_scorer`. `answerFromData` works out the answer from stored balls. Even if the model writes "999 runs", nobody sees it. If no label fits, the answer is a refusal.
- **Commentary:** lines have name slots and may not contain digits, milestones or a different result.
- **Summary:** every number must appear in the facts we sent, or the plain version is used.
- **Prompt injection:** the question can only choose a label from a fixed list.
- **Limit to admit:** the model can pick the wrong label, so it may answer a different question, but with real numbers.

## What breaks first at 100,000 fans?
1. **WebSocket fan-out on one server.** One ball becomes 100,000 sends from one Node process, which runs JavaScript on one thread. Fix: many servers behind a load balancer. The Redis pub/sub for this is already in `hub.js`.
2. **Reconnect storms.** If a server dies, its fans all ask for missed balls at once and hit MongoDB. The browser already waits a random time; next, keep the last few overs in Redis.
3. **Chat.** Every message goes to everyone. Fix: split chat into rooms and send messages in batches.
4. **Leaderboard.** The aggregation runs after each over. Fix: a Redis sorted set.
5. **AI does not break the feed**, because it is not awaited.

## MERN questions
- **Why MongoDB?** Each ball is one self-contained document that we store once and read back in order. That suits documents, and the index on `{matchId, seq}` makes replay fast.
- **Two predictions at the same moment?** The unique index accepts one; the other fails with error 11000, which we return as 409. A test sends 20 at once.
- **A prediction exactly as the over starts?** We save it, then check for the over's first ball. If the ball is there, we delete the prediction and return 409. If it isn't there yet, the prediction was saved in time.
- **How is the leaderboard made?** An aggregation: `$match` scored predictions, `$group` by user, `$sort`, `$limit`, then `$lookup` for names.
- **Why `useReducer` in `useMatch`?** Many event types change the same state, and one reducer keeps those rules in one place that is easy to test.
- **Why is the last seq in a `useRef`?** The socket callbacks need the newest value, and changing it shouldn't cause a render.
- **What does the effect's cleanup do?** It closes the socket and clears the timers. StrictMode mounts twice in development, so without it there would be two connections.
- **How do async errors reach the error handler?** Express 5 passes rejected promises to it automatically.
- **NoSQL injection?** Zod only accepts strings, so `{"email": {"$gt": ""}}` gets a 422.
- **How is a role enforced?** The token holds only the user id. The role is read from MongoDB on each request, and signup always creates a fan.

## Other likely questions
- **Server restarts mid-match?** It replays the current game's stored balls through `apply()` and carries on.
- **Two servers, two simulators?** A Redis lock allows one. If that server dies, the lock expires in 6 seconds and the other takes over.
- **A very slow phone?** Once 1 MB is waiting for it, it is disconnected and catches up with `since`.

## Try explaining these before the walkthrough
1. Draw the path of one ball from `runSimulator` to the screen.
2. Why does `hub.join` come before `catchUp`?
3. What would go wrong if `overs` counted wides?
4. What does a fan see when both AI providers are down?
