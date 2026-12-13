// Startseite: nur das Teilen-Menü (Dateien → Scan-Eingang). Keine Zwischenspeicherung.
importScripts("scan-eingang/teilen-sw.js");
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => { if (TEILEN.passt(e.request)) e.respondWith(TEILEN.annehmen(e.request)); });
