import { useEffect, useRef, useState } from "react";
import { API, post } from "../api.js";

const IDEAS = ["Who is the top scorer?", "Who has the most wickets?", "What was the biggest over?"];
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;

export default function Ask() {
  const [items, setItems] = useState([]);
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState("Ask about this match");
  const nextId = useRef(1);
  const voice = useRef(null);
  useEffect(() => () => voice.current?.abort(), []);

  async function ask(question) {
    const id = nextId.current++;
    setItems((old) => [{ id, question, answer: "Checking the scorebook…" }, ...old].slice(0, 20));
    let answer;
    try { ({ answer } = await post(`${API}/ask`, { question })); } catch (e) { answer = e.message; }
    setItems((old) => old.map((x) => (x.id === id ? { ...x, answer } : x)));
  }

  // The browser turns speech into text; after that it is a normal question.
  function toggleVoice() {
    if (listening) return voice.current.stop();
    const rec = new Speech();
    voice.current = rec;
    rec.lang = "en-IN";
    rec.onresult = (e) => ask(e.results[0][0].transcript);
    rec.onend = () => setListening(false);
    rec.onerror = (e) => setHint(e.error === "not-allowed" ? "Allow the microphone, or type here" : "Didn't catch that. Try again or type");
    rec.start();
    setListening(true);
  }

  function submit(e) {
    e.preventDefault();
    if (text.trim()) ask(text.trim());
    setText("");
  }

  return (
    <>
      <p className="note">Every number in an answer comes from the stored balls of this match.</p>
      <div className="ideas">{IDEAS.map((q) => <button key={q} type="button" onClick={() => ask(q)}>{q}</button>)}</div>
      <ol id="ask-list" aria-live="polite" aria-label="Questions and answers">
        {items.map((x) => <li key={x.id}><b>{x.question}</b><span>{x.answer}</span></li>)}
      </ol>
      <form className="line-form" onSubmit={submit}>
        <label className="sr" htmlFor="ask-text">Your question</label>
        <input id="ask-text" maxLength={300} autoComplete="off" placeholder={listening ? "Listening…" : hint} value={text} onChange={(e) => setText(e.target.value)} />
        {Speech && (
          <button type="button" className="mic" aria-label="Ask by voice" aria-pressed={listening} onClick={toggleVoice}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V22h2v-3.1A7 7 0 0 0 19 12h-2Z" /></svg>
          </button>
        )}
        <button type="submit">Ask</button>
      </form>
    </>
  );
}
