import { useEffect, useRef, useState } from "react";
import { API, post } from "../api.js";

export default function Chat({ messages, visible, user, needLogin, onSent }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef(null);
  const atEnd = useRef(true); // don't pull a fan down while they read older messages

  useEffect(() => {
    if (visible && atEnd.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, visible]);

  async function send(e) {
    e.preventDefault();
    if (!user) return needLogin();
    if (busy || !text.trim()) return;
    setBusy(true);
    try {
      onSent((await post(`${API}/chat`, { text })).message);
      setText("");
      setError("");
    } catch (x) { setError(x.message); }
    setBusy(false);
  }

  return (
    <>
      <ol id="chat-list" ref={list} aria-label="Fan chat"
        onScroll={({ currentTarget: l }) => { atEnd.current = l.scrollHeight - l.scrollTop - l.clientHeight < 60; }}>
        {/* React escapes text, so a message can never become HTML. */}
        {messages?.map((m) => <li key={m.id}><b>{m.name}</b>{m.text}</li>)}
        {!messages && <li className="empty">Loading the chat…</li>}
        {messages?.length === 0 && <li className="empty">No messages yet. Start the chat.</li>}
      </ol>
      <p className="msg bad" role="status">{error}</p>
      <form className="line-form" onSubmit={send}>
        <label className="sr" htmlFor="chat-text">Message</label>
        <input id="chat-text" maxLength={300} autoComplete="off" placeholder="Say something to the crowd" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={busy}>Send</button>
      </form>
    </>
  );
}
