/* Musik-Bestand (C216): Liste aller Lieder mit ihren Tags, Lieblingslieder, Playlists, Vorschläge von Claude und das Speichern von Tags.
   Dateien im OneDrive unter „Rüb-Verwaltung App/Musik/“ (Aufbau: README, Abschnitt „Musik“):
     bestand.json       aus den Liedern gelesen, jederzeit neu erzeugbar       (Format „rueb-musik-bestand“ 1)
     sammlung.json      Lieblingslieder und Playlists, führend                 (Format „rueb-musik-sammlung“ 1)
     vorschlaege.json   Änderungen, die Claude vorschlägt; erst nach Bestätigung in der App geschrieben (Format „rueb-musik-vorschlaege“ 1)
     protokoll.json     was wann geändert wurde, mit den alten Werten          (Format „rueb-musik-protokoll“ 1)
   Dazu ein lesbarer Überblick für Claude: „KI-Gedächtnis/Musik/Bestand.md“.
   An einem Lied ändert sich nur der ID3-Kopf. Vor dem Hochladen wird geprüft, dass die Tondaten Byte für Byte gleich sind.
   Alles mit PRIVAT im Namen bleibt außen vor. Schreibrecht: eigenes Token nur im Arbeitsspeicher (wie chat.js). */
(function () {
  "use strict";
  const GRAPH = "https://graph.microsoft.com/v1.0/me/drive", ORT = "Rüb-Verwaltung App/Musik", GEDAECHTNIS = "KI-Gedächtnis/Musik";
  const QUELLEN = ["Musik", "To Do/Musik"], PFLICHT = ["titel", "interpret", "bild", "kommentar", "album", "albuminterpret"], ZUSATZ = ["jahr", "genre", "track", "komponist"];
  // Aus dem gepflegten Bestand abgeleitet (27.12.2026): PFLICHT ist dort fast immer da, ZUSATZ nur manchmal. Eigene Regel, wenn der Ordner oder eine Playlist des Liedes so heißt:
  const AUSNAHME = { "Cover & Remix": { frei: ["albuminterpret"] }, "Games & TV": { frei: ["albuminterpret"], zusatz: ["kommentar"] } };
  const NAMEN = { titel: "Titel", interpret: "Interpret", album: "Album", albuminterpret: "Album-Interpret", jahr: "Jahr", track: "Track", cd: "CD", genre: "Genre", komponist: "Komponist", kommentar: "Kommentar", liedtext: "Liedtext", bild: "Cover" };
  const privat = (n) => /privat/i.test(n || ""), istMp3 = (n) => /\.mp3$/i.test(n), istTon = (n) => /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(n);
  const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const jetztIso = () => new Date().toISOString();
  const wer = () => { try { return (typeof person === "function" ? person() : "") || ""; } catch { return ""; } };

  /* ---------- Graph ---------- */
  let TOKEN = null, holt = null;
  async function schreibToken() {
    if (TOKEN && Date.now() < TOKEN.ablauf) return TOKEN.access;
    return (holt ||= (async () => {
      const t = LS.get("token", null); if (!t?.refresh) throw Object.assign(new Error("Bitte zuerst auf der Startseite anmelden."), { anmelden: true });
      const res = await fetch(`${AUTH.basis()}/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: CFG.clientId, scope: "openid profile offline_access Files.ReadWrite", grant_type: "refresh_token", refresh_token: t.refresh }) });
      const j = await res.json().catch(() => ({})); if (!res.ok || !j.access_token) throw Object.assign(new Error("Keine Schreibfreigabe für OneDrive. Bitte neu anmelden."), { anmelden: true });
      TOKEN = { access: j.access_token, ablauf: Date.now() + (j.expires_in - 60) * 1000 }; return TOKEN.access;
    })().finally(() => { holt = null; }));
  }
  const pause = (ms) => new Promise((f) => setTimeout(f, ms));
  /* Bitte um Pause (429, 503): gilt für alle Anfragen dieses Moduls zugleich, sonst fragte jedes Lied einzeln weiter.
     Beim Speichern vieler Lieder wird bis zu 5 Minuten gewartet und danach weniger gleichzeitig gearbeitet, sonst höchstens 30 Sekunden. */
  const FRISTEN = { antwort: 60e3, stille: 45e3, hochladen: 120e3, langsamstes: 40 };   // langsamstes = Byte je Millisekunde beim Hochladen
  let pauseBis = 0, LAUF = null;   // LAUF: gesetzt, solange stapel() arbeitet
  const frei = async () => { for (let ms; (ms = pauseBis - Date.now()) > 0;) await pause(Math.min(ms, 1000)); };
  function bremsen(res, versuch) {
    const s = parseFloat(res.headers.get("retry-after")), ms = s >= 0 ? s * 1000 : 1000 * 2 ** versuch; res.body?.cancel().catch(() => {});
    if (ms > (LAUF ? 300e3 : 30e3)) throw Object.assign(new Error(`OneDrive nimmt gerade nichts an. Bitte in etwa ${Math.ceil(ms / 60e3)} Minuten noch einmal versuchen.`), { status: res.status, bremse: true });
    pauseBis = Math.max(pauseBis, Date.now() + ms); LAUF?.langsamer();
  }
  const zuViel = (res) => res.status === 429 || res.status === 503;
  const ohneNetz = () => Object.assign(new Error("Keine Verbindung"), { offline: true }), ohneAntwort = () => Object.assign(new Error("OneDrive antwortet nicht."), { frist: true });
  async function ruf(adresse, { method = "GET", body, kopf = {}, frist = FRISTEN.antwort, schreib = method !== "GET" } = {}) {
    for (let versuch = 0, erneuert = false; ;) {
      await frei();
      const tok = schreib ? await schreibToken() : await AUTH.token(); if (!tok) throw Object.assign(new Error("Bitte zuerst auf der Startseite anmelden."), { anmelden: true });
      const c = new AbortController(), uhr = setTimeout(() => c.abort(), frist);
      try {
        let res; try { res = await fetch(adresse, { method, body, cache: "no-store", signal: c.signal, headers: { Authorization: "Bearer " + tok, ...kopf } }); } catch { throw c.signal.aborted ? ohneAntwort() : ohneNetz(); }
        if (res.status === 404) return null;
        if (res.status === 401 && schreib && !erneuert) { erneuert = true; if (TOKEN?.access === tok) TOKEN = null; continue; }
        if (zuViel(res) && versuch < 4) { bremsen(res, versuch++); continue; }
        if (!res.ok) throw Object.assign(new Error(res.status === 412 ? "Die Datei wurde inzwischen woanders geändert." : res.status === 409 ? "Eine Datei mit diesem Namen gibt es dort schon." : `OneDrive-Fehler (${res.status})`), { status: res.status });
        if (res.status === 204) return true;
        try { return await res.json(); } catch (e) { throw c.signal.aborted ? ohneAntwort() : e instanceof SyntaxError ? e : ohneNetz(); }
      } finally { clearTimeout(uhr); }
    }
  }
  // Nur für Lesezugriffe: ein kurzes Funkloch soll einen langen Lauf nicht beenden
  const nochmal = async (f) => { try { return await f(); } catch (e) { if (!(e.offline || e.frist) || navigator.onLine === false) throw e; await pause(1500); return f(); } };
  // Ganze Datei laden. Abgebrochen wird erst, wenn eine Weile gar nichts mehr kommt; eine langsame Leitung darf dauern
  async function ganzeDatei(x, max) {
    const c = new AbortController(); let uhr; const lebt = () => { clearTimeout(uhr); uhr = setTimeout(() => c.abort(), FRISTEN.stille); };
    const netz = async (adresse, o) => { for (let v = 0; ; v++) { clearTimeout(uhr); await frei(); lebt(); const r = await fetch(adresse, o); if (!zuViel(r)) return r; if (v >= 4) throw new Error(`OneDrive-Fehler (${r.status})`); bremsen(r, v); } };
    try { return new Uint8Array(await (await RB_LADEN.lesen(await RB_LADEN.datei(x, { signal: c.signal, netz }), { max, fort: lebt })).arrayBuffer()); }
    catch (e) { throw c.signal.aborted ? ohneAntwort() : e instanceof TypeError ? ohneNetz() : e; } finally { clearTimeout(uhr); }
  }
  const weg = (pfad) => `${GRAPH}/root:/${(window.ORDNER ? ORDNER.pfad(pfad) : pfad).split("/").map(encodeURIComponent).join("/")}`;
  const item = (id) => `${GRAPH}/items/${encodeURIComponent(id)}`;
  async function ortKlar() {
    await window.ORDNER?.klaeren?.(await AUTH.token());
    if (window.ORDNER?.stand && !ORDNER.stand().neu) throw new Error("Der App-Ordner im OneDrive wurde nicht gefunden. Es wurde nichts gespeichert.");
  }
  async function ordnerSicher(pfad) {
    if (await ruf(`${weg(pfad)}?$select=id`)) return;
    const teile = pfad.split("/"), name = teile.pop(); if (!teile.length) throw new Error("Der App-Ordner im OneDrive wurde nicht gefunden.");
    await ordnerSicher(teile.join("/"));
    await ruf(`${weg(teile.join("/"))}:/children`, { method: "POST", kopf: { "Content-Type": "application/json" }, body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }) }).catch((e) => { if (e.status !== 409) throw e; });
  }

  /* ---------- Dateien des Moduls ---------- */
  const LEER = { bestand: () => ({ lieder: {} }), sammlung: () => ({ lieblinge: [], playlists: [] }), vorschlaege: () => ({ vorschlaege: [] }), protokoll: () => ({ eintraege: [] }) };
  const D = {};   // Art → { etag, daten }
  async function lies(art) {
    const m = await ruf(`${weg(`${ORT}/${art}.json`)}?$select=id,eTag,@microsoft.graph.downloadUrl`);
    if (!m) return (D[art] = { etag: null, daten: { format: "rueb-musik-" + art, version: 1, ...LEER[art]() } });
    const r = await RB_LADEN.datei(m); if (!r.ok) throw new Error(`Musik: ${art}.json nicht lesbar (${r.status})`);
    let daten; try { daten = JSON.parse((await r.text()).replace(/^\uFEFF/, "")); } catch { throw new Error(`Musik: ${art}.json ist beschädigt. Es wurde nichts überschrieben.`); }
    if (daten.format !== "rueb-musik-" + art) throw new Error(`Musik: ${art}.json hat ein unbekanntes Format. Es wurde nichts überschrieben.`);
    return (D[art] = { etag: m.eTag, daten });
  }
  let schlange = Promise.resolve();
  // aendern(daten) ändert den frisch geladenen Stand; bei gleichzeitiger Änderung wird neu geladen und noch einmal angewendet
  function speichern(art, aendern) {
    const lauf = async () => {
      await ortKlar();
      for (let n = 0; ; n++) {
        const s = await lies(art); if (s.daten.version > 1) throw new Error("Die Musikdaten sind von einer neueren App. Bitte die App neu laden.");
        if (s.etag && art === "sammlung") await tagessicherung(s.daten);
        const daten = structuredClone(s.daten); aendern(daten); daten.stand = jetztIso();
        try {
          if (!s.etag) await ordnerSicher(ORT);
          const m = await ruf(`${weg(`${ORT}/${art}.json`)}:/content${s.etag ? "" : "?@microsoft.graph.conflictBehavior=fail"}`, { method: "PUT", body: JSON.stringify(daten, null, 1), kopf: { "Content-Type": "application/json", ...(s.etag ? { "If-Match": s.etag } : {}) } });
          if (!m) throw new Error("Der Musik-Ordner wurde nicht gefunden."); D[art] = { etag: m.eTag, daten }; return daten;
        } catch (e) { if (![409, 412].includes(e.status) || n >= 3) throw e; }
      }
    };
    return (schlange = schlange.catch(() => {}).then(lauf));
  }
  let gesichert = "";
  async function tagessicherung(daten) {
    const tag = new Date().toLocaleDateString("sv"); if (gesichert === tag) return;
    await ordnerSicher(`${ORT}/Sicherung`);
    await ruf(`${weg(`${ORT}/Sicherung/sammlung-${tag}.json`)}:/content?@microsoft.graph.conflictBehavior=fail`, { method: "PUT", body: JSON.stringify(daten, null, 1), kopf: { "Content-Type": "application/json" } }).catch((e) => { if (e.status !== 409) throw e; });
    gesichert = tag;
  }
  let ersteLadung = null;
  // Bestand, Sammlung und Vorschläge einmal je Sitzung laden; frisch = true lädt neu
  function laden(frisch) {
    if (frisch) ersteLadung = null;
    return (ersteLadung ||= (async () => { await window.ORDNER?.klaeren?.(await AUTH.token()); await Promise.all(["bestand", "sammlung", "vorschlaege"].map(lies)); })().catch((e) => { ersteLadung = null; throw e; }));
  }

  /* ---------- Lieder finden und Tags lesen ---------- */
  async function kinder(id) {
    let url = `${item(id)}/children?$select=id,name,size,cTag,folder,file&$top=200`; const alle = [];
    while (url) { const d = await ruf(url); alle.push(...(d?.value || [])); url = d?.["@odata.nextLink"]; }
    return alle.filter((x) => !privat(x.name));
  }
  const sonder = (l) => { const o = String(l.ordner || ""), a = (o.startsWith("Musik/Fertig/") && AUSNAHME[o.slice(13)]) || Object.entries(AUSNAHME).find(([n]) => l.id && (D.sammlung?.daten.playlists || []).some((p) => !p.archiviert && p.name === n && p.lieder.includes(l.id)))?.[1] || {}; return { frei: a.frei || [], zusatz: a.zusatz || [] }; };
  const fehlt = (l) => { const a = sonder(l); return PFLICHT.filter((f) => !l[f] && !a.frei.includes(f) && !a.zusatz.includes(f)); };   // leer = grüner Haken
  const zusatzFehlt = (l) => [...sonder(l).zusatz, ...ZUSATZ].filter((f) => !l[f]);   // nur ein Hinweis
  async function einlesen(x) {
    const e = { name: x.name, ordner: x.ordner, groesse: x.size, ctag: x.cTag };
    if (!istMp3(x.name)) return { ...e, nurLesen: true, titel: x.name.replace(/\.[^.]+$/, "") };
    const t = await RB_ID3.sparsam(async (von, bis) => {
      const r = await RB_LADEN.datei(x, { bereich: `bytes=${von}-${bis}` }); if (!r.ok) throw new Error("OneDrive " + r.status);
      const d = new Uint8Array(await r.arrayBuffer()); return r.status === 206 ? d : d.subarray(von, bis + 1);
    });
    return { ...e, ...t.felder, bild: t.bild, text: t.text };
  }
  // Liedtext steht nur in der MP3-Datei (nicht im Bestand) und wird erst bei Bedarf geholt: nur der Kopf der Datei
  const texte = new Map();
  async function liedtext(x, signal) {
    if (texte.has(x.id)) return texte.get(x.id); if (!istMp3(x.name)) return "";
    const hol = async (bis) => { const r = await RB_LADEN.datei(x, { bereich: `bytes=0-${bis - 1}`, signal }); if (!r.ok) throw new Error("OneDrive " + r.status); return new Uint8Array(await r.arrayBuffer()).subarray(0, bis); };
    let d = await hol(65536); const n = RB_ID3.kopfLaenge(d); if (n > d.length) d = await hol(n);
    const t = RB_ID3.lesen(d)?.felder.liedtext || ""; texte.set(x.id, t); if (texte.size > 50) texte.delete(texte.keys().next().value); return t;
  }
  let sucht = null, bilder = {};   // Ordner → Bilddateien, für „Cover aus dem Ordner“
  // Ordner durchgehen, nur neue und geänderte Lieder lesen. fort(fertig, gesamt)
  function abgleichen(fort = () => {}) {
    if (LAUF) return Promise.resolve({ lieder: 0, gelesen: 0, pech: 0 });   // sonst schriebe der Abgleich einen halb alten Stand zurück
    return (sucht ||= (async () => {
      await laden(); const gefunden = []; bilder = {}; ordnerListe = [];
      const lauf = async (id, pfad) => {
        const l = await kinder(id); ordnerListe.push({ id, pfad }); bilder[pfad] = l.filter((x) => /\.(jpe?g|png)$/i.test(x.name) && !/^(AlbumArt|Folder)/i.test(x.name));
        for (const x of l) if (x.file && istTon(x.name)) gefunden.push({ ...x, ordner: pfad });
        await Promise.all(l.filter((x) => x.folder).map((o) => lauf(o.id, `${pfad}/${o.name}`)));
      };
      await Promise.all(QUELLEN.map(async (q) => { const m = await ruf(`${weg(q)}?$select=id`); if (m) await lauf(m.id, q); }));
      const alt = D.bestand.daten.lieder, neu = {}, offen = []; let fertig = 0, pech = 0;
      for (const x of gefunden) { const a = alt[x.id]; if (a && a.ctag === x.cTag && !a.fehler) neu[x.id] = { ...a, name: x.name, ordner: x.ordner, groesse: x.size }; else offen.push(x); }
      fort(0, offen.length);
      await Promise.all(Array.from({ length: 6 }, async () => { for (let x; (x = offen.shift());) { try { neu[x.id] = await einlesen(x); } catch (e) { if (e.anmelden || e.offline) throw e; pech++; neu[x.id] = { name: x.name, ordner: x.ordner, groesse: x.size, fehler: true }; } fort(++fertig, fertig + offen.length); } }));
      // Nur schreiben, wenn sich etwas geändert hat
      const kurz = (l) => JSON.stringify(Object.entries(l).sort(([a], [b]) => (a < b ? -1 : 1)));
      if (kurz(alt) !== kurz(neu)) { await speichern("bestand", (d) => { d.lieder = neu; }); await gedaechtnis(); }
      return { lieder: gefunden.length, gelesen: fertig, pech };
    })().finally(() => { sucht = null; }));
  }
  let ordnerListe = [];

  /* ---------- Ein Lied speichern ----------
     aenderung: { felder, bild (undefined = lassen, null = entfernen, { daten }), name, ordnerId, ordner } */
  const gleich = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  const ohneV1 = (t) => (t.length > 128 && t[t.length - 128] === 84 && t[t.length - 127] === 65 && t[t.length - 126] === 71 ? t.subarray(0, t.length - 128) : t);
  const dateiname = (s) => s.replace(/[\\/:*?"<>|]/g, (c) => ({ ":": " -", "/": "-", "\\": "-", "|": "-", '"': "'" }[c] || "")).replace(/\s+/g, " ").trim().replace(/\.+$/, "");
  /* Alte Cover für „Zurücknehmen“: Bei Hunderten Liedern wären sie im Arbeitsspeicher zu groß, deshalb liegen sie im Zwischenspeicher
     des Browsers (jedes Bild einmal) und werden erst beim Zurücknehmen gelesen. Reste früherer Sitzungen verschwinden nach zwei Tagen. */
  const ALTBILD = "musik-alt-"; let altName = "";
  try { caches.keys().then((k) => k.forEach((n) => { if (n.startsWith(ALTBILD) && Date.now() - n.slice(ALTBILD.length) > 2 * 864e5) caches.delete(n); })).catch(() => {}); } catch {}
  const altWeg = (n) => { if (n) try { caches.delete(n).catch(() => {}); } catch {} };
  async function altesBild(d, name) {
    let url = "", blob = null;
    try { url = "/" + ALTBILD + [...new Uint8Array(await crypto.subtle.digest("SHA-1", d))].map((b) => b.toString(16).padStart(2, "0")).join(""); const c = await caches.open(name); if (!await c.match(url)) await c.put(url, new Response(new Blob([d]))); } catch { blob = new Blob([d]); }
    return async () => { const r = blob || await caches.match(url, { cacheName: name }); if (!r) throw new Error("Das alte Cover liegt nicht mehr auf diesem Gerät. Es steht im OneDrive-Versionsverlauf."); return { daten: new Uint8Array(await r.arrayBuffer()) }; };
  }
  // alt = Stand aus dem laufenden Vorgang, platz(Byte) = wartet auf Arbeitsspeicher, altbild = Name des Zwischenspeichers ("" = nicht aufheben)
  async function sichern(id, a, { alt = D.bestand.daten.lieder[id] || {}, platz, halt, altbild = "" } = {}) {
    const m = await nochmal(() => ruf(`${item(id)}?$select=id,name,size,eTag,cTag,@microsoft.graph.downloadUrl`)); if (!m) throw new Error("Das Lied gibt es nicht mehr.");
    if (privat(m.name)) throw new Error("Private Dateien werden hier nicht geändert.");
    const neu = { ...alt, name: m.name }, vorher = {}; let altBild;
    const felder = Object.fromEntries(Object.entries(a.felder || {}).map(([f, w]) => [f, String(w ?? "").replace(/\r\n?/g, "\n").trim()]));
    if (Object.keys(felder).length || a.bild !== undefined) {
      if (!istMp3(m.name)) throw new Error("Tags lassen sich nur bei MP3 ändern.");
      const zurueck = await platz?.(m.size);
      try {
        if (halt?.an) throw Object.assign(new Error("angehalten"), { angehalten: true });
        let d = await nochmal(() => ganzeDatei(m, 240 * 1048576));
        if (d.length !== m.size) throw new Error("Das Lied wurde nicht vollständig geladen. Es wurde nichts geändert.");
        let war = RB_ID3.lesen(d);
        for (const f in felder) { vorher[f] = war?.felder[f] || ""; if (vorher[f] === felder[f]) { delete felder[f]; delete vorher[f]; } }
        if (Object.keys(felder).length || a.bild !== undefined) {
          const hatte = !!war?.bild; if (a.bild !== undefined && altbild) altBild = hatte ? await altesBild(war.bild.daten, altbild) : null;
          let n = RB_ID3.schreiben(d, { felder, bild: a.bild }), ist = RB_ID3.lesen(n);
          const tonGleich = gleich(ohneV1(d.subarray(RB_ID3.tonAb(d))), ohneV1(n.subarray(RB_ID3.tonAb(n))));
          if (!tonGleich || Object.entries(felder).some(([f, w]) => (ist?.felder[f] || "") !== w) || (a.bild && !ist?.bild)) throw new Error("Prüfung vor dem Speichern nicht bestanden. Es wurde nichts geändert.");
          const laenge = n.length, bild = !!ist?.bild, { liedtext: lt, ...rest } = ist?.felder || {}, body = new Blob([n]); d = n = war = ist = null;   // Arbeitsspeicher vor dem langen Hochladen freigeben
          const r = await ruf(`${item(id)}/content`, { method: "PUT", body, kopf: { "Content-Type": "audio/mpeg", "If-Match": m.eTag }, frist: FRISTEN.hochladen + laenge / FRISTEN.langsamstes });
          if (!r) throw new Error("Das Lied gibt es nicht mehr.");
          if (r.size !== laenge) throw new Error("OneDrive hat eine andere Größe gemeldet. Bitte das Lied prüfen; die alte Fassung steht im Versionsverlauf.");
          for (const f of [...RB_ID3.FELDER, "fehler"]) delete neu[f]; texte.delete(id); Object.assign(neu, rest, { bild, text: !!lt, ctag: r.cTag, groesse: r.size });
          if (a.bild !== undefined) { vorher.bild = hatte ? "Cover" : ""; window.RB_COVER?.vergessen?.(id); }
        }
      } finally { zurueck?.(); }
    }
    const patch = {}; let name = a.name ? dateiname(a.name.replace(/\.mp3$/i, "")) : ""; const endung = (/\.[a-z0-9]+$/i.exec(m.name) || [""])[0];
    if (name && name + endung !== m.name) { patch.name = name + endung; vorher.name = m.name; }
    if (a.ordnerId && a.ordner !== alt.ordner) { patch.parentReference = { id: a.ordnerId }; vorher.ordner = alt.ordner; }
    let nachher = { ...felder }, warnung = "";
    if (Object.keys(patch).length) try {
      const r = await ruf(item(id), { method: "PATCH", body: JSON.stringify({ ...patch, "@microsoft.graph.conflictBehavior": "fail" }), kopf: { "Content-Type": "application/json" } });
      if (!r) throw new Error("Das Lied gibt es nicht mehr.");
      neu.name = r.name; if (r.cTag) neu.ctag = r.cTag; if (patch.parentReference) neu.ordner = a.ordner; if (patch.name) nachher.name = r.name; if (patch.parentReference) nachher.ordner = a.ordner;
    } catch (e) { delete vorher.name; delete vorher.ordner; if (!Object.keys(vorher).length) throw e; warnung = `Tags gespeichert, aber nicht umbenannt oder verschoben: ${e.message}`; }
    D.bestand.daten.lieder[id] = neu; if (!Object.keys(vorher).length) return null;
    return { id, zeit: jetztIso(), wer: wer(), lied: m.name, vorher, nachher, neu, altBild, altOrdner: vorher.ordner ? ordnerListe.find((o) => o.pfad === vorher.ordner)?.id : undefined, warnung };
  }

  /* ---------- Viele Lieder speichern (C226) ----------
     Mehrere Lieder gleichzeitig, am Handy weniger; platz begrenzt die Summe der Dateien, die zugleich im Arbeitsspeicher liegen (ein größeres Lied läuft allein).
     bild darf eine Funktion sein, die das Cover holt: Gleiche Funktion = gleiches Cover, wird einmal geladen, im Voraus und höchstens „bilder“ Stück auf Vorrat.
     Ein Lied beginnt erst, wenn sein Cover da ist und kein früheres Lied derselben Datei oder desselben Zielnamens noch läuft. So hält ein hängendes Cover
     nur seine Lieder auf, und bei gleichem Zielnamen gewinnt wie früher das erste.
     Bestand, Protokoll und nachSchritt(nummern) folgen je 10 fertige Lieder, immer nacheinander, während die nächsten Lieder schon laufen.
       fort(fertig, gesamt, { gut, pech, aktiv, arbeit (0 bis 1), pauseBis })
       halt = { an } hält an: laufende Lieder werden fertig, der Rest bleibt, wie er ist. halt.wecken setzt der Stapel
       → { gut, schlecht, abbruch, rest (nicht begonnen, weil angehalten), fertig (Nummern), nichtFest (geschrieben, aber nicht vermerkt), grund } */
  const geraet = () => (matchMedia("(max-width: 899px), (pointer: coarse)").matches || navigator.deviceMemory < 4 ? { lieder: 2, platz: 40e6, bilder: 3 } : { lieder: 4, platz: 120e6, bilder: 6 });
  const SCHRITT = 10, STAU = 30;   // STAU: so viele fertige Lieder dürfen höchstens auf das Vermerken warten
  let letzte = [], nachtrag = [];   // nachtrag: geschrieben, aber wegen einer Störung noch nicht in Bestand und Protokoll; kommt mit dem nächsten Speichern
  const ohneText = (f) => ("liedtext" in f ? { ...f, liedtext: f.liedtext ? "Liedtext" : "" } : f);   // ins Protokoll nur, ob es einen gab; der alte Text steht im OneDrive-Versionsverlauf
  const laedtDatei = (a) => a.bild !== undefined || Object.keys(a.felder || {}).length > 0;
  // Nummern früherer Lieder, auf die ein Lied warten muss: dieselbe Datei, gleicher Zielname, oder das frühere macht den Namen erst frei
  function wartetAuf(liste) {
    const id_ = new Map(), quelle = new Map(), ziel = new Map(), l = D.bestand.daten.lieder;
    return liste.map(([id, a], i) => {
      const x = l[id] || { name: id, ordner: "" }, endung = (/\.[a-z0-9]+$/i.exec(x.name) || [""])[0], name = a.name ? dateiname(a.name.replace(/\.mp3$/i, "")) + endung : x.name, k = (o, n) => `${o}/${n}`.toLowerCase(), z = k(a.ordnerId ? a.ordner : x.ordner, name);
      const vor = [id_.get(id), quelle.get(z), ziel.get(z)].filter((j) => j !== undefined); id_.set(id, i); quelle.set(k(x.ordner, x.name), i); ziel.set(z, i); return vor;
    });
  }
  async function stapel(liste, fort = () => {}, { quelle = "", ausgangRueck = false, halt = {}, nachSchritt } = {}) {
    if (LAUF) throw new Error("Es wird gerade schon gespeichert. Bitte warten, bis das fertig ist.");
    let wecker = null, grenze = 1, glatt = 0; const wecken = () => { const w = wecker; wecker = null; w?.(); };
    LAUF = { langsamer: () => { grenze = Math.max(1, grenze >> 1); glatt = 0; } };
    try {
      await sucht?.catch(() => {}); await ortKlar(); await laden();
      const g = geraet(), gesamt = liste.length, vor = wartetAuf(liste), offen = liste.map((_, i) => i), erledigt = new Set(), stand = new Map(), gut = [], fertig = [], schlecht = [], liegen = [], name = altName, meinName = ausgangRueck ? "" : ALTBILD + Date.now();
      const last = liste.map(([id, a]) => 0.3 + (laedtDatei(a) ? (D.bestand.daten.lieder[id]?.groesse || 5e6) / 1e6 : 0)), ganz = last.reduce((x, y) => x + y, 0);
      let aktiv = 0, n = 0, getan = 0, stumm = 0, abbruch = false, grund = ""; grenze = g.lieder; halt.wecken = wecken;
      const melden = () => fort(n, gesamt, { gut: fertig.length, pech: new Set(schlecht.map((x) => x.nr)).size, aktiv, arbeit: ganz ? getan / ganz : 1, pauseBis });
      // Arbeitsspeicher der Reihe nach vergeben
      let belegt = 0; const wartend = [], verteilen = () => { while (wartend.length && (!belegt || belegt + wartend[0][0] <= g.platz)) { const [b, ok] = wartend.shift(); belegt += b; ok(() => { belegt -= b; verteilen(); }); } };
      const platz = (b) => new Promise((ok) => { wartend.push([b, ok]); verteilen(); });
      // Cover im Voraus
      const nochGebraucht = new Map(), vorrat = new Map(); let laedt = 0; for (const [, a] of liste) if (typeof a.bild === "function") nochGebraucht.set(a.bild, (nochGebraucht.get(a.bild) || 0) + 1);
      const holBild = (f) => { const v = { da: false }; vorrat.set(f, v); laedt++; v.warten = Promise.resolve().then(f).then((w) => { v.wert = w; }, (e) => { v.fehler = e; }).then(() => { v.da = true; laedt--; wecken(); }); return v; };
      const vorholen = () => { for (const i of offen) { if (vorrat.size >= g.bilder || laedt >= 3) return; const f = liste[i][1].bild; if (typeof f === "function" && !vorrat.has(f)) holBild(f); } };
      // Vermerken: Bestand, Protokoll, dann Playlists und Status. Klappt es nicht, geht es später an derselben Stelle weiter
      let schritt = { gut: nachtrag, nr: [], n: 0 }, paket = null, legtAb = null, pakete = 0;
      for (const p of nachtrag) stand.set(p.id, p.neu); nachtrag = [];
      const eintragen = async (p) => {
        p.stufe ||= 0;
        if (p.stufe < 1) { if (p.gut.length) { await speichern("bestand", (d) => { for (const x of p.gut) d.lieder[x.id] = stand.get(x.id); }); for (const [id, x] of stand) D.bestand.daten.lieder[id] = x; } p.stufe = 1; }
        if (p.stufe < 2) { if (p.gut.length) await speichern("protokoll", (d) => { const da = new Set(d.eintraege.slice(-200).map((x) => x.id + x.zeit)); d.eintraege.push(...p.gut.filter((x) => !da.has(x.id + x.zeit)).map(({ altBild, altOrdner, warnung, neu, ...x }) => ({ ...x, vorher: ohneText(x.vorher), nachher: ohneText(x.nachher) }))); d.eintraege = d.eintraege.slice(-5000); }); p.stufe = 2; }
        if (p.nr.length) await nachSchritt?.(p.nr);
      };
      const ablegen = (alles) => (legtAb ||= (async () => {
        while (paket || schritt.n >= SCHRITT || (alles && (schritt.n || schritt.gut.length))) {
          if (!paket) { paket = schritt; schritt = { gut: [], nr: [], n: 0 }; }
          for (let v = 0; ; v++) try { await eintragen(paket); break; } catch (e) { if (v || e.anmelden || e.bremse) throw e; await pause(2000); }
          paket = null; wecken(); if (++pakete % 10 === 0) await gedaechtnis();
        }
      })().catch((e) => { abbruch = true; grund = e.message; }).finally(() => { legtAb = null; wecken(); }));
      const eins = async (i) => {
        const [id, a] = liste[i]; let bild = a.bild;
        try {
          if (typeof bild === "function") { const v = vorrat.get(bild) || holBild(bild); await v.warten; const r = nochGebraucht.get(bild) - 1; nochGebraucht.set(bild, r); if (!r) vorrat.delete(bild); if (v.fehler) throw new Error("Cover: " + v.fehler.message); bild = v.wert; }
          const p = await sichern(id, { ...a, bild }, { alt: stand.get(id), platz, halt, altbild: meinName });
          if (p) { if (quelle) p.quelle = quelle; stand.set(id, p.neu); if (!ausgangRueck) { if (!gut.length) { letzte = []; altWeg(name); altName = meinName; } letzte.push(p); } gut.push(p); schritt.gut.push(p); if (p.warnung) schlecht.push({ nr: i, id, lied: p.lied, grund: p.warnung }); }
          if (!p?.warnung) { fertig.push(i); schritt.nr.push(i); } schritt.n++; stumm = 0;
          if (++glatt >= 10 && grenze < g.lieder) { grenze++; glatt = 0; }
        } catch (e) {
          if (e.angehalten) { liegen.push(i); return; }
          schlecht.push({ nr: i, id, lied: D.bestand.daten.lieder[id]?.name || id, grund: e.message });
          if (e.offline || e.anmelden || e.bremse || (e.frist && ++stumm >= 4)) { abbruch = true; grund ||= e.message; }   // einzelne Aussetzer halten die anderen nicht auf
        }
        n++; getan += last[i];
      };
      for (;;) {
        if (!abbruch && !halt.an) {
          vorholen(); const kann = (i) => { const f = liste[i][1].bild; return vor[i].every((j) => erledigt.has(j)) && (typeof f !== "function" || vorrat.get(f)?.da); };
          while (aktiv < grenze && offen.length && schritt.n < STAU) {
            let k = offen.findIndex(kann); if (k < 0) { if (aktiv || laedt) break; k = 0; }
            const [i] = offen.splice(k, 1); aktiv++; eins(i).finally(() => { aktiv--; erledigt.add(i); if (schritt.n >= SCHRITT) ablegen(); wecken(); });
          }
        }
        melden(); if (!aktiv && (abbruch || halt.an || !offen.length)) break;
        await new Promise((f) => { wecker = f; });
      }
      while (legtAb) await legtAb; await ablegen(true); if (gut.length) await gedaechtnis();
      nachtrag = [...(paket && !(paket.stufe >= 2) ? paket.gut : []), ...schritt.gut];
      offen.push(...liegen); offen.sort((x, y) => x - y);
      if (abbruch) schlecht.push(...offen.map((i) => ({ nr: i, id: liste[i][0], lied: D.bestand.daten.lieder[liste[i][0]]?.name || liste[i][0], grund: "nicht mehr versucht" })));
      if (ausgangRueck) { const weg = new Set(fertig.map((i) => liste[i][0])); letzte = letzte.filter((p) => !weg.has(p.id)); if (!letzte.length) { altWeg(altName); altName = ""; } }
      return { gut: gut.length, schlecht: schlecht.sort((x, y) => x.nr - y.nr), abbruch, rest: abbruch ? 0 : offen.length, fertig: fertig.sort((x, y) => x - y), nichtFest: (paket?.n || 0) + schritt.n, grund };
    } finally { LAUF = null; }
  }
  // Letzten Speichervorgang ganz zurücknehmen (solange die App offen ist; ältere Stände: OneDrive › Versionsverlauf). Neueste zuerst, jedes Lied einmal auf seinen Stand davor
  function zuruecknehmen(fort, { halt } = {}) {
    const je = new Map(); for (const p of [...letzte].reverse()) { const x = je.get(p.id) || { vorher: {} }; Object.assign(x.vorher, p.vorher); if (p.altBild !== undefined) x.altBild = p.altBild; if (p.altOrdner) x.altOrdner = p.altOrdner; je.set(p.id, x); }
    return stapel([...je].map(([id, p]) => { const { name, ordner, bild, ...felder } = p.vorher; return [id, { felder, ...(p.altBild !== undefined ? { bild: p.altBild } : {}), ...(name ? { name: name.replace(/\.[a-z0-9]+$/i, "") } : {}), ...(ordner && p.altOrdner ? { ordner, ordnerId: p.altOrdner } : {}) }]; }), fort, { quelle: "zurückgenommen", ausgangRueck: true, halt });
  }

  /* ---------- Lieblingslieder und Playlists ---------- */
  const liebling = (id) => D.sammlung?.daten.lieblinge.includes(id);
  const lieblingSetzen = (id, an) => speichern("sammlung", (d) => { d.lieblinge = d.lieblinge.filter((x) => x !== id); if (an) d.lieblinge.push(id); });
  async function playlistNeu(name, ids = []) { const id = neueId(); await speichern("sammlung", (d) => { d.playlists.push({ id, name, lieder: ids, von: wer(), am: jetztIso() }); }); return id; }
  // Aus der Liederauswahl: hinein und heraus in einem Speichervorgang, die Reihenfolge der übrigen bleibt
  async function playlistAendern(pid, dazu, raus) {
    let da = false; await speichern("sammlung", (d) => { const p = d.playlists.find((x) => x.id === pid && !x.archiviert); da = !!p; if (p) p.lieder = [...p.lieder.filter((i) => !raus.includes(i)), ...dazu.filter((i) => !p.lieder.includes(i))]; });
    if (!da) throw new Error("Diese Playlist gibt es nicht mehr."); await gedaechtnis();
  }
  const playlistDazu = (pid, ids) => speichern("sammlung", (d) => { const p = d.playlists.find((x) => x.id === pid); if (p) p.lieder.push(...ids.filter((i) => !p.lieder.includes(i))); });
  const playlistRaus = (pid, id) => speichern("sammlung", (d) => { const p = d.playlists.find((x) => x.id === pid); if (p) p.lieder = p.lieder.filter((x) => x !== id); });
  // Aus dem Formular: Lieder nach Playlist-Namen hineinlegen oder herausnehmen, in einem Speichervorgang; fehlende Playlists entstehen
  const gleicherName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  async function playlistsSetzen(ids, dazu = [], raus = []) {
    await speichern("sammlung", (d) => {
      const finde = (n) => d.playlists.find((p) => !p.archiviert && gleicherName(p.name, n));
      for (const n of dazu) { let p = finde(n); if (!p) d.playlists.push(p = { id: neueId(), name: n.trim(), lieder: [], von: wer(), am: jetztIso() }); p.lieder.push(...ids.filter((i) => !p.lieder.includes(i))); }
      for (const n of raus) { const p = finde(n); if (p) p.lieder = p.lieder.filter((i) => !ids.includes(i)); }
    });
    if (Object.keys(D.bestand?.daten.lieder || {}).length) await gedaechtnis();
  }
  // Nach dem Übernehmen: [Playlist-Name, Lieder] gesammelt in einem Speichervorgang. Den Überblick schreibt der Stapel am Ende
  const playlistsFuellen = (paare) => speichern("sammlung", (d) => { for (const [n, ids] of paare) { let p = d.playlists.find((x) => !x.archiviert && gleicherName(x.name, n)); if (!p) d.playlists.push(p = { id: neueId(), name: n.trim(), lieder: [], von: wer(), am: jetztIso() }); p.lieder.push(...ids.filter((i) => !p.lieder.includes(i))); } });
  const playlistNamen = () => { const z = {}; for (const p of D.sammlung?.daten.playlists || []) if (!p.archiviert) for (const i of p.lieder) (z[i] ||= []).push(p.name); return z; };
  // Nicht löschen, nur ausblenden: Der Eintrag bleibt in der Datei
  const playlistWeg = (pid) => speichern("sammlung", (d) => { const p = d.playlists.find((x) => x.id === pid); if (p) p.archiviert = jetztIso(); });

  /* ---------- Vorschläge von Claude ----------
     { id | lied (Dateiname), felder: {…}, playlists: ["Sport"], name, cover: { datei } (Bild im selben Ordner) oder { id } oder { mb }, von, am, grund, status: "offen" | "übernommen" | "verworfen" } */
  function vorschlaege() {
    const l = D.bestand?.daten.lieder || {}, nachName = new Map(Object.entries(l).map(([id, x]) => [x.name.toLowerCase(), id]));
    return (D.vorschlaege?.daten.vorschlaege || []).map((v, nr) => ({ ...v, nr, id: l[v.id] ? v.id : nachName.get(String(v.lied || "").toLowerCase()) })).filter((v) => (v.status || "offen") === "offen" && v.id);
  }
  const vorschlagSetzen = (liste, status) => speichern("vorschlaege", (d) => { for (const v of liste) { const x = d.vorschlaege[v.nr]; if (x && x.lied === v.lied && (x.status || "offen") === "offen") Object.assign(x, { status, entschieden: jetztIso(), durch: wer() }); } });
  const bildAusOneDrive = async (id) => ({ daten: await ganzeDatei({ id }, 15 * 1048576) });

  /* ---------- Überblick für das KI-Gedächtnis ---------- */
  async function gedaechtnis() {
    const l = Object.entries(D.bestand.daten.lieder).map(([id, x]) => [id, { id, ...x }]), offen = l.filter(([, x]) => !x.nurLesen && fehlt(x).length), zahl = (f) => { const z = {}; for (const [, x] of l) if (x[f]) z[x[f]] = (z[x[f]] || 0) + 1; return Object.entries(z).sort((a, b) => b[1] - a[1]); };
    const zeile = ([id, x]) => `- ${x.ordner}/${x.name} – fehlt: ${fehlt(x).map((f) => NAMEN[f]).join(", ")} (id ${id})`;
    const t = `# Musik – Bestand\n\nVon der Rüb-App erzeugt am ${new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" })}. Nicht von Hand ändern, wird überschrieben. Anleitung: „00 Index.md“ in diesem Ordner.\n\n- Lieder: ${l.length}\n- Fertig (Titel, Interpret, Cover, Kommentar, Album, Album-Interpret): ${l.filter(([, x]) => !x.nurLesen).length - offen.length}\n- Unfertig: ${offen.length}\n- Mit Liedtext: ${l.filter(([, x]) => x.text).length}\n- Andere Formate, nur abspielbar: ${l.filter(([, x]) => x.nurLesen).length}\n\n## Häufigste Genres\n${zahl("genre").slice(0, 20).map(([g, n]) => `- ${g}: ${n}`).join("\n")}\n\n## Häufigste Interpreten\n${zahl("interpret").slice(0, 30).map(([g, n]) => `- ${g}: ${n}`).join("\n")}\n\n## Playlists\n${(D.sammlung?.daten.playlists || []).filter((p) => !p.archiviert).map((p) => `- ${p.name} (${p.lieder.length}): ${p.lieder.map((i) => D.bestand.daten.lieder[i]).filter(Boolean).map((x) => [x.titel || x.name, x.interpret].filter(Boolean).join(" – ")).join("; ")}`).join("\n") || "- keine"}\n\n## Unfertige Lieder\n${offen.map(zeile).join("\n") || "- keine"}\n`;
    try { await ordnerSicher(GEDAECHTNIS); await ruf(`${weg(`${GEDAECHTNIS}/Bestand.md`)}:/content`, { method: "PUT", body: t, kopf: { "Content-Type": "text/markdown" } }); } catch (e) { console.warn("Musik-Gedächtnis", e.message); }
  }

  /* ---------- Für den Player ---------- */
  // Titel, Interpret und Album aus dem Bestand ergänzen (das geschäftliche OneDrive liefert sie nicht)
  function ergaenzen(x) { const l = D.bestand?.daten.lieder[x.id]; if (l && !x.audio?.title && l.titel) x.audio = { ...x.audio, title: l.titel, artist: l.interpret, album: l.album }; return x; }
  const alsTitel = (id) => { const l = D.bestand?.daten.lieder[id]; return l ? ergaenzen({ id, name: l.name, size: l.groesse, file: {} }) : null; };

  /* ---------- Musikwünsche (C238) ----------
     Die Excel „Musik/Musikwünsche.xlsx“ ist die einzige Liste, die App hält keine eigene Kopie. Gelesen und geschrieben wird zeilenweise in
     der Tabelle „Musikwuensche“ über die Excel-Schnittstelle, Formatierung und fremde Spalten bleiben. Auch Lesen verlangt dort das Schreibrecht. */
  const WUNSCH = { datei: "Musik/Musikwünsche.xlsx", tabelle: "Musikwuensche" };
  const wunschText = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  // Excel macht sonst aus „1999“ eine Zahl, aus „24/7“ ein Datum und aus „=…“ eine Formel. Der Apostroph steht danach nicht in der Zelle
  const alsText = (s) => (/^[=+\-@']|\d|^(?:true|false|wahr|falsch)$/i.test(s) ? "'" + s : s);
  async function wunschRuf(adresse, o = {}) {
    try { return await ruf(adresse, { schreib: true, ...o, ...(o.body ? { body: JSON.stringify(o.body), kopf: { "Content-Type": "application/json" } } : {}) }); }
    catch (e) { if ([409, 412, 423].includes(e.status)) e.message = "Die Excel „Musikwünsche“ ist gerade gesperrt. Bitte in Excel schließen und noch einmal versuchen."; throw e; }
  }
  async function wunschLesen() {
    await window.ORDNER?.klaeren?.(await AUTH.token());
    const m = await wunschRuf(`${weg(WUNSCH.datei)}?$select=id,webUrl`); if (!m) throw new Error("Die Excel „Musikwünsche.xlsx“ wurde im Ordner „Musik“ nicht gefunden.");
    const tab = `${item(m.id)}/workbook/tables/${WUNSCH.tabelle}`, b = await wunschRuf(`${tab}/range?$select=values`), kopf = (b?.values?.[0] || []).map((x) => wunschText(x).toLowerCase()), l = kopf.indexOf("lied"), i = kopf.indexOf("interpret");
    if (l < 0 || i < 0) throw new Error("In der Excel „Musikwünsche“ fehlt die Tabelle mit den Spalten Lied und Interpret.");
    const zeilen = b.values.slice(1).map((z, nr) => ({ nr, lied: wunschText(z[l]), interpret: wunschText(z[i]), leer: z.every((x) => !wunschText(x)) }));
    return { tab, webUrl: m.webUrl || "", zeilen, zeile: (lied, interpret) => kopf.map((_, n) => (n === l ? alsText(lied) : n === i ? alsText(interpret) : "")) };
  }
  const wunschGleich = (a, b) => a.lied.toLowerCase() === b.lied.toLowerCase() && a.interpret.toLowerCase() === b.interpret.toLowerCase();
  const wunschStand = (w) => ({ webUrl: w.webUrl, liste: w.zeilen.filter((z) => z.lied || z.interpret).map(({ lied, interpret }) => ({ lied, interpret })) });
  let wunschReihe = Promise.resolve();
  const nacheinander = (f) => (wunschReihe = wunschReihe.catch(() => {}).then(f));
  const wuensche = () => nacheinander(async () => wunschStand(await wunschLesen()));
  // Trägt ein und liest nach: „eingetragen“ ist nur, was danach wirklich in der Excel steht. → { webUrl, liste, schon }
  const wunschDazu = (lied, interpret) => nacheinander(async () => {
    const neu = { lied: wunschText(lied), interpret: wunschText(interpret) }; if (!neu.lied) throw new Error("Bitte ein Lied eingeben.");
    const w = await wunschLesen(); if (w.zeilen.some((z) => wunschGleich(z, neu))) return { ...wunschStand(w), schon: true };
    const leer = w.zeilen.find((z) => z.leer), body = { values: [w.zeile(neu.lied, neu.interpret)] };   // eine neue Excel-Tabelle hat immer eine leere Zeile
    if (!await wunschRuf(leer ? `${w.tab}/rows/${leer.nr}` : `${w.tab}/rows`, { method: leer ? "PATCH" : "POST", body })) throw new Error("Die Excel hat die Zeile nicht angenommen. Bitte noch einmal versuchen.");
    const danach = await wunschLesen(); if (!danach.zeilen.some((z) => wunschGleich(z, neu))) throw new Error("Das Lied steht noch nicht in der Excel. Bitte die Liste neu laden und prüfen.");
    return { ...wunschStand(danach), schon: false };
  });
  const wunschWeg = (x) => nacheinander(async () => {
    const w = await wunschLesen(), z = w.zeilen.find((y) => wunschGleich(y, x)); if (!z) return wunschStand(w);   // inzwischen schon entfernt
    if (w.zeilen.length > 1) await wunschRuf(`${w.tab}/rows/${z.nr}`, { method: "DELETE" });
    else await wunschRuf(`${w.tab}/rows/${z.nr}`, { method: "PATCH", body: { values: [w.zeile("", "")] } });   // die letzte Zeile einer Tabelle lässt sich nicht löschen
    return wunschStand(await wunschLesen());
  });

  window.RB_BESTAND = { wuensche, wunschDazu, wunschWeg, laden, abgleichen, stapel, zuruecknehmen, FRISTEN, kannZurueck: () => letzte.length, lieder: () => D.bestand?.daten.lieder || {}, stand: () => D.bestand?.daten.stand || "", sammlung: () => D.sammlung?.daten || LEER.sammlung(), fehlt, zusatzFehlt, NAMEN, bilder: (ordner) => bilder[ordner] || [], ordner: () => ordnerListe.slice(),
    liebling, lieblingSetzen, playlistNeu, playlistAendern, playlistDazu, playlistRaus, playlistWeg, playlistsSetzen, playlistsFuellen, playlistNamen, liedtext, vorschlaege, vorschlagSetzen, bildAusOneDrive, ergaenzen, alsTitel, dateiname };
})();
