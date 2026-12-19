// Rustpunt — service worker: enkel voor meldingen (geen caching, zodat je altijd de nieuwste versie hebt)
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: "Rustpunt", body: e.data ? e.data.text() : "" }; }
  const scope = self.registration.scope;
  e.waitUntil(self.registration.showNotification(d.title || "Rustpunt", {
    body: d.body || "",
    icon: scope + "icon-192.png",
    badge: scope + "badge-96.png",          // klein wit blaadje in de statusbalk
    tag: d.tag || "rustpunt",
    renotify: true,
    vibrate: [120, 80, 120],
    actions: (d.actions || []).slice(0, 2).map((a) => ({ action: a.action, title: a.title })),
    data: { url: d.url || scope, actions: d.actions || [] },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  const act = (data.actions || []).find((a) => a.action === e.action);
  if (act && act.url === null) return;          // bv. "Niet vandaag": gewoon sluiten
  const url = (act && act.url) || data.url || self.registration.scope;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope)) {
        await c.focus();
        try { await c.navigate(url); } catch (_) { /* oudere browsers */ }
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
