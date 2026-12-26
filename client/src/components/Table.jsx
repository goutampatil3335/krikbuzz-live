/** rows: [{ key, cells: [...], me }] */
export default function Table({ heads, rows }) {
  return (
    <div className="scroll">
      <table>
        <thead><tr>{heads.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} className={r.me ? "me" : ""}>{r.cells.map((c, i) => <td key={heads[i]}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
