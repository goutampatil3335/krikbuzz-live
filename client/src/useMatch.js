// The live connection. Loads the match, opens the WebSocket, and after a lost
// connection asks for every ball after the last seq it has.
import { useEffect, useReducer, useRef, useState } from "react";
import { API, request, store } from "./api.js";

const KEEP = 60; // recent balls held in memory
const empty = { lastSeq: 0, score: null, balls: [], scorecard: null, summaries: [], leaderboard: null, messages: null };

export function reducer(state, action) {
  switch (action.type) {
    case "loaded": {
      const newest = action.balls.at(-1);
      return { ...state, balls: action.balls, scorecard: action.view.scorecard, summaries: action.view.summaries,
        score: newest?.score || action.view.score, lastSeq: newest?.seq || action.view.lastSeq };
    }
    case "ball":
      if (action.seq <= state.lastSeq) return state; // already have it
      return { ...state, lastSeq: action.seq, score: action.score, balls: [...state.balls, action].slice(-KEEP) };
    case "commentary":
      return { ...state, balls: state.balls.map((b) => (b.seq === action.ballSeq ? { ...b, commentary: action.text } : b)) };
    case "summary":
      return { ...state, summaries: [action.summary, ...state.summaries].slice(0, 2) };
    case "leaderboard":
      return { ...state, leaderboard: action.leaderboard };
    case "scorecard":
      return { ...state, scorecard: action.scorecard };
    case "messages":
      return { ...state, messages: action.messages };
    case "chat": {
      const old = state.messages || [];
      if (old.some((m) => m.id === action.message.id)) return state;
      return { ...state, messages: [...old, action.message].slice(-100) };
    }
    default:
      return state;
  }
}

export function useMatch() {
  // The saved copy shows at once, and is the only source when offline.
  const [match, dispatch] = useReducer(reducer, null, () => ({ ...empty, ...store.get("snapshot") }));
  const [status, setStatus] = useState({ live: false, text: "Connecting to the match…" });
  const seq = useRef(0); // what the next connection sends as "since"

  useEffect(() => {
    let socket, heartbeat, retryTimer, noteTimer, retries = 0, stopped = false, droppedAt = null;
    const wait = () => Math.min(15000, 500 * 2 ** retries++) + Math.random() * 500; // random: fans don't all return at once

    async function load() {
      try {
        const view = await request(API);
        const { balls } = await request(`${API}/balls?since=${Math.max(0, view.lastSeq - 36)}`);
        if (stopped) return;
        dispatch({ type: "loaded", view, balls });
        seq.current = balls.at(-1)?.seq || view.lastSeq;
        connect();
        request(`${API}/leaderboard`).then((r) => dispatch({ type: "leaderboard", ...r })).catch(() => {});
        request(`${API}/chat`).then((r) => dispatch({ type: "messages", ...r })).catch(() => {});
      } catch {
        if (stopped) return;
        setStatus({ live: false, text: store.get("snapshot") ? "Offline. Showing the last saved score." : "Can't reach the match. Retrying…" });
        retryTimer = setTimeout(load, wait());
      }
    }

    function connect() {
      const scheme = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${scheme}://${window.location.host}/ws?matchId=demo&since=${seq.current}`);
      socket = ws;
      let heard = Date.now();
      heartbeat = setInterval(() => {
        // Phones can lose network without the socket noticing.
        if (Date.now() - heard > 12000) ws.close();
        else if (ws.readyState === WebSocket.OPEN) ws.send("ping");
      }, 5000);
      ws.onopen = () => { retries = 0; setStatus({ live: true, text: "Live" }); };
      ws.onmessage = (e) => {
        heard = Date.now();
        const event = JSON.parse(e.data);
        if (event.type === "ball") {
          if (event.seq <= seq.current) return;
          seq.current = event.seq;
          if (droppedAt !== null) {
            const from = droppedAt;
            droppedAt = null;
            clearTimeout(noteTimer);
            noteTimer = setTimeout(() => {
              const n = seq.current - from;
              setStatus({ live: true, text: `Live. Caught up on ${n} ball${n === 1 ? "" : "s"}.` });
              noteTimer = setTimeout(() => setStatus((s) => (s.live ? { live: true, text: "Live" } : s)), 4000);
            }, 400);
          }
        }
        dispatch(event);
      };
      ws.onclose = () => {
        clearInterval(heartbeat);
        if (stopped) return;
        droppedAt ??= seq.current;
        clearTimeout(noteTimer);
        setStatus({ live: false, text: "Connection lost. Reconnecting…" });
        retryTimer = setTimeout(connect, wait());
      };
    }

    load();
    return () => {
      stopped = true;
      clearInterval(heartbeat);
      clearTimeout(retryTimer);
      clearTimeout(noteTimer);
      socket?.close();
    };
  }, []);

  // The full scorecard is refreshed at most once every 5 seconds.
  const waiting = useRef(null);
  useEffect(() => {
    if (!status.live || waiting.current) return;
    waiting.current = setTimeout(async () => {
      waiting.current = null;
      try { dispatch({ type: "scorecard", scorecard: (await request(API)).scorecard }); } catch { /* keep the old one */ }
    }, 5000);
  }, [match.lastSeq, status.live]);

  // Saved for offline use.
  useEffect(() => {
    const { score, scorecard, balls, summaries } = match;
    if (score) store.set("snapshot", { score, scorecard, balls: balls.slice(-36), summaries });
  }, [match]);

  return { match, status, dispatch };
}
