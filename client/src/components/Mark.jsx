import { ballWords } from "../text.js";

/** The small square for one ball: a dot, runs, extras or W. */
export default function Mark({ ball: b, spoken = false }) {
  const extra = { wide: "wd", noball: "nb", legbye: "lb" }[b.extraType];
  const text = b.wicket ? "W" : extra ? `${b.runs > 1 ? b.runs : ""}${extra}` : b.runs || "•";
  const kind = b.wicket ? "out" : { 4: "four", 6: "six" }[b.runsBat] || "";
  return (
    <>
      <span className={`mark ${kind}`} aria-hidden="true">{text}</span>
      {spoken && <span className="sr">{ballWords(b)}</span>}
    </>
  );
}
