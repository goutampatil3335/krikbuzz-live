import { useState } from "react";
import { API, post } from "../api.js";
import { bucketText } from "../text.js";
import Table from "./Table.jsx";

const BUCKETS = ["0-5", "6-10", "11+"];

export default function Predict({ score, leaderboard, picks, userId, onSaved, needLogin }) {
  const [note, setNote] = useState({ text: "" });
  const [busy, setBusy] = useState(false);
  const next = score?.nextOver;
  const pick = next && picks.find((p) => p.game === next.game && p.innings === next.innings && p.over === next.over);

  async function choose(bucket) {
    if (!userId) return needLogin();
    setBusy(true);
    try {
      const { prediction } = await post(`${API}/predictions`, { innings: next.innings, over: next.over, bucket });
      onSaved(prediction);
      setNote({ text: `Saved ${bucketText(bucket)} for over ${next.over}.` });
    } catch (e) { setNote({ text: e.message, bad: true }); }
    setBusy(false);
  }

  const where = next && next.innings !== score.innings ? (next.innings === 2 ? " of the chase" : " of the next match") : "";
  const points = (p) => ({ open: "Waiting", void: "Not bowled" })[p.status] || p.points;
  return (
    <>
      <fieldset disabled={!next || !!pick || busy}>
        <legend>{next ? `Runs in over ${next.over}${where}` : "No over to predict"}</legend>
        <p className="note">
          {!next ? "This is the last over. Predictions open again for the next match."
            : pick ? `You picked ${bucketText(pick.bucket)}. Points arrive when the over ends.`
              : "Pick before its first ball. 10 points for the right range, 3 for the one beside it."}
        </p>
        <div className="buckets">
          {BUCKETS.map((b) => (
            <button key={b} type="button" value={b} aria-pressed={pick?.bucket === b} className={pick?.bucket === b ? "picked" : ""} onClick={() => choose(b)}>{bucketText(b)}</button>
          ))}
        </div>
      </fieldset>
      <p className={`msg${note.bad ? " bad" : ""}`} role="status">{note.text}</p>

      <h3>Leaderboard</h3>
      {!leaderboard ? <p className="empty">Loading the leaderboard…</p>
        : !leaderboard.length ? <p className="empty">Nobody has scored yet. Predict the next over to go first.</p>
          : <Table heads={["Fan", "Right", "Played", "Points"]} rows={leaderboard.slice(0, 10).map((r) => ({
            key: r.userId, me: r.userId === userId, cells: [`${r.rank}. ${r.name}`, r.correct, r.predictions, r.points],
          }))} />}

      {picks.length > 0 && (
        <>
          <h3>Your predictions</h3>
          <Table heads={["Over", "Pick", "Runs", "Points"]} rows={picks.slice(0, 8).map((p) => ({
            key: p.id, cells: [`Innings ${p.innings}, over ${p.over}`, bucketText(p.bucket), p.overRuns ?? "–", points(p)],
          }))} />
        </>
      )}
    </>
  );
}
