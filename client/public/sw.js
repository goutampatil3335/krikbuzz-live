// Lets the app open without network. Pages come from the network first, so a
// new deploy shows at once; saved copies are used only when offline.
// Scores are kept in localStorage by useMatch.js, never here.
const CACHE = "krikbuzz-v1";
const FIXED = ["/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/fonts/barlow-latin-400-normal.woff2",
  "/fonts/barlow-latin-600-normal.woff2", "/fonts/barlow-condensed-latin-700-normal.woff2"];

async function savePage(cache, response) {
  // Vite adds a hash to script and style names, so read them from the page.
  const html = await response.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  await cache.addAll(assets);
  await cache.put("/", response);
  for (const key of await cache.keys()) { // drop files from older builds
    const { pathname } = new URL(key.url);
    if (pathname.startsWith("/assets/") && !assets.includes(pathname)) await cache.delete(key);
  }
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FIXED);
    await savePage(cache, await fetch("/", { cache: "no-cache" }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const { pathname, origin } = new URL(e.request.url);
  if (e.request.method !== "GET" || origin !== self.location.origin) return;
  if (e.request.mode === "navigate" && pathname === "/") {
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then((c) => savePage(c, copy)).catch(() => {}));
      }
      return res;
    }).catch(() => caches.match("/")));
  } else if (pathname.startsWith("/assets/") || FIXED.includes(pathname)) {
    e.respondWith(caches.match(pathname).then((hit) => hit || fetch(e.request)));
  }
});
