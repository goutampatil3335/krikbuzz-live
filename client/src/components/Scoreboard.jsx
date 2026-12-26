import Mark from "./Mark.jsx";

/** A digit on the board. The key changes with the digit, so a new one turns over. */
const Tile = ({ digit, wicket }) => <span key={digit} className={`tile turn${wicket ? " wkt" : ""}`}>{digit}</span>;

function Batter({ player, onStrike }) {
  if (player.out) return null;
  return (
    <p className={onStrike ? "on" : ""}>
      <span>{player.name}{onStrike && <span className="sr">, on strike</span>}</span>
      <span>{player.runs} ({player.balls})</span>
    </p>
  );
}

export default function Scoreboard({ score, balls, status }) {
  const last = balls.at(-1);
  const over = last ? balls.filter((b) => b.game === last.game && b.innings === last.innings && b.over === last.over) : [];
  return (
    <section className="board" aria-label="Scoreboard">
      <div className="board-in">
        <p className={`status ${status.live ? "live" : "off"}`} role="status">{status.text}</p>
        {!score ? <p className="board-wait">The scoreboard appears when the match loads.</p> : (
          <>
            <div className="score-row">
              <div><h2>{score.batting}</h2><p id="against">Batting against {score.bowling}</p></div>
              <div className="total" role="img" aria-label={`${score.runs} for ${score.wickets}`}>
                {/* Keyed by place from the right, so units stay units when 99 becomes 100. */}
                {[...String(score.runs)].map((d, i, all) => <span key={all.length - i}><Tile digit={d} /></span>)}
                <span className="dash" />
                {[...String(score.wickets)].map((d, i, all) => <span key={`w${all.length - i}`}><Tile digit={d} wicket /></span>)}
              </div>
            </div>
            <dl className="facts">
              <div><dt>Overs</dt><dd>{score.overs} of {score.maxOvers}</dd></div>
              <div><dt>Run rate</dt><dd>{score.runRate.toFixed(2)}</dd></div>
              <div><dt>{score.target ? "Target" : "Innings"}</dt><dd>{score.target || "First"}</dd></div>
            </dl>
            <div className="crease">
              <Batter player={score.striker} onStrike />
              <Batter player={score.nonStriker} />
              {score.bowler && <p className="bowl"><span>{score.bowler.name}</span><span>{score.bowler.figures} in {score.bowler.overs}</span></p>}
            </div>
            <div className="this-over">
              <span>{last ? `Over ${last.over}` : "This over"}</span>
              <ol id="over-balls">{over.map((b) => <li key={b.seq}><Mark ball={b} spoken /></li>)}</ol>
            </div>
            {(score.result || score.need > 0) && <p className="chase">{score.result || `Need ${score.need} from ${score.ballsLeft} balls`}</p>}
          </>
        )}
      </div>
    </section>
  );
}
