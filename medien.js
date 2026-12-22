/* Medien (C118): Fotos, Videos und Musik aus OneDrive oder vom Gerät öffnen.
   Zwei Teile: die Ansicht „Medien“ (#medien) und ein gemeinsamer Betrachter für alle Module:
     RB_MEDIEN.zeigen(liste, i, { mehr })   Fotos/Videos groß, blättern, weiterschauen
     RB_MEDIEN.abspielen(liste, i)          beliebige Mischung; Ton geht an den Musikplayer (musik.js)
   Ein Eintrag ist eine OneDrive-Datei (id, name …), { name, typ, url } für eine Datei vom Gerät,
   { name, typ, holen } mit holen() → Blob (z. B. Mail-Anhang) oder { name, finden } mit finden() → OneDrive-id.
   Eingebunden auch in Büro (Anhänge, Scans), Kalender (Unterlage) und Familie (Fotos).
   Nur lesen: Es wird nichts angelegt, verschoben, geteilt oder gelöscht. Auf dem Gerät liegt nur die
   gemerkte Stelle je Video (rb.medien.stellen: Kennung und Sekunde, kein Name).
   Ordner und Dateien mit PRIVAT im Namen werden nie gezeigt. Braucht AUTH.token(), optional ORDNER und RB_MUSIK. */
(function () {
  const GRAPH = "https://graph.microsoft.com/v1.0/me/drive", STELLEN = "rb.medien.stellen";
  // Einstiege: gezeigt wird nur, was es gibt; je Zeile gilt der erste gefundene Ort
  const QUELLEN = [["Musik", ["Musik", "To Do/Musik"]], ["Erinnerungen", ["Erinnerungen"]], ["Videos", ["Videos"]], ["Filme", ["Filme"]], ["Serien", ["Serien"]]];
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
  async function adresse(x) {
    if (x.url) return x.url;
    if (x.id) { const d = await api(`/items/${encodeURIComponent(x.id)}`); x.webUrl ||= d.webUrl || ""; return d["@microsoft.graph.downloadUrl"] || ""; }
    // Anhang: einmal laden, für die Dauer des Betrachters halten
    const b = B; if (b.urls.has(x)) return b.urls.get(x);
    const url = URL.createObjectURL(await x.holen());
    if (B === b) b.urls.set(x, url); else URL.revokeObjectURL(url);
    return url;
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
      .med-kopf { display: flex; align-items: center; gap: 8px; padding: max(10px, env(safe-area-inset-top)) 12px 8px; border-bottom: 1px solid var(--linie); }
      .med-kopf h2 { flex: 1; min-width: 0; margin: 0; font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .med-kopf button { min-width: 44px; min-height: 44px; border: 1px solid var(--linie); border-radius: 10px; background: var(--flaeche); }
      .med-flaeche { flex: 1; overflow: auto; padding: 12px; }
      .med-innen { max-width: 960px; margin: 0 auto; }
      .med-fuss { border-top: 1px solid var(--linie); background: var(--flaeche); padding-bottom: env(safe-area-inset-bottom); }
      .med-fuss > .med-geraet { display: block; width: calc(100% - 24px); max-width: 720px; min-height: 48px; margin: 10px auto; border: 1px solid var(--linie); border-radius: 12px; background: var(--grund); font-weight: 600; }
      .med-info { color: var(--text-2); font-size: 14.5px; line-height: 1.5; }
      .med-liste { list-style: none; margin: 0 0 14px; padding: 0; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); overflow: hidden; }
      .med-liste li + li { border-top: 1px solid var(--linie); }
      .med-liste button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 8px 14px; border: 0; background: none; text-align: left; }
      .med-liste .t { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .med-liste .ordner { font-weight: 600; }
      .med-liste small { flex: none; color: var(--text-2); }
      .med-raster { display: grid; grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: 3px; margin-bottom: 14px; }
      .med-raster button { position: relative; aspect-ratio: 1; padding: 0; border: 0; border-radius: 4px; overflow: hidden; background: var(--flaeche-2); }
      .med-raster img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .med-raster .ohne { display: grid; place-items: center; width: 100%; height: 100%; padding: 4px; font-size: 11px; color: var(--text-2); overflow-wrap: anywhere; }
      .med-raster .v { position: absolute; right: 4px; bottom: 4px; padding: 1px 6px; border-radius: 8px; background: rgba(0,0,0,.6); color: #fff; font-size: 11.5px; }
      .med-gross { width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: #000; color: #fff; }
      .med-gross[open] { display: flex; flex-direction: column; }
      .med-gross .leiste, .med-gross .tasten { display: flex; align-items: center; gap: 8px; }
      .med-gross .leiste { padding: max(8px, env(safe-area-inset-top)) 10px 8px; }
      .med-gross .leiste span { flex: 1; min-width: 0; font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: .85; }
      .med-gross .tasten { padding: 8px 10px max(10px, env(safe-area-inset-bottom)); }
      .med-gross .tasten button { flex: 1; font-size: 22px; }
      .med-gross button, .med-gross a { min-width: 44px; min-height: 48px; border: 1px solid rgba(255,255,255,.3); border-radius: 10px; background: rgba(255,255,255,.08); color: #fff; font: inherit; text-decoration: none; display: inline-grid; place-items: center; padding: 0 10px; cursor: pointer; }
      .med-gross button:disabled { opacity: .35; }
      .med-gross [hidden] { display: none; }
      .med-gross .buehne { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; touch-action: pan-y pinch-zoom; }
      .med-gross img, .med-gross video { max-width: 100%; max-height: 100%; object-fit: contain; }
      .med-gross video { width: 100%; height: 100%; }
      .med-gross audio { width: min(100% - 24px, 560px); }
      .med-gross .buehne.nah { display: block; overflow: auto; touch-action: auto; }
      .med-gross .nah img { width: 250%; max-width: none; max-height: none; display: block; }
      .med-gross .hinweis a { margin-top: 14px; padding: 0 16px; }
      .med-gross .hinweis { padding: 20px; text-align: center; line-height: 1.5; opacity: .85; }`;
    document.head.appendChild(st);
  }

  /* ---------- Betrachter (Fotos, Videos, einzelne Tondateien) ---------- */
  let B = null;   // { el, liste, i, mehr, sichern, urls }
  function zeigen(liste, i = 0, { mehr } = {}) {
    stil(); if (B) schliessen();
    const el = document.createElement("dialog"); el.className = "med-gross"; el.setAttribute("aria-label", "Großansicht");
    el.innerHTML = `<div class="leiste"><button type="button" data-zu aria-label="Zurück">←</button><span></span><button type="button" data-zoom hidden></button><a data-od target="_blank" rel="noopener">OneDrive</a></div>
      <div class="buehne"></div><div class="tasten"><button type="button" data-vor aria-label="Vorheriges">‹</button><button type="button" data-nach aria-label="Nächstes">›</button></div>`;
    document.body.appendChild(el);
    B = { el, liste, i, mehr, sichern: null, urls: new Map() };
    el.addEventListener("close", beendet);   // auch über die Zurück-Geste (gemeinsam.js)
    el.querySelector("[data-zu]").addEventListener("click", schliessen);
    el.querySelector("[data-vor]").addEventListener("click", () => blaettern(-1));
    el.querySelector("[data-nach]").addEventListener("click", () => blaettern(1));
    el.querySelector("[data-zoom]").addEventListener("click", () => zoom());
    el.querySelector(".buehne").addEventListener("dblclick", (e) => { if (e.target.tagName === "IMG") zoom(); });
    el.addEventListener("keydown", (e) => {
      if (e.target.closest("video, audio")) return;   // Pfeile spulen im Video
      if (e.key === "ArrowRight") blaettern(1); else if (e.key === "ArrowLeft") blaettern(-1);
    });
    let x0 = null;
    el.addEventListener("touchstart", (e) => { x0 = e.touches.length === 1 && !e.target.closest("video, audio, .nah") ? e.touches[0].clientX : null; }, { passive: true });
    el.addEventListener("touchend", (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) blaettern(dx < 0 ? 1 : -1); });
    el.showModal(); malen();
  }
  function beendet() { if (!B) return; const b = B; raeumen(); B = null; b.urls.forEach((u) => URL.revokeObjectURL(u)); b.el.remove(); }
  function schliessen() { if (!B) return; B.el.close(); beendet(); }
  // Foto vergrößern (Knopf oder Doppeltipp), z. B. um ein abfotografiertes Schreiben zu lesen
  function zoom(nah = !B.el.querySelector(".nah")) {
    const f = B.el.querySelector(".buehne"), k = B.el.querySelector("[data-zoom]");
    f.classList.toggle("nah", nah); k.textContent = nah ? "−" : "+"; k.setAttribute("aria-label", nah ? "Verkleinern" : "Vergrößern");
    if (nah) { f.scrollLeft = (f.scrollWidth - f.clientWidth) / 2; f.scrollTop = Math.max(0, (f.scrollHeight - f.clientHeight) / 2); }
  }
  function blaettern(d) { const n = B.i + d; if (n < 0 || n >= B.liste.length) return; B.i = n; malen(); }
  // Laufendes Video sauber beenden: Stelle sichern, Datenstrom freigeben
  function raeumen() {
    B.sichern?.(); B.sichern = null;
    const v = B.el.querySelector("video, audio"); if (v) { v.pause(); v.removeAttribute("src"); v.load(); }
  }
  async function malen() {
    raeumen(); zoom(false);
    const b = B, i = b.i, x = b.liste[i], q = (s) => b.el.querySelector(s), buehne = q(".buehne");
    const aktuell = () => B === b && b.i === i;
    // Anhänge lassen sich bei unbekanntem Format herunterladen; Dateien aus OneDrive dort öffnen
    const hinweis = (t) => {
      if (!aktuell()) return;
      const u = b.urls.get(x); knoepfe();
      buehne.innerHTML = `<p class="hinweis">${escH(t)}${u ? `<br><a href="${escH(u)}" download="${escH(x.name)}">Datei herunterladen</a>` : ""}</p>`;
    };
    const knoepfe = () => { q("[data-od]").hidden = !x.webUrl; if (x.webUrl) q("[data-od]").href = x.webUrl; q("[data-zoom]").hidden = !buehne.querySelector("img"); };
    q(".leiste span").textContent = [datumText(x), x.name].filter(Boolean).join(" · ") + (b.liste.length > 1 ? `  (${i + 1}/${b.liste.length})` : "");
    q("[data-vor]").disabled = i === 0; q("[data-nach]").disabled = i === b.liste.length - 1; q(".tasten").hidden = b.liste.length < 2;
    buehne.innerHTML = `<p class="hinweis">Wird geladen …</p>`; knoepfe();
    // Nächste Seite nachladen; die Liste gehört dem Aufrufer und wächst mit
    if (b.mehr && i >= b.liste.length - 3) Promise.resolve(b.mehr()).then(() => { if (B === b) q("[data-nach]").disabled = b.i === b.liste.length - 1; }, () => {});
    try {
      if (!x.id && x.finden) { x.id = await x.finden(); if (!aktuell()) return; }
      await (istBild(x) ? foto : abspieler)(x, buehne, aktuell, hinweis); if (aktuell()) knoepfe();
    } catch (e) { hinweis(e.offline ? "Keine Verbindung – Medien gibt es nur online." : e.status === 404 ? "Datei nicht gefunden – evtl. verschoben oder gelöscht." : e.message); }
  }
  async function foto(x, buehne, aktuell, hinweis) {
    // GIF im Original, damit es sich bewegt; sonst Microsofts Vorschaubild, das auch HEIC und TIFF anzeigbar macht
    const quellen = !x.id || /\.gif$/i.test(x.name) ? [() => adresse(x)] : [async () => (await api(`/items/${encodeURIComponent(x.id)}/thumbnails/0/c2048x2048`)).url];
    if (x.id) quellen.push(async () => vorschau(x, "large"), () => adresse(x));
    for (const hole of quellen) {
      let url = ""; try { url = await hole(); } catch (e) { if (e.offline || !x.id || hole === quellen[quellen.length - 1]) throw e; }
      if (!aktuell()) return;
      if (!url) continue;
      const img = new Image(); img.alt = datumText(x) || x.name; img.src = url;
      const ok = await new Promise((f) => { img.onload = () => f(true); img.onerror = () => f(false); });
      if (!aktuell()) return;
      if (ok) { buehne.replaceChildren(img); return; }
    }
    hinweis(!x.id ? "Dieses Bildformat kann der Browser nicht direkt öffnen (z. B. HEIC). Aus OneDrive wird es angezeigt." : "Keine Vorschau. Oben auf „OneDrive“ tippen.");
  }
  async function abspieler(x, buehne, aktuell, hinweis) {
    const url = await adresse(x); if (!aktuell()) return;
    if (!url) return hinweis("Datei nicht abrufbar.");
    window.RB_MUSIK?.anhalten?.();
    const v = document.createElement(istTon(x) ? "audio" : "video"), b = B; v.controls = true; v.playsInline = true; v.preload = "metadata"; v.setAttribute("aria-label", x.name);
    if (vorschau(x, "large")) v.poster = vorschau(x, "large");
    let ab = stellen()[x.id] || 0, erneuert = 0, gesichert = 0;
    b.sichern = () => { if (v.currentTime > 0) merken(x, v.currentTime, v.duration); };
    v.addEventListener("loadedmetadata", () => { if (ab && ab < v.duration) v.currentTime = ab; ab = 0; });
    v.addEventListener("timeupdate", () => { if (Date.now() - gesichert > 5000) { gesichert = Date.now(); b.sichern?.(); } });
    v.addEventListener("pause", () => b.sichern?.());
    v.addEventListener("ended", () => { merken(x, 0, v.duration); if (aktuell() && istVideo(b.liste[b.i + 1] || { name: "" })) blaettern(1); });
    v.addEventListener("error", async () => {
      if (!aktuell() || !v.getAttribute("src")) return;
      // Der Abruf-Link von OneDrive läuft nach etwa einer Stunde ab: neu holen und an gleicher Stelle weiter
      if (x.id && v.currentTime > 0 && Date.now() - erneuert > 60e3) {
        erneuert = Date.now(); ab = v.currentTime;
        try { const neu = await adresse(x); if (!aktuell()) return; if (neu) { v.src = neu; v.play().catch(() => {}); return; } } catch {}
      }
      hinweis(navigator.onLine === false ? "Keine Verbindung." : `Dieses ${istTon(x) ? "Tonformat" : "Videoformat"} kann der Browser nicht abspielen.${x.webUrl ? " Oben auf „OneDrive“ tippen oder" : " Bitte"} die Datei in ${istTon(x) ? "MP3" : "MP4 (H.264)"} umwandeln.`);
    });
    v.src = url; buehne.replaceChildren(v); v.play().catch(() => {});   // ohne Erlaubnis bleibt der Startknopf stehen
  }

  /* Beliebige Mischung: Ton an den Musikplayer, Fotos und Videos in den Betrachter */
  function abspielen(liste, i = 0) {
    const x = liste[i]; if (!x) return;
    const gleich = liste.filter(istTon(x) ? istTon : (y) => istBild(y) || istVideo(y));
    if (istTon(x)) window.RB_MUSIK?.starten(gleich, gleich.indexOf(x)); else zeigen(gleich, gleich.indexOf(x));
  }

  /* ---------- Ansicht „Medien“ ---------- */
  async function inhalt(id) {
    let url = `/items/${encodeURIComponent(id)}/children?$top=200&$expand=thumbnails`, alle = [], n = 0;
    while (url && n++ < SEITEN) { const d = await api(url); alle.push(...(d.value || [])); url = d["@odata.nextLink"]; }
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
    return [...(await Promise.all(QUELLEN.map(finden))).filter(Boolean), { id: "root", name: "Ganzes OneDrive" }];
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
    const box = document.createElement("div"); box.className = "med"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Medien");
    box.innerHTML = `<div class="med-kopf"><button type="button" data-zu aria-label="Zurück">←</button><h2>Medien</h2></div><div class="med-flaeche"><div class="med-innen"></div></div>
      <div class="med-fuss" data-mu-leiste><button type="button" class="med-geraet">Datei vom Gerät öffnen</button></div>`;
    document.body.appendChild(box);
    const fl = box.querySelector(".med-innen"); let stapel = [{ id: null, name: "Medien" }], ladung = 0;
    const zu = () => { box.remove(); removeEventListener("keydown", taste); if (location.hash === "#medien") history.replaceState(null, "", location.pathname + location.search); window.RB_MUSIK?.zeigen(); };
    const zurueck = () => { if (stapel.length > 1) { stapel.pop(); laden(); } else zu(); };
    const taste = (e) => { if (e.key === "Escape" && !B && !document.querySelector(".mu")) zurueck(); };
    addEventListener("keydown", taste);
    box.querySelector("[data-zu]").addEventListener("click", zurueck);
    box.querySelector(".med-geraet").addEventListener("click", vomGeraet);
    const zeile = (x, art, klein) => `<li><button type="button" data-${art}="${escH(x.id)}"><span class="t${art === "ordner" ? " ordner" : ""}">${escH(art === "ton" ? window.RB_MUSIK?.titel(x) || x.name : x.name)}</span><small>${escH(klein)}</small></button></li>`;
    const kachel = (x, i) => `<button type="button" data-sicht="${i}" aria-label="${escH((istVideo(x) ? "Video " : "Foto ") + x.name)}">${vorschau(x, "medium") ? `<img src="${escH(vorschau(x, "medium"))}" alt="" loading="lazy" decoding="async">` : `<span class="ohne">${escH(x.name)}</span>`}${istVideo(x) ? `<span class="v">▶ ${escH(dauer(x.video?.duration))}</span>` : ""}</button>`;

    async function laden() {
      const hier = stapel[stapel.length - 1], n = ++ladung; box.querySelector("h2").textContent = hier.name;
      fl.innerHTML = `<p class="med-info">Wird aus OneDrive geladen …</p>`;
      let d;
      try { d = hier.id ? await inhalt(hier.id) : { ordner: await quellen(), sicht: [], ton: [] }; }
      catch (e) { if (n === ladung) fl.innerHTML = `<p class="med-info">${e.offline ? "Keine Verbindung – OneDrive gibt es nur online. Dateien vom Gerät gehen trotzdem." : "Konnte nicht laden: " + escH(e.message)}</p>`; return; }
      if (n !== ladung) return;
      fl.innerHTML = `${d.ordner.length ? `<ul class="med-liste">${d.ordner.map((o) => zeile(o, "ordner", (o.folder?.childCount ?? "") + " ›")).join("")}</ul>` : ""}
        ${d.sicht.length ? `<div class="med-raster">${d.sicht.map(kachel).join("")}</div>` : ""}
        ${d.ton.length ? `<ul class="med-liste">${d.ton.map((x) => zeile(x, "ton", dauer(x.audio?.duration))).join("")}</ul>` : ""}
        ${d.ordner.length + d.sicht.length + d.ton.length ? "" : `<p class="med-info">Hier liegen keine Fotos, Videos oder Musik.</p>`}
        ${d.mehr ? `<p class="med-info">Sehr großer Ordner: Es werden nur die ersten ${SEITEN * 200} Einträge gezeigt.</p>` : ""}`;
      fl.parentElement.scrollTop = 0;
      fl.querySelectorAll("[data-ordner]").forEach((b, i) => b.addEventListener("click", () => { stapel.push(d.ordner[i]); laden(); }));
      fl.querySelectorAll("[data-sicht]").forEach((b, i) => b.addEventListener("click", () => zeigen(d.sicht, i)));
      fl.querySelectorAll("[data-ton]").forEach((b, i) => b.addEventListener("click", () => abspielen(d.ton, i)));
    }
    laden(); window.RB_MUSIK?.zeigen();
  }
  const ausAdresse = () => { if (location.hash === "#medien") oeffnen(); };
  addEventListener("hashchange", ausAdresse); addEventListener("DOMContentLoaded", ausAdresse);
  addEventListener("pagehide", () => B?.sichern?.());
  window.RB_MEDIEN = { oeffnen, zeigen, abspielen, schliessen, offen: () => !!B, istMedium: (x) => istBild(x) || istVideo(x) || istTon(x), istBild, istVideo, istTon };
})();
