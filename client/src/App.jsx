import { useCallback, useEffect, useState } from "react";
import { API, post, request, setToken, store, whenExpired } from "./api.js";
import Ask from "./components/Ask.jsx";
import Chat from "./components/Chat.jsx";
import Feed from "./components/Feed.jsx";
import Login from "./components/Login.jsx";
import Predict from "./components/Predict.jsx";
import Scoreboard from "./components/Scoreboard.jsx";
import Scorecard from "./components/Scorecard.jsx";
import { useMatch } from "./useMatch.js";

const TABS = [["live", "Live"], ["card", "Scorecard"], ["predict", "Predict"], ["chat", "Chat"], ["ask", "Ask"]];
const wide = window.matchMedia("(min-width: 60rem)");

export default function App() {
  const { match, status, dispatch } = useMatch();
  const [session, setSessionState] = useState(() => store.get("session"));
  const [loginOpen, setLoginOpen] = useState(false);
  const [picks, setPicks] = useState([]);
  const [tab, setTab] = useState("live");
  const [isWide, setIsWide] = useState(wide.matches);
  const user = session?.user || null;

  const setSession = useCallback((value) => {
    setToken(value?.token || null);
    store.set("session", value);
    setSessionState(value);
  }, []);
  useEffect(() => whenExpired(() => setSession(null)), [setSession]);
  useEffect(() => {
    const change = () => setIsWide(wide.matches);
    wide.addEventListener("change", change);
    return () => wide.removeEventListener("change", change);
  }, []);

  // My predictions change when I log in and whenever an over is scored.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) { setPicks([]); return undefined; }
    let current = true;
    request(`${API}/predictions/me`).then((r) => current && setPicks(r.predictions)).catch(() => {});
    return () => { current = false; };
  }, [userId, match.leaderboard]);

  // On wide screens the ball feed is always visible, so its tab is not needed.
  const tabs = isWide ? TABS.slice(1) : TABS;
  const active = isWide && tab === "live" ? "predict" : tab;
  function onTabKey(e) {
    const at = tabs.findIndex(([id]) => id === active);
    const to = { ArrowRight: (at + 1) % tabs.length, ArrowLeft: (at - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setTab(tabs[to][0]);
    document.getElementById(`tab-${tabs[to][0]}`).focus();
  }
  const panel = (id) => ({ role: "tabpanel", id: `panel-${id}`, "aria-labelledby": `tab-${id}`, tabIndex: 0, hidden: active !== id });
  const needLogin = () => setLoginOpen(true);
  const last = match.balls.at(-1);

  return (
    <>
      <a className="skip" href="#main">Skip to the match</a>
      <header className="top">
        <h1>Krikbuzz Live</h1>
        <div id="account">
          {/* The server checks the role too; this only hides the button. */}
          {user?.role === "admin" && <button type="button" className="quiet" onClick={() => post(`${API}/simulate`, { balls: 6 }).catch((e) => window.alert(e.message))}>Bowl 6</button>}
          {user && <span>{user.name}</span>}
          <button type="button" className="quiet" onClick={user ? () => setSession(null) : needLogin}>{user ? "Log out" : "Log in"}</button>
        </div>
      </header>

      <Scoreboard score={match.score} balls={match.balls} status={status} />

      <main id="main" tabIndex={-1}>
        <div className="tabs" role="tablist" aria-label="Match sections" onKeyDown={onTabKey}>
          {tabs.map(([id, name]) => (
            <button key={id} type="button" role="tab" id={`tab-${id}`} aria-controls={`panel-${id}`}
              aria-selected={active === id} tabIndex={active === id ? 0 : -1} onClick={() => setTab(id)}>{name}</button>
          ))}
        </div>
        <section {...(isWide ? { id: "panel-live", "aria-label": "Ball by ball" } : panel("live"))}>
          <Feed balls={match.balls} summary={match.summaries[0]} offline={!status.live} />
        </section>
        <section {...panel("card")}><Scorecard innings={match.scorecard} /></section>
        <section {...panel("predict")}>
          <Predict score={match.score} leaderboard={match.leaderboard} picks={picks} userId={userId}
            onSaved={(p) => setPicks((old) => [p, ...old])} needLogin={needLogin} />
        </section>
        <section {...panel("chat")}>
          <Chat messages={match.messages} visible={active === "chat"} user={user} needLogin={needLogin}
            onSent={(message) => dispatch({ type: "chat", message })} />
        </section>
        <section {...panel("ask")}><Ask /></section>
      </main>

      <p className="sr" aria-live="polite">
        {last?.wicket ? `Wicket. ${last.playerOut} is out. ${match.score.batting} ${match.score.runs} for ${match.score.wickets}.` : ""}
      </p>
      {loginOpen && <Login onClose={() => setLoginOpen(false)} onSession={setSession} />}
    </>
  );
}
