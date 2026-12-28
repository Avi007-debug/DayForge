// Push notifications and an offline page. Personal data is never cached.
const CACHE = "dayforge-v1";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/offline.html", "/icons/icon-192.png"]))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => { if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html"))); });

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
