// Startseite: Teilen-Menü (Dateien → Scan-Eingang) und Push-Nachrichten (C79). Eigene App-Dateien mit ?v= sofort aus dem Speicher (sw-schnell.js, C196).
importScripts("scan-eingang/teilen-sw.js");
importScripts("/sw-schnell.js");
importScripts("/laden.js?v=1");   // C208: Video und Musik aus dem OneDrive in Teilstücken, nie zwischengespeichert
const CACHE = "start-v15";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("start-") && x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => { 
  if (RB_STROM.passt(e)) return RB_STROM.antworten(e);
  if (TEILEN.passt(e.request)) { e.respondWith(TEILEN.annehmen(e.request)); return; }
  const u = new URL(e.request.url);
  if (u.pathname.startsWith("/passwoerter/")) return;   // Passwörter: strenge Seite, immer direkt aus dem Netz
  if (u.pathname.startsWith("/tv/") && !u.searchParams.has("v")) return;   // TV-Seite hat einen eigenen Dienst (C211)
  if (e.request.method === "GET" && u.origin === self.location.origin) SCHNELL.antworten(e, CACHE);
});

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
