export const API = "/api/matches/demo";

// localStorage can be full or blocked, so every use is guarded.
export const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* carry on without it */ } },
};

let token = store.get("session")?.token || null;
let onExpired = () => {};
export const setToken = (value) => { token = value; };
export const whenExpired = (fn) => { onExpired = fn; };

export async function request(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(path, { method, headers, body: body && JSON.stringify(body) });
  } catch {
    throw new Error("No connection. Check your network and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  if (res.status === 401 && token && !path.includes("/login")) onExpired();
  throw new Error(data.error || "The server had a problem. Try again.");
}
export const post = (path, body) => request(path, { method: "POST", body });
