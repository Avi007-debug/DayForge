// Push notifications, and opening the app without a connection. Pages are saved as empty shells: a person's data
// is never cached here. It is kept by src/lib/offline.ts, which clears it on sign-out.
const CACHE = "dayforge-v2", STATIC = "dayforge-static";
const PAGES = ["/", "/calendar", "/sprint", "/groups", "/reminders", "/review", "/settings"];
const DEV = location.search === "?dev"; // Files change under the same name while developing.

self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/offline.html", "/icons/icon-192.png"]))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== STATIC).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET") return;
  if (e.request.mode === "navigate") e.respondWith(page(e.request, url.pathname));
  else if (!DEV && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/"))) e.respondWith(file(url.pathname));
});

/** The live page. The saved one steps in if there is no connection, or it takes too long. */
async function page(request, path) {
  const known = !DEV && PAGES.includes(path);
  const saved = known ? await caches.match(path) : undefined;
  const live = fetch(request).then(async (r) => { if (known && r.ok && r.type === "basic" && !r.redirected) await (await caches.open(CACHE)).put(path, r.clone()); return r; });
  if (!saved) return live.catch(() => caches.match("/offline.html"));
  return Promise.race([live.catch(() => saved), new Promise((done) => setTimeout(done, 5000, saved))]);
}
/** Built files have their content in their name, so a saved one is never out of date. */
async function file(path) {
  const saved = await caches.match(path);
  if (saved) return saved;
  const r = await fetch(path);
  if (r.ok) await (await caches.open(STATIC)).put(path, r.clone());
  return r;
}
/** Saves every page and the files it needs, so that pages never visited open offline too. */
async function saveAll() {
  const pages = await caches.open(CACHE), files = await caches.open(STATIC);
  const seen = new Set();
  const add = async (path) => {
    if (seen.has(path)) return;
    seen.add(path);
    let r = await files.match(path);
    if (!r) {
      r = await fetch(path);
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      await files.put(path, r.clone());
    }
    // Scripts name the parts that load on demand, such as the calendar.
    if (path.endsWith(".js")) await Promise.all([...(await r.text()).matchAll(/["'](static\/chunks\/[^"'\s]+\.(?:js|css))["']/g)].map((m) => add(`/_next/${m[1]}`)));
    if (path.endsWith(".css")) await Promise.all([...(await r.text()).matchAll(/url\(["']?([^"')]+\.woff2)/g)].map((m) => add(new URL(m[1], location.origin + path).pathname)));
  };
  for (const path of PAGES) {
    const r = await fetch(path);
    if (!r.ok || r.redirected) return; // Signed out.
    const html = await r.clone().text();
    await Promise.all([...new Set(html.match(/\/_next\/static\/[\w./~%@()-]+\.(?:js|css|woff2)/g) ?? [])].map(add));
    await pages.put(path, r);
  }
  // Files of old versions. The newest are last.
  const old = (await files.keys()).filter((r) => !seen.has(new URL(r.url).pathname));
  await Promise.all(old.slice(0, Math.max(0, old.length - 200)).map((r) => files.delete(r)));
}
self.addEventListener("message", (e) => { if (e.data === "save" && !DEV) e.waitUntil(saveAll().then(() => e.source?.postMessage("saved"), () => {})); });

self.addEventListener("push", (e) => {
  const m = e.data?.json() ?? { title: "DayForge", body: "" };
  const actions = m.alarmId ? [{ action: "snooze", title: "Snooze" }, { action: "dismiss", title: "Dismiss" }] : m.taskId ? [{ action: "done", title: "Mark done" }] : [];
  e.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window" });
    // The open app is already ringing, so a repeat would only add noise.
    if (m.again && windows.some((c) => c.visibilityState === "visible")) return;
    await self.registration.showNotification(m.title, {
    body: m.body, icon: "/icons/icon-192.png", badge: "/icons/badge.png", tag: m.tag, renotify: !!m.tag, actions,
    requireInteraction: m.kind === "alarm", vibrate: m.kind === "alarm" ? [500, 200, 500, 200, 500, 200, 800] : [120], data: m,
    });
    windows.forEach((c) => c.postMessage("refresh"));
  })());
});
self.addEventListener("notificationclick", (e) => {
  const m = e.notification.data ?? {};
  e.notification.close();
  const post = (url, body) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (e.action === "done") return e.waitUntil(post(`/api/tasks/${m.taskId}/complete`, { done: true }));
  if (e.action) return e.waitUntil(post(`/api/alarms/${m.alarmId}/action`, { action: e.action }));
  const url = new URL(m.url ?? "/", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => cs[0] ? cs[0].focus().then((c) => c.navigate(url)).catch(() => self.clients.openWindow(url)) : self.clients.openWindow(url)));
});
