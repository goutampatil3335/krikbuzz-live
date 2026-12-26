// Joins the rules (engine), the database and the hub for one match.
import mongoose from "mongoose";
import * as ai from "./ai.js";
import { config } from "./config.js";
import { MatchState, predictionPoints } from "./engine.js";
import { HttpError } from "./errors.js";
import * as hub from "./hub.js";
import { Ball, Prediction, Summary, isDuplicate } from "./models.js";

/** The same shape is used live, on replay and in GET /balls. */
const ballEvent = (b) => ({
  type: "ball", matchId: b.matchId, seq: b.seq, ...b.data,
  commentary: b.commentary, commentarySource: b.commentarySource, at: b.at,
});

export async function ballsAfter(matchId, seq, limit = 0) {
  return (await Ball.find({ matchId, seq: { $gt: seq } }).sort({ seq: 1 }).limit(limit).lean()).map(ballEvent);
}

const predictionView = (p) => ({
  id: String(p._id), game: p.game, innings: p.innings, over: p.over, bucket: p.bucket,
  status: p.status, points: p.points, overRuns: p.overRuns,
});

export class Match {
  constructor(id, title) {
    Object.assign(this, { id, title, state: null, queue: Promise.resolve(), stopped: false });
  }

  /** Runs jobs one after another, so two balls can never be bowled at once here. */
  exclusive(job) {
    const run = this.queue.then(job);
    this.queue = run.catch(() => {});
    return run;
  }

  /** Brings the state up to date from stored balls: at boot, or when another server bowled. */
  async sync() {
    if (!this.state) {
      const state = new MatchState(config.overs);
      const latest = await Ball.findOne({ matchId: this.id }).sort({ seq: -1 }).lean();
      if (latest) {
        const first = await Ball.findOne({ matchId: this.id, game: latest.game }).sort({ seq: 1 }).lean();
        state.seq = first.seq - 1;
      }
      this.state = state;
    }
    const missing = await Ball.find({ matchId: this.id, seq: { $gt: this.state.seq } }).sort({ seq: 1 }).lean();
    for (const b of missing) {
      this.state.apply(b.data);
      this.state.seq = b.seq;
    }
    return this.state;
  }

  read(fn) { return this.exclusive(async () => fn(await this.sync())); }
  lastSeq() { return this.read((st) => st.seq); }
  view() {
    return this.read((st) => ({
      id: this.id, title: this.title, status: "live", game: st.game,
      lastSeq: st.seq, score: st.score(), scorecard: st.scorecard(),
    }));
  }

  // ---- bowling ----
  bowl() {
    return this.exclusive(async () => {
      for (let attempt = 1; ; attempt++) {
        const state = await this.sync();
        const data = state.nextBall();
        const done = state.apply(data);
        state.seq += 1;
        data.score = state.score();
        try {
          const saved = await Ball.create({
            matchId: this.id, seq: state.seq, game: data.game, innings: data.innings, over: data.over, data,
          });
          const event = ballEvent(saved.toObject());
          await hub.publish(this.id, event);
          if (done.overEnd) {
            await this.settle(state);
            await hub.publish(this.id, { type: "leaderboard", leaderboard: await this.leaderboard() });
          }
          // AI work is not awaited, so a slow model never delays a ball.
          this.commentate(event).catch((e) => console.error("Commentary failed:", e.message));
          if (done.inningsEnd) {
            this.summarise(data, ai.inningsFacts(state)).catch((e) => console.error("Summary failed:", e.message));
          }
          return event;
        } catch (error) {
          this.state = null; // never trust a state whose ball may not be saved
          // Another server took this seq: load its ball and bowl the next one.
          if (!isDuplicate(error) || attempt === 3) throw error;
        }
      }
    });
  }

  /** Gives points for every finished over. Safe to run twice: only "open" ones change. */
  async settle(state) {
    const open = await Prediction.find({ matchId: this.id, status: "open", game: { $lte: state.game } }).lean();
    const updates = [];
    for (const p of open) {
      const inn = p.game === state.game ? state.innings[p.innings - 1] : null;
      if (p.game === state.game && !inn) continue; // that innings hasn't begun
      const isCurrent = inn === state.cur;
      const bowled = inn?.overRuns.has(p.over);
      const finished = !isCurrent || state.inningsDone || inn.legal >= p.over * 6;
      if (!finished) continue;
      const runs = inn?.overRuns.get(p.over);
      const $set = bowled ? { status: "scored", overRuns: runs, points: predictionPoints(p.bucket, runs) } : { status: "void" };
      updates.push({ updateOne: { filter: { _id: p._id, status: "open" }, update: { $set } } });
    }
    if (updates.length) await Prediction.bulkWrite(updates);
  }

  async commentate(ball) {
    const { text, source } = await ai.commentary(ball, hub.fans(this.id) > 0);
    await Ball.updateOne({ matchId: this.id, seq: ball.seq }, { commentary: text, commentarySource: source });
    await hub.publish(this.id, { type: "commentary", ballSeq: ball.seq, text, source });
  }

  async summarise({ game, innings }, facts) {
    const summary = { game, innings, ...(await ai.inningsSummary(facts)) };
    await Summary.updateOne({ matchId: this.id, game, innings }, summary, { upsert: true });
    await hub.publish(this.id, { type: "summary", summary });
  }

  /** One ball every interval, for ever. */
  async runSimulator() {
    let next = Date.now();
    while (!this.stopped) {
      try {
        if (await hub.isLeader(this.id)) await this.bowl();
      } catch (e) { console.error("Ball failed, trying again:", e.message); }
      next = Math.max(next + config.ballInterval, Date.now());
      await new Promise((r) => { setTimeout(r, next - Date.now()); });
    }
  }

  // ---- predictions ----
  async predict(userId, { innings, over, bucket }) {
    const locked = () => new HttpError(409, "Predictions for this over are locked");
    const { game, open } = await this.read((st) => st.predictionSlot(innings, over));
    if (!open) throw locked();
    let saved;
    try {
      saved = await Prediction.create({ matchId: this.id, user: userId, game, innings, over, bucket });
    } catch (e) {
      if (isDuplicate(e)) throw new HttpError(409, "You have already predicted this over");
      throw e;
    }
    // The over may have started while we were saving. Look again AFTER saving:
    // if its first ball isn't stored yet, this prediction was certainly in time.
    if (await Ball.exists({ matchId: this.id, game, innings, over })) {
      await Prediction.deleteOne({ _id: saved._id });
      throw locked();
    }
    return predictionView(saved);
  }

  async myPredictions(userId) {
    return (await Prediction.find({ matchId: this.id, user: userId }).sort({ _id: -1 }).limit(20).lean()).map(predictionView);
  }

  async leaderboard() {
    const rows = await Prediction.aggregate([
      { $match: { matchId: this.id, status: "scored" } },
      { $group: {
        _id: "$user", points: { $sum: "$points" }, predictions: { $sum: 1 },
        correct: { $sum: { $cond: [{ $eq: ["$points", 10] }, 1, 0] } },
      } },
      { $sort: { points: -1, correct: -1, _id: 1 } },
      { $limit: 50 },
      { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "user" } },
    ]);
    return rows.map((r, n) => ({
      rank: n + 1, userId: String(r._id), name: r.user[0]?.name || "Fan",
      points: r.points, correct: r.correct, predictions: r.predictions,
    }));
  }

  summaries() {
    return Summary.find({ matchId: this.id }).sort({ game: -1, innings: -1 }).limit(2).select("-_id -matchId").lean();
  }
}

export const matches = new Map([["demo", new Match("demo", "Jaipur Comets vs Kochi Mariners")]]);
export const isUserId = (id) => mongoose.isValidObjectId(id);
