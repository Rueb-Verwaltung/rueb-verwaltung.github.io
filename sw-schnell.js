/* Schneller Start für alle Module (C196), von jedem sw.js per importScripts geladen.
   - Dateien mit ?v=, Schriften und Symbole: sofort aus dem Speicher; älter als eine Stunde wird im Hintergrund nachgesehen.
     Eine neue Fassung hat eine neue ?v=-Nummer und wird deshalb immer frisch geholt.
   - Seite selbst: frisch aus dem Netz, antwortet es nicht in 600 ms, der letzte Stand (das Netz aktualisiert ihn nebenher).
   - Alles andere: wie bisher zuerst Netz, offline aus dem Speicher.
   OneDrive-Inhalte und Anmeldung liegen auf anderen Servern und werden NIE zwischengespeichert. */
const SCHNELL = {
  FRIST: 600, FRISCH: 3600e3,
  async holen(e, name) {
    const res = await fetch(e.request, { cache: "no-cache" });
    if (res.ok && res.type === "basic") {
      const kopie = res.clone();
      e.waitUntil(caches.open(name).then(async (c) => {
        await c.put(e.request, kopie);
        const u = new URL(e.request.url);   // ältere Fassungen derselben Datei wegräumen
        if (u.searchParams.has("v")) for (const k of await c.keys(e.request, { ignoreSearch: true })) if (k.url !== e.request.url) await c.delete(k);
      }).catch(() => {}));
    }
    return res;
  },
  antworten(e, name) {
    const u = new URL(e.request.url), offline = () => caches.match(e.request, { ignoreSearch: true }).then((r) => r || Response.error());
    if (u.searchParams.has("v") || /\/(fonts|icons)\//.test(u.pathname)) {
      e.respondWith(caches.open(name).then((c) => c.match(e.request)).then((da) => {
        if (!da) return this.holen(e, name).catch(offline);
        if (Date.now() - Date.parse(da.headers.get("date") || 0) > this.FRISCH) e.waitUntil(this.holen(e, name).catch(() => {}));
        return da;
      }));
      return;
    }
    if (e.request.mode === "navigate" && !u.search) {
      e.respondWith(this.geradeGeholt(e.request).then((r) => r || this.seite(e, name, offline)));
      return;
    }
    e.respondWith((e.request.mode === "navigate" && !/[?&](code|error)=/.test(u.search) ? this.seite(e, name, offline) : this.holen(e, name)).catch(offline));
  },
  async seite(e, name, offline) {
    const netz = this.holen(e, name); netz.catch(() => {});
    const da = await caches.open(name).then((c) => c.match(e.request, { ignoreSearch: true }));
    if (!da) return netz.catch(offline);
    return Promise.race([netz.catch(() => da), new Promise((ok) => setTimeout(ok, this.FRIST, da))]);
  },
  // Beim Wischen holt wischen.js die Seite schon vor (C198): höchstens 15 s alt, egal in welchem Speicher, dann ohne Nachfrage
  async geradeGeholt(anfrage) {
    let neu = null, zeit = Date.now() - 15e3;
    for (const n of await caches.keys()) {
      const r = await (await caches.open(n)).match(anfrage.url.split("#")[0], { ignoreVary: true }), z = r && Date.parse(r.headers.get("date") || 0);
      if (z > zeit) { neu = r; zeit = z; }
    }
    return neu;
  },
};
