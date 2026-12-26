import { ballWords, plural } from "../text.js";
import Mark from "./Mark.jsx";

function groupByOver(balls) {
  const overs = [];
  for (const b of balls) {
    const key = `${b.game}-${b.innings}-${b.over}`;
    if (overs.at(-1)?.key !== key) overs.push({ key, balls: [] });
    overs.at(-1).balls.push(b);
  }
  return overs.reverse();
}

export default function Feed({ balls, summary, offline }) {
  if (!balls.length) return <p className="empty">{offline ? "No balls yet. They appear once you're connected." : "The first ball is on its way."}</p>;
  const overs = groupByOver(balls);
  return (
    <>
      {summary && (
        <article className="innings-sum">
          <h3>{summary.innings === 1 ? "First innings summary" : "Last match summary"}</h3>
          <p>{summary.summary}</p>
          <ul>{summary.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
        </article>
      )}
      {overs.map(({ key, balls: list }, n) => {
        // The oldest over may be cut short, so its total is left out.
        const cut = n === overs.length - 1 && !list[0].label.endsWith(".1");
        return (
          <div key={key}>
            <div className="over-head">
              <span>Over {list[0].over}, {list[0].batting}</span>
              {!cut && <span>{plural(list.reduce((sum, b) => sum + b.runs, 0), "run")}</span>}
            </div>
            <ol className="feed-list">
              {list.toReversed().map((b) => (
                <li key={b.seq}>
                  <span className="at">{b.label}</span>
                  <span className="cell"><Mark ball={b} /></span>
                  <div><strong>{b.bowler} to {b.batter}: {ballWords(b).toLowerCase()}</strong><span className="say">{b.commentary}</span></div>
                </li>
              ))}
            </ol>
          </div>
        );
      })}
    </>
  );
}
