// Lets VEX Scout open without internet. The page itself and small extra files come from the network when there is one, and from the saved copy when there is not.
// The big result files (top, teams, matches, events, awards) are looked after by the page, which keeps them as one matching set.
const SHELL = "vex-shell", CORE = /\/(top|teams|matches|events|awards)\.json$/, SKIP = /\/(live|video|weekly|recap|finals)\//;
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then((c) => Promise.all(["./", "icon-192.png?v=2", "icon-180.png?v=2", "manifest.webmanifest", "past/seasons.json", "past/teams.json", "past/records.json", "records.json", "towns.json", "qr.js", "lang.json"].map((u) => c.add(u).catch(() => {}))))); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
const wait = (ms) => new Promise((_, no) => setTimeout(no, ms));
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url), font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname), page = r.mode === "navigate";
  if (r.method !== "GET" || !font && u.origin !== location.origin || SKIP.test(u.pathname)) return;
  if (CORE.test(u.pathname) && !/\/past\/teams\.json$/.test(u.pathname)) return;
  if (r.headers.has("range")) return;
  const key = page ? new URL(/\/iq\//.test(u.pathname) ? "./iq/" : "./", self.registration.scope).href : r.url.split("?t=")[0];
  if (page && !/\/(index\.html)?$/.test(u.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(SHELL), old = await c.match(key);
    if (font && old) return old;
    const net = fetch(r).then((x) => { if (x.ok || x.type === "opaque") e.waitUntil(c.put(key, x.clone()).catch(() => {})); return x; });
    if (!old) return net;
    try { const x = await Promise.race([net, wait(page ? 5000 : 15000)]); return x.ok || x.type === "opaque" ? x : old; } catch { net.catch(() => {}); return old; }
  })());
});
