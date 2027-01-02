/* Medien (C118): Fotos, Videos und Musik aus OneDrive oder vom Gerät öffnen.
   Aufbau wie im Kalender (C229): unten die Leiste Musik (musik.js), Erinnerungen (erinnerungen.js), Filme & Serien (hier, Adresse weiter #dateien; C235).
   „#medien“ ist der Einstieg und öffnet den ersten Bereich, die Musik. Dazu ein gemeinsamer Betrachter für alle Module:
     RB_MEDIEN.zeigen(liste, i, { mehr })   Fotos/Videos groß, blättern, weiterschauen
     dazu { diashow: true, ende }           läuft von selbst weiter (C252); ende() beim Schließen
     RB_MEDIEN.abspielen(liste, i)          beliebige Mischung; Ton geht an den Musikplayer (musik.js)
   Dazu gilt für Musik und Videos gemeinsam: Es spielt immer nur einer, und geht ein Mikrofon an, pausiert er (C202).
   Ein Eintrag ist eine OneDrive-Datei (id, name …), { name, typ, url } für eine Datei vom Gerät,
   { name, typ, holen } mit holen() → Blob (z. B. Mail-Anhang) oder { name, finden } mit finden() → OneDrive-id.
   Eingebunden auch in Büro (Anhänge, Scans), Kalender (Unterlage) und Familie (Fotos).
   Nur lesen: Es wird nichts angelegt, verschoben, geteilt oder gelöscht. Auf dem Gerät liegt nur die
   gemerkte Stelle je Video (rb.medien.stellen: Kennung und Sekunde, kein Name).
   Großansicht (C205): erst die Vorschau von Microsoft, dann das Original; „Original sichern“ gibt die unveränderte Datei heraus.
   Geladen wird über laden.js (C208); die alten Adressen von OneDrive sind nur noch der Rückfall.
   Fernseher (C211): Ist einer verbunden (fernseher.js, nur Startseite), zeigt er das geöffnete Foto oder Video, hier steht die Fernbedienung.
   Ordner und Dateien mit PRIVAT im Namen werden nie gezeigt. Braucht AUTH.token() und RB_LADEN, optional ORDNER, RB_MUSIK und RB_FERNSEHER. */
(function () {
  const GRAPH = "https://graph.microsoft.com/v1.0/me/drive", STELLEN = "rb.medien.stellen";
  // Einstiege: gezeigt wird nur, was es gibt; je Zeile gilt der erste gefundene Ort
  const QUELLEN = [["Filme", ["Filme"]], ["Serien", ["Serien"]], ["Videos", ["Videos"]]];
  // Bereiche der Leiste unten (C229): Adresse, Name, Symbol, Öffner
  const BEREICHE = [
    ["#musik", "Musik", "M9 17.500V6l10-2v11.500M9 17.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 15.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z", () => window.RB_MUSIK?.oeffnen()],
    ["#erinnerungen", "Erinnerungen", "M4 5.5h16v13H4zM4 15.5l4.5-4.500 4 4 2.500-2.500 5 5M15.500 9h.01", () => window.RB_ERI?.oeffnen()],
    ["#dateien", "Filme & Serien", "M3.500 5.500h17v13h-17zM8 5.500v13M16 5.500v13M3.500 9.800H8M3.500 14.200H8M16 9.800h4.500M16 14.200h4.500", () => oeffnen()],
  ];
  const SEITEN = 10;
  const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function api(pfad) {
    const tok = await AUTH.token(); if (!tok) throw new Error("Nicht angemeldet");
    let res;
    try { res = await fetch(pfad.startsWith("https://") ? pfad : GRAPH + pfad, { headers: { Authorization: "Bearer " + tok } }); }
    catch { throw Object.assign(new Error("Keine Verbindung"), { offline: true }); }
    if (!res.ok) throw Object.assign(new Error("OneDrive " + res.status), { status: res.status });
    return res.json();
  }

  const mime = (x) => x.typ || x.file?.mimeType || "";
  const istTon = (x) => /\.(mp3|m4a|m4b|aac|wav|ogg|oga|opus|flac|wma|aiff?|ape)$/i.test(x.name) || /^audio\//.test(mime(x));
  const istVideo = (x) => !istTon(x) && (!!x.video || /^video\//.test(mime(x)) || /\.(mp4|m4v|mov|webm|ogv|3gp|mkv|avi|wmv|mts|m2ts|mpe?g|flv)$/i.test(x.name));
  const istBild = (x) => !istTon(x) && !istVideo(x) && (!!(x.image || x.photo) || /^image\//.test(mime(x)) || /\.(jpe?g|png|gif|heic|heif|webp|avif|bmp|tiff?|svg)$/i.test(x.name));
  const privat = (x) => /privat/i.test(x.name);
  const datumText = (x) => { const d = x.photo?.takenDateTime || x.fileSystemInfo?.createdDateTime || x.createdDateTime; return d ? new Date(d).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : ""; };
  const vorschau = (x, g) => x.thumbnails?.[0]?.[g]?.url || x.thumbnails?.[0]?.large?.url || "";
  const dauer = (ms) => { if (!ms) return ""; const s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s % 60).padStart(2, "0"); };
  // Ein Modul in älterer Fassung bindet laden.js noch nicht ein: dann hier nachladen
  if (!window.RB_LADEN) { const s = document.createElement("script"); s.src = "/laden.js?v=1"; document.head.append(s); }
  // Größe der Originaldatei und ihre alte Abruf-Adresse (leer, sobald Microsoft sie abschafft)
  async function angaben(x) {
    const d = await api(`/items/${encodeURIComponent(x.id)}`); x.webUrl ||= d.webUrl || "";
    return { url: d["@microsoft.graph.downloadUrl"] || "", groesse: d.size ?? x.size ?? 0 };
  }
  // Adresse zum Abspielen: über den Service Worker, sonst die alte Adresse, sonst aus dem Arbeitsspeicher
  async function adresse(x) {
    if (x.url) return x.url;
    const b = B; if (b.urls.has(x)) return b.urls.get(x);
    if (x.id) {
      const a = await angaben(x), s = b.ohneStrom.has(x) ? "" : await window.RB_LADEN.strom(x); if (s || a.url) return s || a.url;
      if (a.groesse > SICHERN_MAX) return "";
      const url = URL.createObjectURL(await originalHolen(x, { max: SICHERN_MAX, signal: b.show ? (b.filmAb ||= new AbortController()).signal : undefined }));
      if (B === b) b.urls.set(x, url); else URL.revokeObjectURL(url);
      return url;
    }
    // Anhang: einmal laden, für die Dauer des Betrachters halten
    // iPhone spielt nur mit passendem Dateityp ab; Mail-Programme melden oft nur „octet-stream“
    let d = await x.holen(); const typ = TYPEN[(/\.([a-z0-9]+)$/i.exec(x.name) || [])[1]?.toLowerCase()];
    if (typ && !/^(image|video|audio)\//.test(d.type)) d = new Blob([d], { type: typ });
    const url = URL.createObjectURL(d);
    if (B === b) b.urls.set(x, url); else URL.revokeObjectURL(url);
    return url;
  }

  const TYPEN = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", "3gp": "video/3gpp", mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", heic: "image/heic", heif: "image/heif" };
  // Als App auf dem iPhone gibt es keinen Download: dort das Teilen-Menü („In Dateien sichern“)
  const istIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  async function sichernAufGeraet(e, url, name) {
    if (!istIphone()) return;
    if (!navigator.canShare) return;
    e.preventDefault();
    try { const d = await (await fetch(url)).blob(); await navigator.share({ files: [new File([d], name, { type: d.type })] }); }
    catch (f) { if (f.name !== "AbortError") window.open(url, "_blank"); }
  }

  /* ---------- Schärfere Kacheln (C205) ----------
     „medium“ ist höchstens 176 px lang, eine Kachel auf dem iPhone braucht rund 350. Die passende Größe wird gleich mit
     der Ordnerliste bestellt, also ohne Einzelabruf je Kachel. Microsoft beschreibt eigene Größen nur für einzelne Dateien;
     lehnt OneDrive sie in der Liste ab oder liefert keine Bilder, gilt bis zum Neuladen wieder „medium“. */
  const KACHEL = "c480x480"; let eigeneGroesse = true;
  const kachelbild = (x) => x.thumbnails?.[0]?.[KACHEL]?.url || vorschau(x, "medium");
  // hole = api des Aufrufers, pfad endet auf „$expand=thumbnails“
  async function mitVorschau(hole, pfad) {
    if (!eigeneGroesse) return hole(pfad);
    let d = null; try { d = await hole(`${pfad}($select=medium,large,${KACHEL})`); } catch (e) { if (![400, 500, 501].includes(e.status)) throw e; }
    const bilder = (d?.value || []).filter((x) => x.file && istBild(x));
    if (d && (!bilder.length || bilder.some(kachelbild))) return d;
    const alt = await hole(pfad); eigeneGroesse = false; return alt;
  }
  // Einzelnes Kachelbild nicht abrufbar: auf „medium“ ausweichen (ein Fehler steigt nicht auf, daher beim Einfangen)
  // Gelten die Adressen aus der Liste nicht mehr (C208), kommt das Bild mit Anmeldung, erst wenn die Kachel in Sicht ist und höchstens 6 zugleich
  const kachelHtml = (x) => { const u = kachelbild(x), m = vorschau(x, "medium"); return `<img src="${escH(u || "data:,")}"${m && m !== u ? ` data-ersatz="${escH(m)}"` : ""}${x.id ? ` data-kachel="${escH(x.id)}"` : ""} alt="" loading="lazy" decoding="async">`; };
  const hatKachel = (x) => !!(kachelbild(x) || (x.id && x.thumbnails?.length));
  const schlange = []; let kachelLaeuft = 0;
  function kachelLaden() {
    while (kachelLaeuft < 6 && schlange.length) {
      const i = schlange.shift(); if (!i.isConnected) continue; kachelLaeuft++;
      const id = i.dataset.kachel; delete i.dataset.kachel;
      window.RB_LADEN.bild(id, KACHEL).catch((e) => { if (e.status === 404 || e.anmelden) throw e; return window.RB_LADEN.bild(id, "medium"); })
        .then((b) => new Promise((f) => { const u = URL.createObjectURL(b); i.onload = i.onerror = () => { URL.revokeObjectURL(u); f(); }; i.loading = "eager"; i.src = u; }), () => {})
        .then(() => { kachelLaeuft--; kachelLaden(); });
    }
  }
  const inSicht = window.IntersectionObserver && new IntersectionObserver((l) => { for (const x of l) if (x.isIntersecting || !x.target.isConnected) { inSicht.unobserve(x.target); schlange.push(x.target); } kachelLaden(); }, { rootMargin: "300px" });
  addEventListener("error", (e) => {
    const i = e.target; if (i?.tagName !== "IMG") return;
    if (i.dataset.ersatz) { const u = i.dataset.ersatz; delete i.dataset.ersatz; i.src = u; } else if (i.dataset.kachel) { if (inSicht) inSicht.observe(i); else { schlange.push(i); kachelLaden(); } }
  }, true);

  /* ---------- Nur einer spielt, das Mikrofon hat Vorrang (C202) ----------
     Jeder Player meldet sich mit { el, halt() } an; halt() heißt Pause: Titel und Stelle bleiben, weiter geht es per ▶.
     Die Mikrofone (Sprachbefehl, Diktat, Kalender) werden an einer Stelle abgefangen, kein Modul muss etwas melden.
     Telefon und andere Apps hält das Handy selbst an, das kommt als gewöhnliche Pause im Player an. */
  const spieler = new Set(); let pausen = 0;   // pausen zählt mit, damit auch ein noch ladender Player still bleibt
  const haltHier = (ausser) => { pausen++; for (const s of spieler) if (s !== ausser) s.halt(); };
  // Liegt ein Modul im Rahmen der Startseite (mantel.js), gilt „nur einer spielt“ für beide zusammen
  function anhalten(ausser) {
    haltHier(ausser);
    try { if (parent !== window) parent.RB_MEDIEN?.haltHier(); else window.RB_MANTEL?.fenster()?.RB_MEDIEN?.haltHier(); } catch {}
  }
  function anmelden(s) {
    const an = () => anhalten(s); spieler.add(s); s.el.addEventListener("play", an);
    return () => { spieler.delete(s); s.el.removeEventListener("play", an); };
  }
  function vorher(klasse, name, wann) {
    const p = klasse?.prototype, alt = p?.[name]; if (typeof alt !== "function" || alt.rbPause) return;
    p[name] = function (...a) { try { if (wann(...a)) anhalten(); } catch {} return alt.apply(this, a); };
    p[name].rbPause = true;
  }
  for (const k of [window.SpeechRecognition, window.webkitSpeechRecognition]) vorher(k, "start", () => true);
  vorher(window.MediaDevices, "getUserMedia", (w) => !!w?.audio);   // Kamera ohne Ton stört nicht

  /* ---------- Zurück-Geste und Zurück-Taste in Ordneransichten (Medien, Musik, Erinnerungen) ----------
     Jede Ordnerebene ist ein Eintrag im Verlauf. Zurück (Wischen vom Rand auf iPhone und Android, Taste, ←)
     geht eine Ebene höher und schließt zuletzt die Ansicht. ansicht: { tiefe(), auf(n), zu() } */
  const ANSICHTEN = ["#dateien", "#musik", "#erinnerungen", "#chat"], gestapelt = [], wege = new Map();   // offene Ansichten, unterste zuerst
  function verlauf(hash, ansicht) {
    let geschoben = !history.state?.rbEbene, wartet = 0, danach = null;   // false: direkt mit dieser Adresse gestartet
    if (location.hash !== hash) { history.pushState(null, "", hash); geschoben = true; }
    gestapelt.push(hash);
    const ende = () => { gestapelt.splice(gestapelt.indexOf(hash), 1); wege.delete(hash); removeEventListener("popstate", zurueckGekommen); ansicht.zu(); };
    function zurueckGekommen() {
      wartet = 0; if (danach) { const f = danach; danach = null; return f(); }
      if (location.hash !== hash) {
        const i = gestapelt.indexOf(location.hash), darueber = ANSICHTEN.includes(location.hash) && (i < 0 || i > gestapelt.indexOf(hash));
        if (!darueber) ende();
        return;
      }
      const t = history.state?.rbTiefe || 1; if (t < ansicht.tiefe()) ansicht.auf(t);
    }
    addEventListener("popstate", zurueckGekommen);
    const weg = {
      // Anderer Bereich der Leiste (C229): tritt an die Stelle dieser Ansicht, Zurück führt also nicht durch alle besuchten Bereiche
      wechseln(neu) {
        if (Date.now() - wartet < 600) return;
        if (neu === hash) { if (ansicht.tiefe() > 1) weg.zuTiefe(1); return; }
        // Liegt der Bereich schon darunter (Musik über die kleine Leiste geöffnet): dorthin zurück
        if (gestapelt.includes(neu)) {
          addEventListener("popstate", () => setTimeout(() => { const o = gestapelt[gestapelt.length - 1]; if (o && o !== neu) wege.get(o)?.wechseln(neu); }), { once: true });
          return weg.zuTiefe(0);
        }
        const tausch = () => { history.replaceState(history.state?.rbEbene ? history.state : null, "", neu); ende(); BEREICHE.find(([h]) => h === neu)[3](); };
        const t = ansicht.tiefe(); if (t < 2) return tausch();
        danach = tausch; wartet = Date.now(); history.go(1 - t);
        if (window.RB_MANTEL?.offen()) setTimeout(() => { if (danach === tausch) { danach = null; wartet = 0; tausch(); } }, 500);
      },
      tiefer: () => history.pushState({ rbTiefe: ansicht.tiefe() }, ""),
      // n = Zieltiefe, 0 = Ansicht schließen
      zuTiefe(n) {
        if (Date.now() - wartet < 600) return;
        if (!n && !geschoben) { history.replaceState(history.state?.rbEbene ? history.state : null, "", location.pathname + location.search); return ende(); }
        wartet = Date.now(); history.go(n - ansicht.tiefe());
        // Über einem Modul im Rahmen (mantel.js) teilen sich beide den Verlauf: Kam das Zurück beim Modul an, hier selbst schließen
        if (window.RB_MANTEL?.offen()) setTimeout(() => {
          if (!wartet || location.hash !== hash) return; wartet = 0;
          if (n) ansicht.auf(n); else { history.replaceState(null, "", location.pathname + location.search); ende(); }
        }, 500);
      },
    };
    wege.set(hash, weg); return weg;
  }

  /* ---------- Leiste unten wie im Kalender (C229): Maße und Farben entsprechen .nav und .kopf der Module ---------- */
  function leiste(box, hash) {
    if (!document.getElementById("med-nav-stil")) {
      const st = document.createElement("style"); st.id = "med-nav-stil";
      st.textContent = `
      .med-nav { flex: none; display: grid; grid-template-columns: repeat(3, 1fr); background: var(--flaeche); border-top: 1px solid var(--linie); padding: 4px 4px calc(4px + env(safe-area-inset-bottom, 0px)); }
      .med-nav a { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 52px; padding: 6px 0 4px; box-sizing: border-box; border-radius: 12px; color: var(--text-2); font-size: 13px; font-weight: 500; text-decoration: none; }
      .med-nav svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
      .med-nav a[aria-current] { color: var(--akzent); } .med-nav a[aria-current] svg { stroke-width: 2.1; }
      .med-nav a:focus-visible { outline: 2px solid var(--akzent); outline-offset: -2px; }
      .med-oben { display: flex; align-items: center; gap: 10px; padding: calc(env(safe-area-inset-top, 0px) + 7px) 16px 6px; }
      .med-oben h2 { flex: 1; min-width: 0; margin: 0; font-size: 22px; font-weight: 600; letter-spacing: -.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .med-oben button { flex: none; width: 44px; height: 44px; padding: 0; border: 1px solid var(--linie); border-radius: 10px; background: var(--flaeche); color: var(--text); font: inherit; font-size: 18px; cursor: pointer; }
      @media (max-height: 480px) { .med-nav a { flex-direction: row; gap: 8px; min-height: 44px; padding: 0; } }`;
      document.head.appendChild(st);
    }
    const n = document.createElement("nav"); n.className = "med-nav"; n.setAttribute("aria-label", "Bereiche");
    n.innerHTML = BEREICHE.map(([h, t, d]) => `<a href="${h}"${h === hash ? ` aria-current="page"` : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span>${escH(t)}</span></a>`).join("");
    n.addEventListener("click", (e) => { const a = e.target.closest("a"); if (!a) return; e.preventDefault(); wege.get(hash)?.wechseln(a.getAttribute("href")); });
    box.appendChild(n);
  }

  /* ---------- Gemerkte Stelle je Video ---------- */
  const stellen = () => { try { return JSON.parse(localStorage.getItem(STELLEN)) || {}; } catch { return {}; } };
  function merken(x, sek, laenge) {
    if (!x.id || !isFinite(laenge)) return;
    const s = stellen(); delete s[x.id];                       // neu hinten anhängen, damit die ältesten zuerst wegfallen
    if (sek > 30 && sek < laenge - Math.max(20, laenge * 0.03)) s[x.id] = Math.floor(sek);
    const k = Object.keys(s); for (const alt of k.slice(0, Math.max(0, k.length - 200))) delete s[alt];
    try { localStorage.setItem(STELLEN, JSON.stringify(s)); } catch {}
  }

  function stil() {
    if (document.getElementById("med-stil")) return;
    const st = document.createElement("style"); st.id = "med-stil";
    st.textContent = `
      .med { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; background: var(--grund); color: var(--text); }
      .med button { font: inherit; color: var(--text); cursor: pointer; }
      .med-flaeche { flex: 1; overflow: auto; overscroll-behavior: contain; padding: 12px max(16px, env(safe-area-inset-right)) 12px max(16px, env(safe-area-inset-left)); }
      .med-innen { max-width: 960px; margin: 0 auto; }
      .med-fuss { border-top: 1px solid var(--linie); background: var(--flaeche); }
      .med-werkzeug { display: flex; gap: 8px; max-width: 720px; margin: 0 auto; padding: 8px 16px; }
      .med-werkzeug button { flex: 1 1 auto; min-height: 48px; padding: 0 10px; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche-2); font-weight: 600; }
      .med-gross .fern { width: min(100% - 32px, 520px); text-align: center; }
      .med-gross .fern p { margin: 0 0 18px; font-size: 17px; line-height: 1.45; overflow-wrap: anywhere; }
      .med-gross .fern input { width: 100%; height: 44px; margin: 0; accent-color: #fff; }
      .med-gross .fern .zeit { display: flex; justify-content: space-between; margin-bottom: 18px; font-size: 14px; font-variant-numeric: tabular-nums; }
      .med-gross .fern .steuer { display: flex; gap: 10px; }
      .med-gross .fern .steuer button { flex: 1; min-height: 64px; font-size: 17px; }
      .med-info { color: var(--text-2); font-size: 14.5px; line-height: 1.5; }
      .med-liste { list-style: none; margin: 0 0 14px; padding: 0; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); overflow: hidden; }
      .med-liste li + li { border-top: 1px solid var(--linie); }
      .med-liste button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 8px 14px; border: 0; background: none; text-align: left; }
      .med-liste .t { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .med-liste .ordner { font-weight: 600; }
      .med-liste small { flex: none; font-size: 13px; color: var(--text-2); }
      .med-raster { display: grid; grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: 3px; margin-bottom: 14px; }
      .med-raster button { position: relative; aspect-ratio: 1; padding: 0; border: 0; border-radius: 4px; overflow: hidden; background: var(--flaeche-2); }
      .med-raster img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .med-raster .ohne { display: grid; place-items: center; width: 100%; height: 100%; padding: 4px; font-size: 12px; color: var(--text-2); overflow-wrap: anywhere; }
      .med-raster .v { position: absolute; right: 4px; bottom: 4px; padding: 1px 6px; border-radius: 8px; background: rgba(0,0,0,.6); color: #fff; font-size: 11.5px; }
      .med-gross { width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left); box-sizing: border-box; border: 0; background: #000; color: #fff; }
      .med-gross[open] { display: flex; flex-direction: column; }
      .med-gross .leiste, .med-gross .tasten { display: flex; align-items: center; gap: 8px; }
      .med-gross .leiste { padding: max(8px, env(safe-area-inset-top)) 10px 8px; }
      .med-gross .leiste span { flex: 1; min-width: 0; font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .med-gross .tasten { padding: 8px 10px max(10px, env(safe-area-inset-bottom)); }
      .med-gross .tasten { position: relative; }
      .med-gross .tasten button { flex: 1; font-size: 22px; }
      .med-gross .tasten [data-sichern] { flex: 2; font-size: 15px; }
      .med-gross .marke { position: absolute; left: 10px; bottom: 100%; padding: 3px 9px; border-radius: 8px; background: #000; color: #fff; border: 1px solid rgba(255,255,255,.3); font-size: 13px; pointer-events: none; }
      .med-gross .tafel { position: absolute; left: 10px; right: 10px; bottom: 100%; z-index: 1; padding: 12px; border: 1px solid rgba(255,255,255,.3); border-radius: 12px; background: #1c1c1e; font-size: 15px; line-height: 1.45; }
      .med-gross .tafel p { margin: 0 0 10px; }
      .med-gross .tafel div { display: flex; flex-wrap: wrap; gap: 8px; }
      .med-gross .tafel button, .med-gross .tafel a { flex: 1 1 auto; font-size: 15px; }
      .med-gross button, .med-gross a { min-width: 44px; min-height: 48px; border: 1px solid rgba(255,255,255,.3); border-radius: 10px; background: rgba(255,255,255,.08); color: #fff; font: inherit; text-decoration: none; display: inline-grid; place-items: center; padding: 0 10px; cursor: pointer; }
      .med-gross button:disabled { opacity: .35; }
      .med-gross [hidden] { display: none; }
      .med-gross .buehne { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; container-type: size; touch-action: none; overscroll-behavior: contain; }
      .med-gross img, .med-gross video { max-width: 100%; max-height: 100%; object-fit: contain; }
      .med-gross video { width: 100%; height: 100%; }
      .med-gross audio { width: min(100% - 24px, 560px); }
      .med-gross .buehne.nah { display: flex; overflow: auto; }
      .med-gross .nah img { flex: none; margin: auto; max-width: none; max-height: none; }
      .med-gross img { -webkit-touch-callout: default; -webkit-user-select: none; user-select: none; }
      .med-gross .hinweis a { margin-top: 14px; padding: 0 16px; }
      .med-gross .hinweis { padding: 20px; text-align: center; line-height: 1.5; }
      .med-gross:not(.lauf) [data-tempo], .med-gross.lauf [data-sichern], .med-gross.lauf [data-zoom] { display: none; }
      .med-gross .tasten [data-show] { flex: 2; font-size: 16px; } .med-gross .tasten [data-tempo] { font-size: 16px; }
      .med-gross.lauf .leiste, .med-gross.lauf .tasten { position: absolute; left: 0; right: 0; z-index: 1; background: rgba(0,0,0,.6); transition: opacity .3s; }
      .med-gross.lauf .leiste { top: 0; } .med-gross.lauf .tasten { bottom: 0; }
      .med-gross.lauf.ruhig .leiste, .med-gross.lauf.ruhig .tasten { opacity: 0; pointer-events: none; }
      @media (prefers-reduced-motion: no-preference) { .med-gross.lauf .buehne img { animation: med-ein .7s ease-out; } }
      @keyframes med-ein { from { opacity: 0; } }`;
    document.head.appendChild(st);
  }

  /* ---------- Betrachter (Fotos, Videos, einzelne Tondateien) ---------- */
  let B = null;   // { el, liste, i, mehr, sichern, urls, stand, bilder, abmelden }
  function zeigen(liste, i = 0, { mehr, diashow, ende } = {}) {
    stil(); if (B) schliessen();
    const el = document.createElement("dialog"); el.className = "med-gross"; el.setAttribute("aria-label", "Großansicht");
    el.innerHTML = `<div class="leiste"><button type="button" data-zu aria-label="Zurück">←</button><span></span><button type="button" data-zoom hidden></button><button type="button" data-tv hidden>TV</button><a data-od target="_blank" rel="noopener">OneDrive</a></div>
      <div class="buehne"></div><div class="tasten"><span class="marke" role="status" hidden></span><div class="tafel" role="alert" hidden></div><button type="button" data-vor aria-label="Vorheriges">‹</button><button type="button" data-show hidden></button><button type="button" data-tempo hidden></button><button type="button" data-sichern hidden>Original sichern</button><button type="button" data-nach aria-label="Nächstes">›</button></div>`;
    document.body.appendChild(el);
    B = { el, liste, i, mehr, sichern: null, ohneStrom: new Set(), urls: new Map(), stand: new Map(), bilder: new Map(), abmelden: null, stufe: 1, breite: 0, orig: null, sicher: null, finger: 0, nachFinger: null, ende, scharf: null, show: diashow ? { an: true, uhr: 0, leiste: 0, pech: 0, wach: null } : null };
    el.addEventListener("close", () => { if (B?.el === el) beendet(); });   // auch über die Zurück-Geste (gemeinsam.js); kommt verspätet, darf keinen neueren Betrachter treffen
    el.querySelector("[data-zu]").addEventListener("click", schliessen);
    el.querySelector("[data-vor]").addEventListener("click", () => blaettern(-1));
    el.querySelector("[data-nach]").addEventListener("click", () => blaettern(1));
    el.querySelector("[data-zoom]").addEventListener("click", () => zoom());
    el.querySelector("[data-sichern]").addEventListener("click", originalSichern);
    if (window.RB_FERNSEHER) { const t = el.querySelector("[data-tv]"); t.hidden = false; t.addEventListener("click", () => RB_FERNSEHER.oeffnen()); tvKnopf(el); }
    el.querySelector(".buehne").addEventListener("dblclick", (e) => { if (e.target.tagName === "IMG") zoom(undefined, e.clientX, e.clientY); });
    el.addEventListener("keydown", (e) => {
      if (B?.show?.an) leisteZeigen(B);
      if (e.target.closest("video, audio, input")) return;   // Pfeile spulen im Video
      if (e.key === " " && B?.show && !e.target.closest("button, a")) { e.preventDefault(); showSetzen(B, !B.show.an); }
      if (e.key === "ArrowRight") blaettern(1); else if (e.key === "ArrowLeft") blaettern(-1);
    });
    schieben(el.querySelector(".buehne"), { nah: () => !!B && B.el === el && B.stufe > 1 });   // vor gesten(): meldet über preventDefault, dass ein Tippen nur das Ausrollen anhielt
    gesten(el, el.querySelector(".buehne"));
    if (diashow) showEinrichten(B);
    el.showModal(); if (diashow) el.querySelector("[data-show]").focus();   // Leertaste hält an, statt zu schließen
    malen();
  }
  function beendet() { if (!B) return; const b = B; raeumen(); window.RB_FERNSEHER?.leeren(); B = null; if (b.show) { clearTimeout(b.show.leiste); b.show.an = false; wachHalten(b); } b.ende?.(); bilderRaeumen(b, []); b.urls.forEach((u) => URL.revokeObjectURL(u)); b.el.remove(); }
  function schliessen() { if (!B) return; B.el.close(); beendet(); }
  // Foto stufenlos vergrößern (Knopf, Doppeltipp, zwei Finger), z. B. um ein abfotografiertes Schreiben zu lesen.
  // (mx, my) ist die Stelle, die unter dem Finger stehen bleibt.
  function zoom(s = B.stufe > 1 ? 1 : 2.5, mx, my) {
    const f = B.el.querySelector(".buehne"), k = B.el.querySelector("[data-zoom]"), img = f.querySelector("img");
    s = img ? Math.max(1, Math.min(6, s)) : 1;
    if (s > 1 && B.show?.an) showSetzen(B, false);   // wer genauer hinsieht, dem läuft das Bild nicht weg
    const r = f.getBoundingClientRect(), vor = img?.getBoundingClientRect(); mx ??= r.left + r.width / 2; my ??= r.top + r.height / 2;
    if (img && B.stufe === 1) B.breite = vor.width;
    const ax = img && (mx - vor.left) / vor.width, ay = img && (my - vor.top) / vor.height;
    B.stufe = s; f.classList.toggle("nah", s > 1); if (img) img.style.width = s > 1 ? B.breite * s + "px" : img.rbBreite || "";
    k.textContent = s > 1 ? "−" : "+"; k.setAttribute("aria-label", s > 1 ? "Verkleinern" : "Vergrößern");
    if (s > 1) { const n = img.getBoundingClientRect(); f.scrollLeft += n.left + ax * n.width - mx; f.scrollTop += n.top + ay * n.height - my; }
  }
  /* Gesten, gleich auf iPhone und Android: seitlich wischen = blättern, nach unten wischen = schließen,
     zwei Finger oder Doppeltipp = zoomen. Der Bildschirmrand bleibt der Zurück-Geste des Systems. */
  // Nur Finger auf der Fläche zählen, nicht der Daumen auf der Knopfleiste (C258)
  const fingerAuf = (f, e) => [...e.touches].filter((t) => f.contains(t.target));
  function gesten(el, buehne) {
    let g = null, tipp = null;
    // Solange ein Finger aufliegt, wird das Bild nicht getauscht: Die laufende Geste hängt am alten Bild
    const finger = (e) => { if (!B) return; B.finger = e.touches.length; if (!B.finger && B.nachFinger) { const f = B.nachFinger; B.nachFinger = null; setTimeout(f); } };
    for (const n of ["touchstart", "touchend", "touchcancel"]) buehne.addEventListener(n, finger, { passive: true });
    const abstand = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const erlaubt = (e, t) => {
      const v = e.target.closest("video");
      if (e.target.closest("audio, button, a, input") || t.clientX < 24 || t.clientX > innerWidth - 24 || document.fullscreenElement) return false;
      return !v || t.clientY < v.getBoundingClientRect().bottom - 110;   // unten liegt der Laufbalken
    };
    buehne.addEventListener("touchstart", (e) => {
      const t = fingerAuf(buehne, e);
      if (t.length === 2 && buehne.querySelector("img")) g = { zwei: abstand(t) || 1, stufe: B.stufe };
      else g = t.length === 1 && erlaubt(e, t[0]) ? { x: t[0].clientX, y: t[0].clientY } : null;
    }, { passive: true });
    buehne.addEventListener("touchmove", (e) => {
      const t = g?.zwei ? fingerAuf(buehne, e) : []; if (t.length < 2) return;
      e.preventDefault(); zoom(g.stufe * abstand(t) / g.zwei, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
    }, { passive: false });
    buehne.addEventListener("touchend", (e) => {
      const h = g; if (!h) return; g = null;
      if (h.zwei) { if (B.stufe < 1.1) zoom(1); return; }
      const t = e.changedTouches[0], dx = t.clientX - h.x, dy = t.clientY - h.y;
      if (Math.hypot(dx, dy) < 10) {
        if (e.target.tagName !== "IMG" || e.defaultPrevented) return;
        if (tipp && Date.now() - tipp.zeit < 320 && Math.hypot(t.clientX - tipp.x, t.clientY - tipp.y) < 40) { e.preventDefault(); tipp = null; zoom(undefined, t.clientX, t.clientY); }
        else tipp = { zeit: Date.now(), x: t.clientX, y: t.clientY };
      } else if (B.stufe > 1) return;
      else if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) blaettern(dx < 0 ? 1 : -1);
      else if (dy > 90 && dy > 1.5 * Math.abs(dx)) schliessen();
    });
    buehne.addEventListener("touchcancel", () => { g = null; });
    el.addEventListener("gesturestart", (e) => e.preventDefault());   // iOS: nicht die ganze Seite zoomen
  }
  /* Vergrößertes Dokument mit einem Finger frei verschieben (C258), gleich für Fotos und PDFs, auch in Kalender und Büro.
     Der Browser allein hält oft eine Richtung fest und lässt den nach dem Zoomen liegen gebliebenen Finger wirkungslos.
     nah() = vergrößert; stufe() und zoom(s, x, y) = Zoomen mit zwei Fingern, falls der Aufrufer es nicht selbst macht.
     Nicht vergrößert bleibt alles beim Alten (blättern, scrollen). Bei „nah“ braucht die Fläche touch-action: none. */
  function schieben(f, { nah, stufe, zoom }) {
    let g = null, zwei = null, lauf = 0, rollte = false;
    const halt = () => { cancelAnimationFrame(lauf); lauf = 0; };
    const beginn = (t, los) => { g = { id: t.identifier, x: t.clientX, y: t.clientY, l: f.scrollLeft, o: f.scrollTop, los, rest: los, seit: performance.now(), spur: [] }; };
    const abstand = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    f.addEventListener("touchstart", (e) => {
      const t = fingerAuf(f, e); rollte = !!lauf && t.length === 1; halt(); g = zwei = null;
      if (t.length === 2 && zoom) zwei = { a: abstand(t) || 1, s: stufe() };
      else if (t.length === 1 && nah()) beginn(t[0], false);
    }, { passive: true });
    f.addEventListener("touchmove", (e) => {
      const auf = fingerAuf(f, e);
      if (zwei && auf.length === 2) {
        e.preventDefault(); const [a, b] = auf;
        return zoom(zwei.s * abstand(auf) / zwei.a, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      }
      if (!g || !nah() || auf.length !== 1 || auf[0].identifier !== g.id) return;
      const t = auf[0];
      if (!g.los) { if (Math.hypot(t.clientX - g.x, t.clientY - g.y) < 6) return; g.los = true; }   // Antippen bleibt Antippen
      if (e.cancelable) e.preventDefault();
      f.scrollLeft = g.l - (t.clientX - g.x); f.scrollTop = g.o - (t.clientY - g.y);
      g.spur.push([e.timeStamp, t.clientX, t.clientY]); if (g.spur.length > 6) g.spur.shift();
    }, { passive: false });
    f.addEventListener("touchend", (e) => {
      const h = g, auf = fingerAuf(f, e); g = zwei = null;
      if (auf.length === 1 && nah()) return beginn(auf[0], true);   // nach dem Zoomen mit dem liegenden Finger weiter
      if (auf.length || !h) return;
      if (rollte && !h.los && e.cancelable) e.preventDefault();   // Tippen hat nur das Ausrollen angehalten: kein Link, kein Doppeltipp
      if (h.spur.length < 2) return;
      const ende = h.spur[h.spur.length - 1];
      if (h.rest && (performance.now() - h.seit < 150 || Math.hypot(ende[1] - h.x, ende[2] - h.y) < 24)) return;   // zweiter Finger nur kurz nach dem ersten abgehoben: Ausschnitt bleibt stehen
      const a = h.spur[0], b = h.spur[h.spur.length - 1], dt = b[0] - a[0];
      if (e.timeStamp - b[0] < 60 && dt > 0) gleiten((a[1] - b[1]) / dt, (a[2] - b[2]) / dt);
    });
    f.addEventListener("touchcancel", () => { g = zwei = null; });
    // Ausrollen nach dem Loslassen (Geschwindigkeit in Bildpunkten je Millisekunde)
    function gleiten(vx, vy) {
      let zeit = performance.now(), x = f.scrollLeft, y = f.scrollTop;
      const schritt = (jetzt) => {
        const dt = Math.min(40, Math.max(0, jetzt - zeit)), k = Math.exp(-dt / 325); zeit = jetzt; lauf = 0;
        if (!f.isConnected || !nah() || Math.abs(f.scrollLeft - x) > 2 || Math.abs(f.scrollTop - y) > 2) return;   // am Rand oder inzwischen anders bewegt
        x += vx * dt; y += vy * dt; vx *= k; vy *= k;
        const mx = f.scrollWidth - f.clientWidth, my = f.scrollHeight - f.clientHeight;
        if (x < 0 || x > mx) { x = Math.max(0, Math.min(mx, x)); vx = 0; }
        if (y < 0 || y > my) { y = Math.max(0, Math.min(my, y)); vy = 0; }
        f.scrollLeft = x; f.scrollTop = y;
        if (Math.hypot(vx, vy) > .03) lauf = requestAnimationFrame(schritt);
      };
      if (Math.hypot(vx, vy) > .1) lauf = requestAnimationFrame(schritt);
    }
  }
  // Größe ändern, ohne dass die Stelle (x, y) unter dem Finger wegrutscht. blaetter = Seiten untereinander, aendern() setzt die neue Größe
  function stelleHalten(f, blaetter, x, y, aendern) {
    let b = null, r = null;
    for (const s of blaetter) { const q = s.getBoundingClientRect(); if (!b || q.top <= y) { b = s; r = q; } else break; }
    aendern(); if (!b || !r.width || !r.height) return;
    const n = b.getBoundingClientRect();
    f.scrollLeft += n.left + (x - r.left) / r.width * n.width - x; f.scrollTop += n.top + (y - r.top) / r.height * n.height - y;
  }
  function blaettern(d) { const n = B.i + d; if (n < 0 || n >= B.liste.length) return; B.i = n; malen(); }
  // Laufendes Video sauber beenden: Stelle sichern, Datenstrom freigeben
  function raeumen() {
    clearTimeout(B.show?.uhr); B.scharf = B.fern = null; B.filmAb?.abort(); B.filmAb = null;
    B.sichern?.(); B.sichern = null; B.abmelden?.(); B.abmelden = null;
    B.fotoAb?.abort(); originalWeg(B); sichernEnde(B); marke(B, "");
    const v = B.el.querySelector("video, audio"); if (v) { v.pause(); v.removeAttribute("src"); v.load(); }
    if (B.show) for (const [x, u] of B.urls) { URL.revokeObjectURL(u); B.urls.delete(x); }   // läuft stundenlang: ganz geladene Videos nicht ansammeln
    if (B.poster) { URL.revokeObjectURL(B.poster); B.poster = ""; }
    window.RB_MUSIK?.sitzung?.();   // Sperrbildschirm wieder der Musik geben
  }
  async function malen() {
    raeumen(); zoom(1); bilderRaeumen(B, B.liste.slice(Math.max(0, B.i - 1), B.i + 1 + VORAUS), B.liste[B.i]);
    const b = B, i = b.i, x = b.liste[i]; b.gezeigt = false; if (b.show?.an) takt(b, STILLSTAND);   // hängt das Laden, geht es trotzdem weiter
    const q = (s) => b.el.querySelector(s), buehne = q(".buehne");
    const aktuell = () => B === b && b.i === i;
    // Anhänge lassen sich bei unbekanntem Format herunterladen; Dateien aus OneDrive dort öffnen
    const hinweis = (t) => {
      if (!aktuell()) return;
      if (b.show?.an) { if (++b.show.pech >= 5) showSetzen(b, false); else takt(b, 3); }   // nicht abspielbar: weiter, nach fünf Fehlern in Folge anhalten
      const u = b.urls.get(x); knoepfe();
      buehne.innerHTML = `<p class="hinweis">${escH(t)}${u ? `<br><a href="${escH(u)}" download="${escH(x.name)}">Datei herunterladen</a>` : ""}</p>`;
      if (u) buehne.querySelector("a").addEventListener("click", (e) => sichernAufGeraet(e, u, x.name));
    };
    const knoepfe = () => { q("[data-od]").hidden = !x.webUrl; if (x.webUrl) q("[data-od]").href = x.webUrl; q("[data-zoom]").hidden = !buehne.querySelector("img"); };
    q(".leiste span").textContent = [datumText(x), x.name].filter(Boolean).join(" · ") + (b.liste.length > 1 && !b.show ? `  (${i + 1}/${b.liste.length})` : "");
    q("[data-vor]").disabled = i === 0; q("[data-nach]").disabled = i === b.liste.length - 1; for (const k of ["[data-vor]", "[data-nach]"]) q(k).hidden = b.liste.length < 2;
    q("[data-sichern]").hidden = !((x.id || x.finden || x.holen) && (istBild(x) || istVideo(x))); q(".tasten").hidden = !b.show && b.liste.length < 2 && q("[data-sichern]").hidden;
    buehne.innerHTML = `<p class="hinweis">Wird geladen …</p>`; knoepfe();
    // Nächste Seite nachladen; die Liste gehört dem Aufrufer und wächst mit
    if (b.mehr && i >= b.liste.length - 3) Promise.resolve(b.mehr()).then(() => { if (B === b) vorladen(b); if (B === b) q("[data-nach]").disabled = b.i === b.liste.length - 1; }, () => {});
    try {
      if (!x.id && x.finden) { x.id = await x.finden(); if (!aktuell()) return; }
      const tv = window.RB_FERNSEHER?.verbunden(); // Diashow auf dem Fernseher: Die Zeit je Foto zählt erst, wenn er es zeigt
      if (tv && istBild(x)) RB_FERNSEHER.zeigen(x, { api, angaben, adresse }, { stand: (s) => { if (aktuell() && b.show?.an) takt(b, s.fehler ? 3 : sekunden()); } });
      await (istBild(x) ? foto : tv && istVideo(x) ? fernbedienung : abspieler)(x, buehne, aktuell, hinweis); if (aktuell()) knoepfe();
      if (aktuell() && b.show && buehne.querySelector("img")) { b.show.pech = 0; if (b.show.an && !tv) takt(b, sekunden()); }
    } catch (e) { hinweis(e.offline ? "Keine Verbindung – Medien gibt es nur online." : e.status === 404 ? "Datei nicht gefunden – evtl. verschoben oder gelöscht." : e.message); }
  }
  /* Vorladen (C203): die nächsten 5 Fotos und das vorherige, in der verkleinerten Fassung der Großansicht, einzeln
     nacheinander und erst, wenn das angezeigte da ist. Nur im Arbeitsspeicher; Videos, GIFs und Anhänge nie. */
  const VORAUS = 5;
  // Bild mit Anmeldung holen: 2048 px, sonst „large“. Liefert OneDrive die große Fassung zweimal nicht, wird sie bis zum Neuladen nicht mehr versucht
  let grossPech = 0;
  async function gross(x, signal) {
    if (grossPech < 2) try { const b = await window.RB_LADEN.bild(x.id, "c2048x2048", { signal }); grossPech = 0; return b; }
    catch (e) { if (e.name === "AbortError" || e.anmelden || navigator.onLine === false) throw e; if (e.status !== 404) grossPech++; }
    return window.RB_LADEN.bild(x.id, "large", { signal });
  }
  // quelle = Blob oder Adresse. Ist das Bild da, braucht es die Blob-Adresse nicht mehr
  const bildSetzen = (img, quelle) => new Promise((f) => {
    const u = quelle instanceof Blob ? URL.createObjectURL(quelle) : "", fertig = (ok) => () => { if (u) URL.revokeObjectURL(u); f(ok); };
    img.onload = fertig(true); img.onerror = fertig(false); img.src = u || quelle;
  });
  // Alles außerhalb von „behalten“ verwerfen, ebenso noch Ladendes, das gerade nicht gebraucht wird
  function bilderRaeumen(b, behalten, jetzt) { for (const [x, v] of b.bilder) if (!behalten.includes(x) || (!v.da && x !== jetzt)) { b.bilder.delete(x); v.weg = true; v.abbruch?.abort(); if (!v.da) { v.img.removeAttribute("src"); v.img.onerror?.(); } v.ende(false); } }   // onerror: abgebrochene Bilder melden sich nicht mehr, ihre Blob-Adresse bliebe sonst liegen (C251)
  async function vorladen(b) {
    if (B !== b || !b.gezeigt || [...b.bilder.values()].some((v) => !v.da)) return;
    const i = b.i, x = [...b.liste.slice(i + 1, i + 1 + VORAUS), ...b.liste.slice(Math.max(0, i - 1), i)].find((y) => y.id && !b.pech?.has(y) && istBild(y) && !/\.gif$/i.test(y.name) && !privat(y) && !b.bilder.has(y)); if (!x) return;
    const v = { img: new Image(), da: false, weg: false, abbruch: new AbortController() }; v.fertig = new Promise((f) => { v.ende = f; }); b.bilder.set(x, v);
    try {
      const quelle = await gross(x, v.abbruch.signal); if (v.weg) return;
      v.img.alt = datumText(x) || x.name; bildSetzen(v.img, quelle).then(v.ende);
      v.da = await v.fertig;
    } catch {}
    if (v.weg) return;
    if (!v.da) { b.bilder.delete(x); (b.pech ||= new Set()).add(x); v.ende(false); }
    vorladen(b);
  }
  async function foto(x, buehne, aktuell, hinweis) {
    // GIF im Original, damit es sich bewegt; sonst zuerst Microsofts Vorschaubild, das auch HEIC und TIFF anzeigbar macht
    const b = B, { signal } = b.fotoAb = new AbortController();
    // Laufende Diashow: Die Fassung mit 2048 px genügt, das Original (oft 5 bis 10 MB) kommt erst beim Anhalten
    b.scharf = () => { b.scharf = null; original(x, b, aktuell); }; const scharf = () => { if (!b.show?.an) b.scharf?.(); };
    const orig = async () => { const a = await angaben(x); try { return await originalHolen(x, { signal, max: ORIGINAL_MAX, alt: a.url }); } catch (e) { if (a.url && e.name === "TypeError") return a.url; throw e; } };
    const liste = async () => vorschau(x, "large"), quellen = !x.id ? [() => adresse(x)] : /\.gif$/i.test(x.name) ? [orig, liste] : [() => gross(x, signal), liste, orig];
    const v = b.bilder.get(x);
    if (v && await v.fertig) { if (aktuell()) { vorschauZeigen(x, buehne, v.img); b.gezeigt = true; vorladen(b); scharf(); } return; }
    if (!aktuell()) return;
    for (const hole of quellen) {
      let url = ""; try { url = await hole(); } catch (e) { if (e.offline || !x.id || hole === quellen[quellen.length - 1]) throw e; }
      if (!aktuell()) return;
      if (!url) continue;
      const img = new Image(); img.alt = datumText(x) || x.name;
      const ok = await bildSetzen(img, url);
      if (!aktuell()) return;
      if (ok) {
        const klein = !!x.id && hole !== orig;
        if (klein) vorschauZeigen(x, buehne, img); else buehne.replaceChildren(img);
        b.gezeigt = true;
        if (klein) b.bilder.set(x, { img, da: true, ende() {}, fertig: Promise.resolve(true) });   // für den Weg zurück
        if (!klein) b.scharf = null; vorladen(b); if (klein) scharf(); return;
      }
    }
    hinweis(!x.id ? "Dieses Bildformat kann der Browser nicht direkt öffnen (z. B. HEIC). Aus OneDrive wird es angezeigt." : "Keine Vorschau. Oben auf „OneDrive“ tippen.");
  }
  /* ---------- Original in der Großansicht (C205) ----------
     Nur für das gerade offene Foto, nie im Voraus. Es ersetzt die Vorschau an gleicher Stelle, in gleicher Größe und Zoomstufe.
     Beim Weiterblättern wird das Laden abgebrochen und der Speicher freigegeben. */
  const ORIGINAL_NACH = 250, ORIGINAL_MAX = 80 * 1048576, SICHERN_MAX = 200 * 1048576;
  const unlesbar = new Set();   // Formate, die dieses Gerät nicht anzeigt (HEIC auf Android, TIFF): nur einmal probieren
  const endung = (x) => (/\.([a-z0-9]+)$/i.exec(x.name) || [])[1]?.toLowerCase() || "";
  const marke = (b, t) => { const m = b.el.querySelector(".marke"); m.textContent = t; m.hidden = !t; };

  // Vorschau von Anfang an so groß anlegen, wie das Original erscheinen wird; dann springt beim Tausch nichts
  function vorschauZeigen(x, buehne, img) {
    const w = img.naturalWidth, h = img.naturalHeight, lang = Math.max(x.image?.width || 0, x.image?.height || 0);
    if (w && h) img.rbBreite = `min(100cqw, ${(w / h * 100).toFixed(4)}cqh, ${Math.round(w * Math.max(1, lang / Math.max(w, h)))}px)`;
    img.style.width = img.rbBreite || ""; buehne.replaceChildren(img);
  }

  // Unveränderte Datei in den Arbeitsspeicher holen
  async function originalHolen(x, { signal, max, fort, alt = "" }) {
    const res = x.id ? await window.RB_LADEN.datei({ id: x.id, "@microsoft.graph.downloadUrl": alt }, { signal }) : await fetch(await adresse(x), { signal });
    return window.RB_LADEN.lesen(res, { max, fort, typ: TYPEN[endung(x)] || (res.headers.get("content-type") || "").split(";")[0] || mime(x) });
  }

  function originalWeg(b) {
    const o = b.orig; if (!o) return; b.orig = null; b.nachFinger = null; o.weg = true; o.abbruch.abort();
    if (o.img) { o.img.onload = o.img.onerror = null; o.img.removeAttribute("src"); }
    if (o.url) URL.revokeObjectURL(o.url); o.blob = null;
  }
  async function original(x, b, aktuell) {
    originalWeg(b); if (!aktuell() || !x.id) return;
    const o = b.orig = { x, abbruch: new AbortController(), blob: null, daten: null, img: null, url: "", weg: false };
    const bleibt = () => { if (!o.weg) marke(b, "Vorschau"); };
    if (unlesbar.has(endung(x)) || x.size > ORIGINAL_MAX) return bleibt();
    marke(b, "Original wird geladen …");
    // daten: das Original als Blob oder null; „Original sichern“ hängt sich hier an, statt ein zweites Mal zu laden
    let direkt = "";
    o.daten = (async () => {
      await new Promise((f) => setTimeout(f, ORIGINAL_NACH)); if (o.weg) return null;   // zügiges Blättern lädt nichts
      const a = await angaben(x); if (o.weg || a.groesse > ORIGINAL_MAX) return null;
      try { return await originalHolen(x, { signal: o.abbruch.signal, max: ORIGINAL_MAX, alt: a.url }); }
      catch (e) { if (!o.weg && e.name === "TypeError") direkt = a.url; return null; }   // Abruf gesperrt (CORS): Ein Bild darf der Browser trotzdem laden
    })().catch(() => null);
    const blob = await o.daten; if (o.weg) return;
    if (!blob && !direkt) return bleibt();
    o.blob = blob; if (blob) o.url = URL.createObjectURL(blob);
    const img = o.img = new Image(); img.alt = datumText(x) || x.name;
    let ok = await new Promise((f) => { img.onload = () => f(img.naturalWidth > 0); img.onerror = () => f(false); img.src = o.url || direkt; });
    if (ok && !o.weg && img.decode) ok = await img.decode().then(() => true, () => false);   // erst fertig entpackt tauschen, sonst blitzt es
    if (o.weg) return;
    if (!ok) {
      if (blob && !/^(jpe?g|png|webp)$/.test(endung(x))) unlesbar.add(endung(x));
      if (o.url) { URL.revokeObjectURL(o.url); o.url = ""; } o.img = null; return bleibt();
    }
    const tauschen = () => {
      if (o.weg || !aktuell()) return;
      const buehne = b.el.querySelector(".buehne"), alt = buehne.querySelector("img"); if (!alt) return;
      const l = buehne.scrollLeft, t = buehne.scrollTop;
      img.rbBreite = alt.rbBreite; img.style.width = alt.style.width; alt.replaceWith(img); buehne.scrollLeft = l; buehne.scrollTop = t;
      marke(b, "");
    };
    if (b.finger) b.nachFinger = tauschen; else tauschen();
  }

  /* ---------- „Original sichern“ (C205) ----------
     iPhone: Teilen-Menü, sonst Download; immer die unveränderte Datei mit ihrem Namen. Safari öffnet das Teilen-Menü nur kurz
     nach einem Tipp; ist er nach langem Laden abgelaufen, steht am Knopf „Jetzt sichern“.
     Über 200 MB oder bei gesperrtem Abruf: „Direkt laden“, der Browser lädt selbst, ohne Umweg über den Arbeitsspeicher (C208: über den
     Service Worker; gelingt das nicht, bleibt der Link auf die alte Adresse, solange es sie gibt). */
  const sichernText = (b, t = "Original sichern") => { b.el.querySelector("[data-sichern]").textContent = t; };
  function sichernEnde(b) { b.sicher?.abbruch.abort(); b.sicher = null; sichernText(b); b.el.querySelector(".tafel").hidden = true; }
  // direkt: true = über den Service Worker, false = nur die alte Adresse
  function tafel(b, text, url, x, direkt) {
    if (!direkt && !url) text = text.replace(/„Direkt laden“ übergibt.*$/, x.webUrl ? "Sie lässt sich nur in OneDrive öffnen." : "");
    const t = b.el.querySelector(".tafel"), link = (u, n) => `<a href="${escH(u)}" target="_blank" rel="noopener">${n}</a>`;
    t.innerHTML = `<p>${escH(text)}</p><div>${direkt ? `<button type="button" data-direkt>Direkt laden</button>` : url ? link(url, "Direkt laden") : ""}${x.webUrl ? link(x.webUrl, "In OneDrive öffnen") : ""}<button type="button" data-weg>Schließen</button></div>`;
    t.querySelector("[data-weg]").addEventListener("click", () => { t.hidden = true; });
    t.querySelector("[data-direkt]")?.addEventListener("click", async (e) => {
      const k = e.currentTarget; k.disabled = true; k.textContent = "Wird gestartet …";
      const ok = await window.RB_LADEN.herunterladen(x).catch(() => false); if (!k.isConnected) return;
      tafel(b, ok ? `Das Laden läuft, die Datei landet bei den Downloads. Bitte die App so lange offen lassen.${url ? " Kommt nichts an: „Direkt laden“ geht den bisherigen Weg." : ""}` : url ? "So ging es nicht. „Direkt laden“ geht den bisherigen Weg." : "Das direkte Laden geht auf diesem Gerät nicht.", url, x);
    });
    t.hidden = false;
  }
  const tafelDirekt = async (b, text, url, x) => { const d = !!x.id && !!await window.RB_LADEN.bereit(); if (B === b && b.liste[b.i] === x) tafel(b, text, url, x, d); };
  const gb = (n) => (n >= 1e9 ? (n / 1e9).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " GB" : Math.round(n / 1e6) + " MB");
  // Bis navigator.share darf hier nichts abgewartet werden, sonst gilt der Tipp in Safari nicht mehr
  async function ausgeben(b, s) {
    const { x, blob } = s, datei = new File([blob], x.name, { type: blob.type });
    if (!istIphone()) {
      const url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = x.name;
      b.el.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60e3); return sichernEnde(b);
    }
    try {
      if (!navigator.canShare?.({ files: [datei] })) throw new Error();
      s.teilt = true; await navigator.share({ files: [datei] });
    } catch (e) {
      if (b.sicher !== s) return;
      if (e.name === "NotAllowedError" && !s.bereit) { s.bereit = true; s.teilt = false; sichernText(b, "Jetzt sichern"); return; }
      if (e.name !== "AbortError") {
        const url = x.id ? (await angaben(x).catch(() => ({}))).url : ""; if (b.sicher !== s) return;
        sichernEnde(b); return tafelDirekt(b, "Das Teilen-Menü nimmt diese Datei nicht an.", url, x);
      }
    }
    if (b.sicher === s) sichernEnde(b);
  }
  async function originalSichern() {
    const b = B, x = b.liste[b.i], alt = b.sicher;
    if (alt?.teilt) return;
    if (alt?.bereit) return ausgeben(b, alt);
    if (alt) return sichernEnde(b);   // zweiter Tipp während des Ladens = abbrechen
    const o = b.orig?.x === x ? b.orig : null, s = b.sicher = { x, blob: o?.blob || null, bereit: false, teilt: false, abbruch: new AbortController() };
    b.el.querySelector(".tafel").hidden = true;
    if (s.blob) return ausgeben(b, s);
    sichernText(b, "Lädt … Abbrechen"); let url = "";
    try {
      if (o?.daten) { s.blob = await o.daten; if (b.sicher !== s) return; }
      if (!s.blob) {
        if (!x.id && x.finden) x.id = await x.finden();
        const a = x.id ? await angaben(x) : { url: "", groesse: 0 }; if (b.sicher !== s) return;
        url = a.url;
        if (a.groesse > SICHERN_MAX) throw Object.assign(new Error(), { zuGross: true, groesse: a.groesse });
        let zuletzt = -1;
        s.blob = await originalHolen(x, { signal: s.abbruch.signal, max: SICHERN_MAX, alt: a.url, fort: (da, ganz) => {
          const p = Math.floor(da / (ganz || a.groesse || Infinity) * 100); if (b.sicher === s && p > zuletzt && p <= 100) { zuletzt = p; sichernText(b, `${p} % · Abbrechen`); }
        } });
      }
    } catch (e) {
      if (b.sicher !== s) return; sichernEnde(b);
      const direkt = x.id && (e.zuGross || url) && navigator.onLine !== false;
      return (direkt ? tafelDirekt : tafel)(b, e.zuGross ? `Diese Datei ist ${e.groesse ? gb(e.groesse) + " groß" : "sehr groß"}. „Direkt laden“ übergibt sie dem Browser, sie landet bei den Downloads.`
        : e.offline || navigator.onLine === false ? "Keine Verbindung. Bitte später noch einmal versuchen." : url ? "Die App kann die Datei nicht selbst laden. „Direkt laden“ übergibt sie dem Browser." : "Das Original ist gerade nicht abrufbar.", url, x);
    }
    if (b.sicher === s) return ausgeben(b, s);
  }

  const FRISCH = 45 * 60e3;   // alte Abruf-Links von OneDrive laufen nach etwa einer Stunde ab, der Weg über den Service Worker nicht
  async function abspieler(x, buehne, aktuell, hinweis) {
    // Läuft zur Diashow Musik, bleibt sie an und das Video stumm
    const show = B.show, leise = !!(show?.an && window.RB_MUSIK?.dran?.()); if (!leise) window.RB_MUSIK?.anhalten?.(); const ruhe = pausen;
    const lief = show?.an;
    const url = await adresse(x); if (!aktuell()) return;
    if (!url) return hinweis("Datei nicht abrufbar.");
    const v = document.createElement(istTon(x) ? "audio" : "video"), b = B; v.controls = !show?.an; v.muted = leise; v.playsInline = true; v.preload = "metadata"; v.setAttribute("aria-label", x.name);
    if (x.id && istVideo(x)) window.RB_LADEN.bild(x.id, "large").then((p) => { if (!aktuell() || !v.isConnected) return; const u = URL.createObjectURL(p); b.poster = u; v.poster = u; }, () => { if (aktuell() && vorschau(x, "large")) v.poster = vorschau(x, "large"); });
    // ab = Stelle, die nach dem Laden angesteuert wird; stelle = zuletzt gesehene
    let ab = b.stand.get(x) ?? (show ? 0 : stellen()[x.id] || 0), stelle = 0, seit = Date.now(), erneuert = 0, gesichert = 0, laedt = false;
    if (!show) b.sichern = () => { if (v.currentTime > 0) merken(x, v.currentTime, v.duration); };   // die Diashow lässt gemerkte Stellen in Ruhe
    const spielt = { el: v, halt: () => v.pause() };
    if (!leise) b.abmelden = anmelden(spielt);
    else v.addEventListener("volumechange", () => { if (aktuell() && !v.muted && !b.abmelden) { b.abmelden = anmelden(spielt); anhalten(spielt); } });   // Ton eingeschaltet: Musik aus
    if (show) {
      v.addEventListener("timeupdate", () => { if (!aktuell() || !show.an || v.paused) return; show.pech = 0; if (v.currentTime >= FILM_MAX) weiter(b); else takt(b, STILLSTAND); });
      // Angehalten vom Mikrofon, Telefon oder Kopfhörer: Diashow steht, die Knöpfe sind da. Im Hintergrund läuft es später weiter (sichtbar)
      v.addEventListener("pause", () => { if (aktuell() && show.an && !v.ended && !v.error && !laedt && !document.hidden) showSetzen(b, false); });
    }
    // Neuen Link holen und an gleicher Stelle bereitstehen; gespielt wird nur, wenn es vorher lief
    async function erneuern(spielte) {
      if (laedt) return; laedt = true; seit = erneuert = Date.now(); ab = ab || stelle; const vor = pausen;
      try {
        const neu = await adresse(x); if (!aktuell()) return; if (!neu) throw new Error();
        v.src = neu; if (spielte && vor === pausen) v.play().catch(() => {});
      } catch { if (aktuell()) unterbrochen(); }
      finally { laedt = false; }
    }
    function unterbrochen() {
      b.stand.set(x, ab || stelle); hinweis("Die Wiedergabe wurde unterbrochen.");
      const k = document.createElement("button"); k.type = "button"; k.textContent = "An derselben Stelle weiter"; k.dataset.weiter = "";
      k.addEventListener("click", () => malen()); buehne.querySelector(".hinweis").append(document.createElement("br"), k);
    }
    v.addEventListener("loadedmetadata", () => { if (ab && ab < v.duration) v.currentTime = stelle = ab; ab = 0; b.stand.delete(x); });
    v.addEventListener("timeupdate", () => {
      if (!ab && !laedt && !v.error && v.currentTime > 0) stelle = v.currentTime;
      if (Date.now() - gesichert > 5000) { gesichert = Date.now(); b.sichern?.(); }
    });
    v.addEventListener("seeking", () => { if (!ab && !laedt && !v.error) stelle = v.currentTime; });
    v.addEventListener("pause", () => b.sichern?.());
    // Nach langer Pause ist der Link abgelaufen: vor dem Weiterspielen einen neuen holen
    v.addEventListener("play", () => { if (x.id && !x.url && stelle > 0 && !/^blob:/.test(v.src) && !window.RB_LADEN.istStrom(v.src) && Date.now() - seit > FRISCH) { v.pause(); erneuern(true); } });
    v.addEventListener("ended", () => { if (show?.an) return void (aktuell() && weiter(b)); if (!show) merken(x, 0, v.duration); if (aktuell() && istVideo(b.liste[b.i + 1] || { name: "" })) blaettern(1); });
    v.addEventListener("error", () => {
      if (!aktuell() || !v.getAttribute("src") || laedt) return;
      // Neuer Weg gelingt nicht: einmal ohne ihn versuchen. Lief der Film schon, zählt das erst nach einem vergeblichen zweiten Anlauf
      if (window.RB_LADEN.istStrom(v.src) && navigator.onLine !== false && (!(ab || stelle) || Date.now() - erneuert <= 60e3)) { b.ohneStrom.add(x); erneuern(!stelle || !v.paused); return; }
      if (x.id && !x.url && (ab || stelle) > 0) { if (Date.now() - erneuert > 60e3) erneuern(!v.paused); else unterbrochen(); return; }
      hinweis(navigator.onLine === false ? "Keine Verbindung." : `Dieses ${istTon(x) ? "Tonformat" : "Videoformat"} kann der Browser nicht abspielen.${x.webUrl ? " Oben auf „OneDrive“ tippen oder" : " Bitte"} die Datei in ${istTon(x) ? "MP3" : "MP4 (H.264)"} umwandeln.`);
    });
    v.src = url; buehne.replaceChildren(v); window.RB_MUSIK?.sitzung?.();
    // Während des Ladens „Pause“ getippt: nicht starten. iPhone erlaubt Ton nur nach einem Tipp: In der Diashow dann stumm
    if (ruhe === pausen && !(lief && !show.an)) v.play().catch((e) => { if (e.name === "NotAllowedError" && show?.an && aktuell()) { v.muted = true; v.play().catch(() => {}); } });   // ohne Erlaubnis bleibt der Startknopf stehen; Mikrofon inzwischen an: nicht starten
  }

  /* ---------- Diashow (C252) ----------
     Fotos stehen 6 Sekunden (am Knopf umstellbar, je Gerät gemerkt), Videos laufen bis zum Ende, höchstens eine Minute.
     Die Leisten verschwinden nach kurzer Zeit, Antippen holt sie zurück. Anhalten macht daraus die gewöhnliche Großansicht. */
  const TEMPO = [4, 6, 8, 10, 15], TEMPO_ORT = "rb.diashow.sek", FILM_MAX = 60, STILLSTAND = 20;   // STILLSTAND: So lange darf ein Video laden oder hängen
  const sekunden = () => { let s = 0; try { s = +localStorage.getItem(TEMPO_ORT); } catch {} return TEMPO.includes(s) ? s : 6; };
  const takt = (b, sek) => { clearTimeout(b.show.uhr); b.show.uhr = setTimeout(() => weiter(b), sek * 1000); };
  async function weiter(b) {
    if (B !== b || !b.show.an) return;
    if (document.hidden || navigator.onLine === false) return takt(b, 2);   // Bild bleibt stehen, bis es weitergehen kann
    const i = b.i; if (!b.liste[i + 1]) await b.mehr?.(true);
    const n = b.liste[i + 1], v = n && b.bilder.get(n);
    if (v && !v.da) await Promise.race([v.fertig, new Promise((f) => setTimeout(f, 8000))]);   // lieber etwas länger stehen als ein leeres Bild
    if (B !== b || !b.show.an || b.i !== i) return;
    if (n) blaettern(1); else takt(b, 2);
  }
  function leisteZeigen(b, zeigen = true) {
    clearTimeout(b.show.leiste); b.el.classList.toggle("ruhig", !zeigen);
    if (zeigen && b.show.an) b.show.leiste = setTimeout(() => { if (b.show.an) b.el.classList.add("ruhig"); }, 3500);
  }
  // Bildschirm anlassen, solange die Diashow läuft
  function wachHalten(b) {
    const s = b.show; if (!s.an) { s.wach?.release().catch(() => {}); s.wach = null; return; }
    if (!document.hidden) navigator.wakeLock?.request("screen").then((w) => { if (s.an && (!s.wach || s.wach.released)) s.wach = w; else w.release(); }, () => {});
  }
  function showSetzen(b, an) {
    const s = b.show, k = b.el.querySelector("[data-show]"), v = b.el.querySelector("video"), img = b.el.querySelector(".buehne img");
    s.an = an; clearTimeout(s.uhr); b.el.classList.toggle("lauf", an); k.textContent = an ? "Pause" : "▶ Weiter"; k.setAttribute("aria-label", an ? "Diashow anhalten" : "Diashow fortsetzen");
    leisteZeigen(b); wachHalten(b); if (v) v.controls = !an;
    if (!an) { v?.pause(); b.fern?.(false); if (img) b.scharf?.(); return; }
    s.pech = 0; if (b.stufe > 1) zoom(1);
    if (v && !v.ended && !v.error) { takt(b, STILLSTAND); v.play().catch(() => {}); } else if (b.fern) { takt(b, STILLSTAND); b.fern(true); } else takt(b, img ? sekunden() : 5);   // noch nichts da: malen() stellt die Uhr neu, sobald das Bild steht
  }
  function showEinrichten(b) {
    const k = b.el.querySelector("[data-show]"), t = b.el.querySelector("[data-tempo]"), text = () => { t.textContent = sekunden() + " s"; t.setAttribute("aria-label", `${sekunden()} Sekunden je Foto, ändern`); };
    k.hidden = t.hidden = false; text(); b.el.setAttribute("aria-label", "Diashow");
    k.addEventListener("click", () => showSetzen(b, !b.show.an));
    t.addEventListener("click", () => {
      try { localStorage.setItem(TEMPO_ORT, TEMPO[(TEMPO.indexOf(sekunden()) + 1) % TEMPO.length]); } catch {}
      text(); leisteZeigen(b); if (b.show.an && b.el.querySelector(".buehne img")) takt(b, sekunden());
    });
    b.el.querySelector(".tasten").addEventListener("click", () => { if (b.show.an) leisteZeigen(b); });
    b.el.querySelector(".buehne").addEventListener("click", (e) => { if (b.show.an && !e.target.closest("a, button, input")) leisteZeigen(b, b.el.classList.contains("ruhig")); });
    showSetzen(b, true);
  }
  document.addEventListener("visibilitychange", () => {
    if (!B?.show?.an || document.hidden) return; wachHalten(B);
    const v = B.el.querySelector("video"); if (v?.paused && !v.ended) v.play().catch(() => {});
  });

  /* ---------- Fernseher (C211): Das Video läuft dort, hier nur die Bedienung ---------- */
  function tvKnopf(el) { const t = el.querySelector("[data-tv]"), an = RB_FERNSEHER.verbunden(); t.textContent = an ? "TV ✓" : "TV"; t.setAttribute("aria-label", an ? "Fernseher verbunden" : "Auf dem Fernseher zeigen"); }
  function fernbedienung(x, buehne, aktuell, hinweis) {
    window.RB_MUSIK?.anhalten?.();
    const b = B, zeit = (s) => dauer(Math.max(1, s * 1000)) || "0:00"; let stelle = b.stand.get(x) ?? (b.show ? 0 : stellen()[x.id] || 0), laenge = 0, laeuft = true, zieht = false, gesichert = 0;
    buehne.innerHTML = `<div class="fern"><p>Läuft auf dem Fernseher</p><input type="range" min="0" max="1" step="1" value="0" disabled aria-label="Stelle im Video"><div class="zeit"><span>0:00</span><span></span></div>
      <div class="steuer"><button type="button" data-um="-10" aria-label="10 Sekunden zurück">−10 s</button><button type="button" data-spiel>Pause</button><button type="button" data-um="10" aria-label="10 Sekunden vor">+10 s</button></div></div>`;
    const q = (s) => buehne.querySelector(s), balken = q("input"), [links, rechts] = buehne.querySelectorAll(".zeit span");
    const malenZeit = () => { balken.disabled = !laenge; balken.max = Math.floor(laenge) || 1; if (!zieht) balken.value = stelle; links.textContent = zeit(zieht ? +balken.value : stelle); rechts.textContent = laenge ? zeit(laenge) : ""; q("[data-spiel]").textContent = laeuft ? "Pause" : "Abspielen"; };
    const spulen = (s) => { stelle = Math.max(0, Math.min(s, laenge || s)); RB_FERNSEHER.senden({ t: "spulen", s: stelle }); malenZeit(); };
    b.fern = (an) => { laeuft = an; RB_FERNSEHER.senden({ t: an ? "play" : "pause" }); malenZeit(); };
    if (!b.show) b.sichern = () => { if (stelle > 0 && laenge) { b.stand.set(x, stelle); merken(x, stelle, laenge); } };
    balken.addEventListener("input", () => { zieht = true; malenZeit(); }); balken.addEventListener("change", () => { zieht = false; spulen(+balken.value); });
    for (const k of buehne.querySelectorAll("[data-um]")) k.addEventListener("click", () => spulen(stelle + +k.dataset.um));
    q("[data-spiel]").addEventListener("click", () => { if (b.show && b.show.an === laeuft) showSetzen(b, !laeuft); else b.fern(!laeuft); });
    malenZeit();
    RB_FERNSEHER.zeigen(x, { api, angaben, adresse }, { video: true, ab: stelle, laedt: () => { if (aktuell() && b.show?.an && !laenge) takt(b, STILLSTAND); }, stand: (s) => {
      if (!aktuell()) return;
      if (s.fehler) { b.sichern = null; return hinweis(s.fehler); }
      if (!q(".fern")) return;
      stelle = s.zeit || 0; laenge = s.dauer || 0; laeuft = s.laeuft; malenZeit();
      if (b.show?.an) { b.show.pech = 0; if (s.ende || stelle >= FILM_MAX) return void weiter(b); takt(b, STILLSTAND); return; }
      if (s.ende) { b.sichern = null; b.stand.delete(x); if (!b.show) merken(x, 0, laenge); if (istVideo(b.liste[b.i + 1] || { name: "" })) blaettern(1); }
      else if (Date.now() - gesichert > 5000) { gesichert = Date.now(); b.sichern?.(); }
    } });
  }
  // Verbunden: Offenes geht sofort auf den Fernseher, ein Video an gleicher Stelle. Getrennt: nicht ungefragt am Handy weiterspielen
  function tvWechsel(an) {
    if (!B) return; tvKnopf(B.el); const b = B, x = b.liste[b.i], v = b.el.querySelector("video");
    if (an) { if (v?.currentTime > 0) b.stand.set(x, v.currentTime); return void malen(); }
    if (!istVideo(x)) return;
    if (b.show?.an) return void malen();
    b.sichern?.(); b.sichern = null; const buehne = b.el.querySelector(".buehne");
    buehne.innerHTML = `<p class="hinweis">Der Fernseher ist nicht mehr verbunden.<br><button type="button" data-weiter>Hier weiterschauen</button></p>`;
    buehne.querySelector("button").addEventListener("click", () => malen());
  }
  addEventListener("DOMContentLoaded", () => window.RB_FERNSEHER?.beiWechsel(tvWechsel));

  /* Beliebige Mischung: Ton an den Musikplayer, Fotos und Videos in den Betrachter */
  function abspielen(liste, i = 0) {
    const x = liste[i]; if (!x) return;
    const gleich = liste.filter(istTon(x) ? istTon : (y) => istBild(y) || istVideo(y));
    if (istTon(x)) window.RB_MUSIK?.starten(gleich, gleich.indexOf(x)); else zeigen(gleich, gleich.indexOf(x));
  }

  /* ---------- Ansicht „Medien“ ---------- */
  async function inhalt(id) {
    let url = `/items/${encodeURIComponent(id)}/children?$top=200&$expand=thumbnails`, alle = [], n = 0;
    while (url && n++ < SEITEN) { const d = await (n === 1 ? mitVorschau(api, url) : api(url)); alle.push(...(d.value || [])); url = d["@odata.nextLink"]; }
    alle = alle.filter((x) => !privat(x)).sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));
    const dateien = alle.filter((x) => x.file);
    return { ordner: alle.filter((x) => x.folder), sicht: dateien.filter((x) => istBild(x) || istVideo(x)), ton: dateien.filter(istTon), mehr: !!url };
  }
  async function quellen() {
    const pfad = (o) => (window.ORDNER ? window.ORDNER.pfad(o) : o).split("/").map(encodeURIComponent).join("/");
    const finden = async ([name, orte]) => {
      for (const o of orte) try { return { id: (await api(`/root:/${pfad(o)}?$select=id`)).id, name }; } catch (e) { if (e.status !== 404) throw e; }
      return null;
    };
    return (await Promise.all(QUELLEN.map(finden))).filter(Boolean);
  }

  function vomGeraet() {
    const f = document.createElement("input"); f.type = "file"; f.multiple = true; f.accept = "image/*,video/*,audio/*,.mkv,.flac,.m4a,.heic";
    f.addEventListener("change", () => {
      const l = [...f.files].map((d) => ({ name: d.name, typ: d.type, url: URL.createObjectURL(d) })).filter((x) => istTon(x) || istBild(x) || istVideo(x));
      if (l.length) abspielen(l, 0);
    });
    f.click(); return f;
  }

  function oeffnen() {
    stil(); if (document.querySelector(".med")) return;
    const box = document.createElement("div"); box.className = "med"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Filme und Serien");
    box.innerHTML = `<div class="med-oben"><button type="button" data-zu aria-label="Zurück">←</button><h2>Filme &amp; Serien</h2></div><div class="med-flaeche"><div class="med-innen"></div></div>
      <div class="med-fuss" data-mu-leiste><div class="med-werkzeug"><button type="button" class="med-geraet">Datei vom Gerät öffnen</button>${window.RB_FERNSEHER ? `<button type="button" class="med-tv">Fernseher</button>` : ""}</div></div>`;
    leiste(box, "#dateien"); document.body.appendChild(box);
    const fl = box.querySelector(".med-innen"); let stapel = [{ id: null, name: "Filme & Serien" }], ladung = 0;
    const weg = verlauf("#dateien", { tiefe: () => stapel.length, auf: (n) => { stapel = stapel.slice(0, n); laden(); }, zu: () => { box.remove(); removeEventListener("keydown", taste); window.RB_MUSIK?.zeigen(); } });
    const zurueck = () => weg.zuTiefe(stapel.length - 1);
    const taste = (e) => { if (e.key === "Escape" && !B && !document.querySelector(".mu, .eri")) zurueck(); };
    addEventListener("keydown", taste);
    box.querySelector("[data-zu]").addEventListener("click", zurueck);
    box.querySelector(".med-geraet").addEventListener("click", vomGeraet); box.querySelector(".med-tv")?.addEventListener("click", () => RB_FERNSEHER.oeffnen());
    const zeile = (x, art, klein) => `<li><button type="button" data-${art}="${escH(x.id)}"><span class="t${art === "ordner" ? " ordner" : ""}">${escH(art === "ton" ? window.RB_MUSIK?.titel(x) || x.name : x.name)}</span><small>${escH(klein)}</small></button></li>`;
    const kachel = (x, i) => `<button type="button" data-sicht="${i}" aria-label="${escH((istVideo(x) ? "Video " : "Foto ") + x.name)}">${hatKachel(x) ? kachelHtml(x) : `<span class="ohne">${escH(x.name)}</span>`}${istVideo(x) ? `<span class="v">▶ ${escH(dauer(x.video?.duration))}</span>` : ""}</button>`;

    async function laden() {
      const hier = stapel[stapel.length - 1], n = ++ladung; box.querySelector("h2").textContent = hier.name;
      const malen = (html) => { fl.innerHTML = html; };
      malen(`<p class="med-info">Wird aus OneDrive geladen …</p>`);
      let d;
      try { d = hier.id ? await inhalt(hier.id) : { ordner: await quellen(), sicht: [], ton: [] }; }
      catch (e) { if (n === ladung) malen(`<p class="med-info">${e.offline ? "Keine Verbindung – OneDrive gibt es nur online. Dateien vom Gerät gehen trotzdem." : "Konnte nicht laden: " + escH(e.message)}</p>`); return; }
      if (n !== ladung) return;
      malen(`${d.ordner.length ? `<ul class="med-liste">${d.ordner.map((o) => zeile(o, "ordner", (o.folder?.childCount ?? "") + " ›")).join("")}</ul>` : ""}
        ${d.sicht.length ? `<div class="med-raster">${d.sicht.map(kachel).join("")}</div>` : ""}
        ${d.ton.length ? `<ul class="med-liste">${d.ton.map((x) => zeile(x, "ton", dauer(x.audio?.duration))).join("")}</ul>` : ""}
        ${d.ordner.length + d.sicht.length + d.ton.length ? "" : `<p class="med-info">${hier.id ? "Hier liegen keine Fotos, Videos oder Musik." : "Noch keine Filme oder Serien gefunden. Legen Sie im OneDrive auf der obersten Ebene die Ordner „Filme“ und „Serien“ an, dann erscheinen sie hier. Am besten als MP4."}</p>`}
        ${d.mehr ? `<p class="med-info">Sehr großer Ordner: Es werden nur die ersten ${SEITEN * 200} Einträge gezeigt.</p>` : ""}`);
      fl.parentElement.scrollTop = 0;
      fl.querySelectorAll("[data-ordner]").forEach((b, i) => b.addEventListener("click", () => { stapel.push(d.ordner[i]); weg.tiefer(); laden(); }));
      fl.querySelectorAll("[data-sicht]").forEach((b, i) => b.addEventListener("click", () => zeigen(d.sicht, i)));
      fl.querySelectorAll("[data-ton]").forEach((b, i) => b.addEventListener("click", () => abspielen(d.ton, i)));
    }
    laden(); window.RB_MUSIK?.zeigen();
  }
  const ausAdresse = () => {
    if (location.hash === "#dateien") oeffnen();
    else if (location.hash === "#medien" && window.RB_MUSIK) { history.replaceState(history.state, "", BEREICHE[0][0]); BEREICHE[0][3](); }
  };
  addEventListener("hashchange", ausAdresse); addEventListener("DOMContentLoaded", ausAdresse);
  addEventListener("pagehide", () => B?.sichern?.());
  window.RB_MEDIEN = { schieben, stelleHalten, oeffnen, verlauf, leiste, zeigen, abspielen, schliessen, anmelden, anhalten, haltHier, offen: () => !!B, spielt: () => !!B?.abmelden, istMedium: (x) => istBild(x) || istVideo(x) || istTon(x), istBild, istVideo, istTon, mitVorschau, kachelbild, hatKachel, kachelHtml };
})();
