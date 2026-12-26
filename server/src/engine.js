// Cricket rules. No database and no network, so it is easy to test.
//
// MatchState only changes by calling apply() on balls in order. That is why a
// restarted server continues the match correctly: it replays the stored balls.

export const BUCKETS = ["0-5", "6-10", "11+"];

// Invented teams and players.
export const TEAMS = {
  "Jaipur Comets": ["Aarav Solanki", "Devraj Pillai", "Kabir Rathod", "Ishan Bhandari",
    "Rohan Tamhane", "Vihaan Shekhar", "Manav Trivedi", "Yuvan Kulshreshtha",
    "Tejas Barua", "Nikhil Gowda", "Arnav Dhillon"],
  "Kochi Mariners": ["Neel Varghese", "Siddharth Menon", "Rudra Chauhan", "Adil Qureshi",
    "Harsh Vaidya", "Pranav Iyengar", "Zayan Merchant", "Kunal Basumatary",
    "Omkar Jadeja", "Farhan Siddique", "Lakshya Negi"],
};
export const PLAYERS = Object.values(TEAMS).flat();

export const bucketFor = (runs) => (runs <= 5 ? "0-5" : runs <= 10 ? "6-10" : "11+");

/** 10 for the right bucket, 3 for a neighbouring one, else 0. */
export function predictionPoints(bucket, runs) {
  const gap = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketFor(runs)));
  return [10, 3, 0][gap];
}

export const oversText = (legal) => `${Math.floor(legal / 6)}.${legal % 6}`;
const round = (n, places) => Number(n.toFixed(places));
export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

function pick(options, random) { // options: [[value, weight], ...]
  let at = random() * options.reduce((sum, [, w]) => sum + w, 0);
  for (const [value, weight] of options) if ((at -= weight) < 0) return value;
  return options[0][0];
}

class Innings {
  constructor(number, batting, bowling) {
    Object.assign(this, { number, batting, bowling, runs: 0, wickets: 0, legal: 0, extras: 0, oversStarted: 0, lastOut: null });
    this.overRuns = new Map(); // over number -> runs
    this.batters = new Map();
    this.bowlers = new Map();
    [this.striker, this.nonStriker] = TEAMS[batting];
    this.batter(this.striker);
    this.batter(this.nonStriker);
  }
  batter(name) {
    if (!this.batters.has(name)) this.batters.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null });
    return this.batters.get(name);
  }
  bowler(name) {
    if (!this.bowlers.has(name)) this.bowlers.set(name, { name, legal: 0, runs: 0, wickets: 0 });
    return this.bowlers.get(name);
  }
  swapStrike() { [this.striker, this.nonStriker] = [this.nonStriker, this.striker]; }
  get runRate() { return this.legal ? round((this.runs * 6) / this.legal, 2) : 0; }
}

export class MatchState {
  constructor(overs = 20) {
    this.overs = overs;
    this.seq = 0;
    this.newGame(1);
  }

  newGame(game) {
    const [a, b] = Object.keys(TEAMS);
    this.game = game;
    this.teams = game % 2 ? [a, b] : [b, a]; // batting first alternates
    this.innings = [new Innings(1, ...this.teams)];
    this.balls = [];
  }

  // ---- where the match stands ----
  get cur() { return this.innings.at(-1); }
  get target() { return this.innings.length === 2 ? this.innings[0].runs + 1 : null; }
  get inningsDone() {
    const i = this.cur;
    return i.wickets >= 10 || i.legal >= this.overs * 6 || (this.target !== null && i.runs >= this.target);
  }
  get gameDone() { return this.innings.length === 2 && this.inningsDone; }
  get result() {
    if (!this.gameDone) return null;
    const [one, two] = this.innings;
    if (two.runs > one.runs) return `${two.batting} won by ${plural(10 - two.wickets, "wicket")}`;
    if (two.runs === one.runs) return "Match tied";
    return `${one.batting} won by ${plural(one.runs - two.runs, "run")}`;
  }

  // ---- predictions ----
  /** The over fans should be predicting now, or null in the very last over. */
  nextOver() {
    if (this.gameDone) return { game: this.game + 1, innings: 1, over: 1 };
    const i = this.cur;
    if (!this.inningsDone && i.oversStarted < this.overs) return { game: this.game, innings: i.number, over: i.oversStarted + 1 };
    return i.number === 1 ? { game: this.game, innings: 2, over: 1 } : null;
  }
  /** An over is open until its first ball, wides included. */
  predictionSlot(innings, over) {
    if (this.gameDone) return { game: this.game + 1, open: true };
    const i = this.cur;
    const open = innings === i.number ? !this.inningsDone && over > i.oversStarted : innings > i.number;
    return { game: this.game, open };
  }

  // ---- playing ----
  /** Invents the next delivery. Does not change the state; apply() does. */
  nextBall(random = Math.random) {
    let { game, cur: inn } = this;
    if (this.gameDone) {
      const fresh = new MatchState(this.overs);
      fresh.newGame(game + 1);
      ({ game, cur: inn } = fresh);
    } else if (this.inningsDone) inn = new Innings(2, this.teams[1], this.teams[0]);

    const overIndex = Math.floor(inn.legal / 6);
    const attack = TEAMS[inn.bowling].slice(6); // the last five players bowl, in rotation
    const ball = {
      game, innings: inn.number, over: overIndex + 1, label: `${overIndex}.${(inn.legal % 6) + 1}`,
      batting: inn.batting, bowling: inn.bowling, batter: inn.striker, bowler: attack[overIndex % 5],
      runsBat: 0, extras: 0, extraType: null, wicket: null, playerOut: null, runs: 0, legal: true,
    };
    const kind = pick([[0, 31], [1, 35], [2, 8], [3, 1], [4, 10], [6, 4.5],
      ["wide", 3.5], ["noball", 0.7], ["legbye", 1.3], ["wicket", 5]], random);
    if (typeof kind === "number") ball.runsBat = kind;
    else if (kind === "wicket") {
      ball.wicket = pick([["caught", 58], ["bowled", 22], ["lbw", 12], ["run out", 8]], random);
      ball.playerOut = inn.striker;
    } else {
      ball.extraType = kind;
      ball.extras = 1;
      ball.legal = kind === "legbye";
      if (kind === "noball") ball.runsBat = pick([[0, 1], [1, 2], [4, 1]], random);
    }
    ball.runs = ball.runsBat + ball.extras;
    return ball;
  }

  /** Updates the score with one delivery and says what just finished. */
  apply(ball) {
    if (ball.game !== this.game) this.newGame(ball.game);
    if (ball.innings === 2 && this.innings.length === 1) this.innings.push(new Innings(2, this.teams[1], this.teams[0]));
    const inn = this.cur;
    inn.oversStarted = Math.max(inn.oversStarted, ball.over);
    inn.runs += ball.runs;
    inn.extras += ball.extras;
    inn.overRuns.set(ball.over, (inn.overRuns.get(ball.over) || 0) + ball.runs);

    const bat = inn.batter(ball.batter);
    const bowl = inn.bowler(ball.bowler);
    bat.runs += ball.runsBat;
    if (ball.extraType !== "wide") bat.balls += 1;
    if (ball.runsBat === 4) bat.fours += 1;
    if (ball.runsBat === 6) bat.sixes += 1;
    if (ball.extraType !== "legbye") bowl.runs += ball.runs;

    if (ball.wicket) {
      inn.wickets += 1;
      bat.out = ball.wicket === "run out" ? "run out" : `${ball.wicket}, bowler ${ball.bowler}`;
      if (ball.wicket !== "run out") bowl.wickets += 1;
      inn.lastOut = ball.playerOut;
      if (inn.wickets < 10) {
        inn.striker = TEAMS[inn.batting][inn.wickets + 1];
        inn.batter(inn.striker);
      }
    }
    const ran = ball.runsBat + (ball.extraType === "legbye" ? ball.extras : 0);
    if (ran % 2) inn.swapStrike();

    let overEnd = false;
    if (ball.legal) {
      inn.legal += 1;
      bowl.legal += 1;
      if (inn.legal % 6 === 0) {
        overEnd = true;
        inn.swapStrike();
      }
    }
    this.balls.push(ball);
    const inningsEnd = this.inningsDone;
    return { overEnd: overEnd || inningsEnd, inningsEnd };
  }

  // ---- views ----
  /** The small scoreboard sent with every ball. */
  score() {
    const i = this.cur;
    const person = (name) => {
      const b = i.batters.get(name);
      return { name, runs: b.runs, balls: b.balls, out: b.out !== null };
    };
    const last = this.balls.at(-1);
    const b = last?.innings === i.number ? i.bowlers.get(last.bowler) : null;
    return {
      batting: i.batting, bowling: i.bowling, innings: i.number,
      runs: i.runs, wickets: i.wickets, overs: oversText(i.legal), maxOvers: this.overs, runRate: i.runRate,
      striker: person(i.striker), nonStriker: person(i.nonStriker),
      bowler: b && { name: b.name, figures: `${b.wickets}/${b.runs}`, overs: oversText(b.legal) },
      target: this.target, result: this.result, nextOver: this.nextOver(),
      need: this.target && !this.gameDone ? this.target - i.runs : null,
      ballsLeft: this.target && !this.gameDone ? this.overs * 6 - i.legal : null,
    };
  }

  scorecard() {
    return this.innings.map((i) => ({
      innings: i.number, battingTeam: i.batting, bowlingTeam: i.bowling,
      runs: i.runs, wickets: i.wickets, overs: oversText(i.legal), runRate: i.runRate, extras: i.extras,
      batting: [...i.batters.values()].map((b) => ({ ...b, strikeRate: b.balls ? round((b.runs * 100) / b.balls, 1) : 0 })),
      bowling: [...i.bowlers.values()].map((b) => ({
        name: b.name, overs: oversText(b.legal), runs: b.runs, wickets: b.wickets,
        economy: b.legal ? round((b.runs * 6) / b.legal, 2) : 0,
      })),
    }));
  }
}
