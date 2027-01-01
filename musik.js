/* Musik (C91, erste Stufe): Musikdateien aus OneDrive abspielen. Dieser Player liest nur: Er legt nichts an,
   verschiebt, teilt oder löscht nichts. Suche, Playlists und Bearbeiten (C216) stecken in musik-werkstatt.js und musik-bestand.js, beide optional. Quelle ist der Ordner „Musik“, solange es ihn nicht gibt „To Do/Musik“.
   Ordner und Dateien mit PRIVAT im Namen werden nie gezeigt oder gespielt (eigener, geschützter Bereich folgt).
   Die Musik läuft weiter, wenn die Ansicht geschlossen wird; Bedienung dann über die kleine Leiste unten
   und den Sperrbildschirm. Abspaltbar: braucht nur AUTH.token(), RB_LADEN und RB_MEDIEN (verlauf, anmelden), optional ORDNER und RB_COVER.
   Unterbrechungen (Telefon, andere App, Mikrofon, Video) sind immer nur eine Pause (C202): Reihe, Titel und Stelle bleiben. */
(function () {
  const GRAPH = "https://graph.microsoft.com/v1.0/me/drive";
  const ORTE = ["Musik", "To Do/Musik"], HOECHSTENS = 1000;
  const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function api(pfad) {
    const tok = await AUTH.token(); if (!tok) throw new Error("Nicht angemeldet");
    let res;
    try { res = await fetch(pfad.startsWith("https://") ? pfad : GRAPH + pfad, { headers: { Authorization: "Bearer " + tok } }); }
    catch { throw Object.assign(new Error("Keine Verbindung"), { offline: true }); }
    if (!res.ok) throw Object.assign(new Error("OneDrive " + res.status), { status: res.status });
    return res.json();
  }
  const privat = (x) => /privat/i.test(x.name);
  const istTon = (x) => !!x.file && /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(x.name);
  const istFremd = (x) => !!x.file && /\.(wma|aiff?|ape)$/i.test(x.name);
  // Anzeigename: Endung und Zusätze der Quelle weg
  const titel = (x) => x.audio?.title || x.name.replace(/\.[a-z0-9]+$/i, "").replace(/\s*\[[^\]]*\.(cc|com|net|to)\s*\]/gi, "").replace(/_/g, " ").trim();
  const zeit = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "–:––");
  const nachName = (l) => l.sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));

  let wurzelId = null;
  async function wurzel() {
    if (wurzelId) return wurzelId;
    for (const o of ORTE) {
      const p = (window.ORDNER ? window.ORDNER.pfad(o) : o).split("/").map(encodeURIComponent).join("/");
      try { return (wurzelId = (await api(`/root:/${p}?$select=id`)).id); } catch (e) { if (e.status !== 404) throw e; }
    }
    throw Object.assign(new Error("Ordner fehlt"), { status: 404 });
  }
  async function inhalt(id) {
    let url = `/items/${encodeURIComponent(id || await wurzel())}/children?$select=id,name,size,folder,file,audio&$top=200`, alle = [];
    while (url) { const d = await api(url); alle = alle.concat(d.value || []); url = d["@odata.nextLink"]; }
    alle = nachName(alle.filter((x) => !privat(x))); if (window.RB_BESTAND) alle.forEach(window.RB_BESTAND.ergaenzen);
    return { ordner: alle.filter((x) => x.folder), titel: alle.filter(istTon), fremd: alle.filter(istFremd).length };
  }
  async function alleTitel(id, liste = []) {
    const i = await inhalt(id); liste.push(...i.titel);
    for (const o of i.ordner) { if (liste.length >= HOECHSTENS) break; await alleTitel(o.id, liste); }
    return liste.slice(0, HOECHSTENS);
  }

  /* ---------- Spieler ---------- */
  const ton = new Audio(); ton.preload = "auto";
  // stelle = zuletzt gehört, ab = nach dem Laden anzusteuern, quelle = womit ton gerade geladen ist, halt = beim Laden angehalten
  const S = { reihe: [], i: -1, zufall: false, meldung: "", vorab: null, fehler: 0, lauf: 0, stelle: 0, ab: 0, quelle: null, laedt: false, halt: false, erneuert: 0, cover: null, abruf: null, uhr: 0, versuche: 0, ab5: 0 };
  const FRISCH = 45 * 60e3;   // alte Abruf-Links von OneDrive laufen nach etwa einer Stunde ab
  const jetzt = () => S.reihe[S.i] || null;
  // Safari meldet Telefon und andere Apps als „interrupted“; überall sonst kommt schlicht eine Pause
  const unterbrochen = () => navigator.audioSession?.state === "interrupted";
  const laeuft = () => !ton.paused && !ton.ended && !ton.error && !unterbrochen();
  const mischen = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const LADEN = window.RB_LADEN, ohneStrom = new WeakSet();   // Titel, bei denen der Weg über den Service Worker nicht ging
  // Adresse zum Abspielen (C208): über den Service Worker, sonst die alte von OneDrive; "" = nur noch aus dem Arbeitsspeicher
  const adresse = async (x) => x.url || (!ohneStrom.has(x) && await LADEN.strom(x)) || (await api(`/items/${encodeURIComponent(x.id)}`))["@microsoft.graph.downloadUrl"] || "";

  /* Weiterspielen bei gesperrtem Bildschirm (C236). Android friert die App ein und nimmt den Player vom Sperrbildschirm, sobald nichts mehr
     spielt. Darum überbrückt eine lautlose Tonspur die Zeit, in der ein Titel lädt oder das Netz fehlt, und nach einem Abbruch versucht es
     der Player von selbst weiter: gleicher Titel, gleiche Stelle. Nimmt sich eine andere App den Ton, ist das eine gewöhnliche Pause.
     Android (C243): Dort läuft die lautlose Spur durchgehend mit, solange Musik spielt. Endet ein Titel, gäbe die App sonst für einen Moment
     den Ton ab, und bei gesperrtem Bildschirm bekommt sie ihn womöglich nicht zurück. iPhone und PC bleiben beim bloßen Überbrücken. */
  const DURCHGEHEND = /Android/i.test(navigator.userAgent);
  const PAUSEN = [2, 4, 8, 15, 30, 60, 60, 60, 60, 60, 60, 60], stille = document.createElement("audio"); stille.loop = true; let stilleSoll = false;
  function stilleAn() {
    if (stilleSoll || unterbrochen()) return; stilleSoll = true;
    if (!stille.src) {   // 10 Sekunden Ruhe, 8 Bit, 8 kHz
      const n = 80000, d = new DataView(new ArrayBuffer(44 + n)), w = (o, t) => [...t].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
      w(0, "RIFF"); d.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, "data"); d.setUint32(40, n, true);
      new Uint8Array(d.buffer, 44).fill(128); stille.src = URL.createObjectURL(new Blob([d], { type: "audio/wav" }));
    }
    stille.play().catch(() => { stilleSoll = false; });
  }
  function stilleAus() { stilleSoll = false; stille.pause(); }
  // Laden vorbei: Wartet nichts mehr aufs Netz, schweigt die Spur; auf Android erst, wenn auch keine Musik spielt
  const stilleFertig = () => { if (!S.uhr && !(DURCHGEHEND && laeuft())) stilleAus(); };
  stille.addEventListener("pause", () => { if (!stilleSoll || !stille.paused) return;   // nicht von uns: andere App oder Telefon
    if (S.laedt || S.uhr || !DURCHGEHEND) anhalten(); else stilleSoll = false; });   // Spielt ein Titel, bekommt er seine eigene Pause; nach einem Anruf darf der Browser ihn fortsetzen
  const nichtMehr = () => { clearTimeout(S.uhr); S.uhr = 0; };
  // Gleich noch einmal versuchen; false = oft genug probiert
  function nochmal() {
    if (S.halt || S.versuche >= PAUSEN.length) return false;
    nichtMehr(); S.uhr = setTimeout(jetztNochmal, PAUSEN[S.versuche++] * 1000); S.meldung = "Keine Verbindung – es geht von selbst weiter."; stilleAn(); return true;
  }
  function jetztNochmal() { if (!S.uhr) return; const x = jetzt(); nichtMehr(); if (!x) return; ohneStrom.delete(x); spiele(S.i, S.ab || S.stelle, true); }
  addEventListener("online", jetztNochmal);
  document.addEventListener("visibilitychange", () => { if (document.hidden) merkeReihe(); else jetztNochmal(); });

  /* Vorladen (C203): die Tondaten der nächsten 2 Titel, damit es auch bei Funkloch weitergeht. Nur im Arbeitsspeicher.
     Erst wenn der laufende Titel genug Vorsprung hat, und immer nur einer nach dem anderen. Klappt es nicht,
     bleibt es still und der Titel spielt wie sonst direkt von OneDrive (S.vorab holt dafür weiter die Adresse).
     Dazu der laufende Titel selbst (C236): Reißt die Leitung ab, geht es ohne Lücke aus dem Speicher weiter. */
  const VORAUS = 2, MAX = 20 * 1024 * 1024, vorrat = new Map(), pech = new WeakMap();   // Titel → { url, a }; url leer = lädt noch
  const TYP = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac" };
  const naechste = () => S.reihe.slice(S.i + 1, S.i + 1 + VORAUS);
  function verwerfen(x) { const v = vorrat.get(x); if (!v) return; vorrat.delete(x); v.a.abort(); if (v.url) URL.revokeObjectURL(v.url); }
  const abbrechen = () => { for (const [x, v] of vorrat) if (!v.url) verwerfen(x); };
  const aufraeumen = () => { const gut = [jetzt(), ...naechste()]; for (const x of [...vorrat.keys()]) if (!gut.includes(x)) verwerfen(x); };
  function genugVorsprung() {
    if (S.quelle?.blob) return true;
    for (let k = 0; k < ton.buffered.length; k++) if (ton.buffered.start(k) <= ton.currentTime + 0.5 && ton.buffered.end(k) >= Math.min(ton.currentTime + 30, ton.duration - 0.5)) return true;
    return false;
  }
  async function vorladen() {
    if (S.laedt || !S.quelle?.lief || [...vorrat.values()].some((v) => !v.url) || !genugVorsprung()) return;
    const n = naechste(), x = [n[0], ...(S.quelle.blob ? [] : [jetzt()]), n[1]].find((y) => y && !vorrat.has(y) && !y.url && !privat(y) && !(y.size > MAX) && !(Date.now() - pech.get(y) < 5 * 60e3)); if (!x) return;
    const v = { url: "", a: new AbortController() }; vorrat.set(x, v);
    try {
      const d = await inSpeicher(x, v.a.signal, MAX); if (vorrat.get(x) !== v) return;
      v.url = URL.createObjectURL(d); vorladen();
    } catch { if (vorrat.get(x) === v) { vorrat.delete(x); pech.set(x, Date.now()); } }
  }
  const inSpeicher = async (x, signal, max) => LADEN.lesen(await LADEN.datei(x, { signal }), { max, typ: TYP[x.name.split(".").pop().toLowerCase()] });

  // ab > 0: angefangenen Titel mit neuer Adresse an dieser Stelle fortsetzen
  async function spiele(i, ab = 0, erneut = false) {
    if (i < 0 || i >= S.reihe.length) return;
    nichtMehr(); if (!erneut && i !== S.i) S.versuche = 0;
    const lauf = ++S.lauf; S.i = i; S.meldung = ""; S.stelle = S.ab = ab; S.halt = false; S.laedt = true; const x = jetzt();
    if (S.cover?.x !== x) { S.abruf?.abort(); S.abruf = null; S.cover = null; }
    zeigen(); let url = vorrat.get(x)?.url, seit = Date.now(), blob = !!url, ganz = false;   // ganz = gerade eben vollständig geladen
    try {
      if (!blob || DURCHGEHEND) stilleAn(); if (!blob) abbrechen();   // der gewünschte Titel hat die Leitung für sich
      if (blob) { /* liegt schon da */ }
      else if (S.vorab && S.vorab.id === x.id && seit - S.vorab.seit < 20 * 60e3) ({ url, seit } = S.vorab);
      else { ton.pause(); url = await adresse(x); }
      if (lauf !== S.lauf) return;
      if (!url) {   // weder Service Worker noch alte Adresse: den Titel ganz laden
        const v = { url: "", a: new AbortController() }; verwerfen(x); vorrat.set(x, v);
        try { v.url = url = URL.createObjectURL(await inSpeicher(x, v.a.signal, 200 * 1024 * 1024)); blob = ganz = true; } catch (e) { if (vorrat.get(x) === v) vorrat.delete(x); throw e; }
        if (lauf !== S.lauf || vorrat.get(x) !== v) { if (vorrat.get(x) !== v) URL.revokeObjectURL(url); return; }
      }
      S.vorab = null; S.quelle = { x, seit, blob, strom: LADEN.istStrom(url) }; ton.src = url; aufraeumen();
      const los = S.halt ? null : ton.play(); coverHolen(x, x.id && !blob ? (signal) => LADEN.datei(x, { signal }) : url);
      await los; if (lauf !== S.lauf) return;
      S.fehler = 0; S.quelle.lief = !!los; merkeReihe();
    } catch (e) {
      if (lauf !== S.lauf) return;
      if (e.name === "AbortError") { /* beim Laden angehalten: ▶ macht weiter */ }
      else if (e.name === "NotAllowedError") S.meldung = "Zum Abspielen auf ▶ tippen.";
      else if (blob && !ganz) { verwerfen(x); pech.set(x, Date.now()); return spiele(i, ab); }   // Vorgeladenes taugt nicht: direkt abspielen
      else if (S.quelle?.x === x && S.quelle.strom && !ohneStrom.has(x) && navigator.onLine !== false) { ohneStrom.add(x); return spiele(i, ab); }   // neuer Weg ging nicht: der bisherige
      else if ((e.offline || e.status === 429 || e.status >= 500 || (navigator.onLine === false && !blob)) && nochmal()) { /* geht von selbst weiter */ }
      else if (e.offline || e.status || e.message === "Nicht angemeldet") S.meldung = e.offline ? "Keine Verbindung – Musik gibt es nur online." : e.message;
      else if (ab || S.halt) S.meldung = "Unterbrochen. Zum Weiterhören auf ▶ tippen.";   // der Titel lief schon: nie überspringen
      else {
        // Nicht abspielbar: überspringen, nach drei Fehlern in Folge anhalten
        S.laedt = false; S.fehler++; const m = `„${titel(x)}“ lässt sich nicht abspielen.`;
        if (S.fehler < 3 && i + 1 < S.reihe.length) { await spiele(i + 1); if (!S.meldung) S.meldung = m; } else S.meldung = m;
        stilleFertig(); return zeigen();
      }
    }
    S.laedt = false; stilleFertig(); zeigen();
  }
  function starten(liste, i, gemischt) {
    S.zufall = !!gemischt; S.fehler = S.versuche = 0; S.vorab = null;
    S.reihe = liste.slice();
    if (gemischt) { mischen(S.reihe); i = 0; }
    return spiele(i);
  }
  function zufall() {
    S.zufall = !S.zufall; S.vorab = null; const x = jetzt();
    if (S.zufall) { S.reihe = [x, ...mischen(S.reihe.filter((y) => y !== x))]; S.i = 0; }
    else { nachName(S.reihe); S.i = S.reihe.indexOf(x); }
    aufraeumen(); zeigen();
  }
  // Pause von innen (Knopf, Mikrofon, Video); auch ein noch ladender Titel startet dann nicht
  function anhalten() { S.halt = true; nichtMehr(); stilleAus(); ton.pause(); zeigen(); }
  // Weiter an derselben Stelle. Ist die Adresse alt oder defekt, wird sie neu geholt.
  async function weiter() {
    const x = jetzt(); if (!x) return;
    const ab = S.ab || S.stelle; S.versuche = 0;
    if ((!S.quelle?.blob && vorrat.get(x)?.url) || S.quelle?.x !== x || ton.error || (!x.url && !S.quelle.blob && !S.quelle.strom && Date.now() - S.quelle.seit > FRISCH)) return spiele(S.i, ton.ended ? 0 : ab);
    const lauf = S.lauf; S.halt = false; S.meldung = "";
    try { await ton.play(); if (S.quelle) S.quelle.lief = true; }
    catch (e) {
      if (lauf !== S.lauf || e.name === "AbortError") return;
      if (e.name === "NotAllowedError") { S.meldung = "Zum Abspielen auf ▶ tippen."; zeigen(); } else return spiele(S.i, ab);
    }
  }
  const pause = () => (laeuft() ? anhalten() : weiter());
  const vor = () => spiele(S.i + 1);
  const zurueck = () => { if (ton.currentTime > 4 || S.i === 0) springen(0); else spiele(S.i - 1); };
  // Während eine neue Adresse geladen wird, gilt der Sprung danach
  function springen(s) { S.stelle = s; if (S.ab || ton.error) S.ab = s; else ton.currentTime = s; }
  function stopp() {
    S.lauf++; S.halt = true; nichtMehr(); stilleAus(); S.abruf?.abort(); ton.pause(); ton.removeAttribute("src"); ton.load();
    Object.assign(S, { reihe: [], i: -1, meldung: "", stelle: 0, ab: 0, quelle: null, laedt: false, vorab: null, cover: null, abruf: null }); aufraeumen(); merkeReihe(); zeigen();
  }

  ton.addEventListener("ended", () => { if (S.i + 1 < S.reihe.length) vor(); else { stilleAus(); zeigen(); } });
  ton.addEventListener("pause", () => { if (DURCHGEHEND && ton.paused && !ton.ended && !S.laedt) stilleFertig(); });
  ["play", "pause"].forEach((n) => ton.addEventListener(n, () => zeigen()));
  ton.addEventListener("loadedmetadata", () => { if (S.ab && S.ab < ton.duration) ton.currentTime = S.ab; S.ab = 0; zeigen(); });
  const merken = () => { if (!S.ab && !S.laedt && !ton.error && S.quelle?.x === jetzt()) S.stelle = ton.currentTime; if (S.versuche && S.stelle > S.ab5 + 5) S.versuche = 0; };
  ton.addEventListener("seeking", merken);
  ton.addEventListener("timeupdate", () => {
    merken(); fortschritt(); vorladen();
    // Nächsten Titel rechtzeitig holen, damit es auch bei gesperrtem Bildschirm weitergeht
    const n = S.reihe[S.i + 1];
    if (n && !vorrat.get(n)?.url && ton.duration - ton.currentTime < 30 && S.vorab?.id !== n.id) {
      const v = (S.vorab = { id: n.id, seit: 0, url: "" });
      adresse(n).then((url) => { if (url) { v.url = url; v.seit = Date.now(); } }, () => { if (S.vorab === v) S.vorab = null; });
    }
  });
  // Abbruch mitten im Titel (Adresse abgelaufen, Verbindung weg): neue Adresse, gleiche Stelle. Beim Start meldet spiele() den Fehler.
  ton.addEventListener("error", () => {
    if (S.laedt || !S.quelle?.lief || S.quelle.x !== jetzt()) return;
    if (ausSpeicher()) return; S.ab5 = S.stelle;
    if (S.quelle.blob) { const x = jetzt(); verwerfen(x); pech.set(x, Date.now()); }
    if (!ton.paused && Date.now() - S.erneuert > 60e3) { S.erneuert = Date.now(); spiele(S.i, S.stelle); return; }
    if (!ton.paused && nochmal()) return zeigen();
    S.meldung = "Unterbrochen. Zum Weiterhören auf ▶ tippen."; zeigen();
  });
  // Laufender Titel stockt: aus dem Speicher weiter, wenn er dort liegt; sonst Leitung frei machen und nach 20 Sekunden neu verbinden
  const ausSpeicher = () => !S.quelle?.blob && !ton.paused && !!vorrat.get(jetzt())?.url && (spiele(S.i, S.ab || ton.currentTime || S.stelle), true);
  let stockt = 0; const fliesst = () => clearTimeout(stockt);
  ton.addEventListener("waiting", () => {
    if (S.laedt || S.quelle?.blob) return; if (ausSpeicher()) return; abbrechen(); fliesst(); const lauf = S.lauf;
    stockt = setTimeout(() => { if (lauf === S.lauf && !S.laedt && !ton.paused && ton.readyState < 3) { S.ab5 = S.stelle; spiele(S.i, S.stelle, true); } }, 20e3);
  });
  ["playing", "pause", "emptied"].forEach((n) => ton.addEventListener(n, fliesst));
  ton.addEventListener("playing", () => (DURCHGEHEND ? stilleAn() : stilleAus()));
  ["loadedmetadata", "playing", "pause", "seeked"].forEach((n) => ton.addEventListener(n, stelleMelden));
  window.RB_MEDIEN?.anmelden({ el: ton, halt: anhalten });
  navigator.audioSession?.addEventListener?.("statechange", () => zeigen());

  /* Cover: kommt nach, die Wiedergabe wartet nie darauf; ein überholter Abruf wird abgebrochen */
  async function coverHolen(x, quelle) {
    if (!window.RB_COVER || S.cover?.x === x || S.abruf) return;
    const a = (S.abruf = new AbortController());
    try { const c = await window.RB_COVER.holen(x.id || x.url, quelle, a.signal); if (S.abruf === a && jetzt() === x) { S.cover = { x, ...c }; zeigen(); } }
    catch {} finally { if (S.abruf === a) S.abruf = null; }
  }

  /* Sperrbildschirm und Kopfhörer. Solange ein Video oder eine Tondatei im Betrachter offen ist, gehören sie dorthin. */
  let angezeigt = "";
  const GRIFFE = { play: weiter, pause: anhalten, nexttrack: vor, previoustrack: zurueck, seekto: (d) => springen(d.seekTime) };
  function sitzung() {
    const ms = navigator.mediaSession; if (!ms) return;
    const x = window.RB_MEDIEN?.spielt() ? null : jetzt(), c = x && S.cover?.url ? S.cover : null, neu = x ? [S.i, x.id || x.url, c?.url].join("|") : "";
    if (neu !== angezeigt) {
      if (!x !== !angezeigt) for (const k in GRIFFE) try { ms.setActionHandler(k, x ? GRIFFE[k] : null); } catch {}
      angezeigt = neu;
      if (window.MediaMetadata) ms.metadata = x ? new MediaMetadata({ title: titel(x), artist: x.audio?.artist || "", album: x.audio?.album || "Musik", artwork: [c ? { src: c.url, sizes: "512x512", type: c.typ } : { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] }) : null;
    }
    // Titelwechsel, Laden und Warten aufs Netz sind keine Pause: Sonst verschwindet der Player vom Sperrbildschirm (C236)
    const dran = sollSpielen();
    ms.playbackState = !x ? "none" : dran ? "playing" : "paused";
  }
  const sollSpielen = () => laeuft() || (!S.halt && !unterbrochen() && (S.laedt || S.uhr || (ton.ended && S.i + 1 < S.reihe.length)));

  // Bei zwei Tonspuren kennt Android die Stelle im Lied nicht von selbst: für den Balken auf dem Sperrbildschirm ansagen
  function stelleMelden() {
    if (!DURCHGEHEND || !jetzt() || window.RB_MEDIEN?.spielt() || !(ton.duration > 0) || !isFinite(ton.duration)) return;
    try { navigator.mediaSession?.setPositionState({ duration: ton.duration, position: Math.min(ton.currentTime, ton.duration), playbackRate: ton.playbackRate || 1 }); } catch {}
  }

  /* Liedtext (C216): in der Großansicht statt des Covers, zum Mitsingen. Steht in der MP3-Datei, geladen erst beim Umschalten.
     Zeilen mit Zeit „[01:23.4] …“ (LRC) laufen mit, ohne Zeit wird von Hand gerollt. */
  const L = { an: false, x: null, zeilen: [], lief: false, jetzt: -1, sperre: null };
  function textZeilen(t) {
    const l = []; for (const z of t.split("\n")) { const m = [...z.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)], w = z.replace(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g, "").trim(); if (/^\[[a-z]+:.*\]$/i.test(w)) continue; if (m.length) for (const y of m) l.push({ s: +y[1] * 60 + +y[2].replace(":", "."), t: w }); else l.push({ t: w }); }
    return l.some((z) => z.s !== undefined) ? l.filter((z) => z.s !== undefined).sort((a, b) => a.s - b.s) : l;
  }
  async function textHolen(x) {
    L.x = x; L.zeilen = []; L.jetzt = -1; const el = () => document.querySelector(".mu-text"); const sag = (t) => { const e = el(); if (e) { e.replaceChildren(Object.assign(document.createElement("p"), { className: "mu-info", textContent: t })); e.scrollTop = 0; } };
    sag("Liedtext wird geladen …");
    try {
      const t = x.id && window.RB_BESTAND?.liedtext ? await window.RB_BESTAND.liedtext(x) : ""; if (L.x !== x || !el()) return;
      if (!t) return sag("Für dieses Lied ist noch kein Text hinterlegt. Eintragen: Suchen › ⋯ beim Lied › „Tags bearbeiten“ › „Liedtext“.");
      L.zeilen = textZeilen(t); el().replaceChildren(...L.zeilen.map((z) => Object.assign(document.createElement("p"), { textContent: z.t || "\u00a0" }))); el().scrollTop = 0; mitlaufen();
    } catch (e) { if (L.x === x) { sag(navigator.onLine === false ? "Keine Verbindung – der Liedtext wird aus OneDrive geladen." : "Der Liedtext ließ sich nicht laden."); L.x = null; } }
  }
  function mitlaufen() {
    const el = document.querySelector(".mu-text"); if (!L.an || !el || L.x !== jetzt() || L.zeilen[0]?.s === undefined) return;
    let n = -1; while (n + 1 < L.zeilen.length && L.zeilen[n + 1].s <= ton.currentTime + 0.2) n++;
    if (n === L.jetzt) return; el.children[L.jetzt]?.removeAttribute("aria-current"); L.jetzt = n; const z = el.children[n]; if (!z) return;
    z.setAttribute("aria-current", "true"); el.scrollTo({ top: z.offsetTop - el.clientHeight / 2 + z.offsetHeight / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  // Beim Mitsingen bleibt der Bildschirm an
  function wach(an) {
    if (an && !L.sperre && navigator.wakeLock) { L.sperre = navigator.wakeLock.request("screen").then((s) => { s.addEventListener("release", () => { L.sperre = null; }); return s; }, () => { L.sperre = null; }); }
    else if (!an && L.sperre) { L.sperre.then((s) => s?.release()); L.sperre = null; }
  }
  function textZeigen(voll, x) {
    const el = voll?.querySelector(".mu-text"); wach(!!(el && L.an && laeuft())); if (!el) return;
    el.hidden = !L.an; voll.querySelector(".mu-voll-bild .mu-cover").hidden = L.an; const k = voll.querySelector("[data-text]"); k.setAttribute("aria-pressed", String(L.an)); setzen(k, L.an ? "Cover" : "Liedtext");
    if (L.an && (L.x !== x || !el.childElementCount)) textHolen(x);
  }

  /* ---------- Anzeige ---------- */
  const BILD = { spiel: "M8 5.5v13l10-6.5z", halt: "M8 5.5v13M16 5.5v13", vor: "M6 6v12l8.5-6zM18 6v12", zurueck: "M18 6v12l-8.5-6zM6 6v12", zufall: "M4 7h3.5l8 10H20M4 17h3.5l2.3-2.9M13.4 9.6 15.500 7H20M17.500 4.500 20 7l-2.500 2.500M17.500 14.500 20 17l-2.500 2.500", zu: "M6 6l12 12M18 6 6 18", note: "M9 18V6l10-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z" };
  const symbol = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${BILD[n]}"/></svg>`;
  const knopf = (tat, name, bild, mehr = "") => `<button type="button" data-mu="${tat}" aria-label="${name}" ${mehr}>${symbol(bild)}</button>`;

  const coverFeld = () => `<span class="mu-cover" aria-hidden="true">${symbol("note")}<img alt="" hidden></span>`;
  const bedienung = () => `<div class="mu-lauf"><span data-ist></span><input type="range" min="0" max="1000" value="0" aria-label="Stelle im Titel"><span data-soll></span></div>
      <div class="mu-tasten">${knopf("zufall", "Zufällige Reihenfolge", "zufall")}${knopf("zurueck", "Vorheriger Titel", "zurueck")}${knopf("pause", "Abspielen", "spiel")}${knopf("vor", "Nächster Titel", "vor")}${knopf("stopp", "Musik beenden", "zu")}</div>`;

  function stil() {
    if (document.getElementById("mu-stil")) return;
    const st = document.createElement("style"); st.id = "mu-stil";
    st.textContent = `
      .mu { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; background: var(--grund); color: var(--text); }
      .mu button { font: inherit; color: var(--text); cursor: pointer; }
      .mu-flaeche { flex: 1; overflow: auto; padding: 12px 16px; }
      .mu-innen { max-width: 720px; margin: 0 auto; }
      .mu-info { color: var(--text-2); font-size: 14.5px; line-height: 1.5; }
      .mu-start { display: flex; gap: 8px; margin-bottom: 12px; }
      .mu-start button { flex: 1; min-height: 48px; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); font-weight: 600; }
      .mu-start button:disabled { opacity: .5; }
      .mu-liste { list-style: none; margin: 0 0 14px; padding: 0; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); overflow: hidden; }
      .mu-liste li + li { border-top: 1px solid var(--linie); }
      .mu-liste button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 8px 14px; border: 0; background: none; text-align: left; }
      .mu-liste b, .mu-liste .t { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .mu-liste small { flex: none; font-size: 13px; color: var(--text-2); }
      .mu-liste [aria-current] { background: var(--flaeche-2); font-weight: 600; }
      .mu-spieler { border-top: 1px solid var(--linie); background: var(--flaeche); padding: 10px 14px 8px; }
      .mu-spieler > * { max-width: 720px; margin: 0 auto; }
      .mu-titel { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mu-meldung { color: var(--text-2); font-size: 13.5px; }
      .mu-lauf { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--text-2); font-variant-numeric: tabular-nums; }
      .mu-lauf input { flex: 1; min-width: 0; height: 32px; accent-color: var(--akzent); }
      .mu-tasten { display: flex; justify-content: space-between; align-items: center; }
      .mu-tasten button, .mu-leiste button { min-width: 48px; min-height: 48px; border: 0; border-radius: 999px; background: none; color: var(--text); display: grid; place-items: center; cursor: pointer; }
      .mu-tasten button[aria-pressed="true"] { background: var(--flaeche-2); color: var(--akzent); }
      .mu-tasten [data-mu="pause"] { width: 60px; height: 60px; background: var(--text); color: var(--grund); }
      .mu-tasten svg, .mu-leiste svg { width: 26px; height: 26px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
      .mu-tasten button:disabled { opacity: .35; }
      .mu-leiste { display: flex; align-items: center; max-width: 720px; margin: 0 auto; padding: 2px 8px 2px 16px; border-bottom: 1px solid var(--linie); }
      .mu-leiste a { flex: 1; min-width: 0; padding: 12px 0; color: var(--text); font-weight: 600; font-size: 14.5px; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mu-cover { position: relative; flex: none; display: grid; place-items: center; width: 52px; height: 52px; border-radius: 8px; overflow: hidden; background: var(--flaeche-2); color: var(--text-2); }
      .mu-cover svg { width: 46%; height: 46%; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
      .mu-cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; background: var(--flaeche-2); }
      .mu-cover img[hidden] { display: none; }
      .mu-leiste .mu-cover { width: 40px; height: 40px; margin: 0 10px 0 -6px; border-radius: 6px; }
      .mu-was { position: relative; display: flex; align-items: center; gap: 12px; }
      .mu-was > div { min-width: 0; }
      .mu-was .mu-oeffnen { position: absolute; inset: 0; width: 100%; border: 0; border-radius: 8px; background: none; -webkit-tap-highlight-color: transparent; }
      .mu-voll { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--grund); overscroll-behavior: none; touch-action: none; }
      .mu-voll > * { width: 100%; max-width: 560px; margin: 0 auto; box-sizing: border-box; }
      .mu-voll-kopf { display: flex; justify-content: space-between; padding: max(10px, env(safe-area-inset-top)) 12px 0; }
      .mu-voll-kopf [data-text] { padding: 0 16px; }
      .mu-voll-bild .mu-cover[hidden] { display: none; }
      .mu-text { position: relative; width: 100%; height: 100%; height: 100cqh; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; box-sizing: border-box; padding: 4px 0 40px; }
      .mu-text p { margin: 0; padding: 3px 0; font-size: 20px; line-height: 1.45; overflow-wrap: anywhere; } .mu-text p.mu-info { font-size: 16px; }
      .mu-text p[aria-current] { font-weight: 700; color: var(--akzent); }
      .mu-voll-kopf button { min-width: 44px; min-height: 44px; border: 1px solid var(--linie); border-radius: 10px; background: var(--flaeche); }
      .mu-voll-bild { flex: 1; min-height: 0; display: grid; place-items: center; padding: 16px 24px; container-type: size; }
      .mu-voll-bild .mu-cover { width: min(78vw, 46vh); height: min(78vw, 46vh); width: min(100cqw, 100cqh); height: min(100cqw, 100cqh); border-radius: 14px; }
      .mu-voll-bild .mu-cover, .mu-voll-bild .mu-cover img { background: var(--flaeche); }
      .mu-voll-bild .mu-cover svg { width: 34%; height: 34%; stroke-width: 1.1; }
      .mu-voll-unten { padding: 0 24px max(20px, env(safe-area-inset-bottom)); }
      .mu-voll .mu-titel { font-size: 21px; line-height: 1.3; white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
      .mu-voll .mu-meldung { min-height: 20px; margin: 4px 0 12px; font-size: 15px; }
      .mu-voll .mu-lauf input { height: 44px; touch-action: none; }
      .mu-voll .mu-tasten [data-mu="pause"] { width: 72px; height: 72px; }
      .mu :focus-visible { outline: 2px solid var(--akzent); outline-offset: 2px; }
      @media (orientation: landscape) and (max-height: 520px) {
        .mu-voll { display: grid; grid-template: auto 1fr / 40% 60%; }
        .mu-voll > * { max-width: none; }
        .mu-voll-kopf { grid-column: 1 / 3; }
        .mu-voll-unten { align-self: center; }
      }`;
    document.head.appendChild(st);
  }
  const taten = { pause, vor, zurueck, zufall, stopp };
  function verbinden(el) {
    el.querySelectorAll("[data-mu]").forEach((b) => b.addEventListener("click", () => taten[b.dataset.mu]()));
    const r = el.querySelector(".mu-lauf input"); if (!r) return;
    r.addEventListener("input", () => { r.dataset.zieht = "1"; });
    r.addEventListener("change", () => { delete r.dataset.zieht; if (isFinite(ton.duration)) springen((r.value / 1000) * ton.duration); });
  }

  // Player, Leiste und Großansicht werden einmal gebaut und dann nur beschriftet: Cover flackert nicht, Fokus bleibt
  const setzen = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  function beschriften(el, x) {
    const an = laeuft(), p = el.querySelector('[data-mu="pause"]'), bild = an ? "halt" : "spiel", c = S.cover?.url || "", img = el.querySelector(".mu-cover img");
    setzen(el.querySelector(".mu-titel"), titel(x));
    if (p.dataset.bild !== bild) { p.dataset.bild = bild; p.innerHTML = symbol(bild); p.setAttribute("aria-label", an ? "Pause" : "Abspielen"); }
    if ((img.getAttribute("src") || "") !== c) { img.hidden = !c; if (c) img.src = c; else img.removeAttribute("src"); }
    const v = el.querySelector('[data-mu="vor"]'); if (v) v.disabled = S.i + 1 >= S.reihe.length;
    el.querySelector('[data-mu="zufall"]')?.setAttribute("aria-pressed", String(S.zufall));
  }

  function zeigen() {
    stil(); sitzung();
    const x = jetzt();
    // Kleine Leiste über dem Menü
    // In „Medien“ sitzt die Leiste in dessen Fußzeile, sonst über dem Menü
    const orte = [...document.querySelectorAll("[data-mu-leiste]")].filter((e) => !e.closest("[inert]"));   // die oberste offene Ansicht; Verdecktes unter einem Modul ist inert
    const unten = orte[orte.length - 1] || document.getElementById("unten"); let l = document.querySelector(".mu-leiste");
    if (l && l.parentElement !== unten) { l.remove(); l = null; }
    if (!x) l?.remove();
    else if (unten) {
      if (!l) {
        l = document.createElement("div"); l.className = "mu-leiste"; l.setAttribute("role", "group"); l.setAttribute("aria-label", "Musik");
        l.innerHTML = `${coverFeld()}<a href="#musik"></a>${knopf("pause", "Abspielen", "spiel")}${knopf("stopp", "Musik beenden", "zu")}`; verbinden(l); unten.prepend(l);
      }
      setzen(l.querySelector("a"), S.meldung || titel(x)); beschriften(l, x);
    }
    window.RB_LEISTE?.();
    const box = document.querySelector(".mu"); if (!box) return;
    box.querySelectorAll("[data-titel]").forEach((b) => (b.dataset.titel === x?.id ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    const sp = box.querySelector(".mu-spieler"), voll = box.querySelector(".mu-voll"); sp.hidden = !x; if (!x) return wach(false);
    textZeigen(voll, x);
    const nr = `Titel ${S.i + 1} von ${S.reihe.length}`;
    setzen(sp.querySelector(".mu-meldung"), S.meldung || [x.audio?.artist, nr].filter(Boolean).join(" · ")); beschriften(sp, x);
    if (voll) { setzen(voll.querySelector(".mu-meldung"), S.meldung || x.audio?.artist || nr); beschriften(voll, x); }
    fortschritt();
  }
  function fortschritt() {
    mitlaufen();
    const ist = S.ab || (S.laedt && S.stelle) || ton.currentTime;
    document.querySelectorAll(".mu-lauf").forEach((el) => {
      const r = el.querySelector("input"); if (!r.dataset.zieht) r.value = ton.duration ? (ist / ton.duration) * 1000 : 0;
      setzen(el.querySelector("[data-ist]"), zeit(ist)); setzen(el.querySelector("[data-soll]"), zeit(ton.duration));
    });
  }

  /* Großansicht: liegt in der Musik-Ansicht und ist dort eine Ebene im Verlauf. zu() geht über den Verlauf zurück. */
  function grossBauen(box, zu) {
    const v = document.createElement("div"); v.className = "mu-voll"; v.setAttribute("role", "dialog"); v.setAttribute("aria-modal", "true"); v.setAttribute("aria-label", "Laufender Titel");
    v.innerHTML = `<div class="mu-voll-kopf"><button type="button" data-klein aria-label="Zurück">←</button><button type="button" data-text aria-pressed="false">Liedtext</button></div><div class="mu-voll-bild">${coverFeld()}<div class="mu-text" tabindex="0" role="region" aria-label="Liedtext" hidden></div></div>
      <div class="mu-voll-unten"><div class="mu-titel"></div><div class="mu-meldung" role="status"></div>${bedienung()}</div>`;
    verbinden(v); v.querySelector("[data-klein]").addEventListener("click", zu);
    const um = () => { L.an = !L.an; zeigen(); }; v.querySelector("[data-text]").addEventListener("click", um); v.querySelector(".mu-cover").addEventListener("click", um);
    // Nach unten wischen schließt; die Ansicht hängt dabei am Finger. Der Rand gehört der Zurück-Geste des Handys.
    let g = null; const ruhe = () => { g = null; v.style.transform = ""; };
    v.addEventListener("touchstart", (e) => { const t = e.touches[0]; g = e.touches.length === 1 && !e.target.closest("input, .mu-text") && t.clientX > 24 && t.clientX < innerWidth - 24 ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
    v.addEventListener("touchmove", (e) => { if (!g) return; if (e.cancelable) e.preventDefault(); v.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - g.y)}px)`; }, { passive: false });
    v.addEventListener("touchend", (e) => { if (!g) return; const t = e.changedTouches[0], dx = t.clientX - g.x, dy = t.clientY - g.y; g = null; if (dy > 90 && dy > 1.5 * Math.abs(dx)) { zu(); setTimeout(ruhe, 300); } else ruhe(); });
    v.addEventListener("touchcancel", ruhe);
    const rest = [...box.children]; rest.forEach((e) => { e.inert = true; }); box.appendChild(v); zeigen(); v.querySelector("[data-klein]").focus();
    return () => { v.remove(); wach(false); rest.forEach((e) => { e.inert = false; }); box.querySelector(".mu-oeffnen").focus(); };
  }

  function oeffnen() {
    stil();
    if (document.querySelector(".mu")) return;
    const box = document.createElement("div"); box.className = "mu"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Musik");
    box.innerHTML = `<div class="med-oben"><button type="button" data-zu aria-label="Zurück">←</button><h2>Musik</h2></div><div class="mu-flaeche"><div class="mu-innen"></div></div><div class="mu-spieler" hidden>
      <div class="mu-was">${coverFeld()}<div><div class="mu-titel"></div><div class="mu-meldung" role="status"></div></div><button type="button" class="mu-oeffnen" aria-label="Laufenden Titel groß anzeigen"></button></div>${bedienung()}</div>`;
    window.RB_MEDIEN.leiste(box, "#musik"); document.body.appendChild(box); verbinden(box.querySelector(".mu-spieler"));
    const fl = box.querySelector(".mu-innen"); let stapel = [{ id: null, name: "Musik" }], ladung = 0, grossZu = null;   // grossZu: gesetzt, solange die Großansicht offen ist
    // Zurück-Geste (iPhone, Android), Taste und ←: eine Ebene höher, zuletzt zu (medien.js)
    const weg = window.RB_MEDIEN.verlauf("#musik", { tiefe: () => stapel.length + (grossZu ? 1 : 0), auf: (n) => { if (grossZu) { grossZu(); grossZu = null; if (n >= stapel.length) return; } stapel = stapel.slice(0, n); laden(); }, zu: () => { box.remove(); removeEventListener("keydown", taste); zeigen(); } });
    const zurueckOderZu = () => weg.zuTiefe(stapel.length - (grossZu ? 0 : 1));
    box.querySelector(".mu-oeffnen").addEventListener("click", () => { if (grossZu) return; grossZu = grossBauen(box, zurueckOderZu); weg.tiefer(); });
    box.addEventListener("click", (e) => { if (grossZu && e.target.closest('[data-mu="stopp"]')) zurueckOderZu(); });   // beendet: nichts mehr groß zu zeigen
    const taste = (e) => { if (e.key === "Escape") zurueckOderZu(); };
    addEventListener("keydown", taste); box.querySelector("[data-zu]").addEventListener("click", zurueckOderZu);

    // Ebenen aus musik-werkstatt.js (C216): { name, bau(fl, nav, noch), breit }; noch() = Ebene ist noch zu sehen
    const nav = { tiefer: (e) => { stapel.push(e); weg.tiefer(); laden(); }, zurueck: () => weg.zuTiefe(stapel.length - 1), starten, neu: () => laden() };
    async function laden() {
      const hier = stapel[stapel.length - 1], n = ++ladung; box.querySelector("h2").textContent = hier.name; fl.classList.toggle("breit", !!hier.breit);
      if (hier.bau) { fl.replaceChildren(); await hier.bau(fl, nav, () => n === ladung && box.isConnected); return zeigen(); }
      fl.innerHTML = `<p class="mu-info">Wird aus OneDrive geladen …</p>`;
      let d;
      // Titel und Interpret aus dem Bestand; fehlt er, bleibt es beim Dateinamen
      try { await window.RB_BESTAND?.laden(); } catch {}
      if (n !== ladung) return;
      try { d = await inhalt(hier.id); }
      catch (e) {
        if (n !== ladung) return;
        const wo = window.ORDNER?.WURZEL ? `im Ordner „${escH(window.ORDNER.WURZEL)}“` : "auf der obersten Ebene";
        fl.innerHTML = e.status === 404 && !hier.id ? `<p class="mu-info"><b>Noch kein Ordner „Musik“ im OneDrive.</b><br>Legen Sie ihn ${wo} an und laden Sie die Musik hinein, am besten ein Unterordner je CD.</p>`
          : `<p class="mu-info">${e.offline ? "Keine Verbindung – Musik gibt es nur online." : "Konnte nicht laden: " + escH(e.message)}</p>`;
        return;
      }
      if (n !== ladung) return;
      const leer = !d.ordner.length && !d.titel.length;
      fl.innerHTML = `${leer ? `<p class="mu-info">Hier liegt noch keine Musik.</p>` : `<div class="mu-start"><button type="button" data-alle="">Alles abspielen</button><button type="button" data-alle="1">Zufällig</button></div>`}
        ${d.ordner.length ? `<ul class="mu-liste">${d.ordner.map((o) => `<li><button type="button" data-ordner="${escH(o.id)}"><b>${escH(o.name)}</b><small>${o.folder.childCount ?? ""} ›</small></button></li>`).join("")}</ul>` : ""}
        ${d.titel.length ? `<ul class="mu-liste">${d.titel.map((x) => `<li><button type="button" data-titel="${escH(x.id)}"><span class="t">${escH(titel(x))}</span><small>${x.audio?.duration ? zeit(x.audio.duration / 1000) : ""}</small></button></li>`).join("")}</ul>` : ""}
        ${d.fremd ? `<p class="mu-info">${d.fremd} Datei(en) in einem Format, das Handys nicht abspielen (z. B. WMA).</p>` : ""}`;
      fl.querySelectorAll("[data-ordner]").forEach((b, i) => b.addEventListener("click", () => { stapel.push({ id: b.dataset.ordner, name: d.ordner[i].name }); weg.tiefer(); laden(); }));
      fl.querySelectorAll("[data-titel]").forEach((b, i) => b.addEventListener("click", () => starten(d.titel, i)));
      fl.querySelectorAll("[data-alle]").forEach((b) => b.addEventListener("click", async () => {
        const text = b.textContent; b.disabled = true; b.textContent = "Wird geladen …";
        try { const l = await alleTitel(hier.id); if (l.length) await starten(l, 0, !!b.dataset.alle); else b.textContent = "Keine Titel"; }
        catch (e) { fl.insertAdjacentHTML("afterbegin", `<p class="mu-info" role="alert">${escH(e.message)}</p>`); }
        b.disabled = false; b.textContent = text;
      }));
      if (!hier.id) window.RB_WERKSTATT?.start(fl, nav);
      zeigen();
    }
    laden(); zeigen();
  }
  const ausAdresse = () => { if (location.hash === "#musik") oeffnen(); };
  addEventListener("hashchange", ausAdresse); addEventListener("DOMContentLoaded", ausAdresse);
  /* Playlist überlebt das Verlassen der Startseite: anderes Modul, neue App-Fassung, Neuladen. Jedes Modul ist eine eigene Seite, der
     Ton endet dort also. Beim Verlassen werden Reihe, Titel und Stelle gemerkt (nur in diesem Fenster, bis die App geschlossen wird).
     Zurück auf der Startseite geht es dort weiter: von selbst, wenn die Musik lief und das höchstens 30 Minuten her ist, sonst per ▶
     (auch, wenn das Handy den Ton nicht von selbst starten lässt). ✕ und Abmelden vergessen die Reihe.
     Dateien vom Gerät (ohne id) sind danach nicht mehr erreichbar und fallen heraus. */
  const MERK = "rb-musik-weiter", VON_SELBST = 30 * 60e3; let gelesen = false;
  function merkeReihe() {
    if (!gelesen) return;   // verlassen, bevor das Gemerkte gelesen war: stehen lassen
    const x = jetzt(), l = S.reihe.filter((y) => y.id);
    try {
      if (!x?.id) return sessionStorage.removeItem(MERK);
      sessionStorage.setItem(MERK, JSON.stringify({ seit: Date.now(), reihe: l.map(({ id, name, size, audio }) => ({ id, name, size, audio, file: {} })), i: l.indexOf(x),
        stelle: ton.ended ? 0 : S.ab || S.stelle, zufall: S.zufall, lief: laeuft() || ((S.laedt || !!S.uhr) && !S.halt) }));
    } catch {}
  }
  async function fortsetzen() {
    let m = null; try { m = JSON.parse(sessionStorage.getItem(MERK)); sessionStorage.removeItem(MERK); } catch {}
    gelesen = true;
    if (!m?.reihe?.[m.i] || S.i >= 0) return;
    if (!(await AUTH.token().catch(() => true)) || S.i >= 0) return;   // inzwischen abgemeldet; ohne Netz bleibt die Reihe
    S.reihe = m.reihe; S.zufall = !!m.zufall;
    if (m.lief && Date.now() - m.seit < VON_SELBST) return spiele(m.i, m.stelle);
    S.i = m.i; S.stelle = m.stelle; zeigen();
  }
  addEventListener("DOMContentLoaded", fortsetzen); addEventListener("pagehide", merkeReihe);
  // Der Browser hatte die Seite nur eingefroren: Reihe und Stelle sind noch da
  addEventListener("pageshow", (e) => {
    if (!e.persisted) return; let m = null; try { m = JSON.parse(sessionStorage.getItem(MERK)); } catch {}
    if (m?.lief && S.i >= 0 && !laeuft() && Date.now() - m.seit < VON_SELBST) weiter(); else zeigen();
  });
  window.RB_MUSIK = { oeffnen, starten, zeigen, titel, anhalten, sitzung, laeuft, dran: sollSpielen, stand: () => ({ i: S.i, stelle: S.ab || S.stelle, namen: S.reihe.map((x) => x.name), zufall: S.zufall, vorgeladen: S.reihe.filter((x) => vorrat.get(x)?.url).map((x) => x.name) }) };
})();
