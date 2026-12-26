import { useEffect, useRef, useState } from "react";
import { post } from "../api.js";

export default function Login({ onClose, onSession }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); }, []);

  async function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    try {
      onSession(await post(`/api/auth/${signup ? "signup" : "login"}`, body));
      dialog.current.close();
    } catch (x) {
      setError(x.message);
      setBusy(false);
    }
  }

  const title = signup ? "Create account" : "Log in";
  return (
    <dialog ref={dialog} aria-labelledby="login-title" onClose={onClose}>
      <form onSubmit={submit}>
        <h2 id="login-title">{title}</h2>
        {signup && <div><label htmlFor="name">Name</label><input id="name" name="name" maxLength={60} autoComplete="name" required /></div>}
        <div><label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="email" required /></div>
        <div>
          <label htmlFor="password">Password (6 characters or more)</label>
          <input id="password" name="password" type="password" minLength={6} maxLength={72} autoComplete={signup ? "new-password" : "current-password"} required />
        </div>
        <p className="msg bad" role="alert">{error}</p>
        <button type="submit" disabled={busy}>{title}</button>
        <button type="button" className="quiet" onClick={() => { setSignup(!signup); setError(""); }}>{signup ? "Have an account? Log in" : "New here? Create an account"}</button>
        <button type="button" className="quiet" onClick={() => dialog.current.close()}>Cancel</button>
      </form>
    </dialog>
  );
}
