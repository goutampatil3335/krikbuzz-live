# Architecture

Krikbuzz Live is one Node.js service. It serves the React app, the REST API and the WebSocket feed, and it runs the demo match simulator. MongoDB stores everything. Redis is optional and is only needed for more than one server.

```
 React app (browser)
   |  REST: /api/...            |  WebSocket: /ws?matchId=demo&since=<seq>
   v                            v
 Express (routes.js, auth.js)   live.js  <----- hub.js <----- [Redis pub/sub]
   |                            |  replay        ^
   v                            v                | publish
 match.js  ------------------------------------- +
   |   ^                 \
   |   | rules            \  not awaited
   |   engine.js           v
   v                      ai.js --> llm.js --> Groq, then Gemini
 MongoDB (models.js)
```

## The path of one ball

1. `runSimulator` in `match.js` calls `bowl()` every 2.5 seconds.
2. `engine.js` invents the delivery and updates the score. It knows only cricket rules, with no database or network.
3. The ball is saved in MongoDB with the next `seq`, along with the score after it.
4. `hub.js` publishes it, and `live.js` sends it to every connected fan.
5. If the over ended, predictions are scored and the new leaderboard is sent.
6. Commentary is made in the background and sent as a separate event, so a slow AI never delays a ball.

## Data model

| Collection | Holds | Important index |
|---|---|---|
| `users` | Email, name, bcrypt hash, role | Unique `email` |
| `balls` | One document per delivery, with the score after it | Unique `{matchId, seq}`; deleted after 3 days |
| `predictions` | Bucket, status, points | Unique `{matchId, user, game, innings, over}` |
| `chatmessages` | Name and text | `matchId` |
| `summaries` | Innings summary and 3 highlights | Unique `{matchId, game, innings}` |
| `phrasebanks` | AI-written commentary lines | One document per event type |

The demo match loops. `seq` never resets, and `game` goes up by one on each loop.

## Realtime and reconnecting

The browser remembers the last `seq` it received and sends it as `since` when it reconnects. The server then:

1. adds the fan to the hub, where new events wait in a list;
2. reads every ball after `since` from MongoDB and sends them in order;
3. sends the waiting events, skipping any ball already sent.

Joining before reading means no ball can fall between the two steps. If a `seq` ever jumps, the server reads the gap from MongoDB. A fan with more than 1 MB waiting is disconnected and catches up with `since`.

## Predictions

- **One per fan per over:** a unique index, so simultaneous requests cannot both succeed.
- **Locking:** the prediction is saved, then the server checks whether the over's first ball exists. If it does, the prediction is removed and the fan gets 409. Checking after saving closes the race without a transaction.
- **Scoring:** runs after the over ends and changes only predictions still marked `open`, so running it twice is safe.

## AI guardrails

The model never supplies a number.

| Feature | What the model does | What the code does |
|---|---|---|
| Ask the match | Picks a question type from a fixed list | Works out the answer from stored balls, or refuses |
| Commentary | Writes lines with `{batter}` and `{bowler}` slots, plus a few live lines for wickets and sixes | Fills the slots; rejects digits, milestones and wrong results |
| Innings summary | Writes from given facts | Rejects any number not in the facts |
| Chat moderation | Judges messages the word list let through | Blocks with 422; the word list still works without AI |

Free AI plans allow far fewer requests than there are balls in a day, which is why commentary uses a saved bank of lines. If one model is rate limited, the next is tried. If all fail, built-in lines are used.

## Security

- Passwords are hashed with bcrypt. Tokens hold only the user id.
- The role is read from MongoDB on every request. Signup always creates a fan.
- Zod checks every request body, which also stops MongoDB operators being sent as input.
- Logins, chat and Ask are rate limited. Secrets live only in environment variables.

## Scaling

With `REDIS_URL` set, events go through Redis pub/sub so every server reaches its own fans, and a Redis lock lets only one server run the simulator. `docker-compose.yml` starts two servers this way.

What breaks first at 100,000 fans, in order:

1. Fan-out from a single Node process. Add servers behind a load balancer.
2. Many fans reconnecting at once and reading from MongoDB. Keep recent overs in Redis.
3. Chat, where every message goes to everyone. Split it into rooms.

## Limits and trade-offs

- The simulator runs inside the web server. In production it would be a separate service.
- Without Redis, two servers must not share a database, because both would bowl.
- Balls older than 3 days can't be replayed.

## Tests

`npm test` runs 30 tests against a real MongoDB: cricket rules, the API contract, reconnect replay, prediction races and the AI guardrails. `scripts/load-test.js` connects 50 clients to a running app and checks fan-out time and replay.
