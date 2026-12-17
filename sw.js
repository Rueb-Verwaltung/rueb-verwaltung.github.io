// Startseite: Teilen-Menü (Dateien → Scan-Eingang) und Push-Nachrichten (C79). Keine Zwischenspeicherung.
importScripts("scan-eingang/teilen-sw.js");
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => { if (TEILEN.passt(e.request)) e.respondWith(TEILEN.annehmen(e.request)); });

// Push: Nachricht vom Rüb-Push-Worker anzeigen (iPhone verlangt, dass jede Push-Nachricht sichtbar wird)
self.addEventListener("push", (e) => {
  let n = {};
  try { n = e.data ? e.data.json() : {}; } catch { n = { titel: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(n.titel || "Rüb-Verwaltung", {
    body: n.text || "", tag: n.tag || undefined, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { link: n.link || "/" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const ziel = new URL(e.notification.data?.link || "/", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((fenster) => {
    const f = fenster.find((w) => w.url.startsWith(ziel.split("#")[0]));
    if (f) return f.focus().then((w) => (w && ziel !== w.url ? w.navigate(ziel) : w)).catch(() => null);
    return self.clients.openWindow(ziel);
  }));
});
