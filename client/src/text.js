// Words shared by the scoreboard and the ball feed.
export const bucketText = (b) => b.replace("-", "–");
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function ballWords(b) {
  if (b.wicket) return `Wicket, ${b.wicket}`;
  const extra = { wide: "wide", noball: "no-ball", legbye: "leg bye" }[b.extraType];
  if (extra) return `${plural(b.runs, "run")}, ${extra}`;
  return b.runs ? plural(b.runs, "run") : "No run";
}
