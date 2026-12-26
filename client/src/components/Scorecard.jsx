import Table from "./Table.jsx";

export default function Scorecard({ innings }) {
  if (!innings) return <p className="empty">The scorecard appears when the match loads.</p>;
  return innings.toReversed().map((i) => (
    <div key={i.innings}>
      <h3>{i.battingTeam} {i.runs}/{i.wickets} ({i.overs})</h3>
      <Table heads={["Batter", "Runs", "Balls", "4s", "6s", "SR"]} rows={i.batting.map((b) => ({
        key: b.name, cells: [<>{b.name}<small>{b.out || "not out"}</small></>, b.runs, b.balls, b.fours, b.sixes, b.strikeRate.toFixed(1)],
      }))} />
      <p className="note">Extras: {i.extras}. Run rate: {i.runRate.toFixed(2)}.</p>
      <Table heads={["Bowler", "Overs", "Runs", "Wickets", "Econ"]} rows={i.bowling.map((b) => ({
        key: b.name, cells: [b.name, b.overs, b.runs, b.wickets, b.economy.toFixed(2)],
      }))} />
    </div>
  ));
}
