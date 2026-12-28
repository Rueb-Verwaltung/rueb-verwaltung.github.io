/* Musik: Bibliothek (Suche, Lieblingslieder, Playlists, Interpreten) und Werkstatt zum Bearbeiten der Lieder nach dem Vorbild von Mp3tag (C216).
   Baut Ebenen innerhalb der Musik-Ansicht (musik.js): RB_WERKSTATT.start(fl, nav) ergänzt die Startseite der Musik, alles Weitere sind nav.tiefer-Ebenen.
     nav = { tiefer({ name, bau, breit }), zurueck(), starten(liste, i, gemischt), neu() }
   Daten und Speichern: musik-bestand.js (RB_BESTAND). Geschrieben wird erst nach Tippen auf „Speichern“ oder „Übernehmen“.
   Tag-Quelle ist MusicBrainz (frei, ohne Konto): Nur auf Knopfdruck gehen Titel und Interpret dorthin, sonst nichts. */
(function () {
  "use strict";
  const B = () => window.RB_BESTAND, FELDER = ["titel", "interpret", "album", "albuminterpret", "jahr", "track", "cd", "genre", "komponist", "kommentar"];
  const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ohneEndung = (n) => n.replace(/\.[a-z0-9]+$/i, ""), glatt = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""), kern = (s) => glatt(s).replace(/\(.*?\)|\[.*?\]/g, "").replace(/\b(feat|ft)\b.*$/, "").replace(/[^\p{L}\p{N}]/gu, "");
  const nachText = (a, b) => String(a || "").localeCompare(String(b || ""), "de", { numeric: true });

  /* ---------- Regeln (reine Textarbeit, einzeln getestet) ---------- */
  // Zusätze aus dem Netz: [ quelle.cc ], (Official Video), (Lyrics), HD …
  const MUELL = /\s*[([]\s*(?:official|offical|lyrics?|lyricstesto|lyric video|audio|video|hd|hq|4k|explicit|music video|stratus lyric video|visuali[sz]er|tiktok)\b[^)\]]*[)\]]/gi;
  function saeubern(s) {
    return s.replace(/\s*\[[^\]]*\.(?:cc|com|net|to|org|io)\s*\]/gi, "").replace(/_/g, " ").replace(MUELL, "").replace(/\s+(?:_\s*)?(?:official (?:music )?(?:lyric )?video|lyrics?(?: on screen)?|HQ Audio|Audio HD|HD Quality|HD|HQ|4K)(?=\s|$)/gi, "").replace(/\s+/g, " ").replace(/[\s\-–,]+$/, "").trim();
  }
  const FEAT = /\s*[([]?\s*\b(?:feat\.?|ft\.?|featuring)\s+([^()[\]]+?)\s*[)\]]?(?=\s*[([]|\s*$|\s+-\s)/i;
  const feat = (s) => (s || "").replace(/\s*[([]?\s*\b(?:feat\.?|ft\.?|featuring)\s+([^()[\]]+)[)\]]?/i, " ft. $1").replace(/\s+/g, " ").trim();
  // „Interpret - Titel ft. Gast (Zusatz) [ quelle.cc ].mp3“ → Felder nach der Hausregel: Gast zum Interpreten, Zusatz wie (Remix) bleibt im Titel
  function ausDateiname(name) {
    let s = saeubern(ohneEndung(name)); const e = {}, j = /\s*[([]((?:19|20)\d{2})[)\]]\s*$/.exec(s); if (j) { e.jahr = j[1]; s = s.slice(0, j.index); }
    let gast = ""; const m = /^(.+?)(?:\s+[-–]\s*|\s*[-–]\s+)(.+)$/.exec(s); let titel = m ? m[2] : s, interpret = m ? m[1] : "";
    const g = FEAT.exec(titel); if (g) { gast = g[1].trim(); titel = (titel.slice(0, g.index) + titel.slice(g.index + g[0].length)).trim(); }
    if (interpret) { interpret = feat(interpret); e.interpret = gast && !glatt(interpret).includes(glatt(gast)) ? interpret + (/ ft\. /.test(interpret) ? ", " : " ft. ") + gast : interpret; }
    e.titel = titel.replace(/\s+/g, " ").trim(); return e;
  }
  const PLATZ = { titel: "titel", interpret: "interpret", album: "album", albuminterpret: "albuminterpret", jahr: "jahr", track: "track", genre: "genre", komponist: "komponist", kommentar: "kommentar", cd: "cd" };
  // „%interpret% - %titel%“ auf einen Dateinamen anwenden (wie Mp3tag „Dateiname → Tag“); null = passt nicht
  function musterLesen(muster, name) {
    const namen = [], re = muster.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%([a-z]+)%/gi, (_, n) => { namen.push(n.toLowerCase()); return "(.+?)"; });
    const m = new RegExp("^" + re + "$", "i").exec(ohneEndung(name)); if (!m) return null;
    const e = {}; namen.forEach((n, i) => { if (PLATZ[n]) e[n] = m[i + 1].trim(); }); return e;
  }
  const musterSchreiben = (muster, l) => muster.replace(/%([a-z]+)%/gi, (_, n) => { n = n.toLowerCase(); const w = n === "dateiname" ? ohneEndung(l.name) : l[n] || ""; return n === "track" && /^\d+/.test(w) ? w.split("/")[0].padStart(2, "0") : w; }).replace(/\s+/g, " ").trim();
  const GROSS = { satz: (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(), wort: (s) => s.toLowerCase().replace(/(^|[\s(\["\-/&.])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()), gross: (s) => s.toUpperCase(), klein: (s) => s.toLowerCase() };

  /* ---------- Stil ---------- */
  function stil() {
    if (document.getElementById("mw-stil")) return;
    const st = document.createElement("style"); st.id = "mw-stil";
    st.textContent = `
      .mu-innen.breit { max-width: 1400px; }
      .mw-reihe { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 12px; }
      .mw-reihe > button, .mw-knopf { min-height: 44px; padding: 8px 14px; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); color: var(--text); font: inherit; cursor: pointer; }
      .mw-reihe > button[aria-pressed="true"] { background: var(--text); color: var(--grund); }
      .mw-haupt { background: var(--akzent) !important; color: var(--grund) !important; font-weight: 600; }
      .mw button:disabled { opacity: .5; }
      .mw input[type="text"], .mw input[type="search"], .mw select { width: 100%; box-sizing: border-box; min-height: 44px; padding: 8px 12px; border: 1px solid var(--linie); border-radius: 10px; background: var(--flaeche); color: var(--text); font: inherit; font-size: 16px; }
      .mw textarea { width: 100%; box-sizing: border-box; min-height: 160px; padding: 10px 12px; border: 1px solid var(--linie); border-radius: 10px; background: var(--grund); color: var(--text); font: inherit; font-size: 16px; line-height: 1.5; resize: vertical; }
      .mw label { display: block; font-size: 14px; color: var(--text-2); }
      .mw label > input, .mw label > select { margin-top: 4px; }
      .mw-felder { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px; margin-bottom: 14px; }
      .mw .haken { display: flex; align-items: center; gap: 10px; min-height: 44px; color: var(--text); font-size: 15px; }
      .mw input[type="checkbox"] { width: 22px; height: 22px; flex: none; accent-color: var(--akzent); }
      .mw-pl { display: flex; flex-wrap: wrap; gap: 0 20px; margin-bottom: 8px; }
      .mw-kasten { border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); padding: 12px 14px; margin-bottom: 12px; }
      .mw-kasten h3 { margin: 0 0 8px; font-size: 16px; }
      .mw-unten { position: sticky; bottom: -12px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 0 12px; background: var(--grund); border-top: 1px solid var(--linie); }
      .mw-unten[hidden] { display: none; }
      .mw-unten > span { flex: 1; min-width: 120px; color: var(--text-2); font-size: 14px; }
      .mw-unten > .mw-meldung { flex: 1 1 100%; margin: 0; max-height: 35vh; overflow: auto; overflow-wrap: anywhere; color: var(--text); } .mw-meldung[role="alert"] { color: light-dark(#b3261e, #ff8a80); }
      .mw-unten.laeuft > :not(.mw-lauf) { display: none; } .mw-lauf { flex: 1 1 100%; min-width: 0; } .mw-lauf > div:first-child { display: flex; align-items: center; gap: 8px; min-height: 44px; } .mw-lauf [role="status"] { flex: 1; min-width: 0; font-weight: 600; } .mw-lauf small { display: block; font-size: 13px; color: var(--text-2); }
      .mw-balken { height: 6px; margin: 8px 0 6px; border-radius: 3px; background: var(--flaeche-2); overflow: hidden; } .mw-balken i { display: block; height: 100%; width: 0; min-width: 6px; border-radius: 3px; background: var(--akzent); transition: width .3s; } .mw-balken.offen i { width: 30%; animation: mw-hin 1.4s ease-in-out infinite alternate; } @keyframes mw-hin { to { transform: translateX(233%); } } @media (prefers-reduced-motion: reduce) { .mw-balken i { transition: none; animation: none !important; } }
      .mw-lied { display: flex; align-items: center; gap: 10px; padding: 4px 12px; min-height: 52px; }
      .mu-liste .mw-lied > button { display: block; flex: 1; width: auto; min-width: 0; min-height: 48px; padding: 4px 0; border: 0; background: none; color: var(--text); font: inherit; text-align: left; cursor: pointer; overflow-wrap: anywhere; }
      .mw-lied > label.haken { flex: 1; min-width: 0; margin: 0; min-height: 48px; cursor: pointer; } .mw-lied > label.haken > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .mw-lied small { display: block; font-size: 13px; color: var(--text-2); }
      .mu-liste .mw-lied > .mw-herz { flex: none; width: 44px; padding: 0; text-align: center; font-size: 20px; }
      .mw-fehlt { color: light-dark(#b3261e, #ff8a80); } .mw-zusatz { color: light-dark(#a04a00, #ffb454); } .mw-ok { color: light-dark(#1b7a33, #6fd58a); font-weight: 700; }
      .mw-tab { overflow: auto; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); margin-bottom: 12px; }
      .mw-tab table { width: 100%; border-collapse: collapse; font-size: 14px; }
      .mw-tab th button { border: 0; background: none; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; padding: 10px 8px; white-space: nowrap; }
      .mw-tab td { padding: 6px 8px; border-top: 1px solid var(--linie); max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mw-tab tr[data-id] { cursor: pointer; } .mw-tab th { text-align: left; position: sticky; top: 0; background: var(--flaeche-2); }
      .mw-gruppe { position: relative; margin-bottom: 10px; } .mw-gruppe > input { position: absolute; left: 12px; top: 13px; z-index: 1; } .mw-gruppe summary { min-height: 48px; box-sizing: border-box; padding: 12px 14px 12px 46px; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); cursor: pointer; overflow-wrap: anywhere; } .mw-gruppe details[open] summary { margin-bottom: 8px; }
      .mw-alt { color: var(--text-2); text-decoration: line-through; }
      .mw-bilder { display: flex; gap: 8px; overflow-x: auto; padding: 4px 0; } .mw-bilder button { flex: none; width: 92px; border: 1px solid var(--linie); border-radius: 10px; background: var(--grund); padding: 4px; font-size: 13px; color: var(--text); overflow: hidden; }
      .mw-bilder img, .mw-bild { width: 84px; height: 84px; object-fit: cover; border-radius: 6px; background: var(--flaeche-2); display: block; }
      .mw-bild { width: 140px; height: 140px; }
      .mw-mini { flex: none; width: 52px; height: 52px; object-fit: cover; border-radius: 6px; background: var(--flaeche-2); }`;
    document.head.appendChild(st);
  }
  // Die Fußleiste, die gerade zu sehen ist; neu = notfalls eine anlegen (leere Vorschlagsliste)
  const fuss = (fl, neu) => { let u = [...fl.querySelectorAll(".mw-unten")].find((x) => !x.hidden); if (!u && neu) { fl.insertAdjacentHTML("beforeend", `<div class="mw-unten mw-extra"></div>`); u = fl.lastElementChild; } return u; };
  /* Meldungen stehen in der Fußleiste, wo auch der Knopf ist (C226). Oben eingesetzt waren sie nach dem Tippen unten nicht zu sehen,
     und Hochscrollen riss die Stelle in der Liste weg. Nur Ansichten ohne Fußleiste melden weiter oben. */
  const meldung = (fl, t, art = "status", unten = false) => {
    fl.querySelectorAll(".mw-meldung").forEach((x) => x.remove()); if (!t) return; const u = fuss(fl, unten);
    (u || fl).insertAdjacentHTML("afterbegin", `<p class="mu-info mw-meldung" role="${art}">${escH(t)}</p>`); if (!u) fl.firstElementChild.scrollIntoView({ block: "center" });
  };
  const alle = () => { const pl = B().playlistNamen(); return Object.entries(B().lieder()).map(([id, l]) => ({ id, ...l, playlists: (pl[id] || []).join(", ") })); }, abspielbar = (l) => l.map((x) => B().alsTitel(x.id)).filter(Boolean);
  const anzeige = (x) => x.titel || ohneEndung(x.name);

  /* ---------- Startseite der Musik ---------- */
  async function start(fl, nav) {
    stil(); const box = document.createElement("div"); box.className = "mw"; fl.prepend(box);
    box.innerHTML = `<div class="mw-reihe"><button type="button" data-w="suche">Suchen</button><button type="button" data-w="lieblinge">♥ Lieblingslieder</button><button type="button" data-w="listen">Playlists</button><button type="button" data-w="interpreten">Interpreten</button><button type="button" data-w="werkstatt">Lieder bearbeiten</button><button type="button" data-w="wuensche">Musikwünsche</button></div>${playlists().length ? `<div class="mw-reihe" role="group" aria-label="Playlists">${playlists().map((p) => `<button type="button" data-p="${escH(p.id)}">▶ ${escH(p.name)}</button>`).join("")}</div>` : ""}`;
    box.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => playlistOeffnen(nav, b.dataset.p)));
    const ziel = { suche: ["Suchen", suche], lieblinge: ["Lieblingslieder", lieblinge], listen: ["Playlists", listen], interpreten: ["Interpreten", interpreten], werkstatt: ["Lieder bearbeiten", werkstatt, true], wuensche: ["Musikwünsche", wuensche] };
    box.querySelectorAll("[data-w]").forEach((b) => b.addEventListener("click", () => { const [name, bau, breit] = ziel[b.dataset.w]; nav.tiefer({ name, bau: gesichert(bau), breit }); }));
  }
  // Jede Ebene braucht den Bestand; fehlt er noch, wird er hier einmal eingelesen
  const gesichert = (bau) => async (fl, nav, noch) => {
    stil(); fl.innerHTML = `<p class="mu-info">Wird geladen …</p>`;
    try { await B().laden(); if (!noch()) return; if (!Object.keys(B().lieder()).length) await einlesen(fl, noch); if (noch()) { fl.innerHTML = `<div class="mw"></div>`; await bau(fl.firstElementChild, nav, noch); } }
    catch (e) { if (noch()) fl.innerHTML = `<p class="mu-info" role="alert">${escH(e.offline ? "Keine Verbindung – Musik gibt es nur online." : e.message)}</p>`; }
  };
  async function einlesen(fl, noch) {
    fl.innerHTML = `<p class="mu-info" role="status">Lieder werden gesucht …</p>`; const p = fl.firstElementChild;
    return B().abgleichen((n, g) => { if (noch()) p.textContent = g ? `Lieder werden eingelesen: ${n} von ${g}. Das dauert nur beim ersten Mal länger.` : "Alles auf dem neuesten Stand."; });
  }

  /* ---------- Bibliothek ---------- */
  const zeileLied = (x) => `<li class="mw-lied"><button type="button" data-spiel="${escH(x.id)}">${escH(anzeige(x))}<small>${escH([x.interpret, x.album].filter(Boolean).join(" · "))}</small></button><button type="button" class="mw-herz" data-herz="${escH(x.id)}" aria-label="Lieblingslied" aria-pressed="${B().liebling(x.id)}">${B().liebling(x.id) ? "♥" : "♡"}</button><button type="button" class="mw-herz" data-mehr="${escH(x.id)}" aria-label="Mehr">⋯</button></li>`;
  function liederliste(box, liste, nav, { pid, noch } = {}) {
    box.innerHTML = liste.length ? `<ul class="mu-liste">${liste.slice(0, 300).map(zeileLied).join("")}</ul>${liste.length > 300 ? `<p class="mu-info">Die ersten 300 von ${liste.length}.</p>` : ""}` : `<p class="mu-info">Keine Lieder.</p>`;
    box.onclick = async (e) => {
      const s = e.target.closest("[data-spiel]"), h = e.target.closest("[data-herz]"), m = e.target.closest("[data-mehr]");
      if (s) { const l = abspielbar(liste); nav.starten(l, l.findIndex((x) => x.id === s.dataset.spiel)); }
      if (h) { const an = h.textContent !== "♥"; h.textContent = an ? "♥" : "♡"; h.setAttribute("aria-pressed", an); try { await B().lieblingSetzen(h.dataset.herz, an); } catch (f) { h.textContent = an ? "♡" : "♥"; h.setAttribute("aria-pressed", !an); if (!noch || noch()) meldung(box, f.message, "alert"); } }
      if (m) nav.tiefer({ name: "Lied", bau: gesichert((fl, n, nochDa) => lied(fl, n, m.dataset.mehr, pid, nochDa)) });
    };
  }
  function lied(fl, nav, id, pid) {
    const x = B().lieder()[id], pl = B().sammlung().playlists.filter((p) => !p.archiviert);
    fl.innerHTML = `<h3>${escH(anzeige(x))}</h3><p class="mu-info">${escH([x.interpret, x.album, x.jahr, x.genre].filter(Boolean).join(" · "))}</p>
      <div class="mw-reihe"><button type="button" data-t="tags">Tags bearbeiten</button>${pid ? `<button type="button" data-t="raus">Aus dieser Playlist nehmen</button>` : ""}</div>
      <h3>In Playlist legen</h3><div class="mw-reihe">${pl.map((p) => `<button type="button" data-p="${escH(p.id)}">${escH(p.name)}</button>`).join("")}</div>
      <label>Neue Playlist<input type="text" data-neu maxlength="80"></label><div class="mw-reihe" style="margin-top:8px"><button type="button" data-t="anlegen">Anlegen und hineinlegen</button></div>`;
    fl.onclick = async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      try {
        if (b.dataset.t === "tags") return nav.tiefer({ name: "Tags bearbeiten", bau: gesichert((f, n, noch) => formular(f, n, [id], noch)) });
        if (b.dataset.p) { b.disabled = true; await B().playlistDazu(b.dataset.p, [id]); meldung(fl, `Liegt jetzt in „${b.textContent}“.`); }
        if (b.dataset.t === "raus") { b.disabled = true; await B().playlistRaus(pid, id); nav.zurueck(); }
        if (b.dataset.t === "anlegen") { const n = fl.querySelector("[data-neu]").value.trim(); if (!n) return meldung(fl, "Bitte einen Namen eingeben.", "alert"); b.disabled = true; await B().playlistNeu(n, [id]); lied(fl, nav, id, pid); meldung(fl, `Playlist „${n}“ angelegt.`); }
      } catch (f) { b.disabled = false; meldung(fl, f.message, "alert"); }
    };
  }
  const passt = (x, text) => { const h = glatt([x.name, x.titel, x.interpret, x.album, x.genre, x.jahr, x.playlists].join(" ")); return glatt(text).split(/\s+/).filter(Boolean).every((y) => h.includes(y)); };
  let suchtext = "";
  function suche(fl, nav, noch) {
    fl.innerHTML = `<label>Titel, Interpret, Album, Genre, Playlist<input type="search" value="${escH(suchtext)}"></label><div data-erg style="margin-top:12px"></div>`;
    const i = fl.querySelector("input"), erg = fl.querySelector("[data-erg]"), l = alle().sort((a, b) => nachText(anzeige(a), anzeige(b)));
    const zeig = () => { suchtext = i.value; liederliste(erg, l.filter((x) => passt(x, i.value)), nav, { noch }); };
    let uhr; i.addEventListener("input", () => { clearTimeout(uhr); uhr = setTimeout(zeig, 150); }); zeig(); i.focus();
  }
  const kopfAbspielen = (fl, liste, nav, mehr = "") => { fl.innerHTML = `<div class="mu-start"><button type="button" data-a="">Alles abspielen</button><button type="button" data-a="1">Zufällig</button></div>${mehr}<div data-erg></div>`; fl.querySelectorAll("[data-a]").forEach((b) => { b.disabled = !liste.length; b.addEventListener("click", () => nav.starten(abspielbar(liste), 0, !!b.dataset.a)); }); return fl.querySelector("[data-erg]"); };
  const nachIds = (ids) => { const l = B().lieder(); return ids.filter((i) => l[i]).map((id) => ({ id, ...l[id] })); };
  const lieblinge = (fl, nav, noch) => { const l = nachIds(B().sammlung().lieblinge); liederliste(kopfAbspielen(fl, l, nav), l, nav, { noch }); };
  const playlists = () => B().sammlung().playlists.filter((p) => !p.archiviert);
  function playlistOeffnen(nav, pid) {
    nav.tiefer({ name: B().sammlung().playlists.find((x) => x.id === pid).name, bau: gesichert((f, n, noch) => {
      const p = B().sammlung().playlists.find((x) => x.id === pid), l = nachIds(p.lieder), erg = kopfAbspielen(f, l, n, `<div class="mw-reihe"><button type="button" data-auswahl>Lieder auswählen</button><button type="button" data-weg>Playlist ausblenden</button></div>`); liederliste(erg, l, n, { pid: p.id, noch });
      if (!l.length) erg.innerHTML = `<p class="mu-info">Diese Playlist ist noch leer. Über „Lieder auswählen“ kommen Lieder hinein.</p>`;
      f.querySelector("[data-auswahl]").addEventListener("click", () => auswahlOeffnen(n, p));
      f.querySelector("[data-weg]").addEventListener("click", async (ev) => { if (!confirm(`„${p.name}“ ausblenden? Die Lieder bleiben.`)) return; ev.target.disabled = true; try { await B().playlistWeg(p.id); n.zurueck(); } catch (x) { ev.target.disabled = false; meldung(f, x.message, "alert"); } });
    }) });
  }
  /* Lieder einer Playlist aus allen Liedern an- und abwählen. Nicht gespeicherte Haken bleiben bis zum Schließen der App gemerkt:
     offen = Playlist → Map(Lied → an/ab), nur die Abweichungen vom gespeicherten Stand */
  const offen = new Map();
  const auswahlOeffnen = (nav, p) => nav.tiefer({ name: `Lieder für „${p.name}“`, bau: gesichert((f, n, noch) => auswahl(f, n, p.id, noch)) });
  function auswahl(fl, nav, pid, noch) {
    const drin = new Set(B().sammlung().playlists.find((x) => x.id === pid).lieder), l = alle().sort((a, b) => nachText(anzeige(a), anzeige(b)));
    if (!offen.has(pid)) offen.set(pid, new Map());
    const neu = offen.get(pid), an = (id) => neu.get(id) ?? drin.has(id), setze = (id, w) => { neu.delete(id); if (w !== drin.has(id)) neu.set(id, w); };
    for (const id of [...neu.keys()]) setze(id, neu.get(id));   // inzwischen anders gespeichert
    fl.innerHTML = `<label>Suchen: Titel, Interpret, Album, Genre, Playlist<input type="search"></label><div class="mw-reihe" role="group" aria-label="Anzeige" style="margin-top:12px"><button type="button" data-nur="" aria-pressed="true"></button><button type="button" data-nur="1" aria-pressed="false"></button></div><div data-erg></div>
      <div class="mw-unten"><span data-zahl role="status"></span><button type="button" class="mw-knopf" data-t="ab">Abbrechen</button><button type="button" class="mw-knopf mw-haupt" data-t="speichern">Speichern</button></div>`;
    const i = fl.querySelector("input"), erg = fl.querySelector("[data-erg]"), knoepfe = [...fl.querySelectorAll("[data-nur]")], sp = fl.querySelector('[data-t="speichern"]'); let nur = false, treffer = [], hoechstens = 300, laeuft = false;
    const zahl = () => {
      const n = l.filter((x) => an(x.id)).length, g = treffer.filter((x) => an(x.id)).length, a = erg.querySelector("[data-alle]"); knoepfe[0].textContent = `Alle (${l.length})`; knoepfe[1].textContent = `Ausgewählt (${n})`;
      fl.querySelector("[data-zahl]").textContent = `${n} ausgewählt${neu.size ? `, ${neu.size} noch nicht gespeichert` : ""}`; sp.disabled = laeuft || !neu.size; if (a) { a.checked = g === treffer.length; a.indeterminate = g > 0 && g < treffer.length; }
    };
    const zeig = () => {
      treffer = l.filter((x) => (!nur || an(x.id)) && passt(x, i.value));
      erg.innerHTML = treffer.length ? `<label class="haken"><input type="checkbox" data-alle>${i.value.trim() ? "Alle Treffer" : "Alle"} (${treffer.length})</label><ul class="mu-liste">${treffer.slice(0, hoechstens).map((x) => `<li class="mw-lied"><label class="haken"><input type="checkbox" data-lied="${escH(x.id)}" ${an(x.id) ? "checked" : ""}><span>${escH(anzeige(x))}<small>${escH([x.interpret, x.album].filter(Boolean).join(" · "))}</small></span></label></li>`).join("")}</ul>${treffer.length > hoechstens ? `<div class="mw-reihe"><button type="button" data-t="mehr">Weitere anzeigen (${treffer.length - hoechstens})</button></div>` : ""}` : `<p class="mu-info">${nur && !i.value.trim() ? "Noch kein Lied ausgewählt." : "Nichts gefunden."}</p>`; zahl();
    };
    let uhr; i.addEventListener("input", () => { clearTimeout(uhr); uhr = setTimeout(() => { hoechstens = 300; zeig(); }, 150); });
    erg.addEventListener("change", (e) => { const c = e.target; if (c.dataset.lied) setze(c.dataset.lied, c.checked); else { const w = c.checked; treffer.forEach((x) => setze(x.id, w)); erg.querySelectorAll("[data-lied]").forEach((y) => { y.checked = w; }); } zahl(); });
    fl.onclick = async (e) => {
      const b = e.target.closest("button"); if (!b || laeuft) return; const t = b.dataset.t;
      if ("nur" in b.dataset) { nur = !!b.dataset.nur; knoepfe.forEach((k) => k.setAttribute("aria-pressed", k === b)); hoechstens = 300; return zeig(); }
      if (t === "mehr") { hoechstens += 300; return zeig(); }
      if (t === "ab") { offen.delete(pid); return nav.zurueck(); }
      if (t !== "speichern") return;
      laeuft = true; fl.querySelectorAll("input, button").forEach((x) => { x.disabled = true; }); fl.querySelector("[data-zahl]").textContent = "Wird gespeichert …";
      const ids = (w) => [...neu].filter(([, v]) => v === w).map(([id]) => id);
      try { await B().playlistAendern(pid, ids(true), ids(false)); offen.delete(pid); if (noch()) nav.zurueck(); }
      catch (f) { laeuft = false; if (!noch()) return; fl.querySelectorAll("input, button").forEach((x) => { x.disabled = false; }); zahl(); meldung(fl, `Nicht gespeichert: ${f.message}`, "alert"); }
    };
    const rest = neu.size; zeig(); if (rest) meldung(fl, "Ihre letzten Haken sind noch da, aber noch nicht gespeichert.");
  }
  function listen(fl, nav) {
    const pl = playlists();
    fl.innerHTML = `<form class="mw-kasten"><label>Neue Playlist<input type="text" maxlength="80" autocomplete="off" data-plname-neu></label><div class="mw-reihe" style="margin:8px 0 0"><button class="mw-haupt">Anlegen und Lieder auswählen</button></div></form>` + (pl.length ? `<ul class="mu-liste">${pl.map((p) => `<li><button type="button" data-p="${escH(p.id)}"><b>${escH(p.name)}</b><small>${p.lieder.length} ›</small></button></li>`).join("")}</ul>` : `<p class="mu-info">Noch keine Playlist.</p>`);
    fl.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault(); const i = fl.querySelector("[data-plname-neu]"), k = e.target.querySelector("button"), n = i.value.trim(); if (k.disabled) return; if (!n) return meldung(fl, "Bitte einen Namen eingeben.", "alert");
      if (playlists().some((p) => p.name.trim().toLowerCase() === n.toLowerCase())) return meldung(fl, `Die Playlist „${n}“ gibt es schon.`, "alert");
      k.disabled = true;
      try { const id = await B().playlistNeu(n); if (!fl.isConnected) return; playlistOeffnen(nav, id); auswahlOeffnen(nav, { id, name: n }); } catch (f) { k.disabled = false; meldung(fl, f.message, "alert"); }
    });
    fl.onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) playlistOeffnen(nav, b.dataset.p); };
  }
  function interpreten(fl, nav) {
    const z = new Map(); for (const x of alle()) { const n = (x.albuminterpret || x.interpret || "Unbekannt").replace(/ (?:feat|ft)\. .*$/i, ""); (z.get(n) || z.set(n, []).get(n)).push(x); }
    const l = [...z].sort((a, b) => nachText(a[0], b[0]));
    fl.innerHTML = `<ul class="mu-liste">${l.map(([n, x], i) => `<li><button type="button" data-i="${i}"><b>${escH(n)}</b><small>${x.length} ›</small></button></li>`).join("")}</ul>`;
    fl.onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) { const [n, x] = l[b.dataset.i]; nav.tiefer({ name: n, bau: gesichert((f, na, noch) => { const li = nachIds(x.map((y) => y.id)).sort((a, c) => nachText(a.album, c.album) || nachText(a.track, c.track) || nachText(anzeige(a), anzeige(c))); liederliste(kopfAbspielen(f, li, na), li, na, { noch }); }) }); } };
  }

  /* ---------- Musikwünsche (C238): Eingabe und Liste, gespeichert wird nur in der Excel ---------- */
  // Liegt das Lied schon in der Musik? Gleicher Titel (ohne Fassung in Klammern) und, wenn beide bekannt sind, derselbe Interpret
  function imBestand(lied, interpret) {
    const t = kern(lied) || glatt(lied).trim(), i = kern(interpret); if (!t) return [];
    return alle().filter((x) => { const d = ausDateiname(x.name), xt = x.titel || d.titel || "", xi = kern(x.interpret || d.interpret); return (kern(xt) || glatt(xt).trim()) === t && (!i || !xi || xi.includes(i) || i.includes(xi)); });
  }
  const entwurf = { lied: "", interpret: "" };   // Angefangenes bleibt, bis es eingetragen oder die App geschlossen ist
  async function wuensche(fl, nav, noch) {
    const namen = [...new Set(alle().map((x) => x.interpret).filter(Boolean))].sort(nachText); let stand = null, laeuft = false;
    fl.innerHTML = `<form class="mw-kasten"><div class="mw-felder" style="margin-bottom:0"><label>Lied<input type="text" data-wl maxlength="200" autocomplete="off" enterkeyhint="next" value="${escH(entwurf.lied)}"></label><label>Interpret<input type="text" data-wi maxlength="200" autocomplete="off" enterkeyhint="done" list="mw-winterpreten" value="${escH(entwurf.interpret)}"></label></div>
      <datalist id="mw-winterpreten">${namen.map((n) => `<option value="${escH(n)}"></option>`).join("")}</datalist><div data-hinweis role="status"></div><div class="mw-reihe" style="margin:12px 0 0"><button class="mw-haupt" data-ein>In die Excel eintragen</button></div></form><div data-liste><p class="mu-info">Wird aus der Excel gelesen …</p></div>`;
    const f = fl.querySelector("form"), wl = f.querySelector("[data-wl]"), wi = f.querySelector("[data-wi]"), ein = f.querySelector("[data-ein]"), hin = f.querySelector("[data-hinweis]"), li = fl.querySelector("[data-liste]");
    const name = (x) => [x.lied, x.interpret].filter(Boolean).join(" – "), sag = (t, art = "status") => { hin.innerHTML = t ? `<p class="mu-info mw-meldung" role="${art}" style="margin:12px 0 0">${escH(t)}</p>` : ""; };
    let gewarnt = ""; const knopf = () => { ein.textContent = gewarnt ? "Trotzdem eintragen" : "In die Excel eintragen"; };
    const sperre = (an) => { laeuft = an; fl.querySelectorAll("button, input").forEach((x) => { x.disabled = an; }); };
    const zeig = () => {
      const l = stand.liste.map((x, n) => ({ ...x, n })).reverse();   // neueste oben
      li.innerHTML = `<h3>${l.length === 1 ? "1 Wunsch" : `${l.length} Wünsche`}</h3>${l.length ? `<ul class="mu-liste">${l.map((x) => `<li class="mw-lied"><span style="flex:1;min-width:0;overflow-wrap:anywhere">${escH(x.lied || "(ohne Titel)")}<small>${escH(x.interpret)}${x.lied && imBestand(x.lied, x.interpret).length ? ` <span class="mw-ok">✓ liegt schon in der Musik</span>` : ""}</small></span><button type="button" class="mw-herz" data-wweg="${x.n}" aria-label="${escH(name(x))} entfernen">✕</button></li>`).join("")}</ul>` : `<p class="mu-info">Noch keine Wünsche.</p>`}
        <div class="mw-reihe"><button type="button" data-wneu>Neu laden</button>${/^https:\/\//.test(stand.webUrl) ? `<a class="mw-knopf" style="display:inline-flex;align-items:center;text-decoration:none" href="${escH(stand.webUrl)}" target="_blank" rel="noopener">In Excel öffnen</a>` : ""}</div>`;
    };
    const fehler = (e) => (e.offline ? "Keine Verbindung. Es wurde nichts eingetragen, Ihre Eingabe bleibt stehen." : e.message);
    const lies = async () => { try { const s = await B().wuensche(); if (!noch()) return; stand = s; zeig(); } catch (e) { if (noch()) li.innerHTML = `<p class="mu-info" role="alert">${escH(e.offline ? "Keine Verbindung – die Wunschliste gibt es nur online." : e.message)}</p><div class="mw-reihe"><button type="button" data-wneu>Neu laden</button></div>`; } };
    f.addEventListener("input", () => { entwurf.lied = wl.value; entwurf.interpret = wi.value; gewarnt = ""; knopf(); sag(""); });
    wl.addEventListener("keydown", (e) => { if (e.key === "Enter" && !wi.value.trim()) { e.preventDefault(); wi.focus(); } });
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); if (laeuft) return; const x = { lied: wl.value.trim(), interpret: wi.value.trim() }; if (!x.lied) { sag("Bitte ein Lied eingeben.", "alert"); return wl.focus(); }
      const da = imBestand(x.lied, x.interpret), schl = JSON.stringify(x);
      if (da.length && gewarnt !== schl) { gewarnt = schl; knopf(); return sag(`Liegt schon in der Musik: ${da.slice(0, 3).map((y) => [anzeige(y), y.interpret].filter(Boolean).join(" – ")).join("; ")}${da.length > 3 ? ` und ${da.length - 3} weitere` : ""}.`, "alert"); }
      sperre(true); sag("Wird in die Excel eingetragen …");
      try {
        const s = await B().wunschDazu(x.lied, x.interpret); entwurf.lied = entwurf.interpret = ""; if (!noch()) return;
        stand = s; sperre(false); zeig(); wl.value = wi.value = ""; gewarnt = ""; knopf(); sag(s.schon ? `„${name(x)}“ steht schon auf der Liste.` : `„${name(x)}“ steht jetzt in der Excel.`); wl.focus();
      } catch (g) { if (!noch()) return; sperre(false); sag(fehler(g), "alert"); }
    });
    li.addEventListener("click", async (e) => {
      if (laeuft) return; if (e.target.closest("[data-wneu]")) { li.innerHTML = `<p class="mu-info">Wird aus der Excel gelesen …</p>`; return lies(); }
      const b = e.target.closest("[data-wweg]"); if (!b) return; const x = stand.liste[b.dataset.wweg]; if (!confirm(`„${name(x)}“ aus der Excel entfernen?`)) return;
      sperre(true); try { const s = await B().wunschWeg(x); if (!noch()) return; stand = s; sperre(false); zeig(); sag(`„${name(x)}“ ist entfernt.`); } catch (g) { if (!noch()) return; sperre(false); sag(g.offline ? "Keine Verbindung. Bitte die Liste später neu laden und prüfen." : g.message, "alert"); }
    });
    await lies();
  }

  /* ---------- Werkstatt: Liste ---------- */
  const W = { art: "unfertig", text: "", wahl: new Set(), nach: "name", ab: false, meldung: null, abgeglichen: 0 };   // meldung: { text, art }, gezeigt beim nächsten Aufbau der Liste
  function doppelte(l) { const z = new Map(); for (const x of l) { const k = kern(x.titel || ausDateiname(x.name).titel) + "|" + kern(x.interpret || ausDateiname(x.name).interpret); if (k.length > 3) (z.get(k) || z.set(k, []).get(k)).push(x.id); } return new Set([...z.values()].filter((v) => v.length > 1).flat()); }
  const ARTEN = { unfertig: "Unfertig", vorschlag: "Vorschläge", alle: "Alle", doppelt: "Doppelt" };
  async function werkstatt(fl, nav, noch) {
    if (LAUF) {   // zwischendurch weggegangen und zurück: Stand zeigen, danach die Liste
      fl.innerHTML = `<p class="mu-info">Es werden noch Lieder gespeichert. Die Liste kommt danach.</p><div class="mw-unten"></div>`; const l = LAUF; l.zeigen(fl); l.ende.then(() => setTimeout(() => { if (noch()) nav.neu(); })); return;
    }
    // Beim Öffnen einmal abgleichen, danach höchstens alle 10 Minuten
    if (Date.now() - W.abgeglichen > 6e5) { const e = await einlesen(fl, noch); W.abgeglichen = Date.now(); if (!noch()) return; if (e.pech) W.meldung = { text: `${e.pech} Lieder ließen sich nicht lesen. Beim nächsten Einlesen wird es erneut versucht.`, art: "status" }; }
    const breit = matchMedia("(min-width: 900px)").matches, sp = ["stand", "name", "titel", "interpret", "album", "albuminterpret", "jahr", "track", "genre", "playlists", "kommentar", "bild", "text", "ordner"];
    const kopfname = (f) => ({ stand: "Stand", name: "Dateiname", ordner: "Pfad", playlists: "Playlists", text: "Liedtext" }[f] || B().NAMEN[f]);
    fl.innerHTML = `<div class="mw-reihe" role="group" aria-label="Auswahl der Lieder"></div><label>Filter<input type="search" value="${escH(W.text)}"></label><div data-erg style="margin-top:12px"></div>
      <div class="mw-unten"><span data-zahl></span><button type="button" class="mw-knopf" data-t="keine">Auswahl aufheben</button><button type="button" class="mw-knopf" data-t="aktionen">Aktionen</button><button type="button" class="mw-knopf mw-haupt" data-t="tags">Tags bearbeiten</button></div>
      <div class="mw-reihe"><button type="button" data-t="neu">Neu einlesen</button><button type="button" data-t="zurueck">Letzte Änderung zurücknehmen</button><button type="button" data-t="csv">Liste als CSV</button><button type="button" data-t="m3u">Liste als M3U</button></div>`;
    let gezeigt = [];
    const zeig = () => { if (LAUF) return; fl.querySelector(".mw-extra")?.remove(); bauen(); if (W.meldung) { meldung(fl, W.meldung.text, W.meldung.art, true); W.meldung = null; } };
    const bauen = () => {
      const l = alle(), dopp = doppelte(l), v = B().vorschlaege(), offen = l.filter((x) => !x.nurLesen && B().fehlt(x).length), n = { unfertig: offen.length, vorschlag: v.length, alle: l.length, doppelt: dopp.size };
      fl.firstElementChild.innerHTML = Object.entries(ARTEN).map(([a, t]) => `<button type="button" data-art="${a}" aria-pressed="${W.art === a}">${t} (${n[a]})</button>`).join("");
      const erg = fl.querySelector("[data-erg]"); fl.querySelector(".mw-unten").hidden = W.art === "vorschlag";
      if (W.art === "vorschlag") { fl.querySelector('[data-t="zurueck"]').disabled = !B().kannZurueck(); return vorschlagsliste(erg, v, fl, nav, zeig); }
      const w = glatt(W.text).split(/\s+/).filter(Boolean);
      gezeigt = (W.art === "alle" ? l : W.art === "doppelt" ? l.filter((x) => dopp.has(x.id)) : offen).filter((x) => { const h = glatt([x.name, x.ordner, x.playlists, ...FELDER.map((f) => x[f])].join(" ")); return w.every((y) => h.includes(y)); });
      const s = W.art === "doppelt" ? (x) => kern(x.titel || ausDateiname(x.name).titel) : (x) => (W.nach === "stand" ? String(x.nurLesen ? 99 : B().fehlt(x).length * 10 + B().zusatzFehlt(x).length).padStart(3, "0") : W.nach === "bild" ? (x.bild ? "1" : "0") : x[W.nach]); gezeigt.sort((a, b) => nachText(s(a), s(b)) * (W.ab ? -1 : 1) || nachText(a.name, b.name));
      const viel = gezeigt.slice(0, 600), wahl = (x) => `<input type="checkbox" data-wahl="${escH(x.id)}" aria-label="${escH(x.name)} auswählen" ${W.wahl.has(x.id) ? "checked" : ""}>`;
      const namen = (l) => l.map((y) => B().NAMEN[y]).join(", "), ok = (x) => (x.nurLesen || B().fehlt(x).length ? "" : `<span class="mw-ok" role="img" aria-label="Vollständig">✓</span>`);
      const f = (x) => { if (x.nurLesen) return ""; const a = B().fehlt(x), z = B().zusatzFehlt(x); return `${a.length ? `<span class="mw-fehlt">fehlt: ${namen(a)}</span> ` : ""}${z.length ? `<span class="mw-zusatz">ohne: ${namen(z)}</span>` : ""}`; };
      const zelle = (x, c) => { if (c === "stand") return ok(x); const w = c === "bild" ? (x.bild ? "ja" : "") : c === "text" ? (x.text ? "ja" : "") : escH(x[c] || ""); if (w || x.nurLesen) return w; return B().fehlt(x).includes(c) ? `<span class="mw-fehlt">fehlt</span>` : B().zusatzFehlt(x).includes(c) ? `<span class="mw-zusatz">leer</span>` : ""; };
      const legende = `<p class="mu-info"><span class="mw-ok">✓</span> Titel, Interpret, Cover, Kommentar, Album und Album-Interpret sind da. <span class="mw-fehlt">Rot</span>: davon fehlt etwas. <span class="mw-zusatz">Orange</span>: nur ein Hinweis (Jahr, Genre, Track, Komponist).</p>`;
      erg.innerHTML = !gezeigt.length ? `<p class="mu-info">${W.art === "unfertig" ? "Alles fertig: Jedes Lied hat den grünen Haken." : "Keine Lieder."}</p>` : legende + (breit
        ? `<div class="mw-tab"><table><thead><tr><th><input type="checkbox" data-alle aria-label="Alle auswählen"></th>${sp.map((c) => `<th aria-sort="${W.nach === c ? (W.ab ? "descending" : "ascending") : "none"}"><button type="button" data-nach="${c}">${kopfname(c)}${W.nach === c ? (W.ab ? " ↓" : " ↑") : ""}</button></th>`).join("")}</tr></thead><tbody>${viel.map((x) => `<tr data-id="${escH(x.id)}"><td>${wahl(x)}</td>${sp.map((c) => `<td title="${escH(c === "bild" ? "" : x[c])}">${zelle(x, c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
        : `<label class="haken"><input type="checkbox" data-alle>Alle ${gezeigt.length} auswählen</label><ul class="mu-liste">${viel.map((x) => `<li class="mw-lied">${wahl(x)}<button type="button" data-id="${escH(x.id)}">${ok(x)} ${escH(x.name)}<small>${escH([x.titel, x.interpret].filter(Boolean).join(" · "))} ${f(x)}</small></button></li>`).join("")}</ul>`) + (gezeigt.length > 600 ? `<p class="mu-info">Die ersten 600 von ${gezeigt.length}. Bitte filtern.</p>` : "");
      zaehlen();
    };
    const zaehlen = () => { const n = [...W.wahl].length, da = gezeigt.length && gezeigt.every((x) => W.wahl.has(x.id)); fl.querySelector("[data-zahl]").textContent = `${n} ausgewählt`; const a = fl.querySelector("[data-alle]"); if (a) a.checked = !!da; fl.querySelectorAll('[data-t="tags"], [data-t="aktionen"], [data-t="keine"]').forEach((b) => { b.disabled = !n; }); fl.querySelector('[data-t="zurueck"]').disabled = !B().kannZurueck(); };
    fl.onchange = (e) => { const c = e.target; if (c.dataset.wahl) { c.checked ? W.wahl.add(c.dataset.wahl) : W.wahl.delete(c.dataset.wahl); zaehlen(); } if ("alle" in c.dataset) { for (const x of gezeigt) c.checked ? W.wahl.add(x.id) : W.wahl.delete(x.id); zeig(); } };
    let uhr; fl.querySelector('input[type="search"]').addEventListener("input", (e) => { W.text = e.target.value; clearTimeout(uhr); uhr = setTimeout(zeig, 150); });
    fl.onclick = async (e) => {
      const b = e.target.closest("[data-art], [data-nach], [data-t], [data-id]"); if (!b || e.target.matches('input[type="checkbox"]')) return; const d = b.dataset;
      if (d.art) { W.art = d.art; W.wahl.clear(); return zeig(); }
      if (d.nach) { W.ab = W.nach === d.nach && !W.ab; W.nach = d.nach; return zeig(); }
      if (d.id) return nav.tiefer({ name: "Tags bearbeiten", bau: gesichert((f, n, no) => formular(f, n, [d.id], no)) });
      const ids = [...W.wahl].filter((i) => B().lieder()[i]);
      if (d.t === "keine") { W.wahl.clear(); zeig(); }
      if (d.t === "tags") nav.tiefer({ name: ids.length === 1 ? "Tags bearbeiten" : `${ids.length} Lieder bearbeiten`, bau: gesichert((f, n, no) => formular(f, n, ids, no)) });
      if (d.t === "aktionen") nav.tiefer({ name: `Aktionen (${ids.length})`, breit: true, bau: gesichert((f, n, no) => aktionen(f, n, ids, no)) });
      if (d.t === "neu") { W.abgeglichen = 0; nav.neu(); }
      if (d.t === "zurueck") { if (!confirm("Die zuletzt gespeicherten Änderungen zurücknehmen?")) return; b.disabled = true; W.meldung = await ausfuehren(fl, (fort, halt) => B().zuruecknehmen(fort, { halt }), "zurückgenommen", B().kannZurueck()); zeig(); }
      if (d.t === "csv" || d.t === "m3u") ausgabe(d.t, W.wahl.size ? gezeigt.filter((x) => W.wahl.has(x.id)) : gezeigt);
    };
    zeig();
  }
  function ausgabe(art, l) {
    const z = (s) => { s = String(s ?? ""); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };   // Excel soll Titel nie als Formel lesen
    const t = art === "csv" ? "\uFEFF" + [["Dateiname", "Ordner", ...FELDER.map((f) => B().NAMEN[f]), "Cover", "Liedtext", "Playlists"], ...l.map((x) => [x.name, x.ordner, ...FELDER.map((f) => x[f]), x.bild ? "ja" : "nein", x.text ? "ja" : "nein", x.playlists])].map((r) => r.map(z).join(";")).join("\r\n") : "#EXTM3U\n" + l.map((x) => `#EXTINF:-1,${[x.interpret, anzeige(x)].filter(Boolean).join(" - ")}\n${x.ordner}/${x.name}`).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([t], { type: art === "csv" ? "text/csv" : "audio/x-mpegurl" })); a.download = art === "csv" ? "Musikliste.csv" : "Musikliste.m3u8"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  }
  /* Führt einen Speichervorgang aus und meldet ehrlich, was nicht ging (C226). Der Stand steht in der Fußleiste, dort wo getippt wurde; alles andere ist gesperrt.
     tat(fort, halt) wie bei RB_BESTAND.stapel; anzahl = Lieder (0: ohne Zähler). → { …Ergebnis, text, art }, auch wenn es ganz scheitert ({ fehler: true }) */
  let LAUF = null;
  const dauer = (s) => { const m = Math.round(s / 60); return s < 60 ? "noch unter 1 Minute" : m < 60 ? `noch etwa ${m} ${m === 1 ? "Minute" : "Minuten"}` : `noch etwa ${Math.floor(m / 60)} Std. ${m % 60} Min.`; };
  // Alles außer der Fußleiste sperren: „inert“ lässt sich innen nicht wieder aufheben, deshalb die Nachbarn auf dem Weg nach oben
  function sperren(fl, u) { const zu = []; for (let e = u; e !== fl && e.parentElement; e = e.parentElement) for (const x of e.parentElement.children) if (x !== e && !x.inert) { x.inert = true; zu.push(x); } return () => zu.forEach((x) => { x.inert = false; }); }
  async function ausfuehren(fl, tat, wort = "gespeichert", anzahl = 1) {
    if (LAUF) { const r = { fehler: true, gut: 0, schlecht: [], text: "Es werden noch andere Lieder gespeichert. Bitte warten Sie, bis das fertig ist.", art: "alert" }; meldung(fl, r.text, r.art, true); return r; }
    const halt = { an: false }, seit = Date.now(); let s = null, offen = () => {}, el = null, wach = null, fertig;
    const malen = () => {
      if (!el) return; const g = anzahl, sek = (Date.now() - seit) / 1000, pause = Math.ceil(((s?.pauseBis || 0) - Date.now()) / 1000), setze = (x, t) => { if (x.textContent !== t) x.textContent = t; }, zeit = s && s.arbeit > 0 && s.n >= 3 && sek >= 5 ? sek / s.arbeit * (1 - s.arbeit) : 0;
      setze(el.querySelector("[role=status]"), g ? `${s?.gut || 0} von ${g} ${wort}` : "Wird gespeichert …");
      setze(el.querySelector("small"), [halt.an ? "Hält an, laufende Lieder werden noch fertig" : pause > 1 ? `OneDrive bittet um eine Pause, weiter in ${pause} Sekunden` : !s ? "Wird vorbereitet" : s.n >= g ? "Wird abgeschlossen" : zeit ? dauer(zeit) : "Läuft", s?.pech ? `${s.pech} nicht geklappt` : "", "Bitte die App offen lassen"].filter(Boolean).join(" · "));
      const b = el.querySelector(".mw-balken"); b.classList.toggle("offen", !s?.n); if (s?.n) { b.firstChild.style.width = `${Math.round(s.arbeit * 100)}%`; b.setAttribute("aria-valuenow", Math.round(s.arbeit * 100)); }
    };
    const zeigen = (wo) => {
      offen(); meldung(wo, ""); const u = fuss(wo, true); offen = sperren(wo, u); u.classList.add("laeuft");
      u.insertAdjacentHTML("beforeend", `<div class="mw-lauf"><div><span role="status"></span>${anzahl > 1 ? `<button type="button" class="mw-knopf" data-halt disabled>Anhalten</button>` : ""}</div><div class="mw-balken offen" role="progressbar" aria-label="Fortschritt" aria-valuemin="0" aria-valuemax="100"><i></i></div><small></small></div>`); el = u.lastElementChild;
      // Erst nach einem Augenblick bedienbar: Der Knopf liegt dort, wo eben „Übernehmen“ war, ein Doppeltipp hielte sonst gleich wieder an
      const h = el.querySelector("[data-halt]"); if (h) { setTimeout(() => { h.disabled = halt.an; }, 700); h.addEventListener("click", (e) => { e.stopPropagation(); halt.an = true; h.disabled = true; h.textContent = "Hält an …"; malen(); halt.wecken?.(); }); if (halt.an) h.textContent = "Hält an …"; } malen();
    };
    const wachBleiben = () => { if (!document.hidden) wach = navigator.wakeLock?.request("screen").catch(() => null); };   // Bildschirm bleibt an, auch nach einem Wechsel der App
    const warnen = (e) => { e.preventDefault(); e.returnValue = ""; };
    LAUF = { zeigen, ende: new Promise((f) => { fertig = f; }) }; addEventListener("beforeunload", warnen); document.addEventListener("visibilitychange", wachBleiben); const uhr = setInterval(malen, 1000); let r;
    try {
      zeigen(fl); wachBleiben(); const e = await tat((n, g, mehr = {}) => { s = { n, gut: n, arbeit: g ? n / g : 0, ...mehr }; malen(); }, halt);
      const x = e.schlecht, t = [`${e.gut} ${e.gut === 1 ? "Lied" : "Lieder"} ${wort}.`, e.rest ? `Angehalten, ${e.rest} ${e.rest === 1 ? "Lied steht" : "Lieder stehen"} noch aus.` : "", e.nichtFest ? `Bei ${e.nichtFest} davon fehlt noch der Vermerk (${e.grund}). Sie bleiben in der Liste; bitte später noch einmal ausführen.` : "", x.length ? "Nicht ganz geklappt: " + x.slice(0, 5).map((y) => `${y.lied} (${y.grund})`).join("; ") + (x.length > 5 ? ` und ${x.length - 5} weitere` : "") : ""].filter(Boolean).join(" ");
      r = { ...e, text: t, art: x.length || e.nichtFest ? "alert" : "status" };
    } catch (e) { r = { fehler: true, gut: 0, schlecht: [], text: e.message, art: "alert" }; }
    clearInterval(uhr); removeEventListener("beforeunload", warnen); document.removeEventListener("visibilitychange", wachBleiben); wach?.then((w) => w?.release());
    offen(); el?.parentElement?.classList.remove("laeuft"); el?.remove(); LAUF = null; fertig();
    if (fl.isConnected) meldung(fl, r.text, r.art, true); else W.meldung = r;   // inzwischen weggegangen: beim nächsten Öffnen der Liste
    return r;
  }

  /* ---------- Cover ---------- */
  // Große Bilder auf 1000 Pixel bringen: Ein 4-MB-Cover steckt sonst in jedem Lied
  async function bildFertig(blob) {
    const roh = new Uint8Array(await blob.arrayBuffer()), typ = RB_ID3.bildTyp(roh, 0); if (!typ) throw new Error("Das ist kein Bild, das als Cover taugt (JPG, PNG oder WebP).");
    if (typ === "image/jpeg" && roh.length < 600e3) return { daten: roh };
    const b = await createImageBitmap(new Blob([roh], { type: typ })), k = Math.min(1, 1000 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close?.();
    const j = await new Promise((f) => c.toBlob(f, "image/jpeg", 0.9)); return { daten: new Uint8Array(await j.arrayBuffer()) };
  }

  // Kleine Vorschau von Bildern aus dem OneDrive (img[data-klein]), erst beim Hineinscrollen geladen
  function kleineBilder(box) {
    box.querySelectorAll("[data-klein]").forEach((i) => { const o = new IntersectionObserver((e) => { if (!e.some((x) => x.isIntersecting)) return; o.disconnect(); RB_LADEN.bild(i.dataset.klein, "small").then((b) => { if (!i.isConnected) return; const a = URL.createObjectURL(b); i.onload = i.onerror = () => URL.revokeObjectURL(a); i.src = a; }, () => {}); }); o.observe(i); });
  }

  /* ---------- Formular für ein oder mehrere Lieder ---------- */
  function formular(fl, nav, ids, noch) {
    const l = ids.map((id) => ({ id, ...B().lieder()[id] })), eins = l.length === 1 ? l[0] : null, gemeinsam = (f) => (l.every((x) => (x[f] || "") === (l[0][f] || "")) ? l[0][f] || "" : null);
    if (l.some((x) => x.nurLesen)) { fl.innerHTML = `<p class="mu-info">${eins ? "Dieses Format" : "Mindestens ein ausgewähltes Lied"} lässt sich nur abspielen. Tags ändern geht bei MP3.</p>`; return; }
    const genres = [...new Set(alle().map((x) => x.genre).filter(Boolean))].sort(nachText), ord = B().ordner().filter((o) => /^Musik\//.test(o.pfad)), pfade = [...new Set(l.map((x) => x.ordner))], bilder = pfade.flatMap((p) => B().bilder(p));
    fl.innerHTML = `${eins ? `<p class="mu-info">${escH(eins.ordner)}/${escH(eins.name)}</p>` : `<p class="mu-info">Leere Felder mit „verschieden“ bleiben, wie sie sind. Geändert wird nur, was Sie anfassen.</p>`}
      <div class="mw-reihe">${eins ? `<button type="button" data-t="spiel">▶ Anhören</button>` : ""}<button type="button" data-t="name">Aus Dateiname füllen</button>${eins ? `<button type="button" data-t="netz">Im Internet suchen</button>` : ""}</div><div data-netz></div>
      <div class="mw-felder">${FELDER.map((f) => { const w = gemeinsam(f); return `<label>${B().NAMEN[f]}<input type="text" data-feld="${f}" value="${escH(w ?? "")}" ${w === null ? 'placeholder="(verschieden)"' : ""} ${f === "genre" ? 'list="mw-genres"' : f === "kommentar" ? 'list="mw-herkunft"' : ""} autocomplete="off"></label>`; }).join("")}</div>
      <datalist id="mw-genres">${genres.map((g) => `<option value="${escH(g)}">`).join("")}</datalist><datalist id="mw-herkunft"><option value="Original"><option value="Download"></datalist>
      <div class="mw-kasten" role="group" aria-label="Playlists"><h3>Playlists</h3><div class="mw-pl" data-pl></div><label>Neue Playlist<input type="text" data-plneu maxlength="80" autocomplete="off"></label><div class="mw-reihe" style="margin:8px 0 0"><button type="button" data-t="plneu">Hinzufügen</button></div></div>
      <div class="mw-kasten"><h3>Cover</h3><img class="mw-bild" alt="Cover" data-bild hidden><p class="mu-info" data-bildtext></p>
        <div class="mw-reihe"><button type="button" data-t="bild">Bild wählen</button><button type="button" data-t="ohne">Cover entfernen</button>${eins ? `<button type="button" data-t="bildweg">Cover sichern</button>` : ""}</div><input type="file" accept="image/*" hidden>
        ${bilder.length ? `<p class="mu-info">Bilder im selben Ordner:</p><div class="mw-bilder">${bilder.map((b) => `<button type="button" data-ob="${escH(b.id)}"><img alt="" loading="lazy" data-klein="${escH(b.id)}">${escH(ohneEndung(b.name))}</button>`).join("")}</div>` : ""}</div>
      ${eins ? `<div class="mw-kasten"><h3>Liedtext</h3><p class="mu-info" data-lt role="status">Wird geladen …</p><textarea data-feld="liedtext" aria-label="Liedtext" rows="8" disabled></textarea>
        <div class="mw-reihe" style="margin:8px 0 0"><button type="button" data-t="lt">Textdatei wählen</button></div><input type="file" data-ltdatei accept=".txt,.lrc,text/plain" hidden></div>` : ""}
      <div class="mw-kasten"><label class="haken"><input type="checkbox" data-umbenennen ${l.every((x) => !/^Musik\/Fertig/.test(x.ordner)) ? "checked" : ""}>Datei nach dem Titel benennen</label>
        <label>Ordner<select data-ordner><option value="">Nicht verschieben</option>${ord.map((o) => `<option value="${escH(o.id)}">${escH(o.pfad)}</option>`).join("")}</select></label></div>
      <div class="mw-unten"><span></span><button type="button" class="mw-knopf" data-t="ab">Abbrechen</button><button type="button" class="mw-knopf mw-haupt" data-t="speichern">Speichern</button></div>`;
    const angefasst = new Set(), feld = (f) => fl.querySelector(`[data-feld="${f}"]`), setzen = (f, w) => { if (!w) return; feld(f).value = w; angefasst.add(f); };
    // Playlists: Haken = alle ausgewählten Lieder sind drin, Strich = einige. Sport und Karaoke stehen immer zur Wahl und entstehen erst beim ersten Lied.
    const plWahl = new Map(), plName = (n) => [...plStand.keys()].find((x) => x.toLowerCase() === n.toLowerCase()), drin = B().playlistNamen(), plStand = new Map(playlists().map((p) => { const n = ids.filter((i) => drin[i]?.includes(p.name)).length; return [p.name, n === ids.length ? true : n ? null : false]; }));
    for (const n of ["Sport", "Karaoke"]) if (!plName(n)) plStand.set(n, false);
    const plZeig = () => { const box = fl.querySelector("[data-pl]"); box.innerHTML = [...plStand.keys()].map((n) => `<label class="haken"><input type="checkbox" data-plname="${escH(n)}">${escH(n)}</label>`).join(""); box.querySelectorAll("input").forEach((c) => { const w = plWahl.has(c.dataset.plname) ? plWahl.get(c.dataset.plname) : plStand.get(c.dataset.plname); c.checked = w === true; c.indeterminate = w === null; }); };
    const plNeu = () => { const i = fl.querySelector("[data-plneu]"), n = i.value.trim(); if (!n) return false; const da = plName(n) || n; if (!plStand.has(da)) plStand.set(da, false); plWahl.set(da, true); i.value = ""; plZeig(); return true; };
    let umGewaehlt = false; plZeig();
    fl.addEventListener("change", (e) => { if (e.target.dataset.plname) plWahl.set(e.target.dataset.plname, e.target.checked); if ("umbenennen" in e.target.dataset) umGewaehlt = true; });
    let bild, bildAdr = "", jeLied = null;   // jeLied: beim Füllen mehrerer Lieder aus dem Dateinamen bekommt jedes seine eigenen Werte
    const img = fl.querySelector("[data-bild]"), bt = fl.querySelector("[data-bildtext]");
    const zeigBild = (b, t) => { if (bildAdr) URL.revokeObjectURL(bildAdr); bildAdr = b ? URL.createObjectURL(new Blob([b.daten])) : ""; img.hidden = !b; if (b) img.src = bildAdr; bt.textContent = t; };
    bt.textContent = l.every((x) => x.bild) ? "Cover vorhanden." : l.some((x) => x.bild) ? "Einige Lieder haben ein Cover." : "Kein Cover.";
    if (eins?.bild && window.RB_COVER) RB_COVER.holen(eins.id, (signal) => RB_LADEN.datei(eins, { signal }), new AbortController().signal).then((c) => { if (c && bild === undefined && noch()) { img.src = c.url; img.hidden = false; } }, () => {});
    kleineBilder(fl);
    fl.addEventListener("input", (e) => { if (e.target.dataset.feld) { angefasst.add(e.target.dataset.feld); if (jeLied) for (const id in jeLied) delete jeLied[id][e.target.dataset.feld]; } });
    fl.querySelector('input[accept="image/*"]').addEventListener("change", async (e) => { const d = e.target.files[0]; if (!d) return; try { bild = await bildFertig(d); zeigBild(bild, "Neues Cover, noch nicht gespeichert."); } catch (f) { meldung(fl, f.message, "alert"); } e.target.value = ""; });
    // Liedtext: Solange der vorhandene nicht gelesen ist, bleibt das Feld gesperrt, damit ihn niemand unbemerkt überschreibt
    if (eins) {
      const lt = feld("liedtext"), lm = fl.querySelector("[data-lt]"), knopfLt = fl.querySelector('[data-t="lt"]'); knopfLt.disabled = true;
      B().liedtext(eins).then((w) => { lt.value = w; lt.disabled = knopfLt.disabled = false; lm.textContent = "Zum Mitsingen: beim Abspielen groß anzeigen und auf „Liedtext“ tippen. Zeiten wie [01:23.4] vor einer Zeile lassen den Text mitlaufen."; }, (x) => { lm.textContent = `Der Liedtext ließ sich nicht laden (${x.message}). Er bleibt, wie er ist.`; });
      fl.querySelector("[data-ltdatei]").addEventListener("change", async (e) => { const d = e.target.files[0]; e.target.value = ""; if (!d) return; if (d.size > 200e3) return meldung(fl, "Die Datei ist zu groß für einen Liedtext.", "alert"); const roh = await d.arrayBuffer(); let w; try { w = new TextDecoder("utf-8", { fatal: true }).decode(roh); } catch { w = new TextDecoder("windows-1252").decode(roh); } setzen("liedtext", w); });
    }
    fl.onclick = async (e) => {
      const b = e.target.closest("button"); if (!b) return; const t = b.dataset.t;
      try {
        if (t === "ab") return nav.zurueck();
        if (t === "plneu") { if (!plNeu()) meldung(fl, "Bitte einen Namen eingeben.", "alert"); return; }
        if (t === "spiel") return void nav.starten(abspielbar([eins]), 0);
        if (t === "name") {
          if (eins) { const v = ausDateiname(eins.name); for (const f in v) setzen(f, v[f]); return; }
          jeLied = Object.fromEntries(l.map((x) => { const v = ausDateiname(x.name); return [x.id, Object.fromEntries(Object.entries(v).filter(([f, w]) => w && !x[f]))]; })); return meldung(fl, "Beim Speichern bekommt jedes Lied Titel und Interpret aus seinem Dateinamen, wo sie noch fehlen.");
        }
        if (t === "netz") return netz(fl.querySelector("[data-netz]"), feld("titel").value || ausDateiname(eins.name).titel, feld("interpret").value || ausDateiname(eins.name).interpret || "", (v, c) => { for (const f in v) setzen(f, v[f]); if (c) { bild = c; zeigBild(c, "Cover aus dem Internet, noch nicht gespeichert."); } });
        if (t === "bild") return fl.querySelector('input[accept="image/*"]').click();
        if (t === "lt") return fl.querySelector("[data-ltdatei]").click();
        if (t === "ohne") { bild = null; return zeigBild(null, "Das Cover wird beim Speichern entfernt."); }
        if (t === "bildweg") { if (img.hidden) return meldung(fl, "Kein Cover vorhanden.", "alert"); const a = document.createElement("a"); a.href = img.src; a.download = `${B().dateiname(anzeige(eins))}.jpg`; return a.click(); }
        if (b.dataset.ob) { b.disabled = true; bild = await bildFertig(new Blob([(await B().bildAusOneDrive(b.dataset.ob)).daten])); b.disabled = false; return zeigBild(bild, `Cover aus „${b.textContent.trim()}“, noch nicht gespeichert.`); }
        if (t === "speichern") {
          const felder = Object.fromEntries([...angefasst].map((f) => [f, feld(f).value])), um = fl.querySelector("[data-umbenennen]").checked, o = fl.querySelector("[data-ordner]"), ordnerId = o.value, ordner = ordnerId ? o.selectedOptions[0].textContent : "";
          const liste = l.map((x) => { const f = { ...(jeLied?.[x.id] || {}), ...felder }, neu = (f.titel ?? x.titel) || ""; return [x.id, { felder: f, ...(bild !== undefined ? { bild } : {}), ...(um && neu ? { name: neu } : {}), ...(ordnerId ? { ordnerId, ordner } : {}) }]; });
          if (eins && angefasst.has("titel") && !felder.titel.trim()) return meldung(fl, "Der Titel darf nicht leer sein.", "alert");
          plNeu(); const dazu = [...plWahl].filter(([n, w]) => w && plStand.get(n) !== true).map(([n]) => n), raus = [...plWahl].filter(([n, w]) => !w && plStand.get(n) !== false).map(([n]) => n), mitPl = dazu.length + raus.length > 0;
          const nurPl = mitPl && !angefasst.size && bild === undefined && !jeLied && !ordnerId && !umGewaehlt;   // dann bleibt die Musikdatei unberührt
          const r = await ausfuehren(fl, async (fort, halt) => {
            const e = nurPl ? { gut: ids.length, schlecht: [] } : await B().stapel(liste, fort, { halt }); if (!mitPl) return e;
            try { await B().playlistsSetzen(e.rest ? e.fertig.map((i) => liste[i][0]) : ids, dazu, raus); return e; } catch (x) { return { gut: nurPl ? 0 : e.gut, schlecht: [...e.schlecht, { lied: "Playlists", grund: x.message }] }; }
          }, "gespeichert", nurPl ? 0 : liste.length); if (noch() && !r.fehler && !r.schlecht.length && !r.rest && !r.nichtFest) { W.meldung = r; ids.forEach((i) => W.wahl.delete(i)); nav.zurueck(); }
        }
      } catch (f) { b.disabled = false; meldung(fl, f.message, "alert"); }
    };
  }

  /* ---------- Internet: MusicBrainz und Cover Art Archive ---------- */
  const FRISTEN = { cover: 45e3 };   // üblich sind dort bis zu 15 Sekunden
  async function netzCover(rel) {
    for (let v = 0; ; v++) {
      const s = new AbortController(), uhr = setTimeout(() => s.abort(), FRISTEN.cover); let warten;
      try {
        const c = await fetch(`https://coverartarchive.org/release/${rel}/front-500`, { credentials: "omit", referrerPolicy: "no-referrer", signal: s.signal }); if (c.ok) return await c.blob();
        if (![429, 503].includes(c.status) || v >= 2) throw Object.assign(new Error(c.status === 404 ? "Dort gibt es kein Bild." : `Cover Art Archive antwortet nicht (${c.status}).`), { klar: true });
        const n = parseFloat(c.headers.get("retry-after")); warten = Math.min(30, n >= 0 ? n : 2 * 2 ** v) * 1000;
      } catch (e) { throw e.klar ? e : new Error(s.signal.aborted ? "Cover Art Archive antwortet nicht." : "Cover Art Archive ist nicht erreichbar."); } finally { clearTimeout(uhr); }
      await new Promise((f) => setTimeout(f, warten));
    }
  }
  async function netz(box, titel, interpret, nehmen) {
    box.innerHTML = `<div class="mw-kasten"><h3>Suche bei MusicBrainz</h3><div class="mw-felder"><label>Titel<input type="text" data-q="t" value="${escH(titel)}"></label><label>Interpret<input type="text" data-q="i" value="${escH(interpret.replace(/ (?:feat|ft)\. .*/i, ""))}"></label></div><div class="mw-reihe"><button type="button" class="mw-haupt" data-los>Suchen</button></div><p class="mu-info">Nur Titel und Interpret werden an musicbrainz.org geschickt.</p><div data-treffer></div></div>`;
    const erg = box.querySelector("[data-treffer]"), wert = (q) => box.querySelector(`[data-q="${q}"]`).value.trim().replace(/["\\]/g, " ");
    box.querySelector("[data-los]").addEventListener("click", async (e) => {
      e.stopPropagation(); if (!wert("t")) return; erg.innerHTML = `<p class="mu-info">Wird gesucht …</p>`;
      try {
        const q = `recording:"${wert("t")}"` + (wert("i") ? ` AND artist:"${wert("i")}"` : ""), r = await fetch(`https://musicbrainz.org/ws/2/recording?fmt=json&limit=15&query=${encodeURIComponent(q)}`, { credentials: "omit", referrerPolicy: "no-referrer" });
        if (!r.ok) throw new Error(r.status === 503 ? "MusicBrainz ist gerade ausgelastet. Bitte gleich noch einmal." : `MusicBrainz antwortet nicht (${r.status}).`);
        const tr = (await r.json()).recordings.flatMap((x) => (x.releases || [{}]).slice(0, 4).map((a) => ({ titel: x.title, interpret: feat((x["artist-credit"] || []).map((k) => k.name + (k.joinphrase || "")).join("")), album: a.title || "", albuminterpret: (x["artist-credit"]?.[0]?.name) || "", jahr: (x["first-release-date"] || a.date || "").slice(0, 4), track: a.media?.[0]?.track?.[0]?.number || "", rel: a.id, art: a["release-group"]?.["secondary-types"]?.length ? 1 : 0 }))).sort((a, b) => a.art - b.art).slice(0, 20);
        erg.innerHTML = tr.length ? `<ul class="mu-liste">${tr.map((x, i) => `<li><button type="button" data-n="${i}"><span class="t">${escH(x.titel)}<small style="display:block">${escH([x.interpret, x.album, x.jahr].filter(Boolean).join(" · "))}</small></span></button></li>`).join("")}</ul>` : `<p class="mu-info">Nichts gefunden. Schreibweise prüfen oder den Interpreten leer lassen.</p>`;
        erg.querySelectorAll("[data-n]").forEach((b) => b.addEventListener("click", async (ev) => {
          ev.stopPropagation(); const { rel, art, ...v } = tr[b.dataset.n]; nehmen(v, null); erg.innerHTML = `<p class="mu-info">Angaben übernommen. Cover wird gesucht …</p>`;
          try { if (!rel) throw 0; nehmen({}, await bildFertig(await netzCover(rel))); erg.innerHTML = `<p class="mu-info">Angaben und Cover übernommen. Bitte prüfen und speichern.</p>`; }
          catch { erg.innerHTML = `<p class="mu-info">Angaben übernommen. Zu diesem Album gibt es dort kein Cover.</p>`; }
        }));
      } catch (f) { erg.innerHTML = `<p class="mu-info" role="alert">${escH(f instanceof TypeError ? "MusicBrainz ist nicht erreichbar." : f.message)}</p>`; }
    });
  }

  /* ---------- Aktionen für viele Lieder, immer mit Vorschau ---------- */
  const AKTIONEN = {
    aufraeumen: ["Aus Dateiname füllen (fehlende Angaben)", "", (x) => { const v = ausDateiname(x.name); return { felder: Object.fromEntries(Object.entries(v).filter(([f, w]) => w && !x[f])) }; }],
    dtag: ["Dateiname → Tags nach Muster", `<label>Muster<input type="text" data-o="muster" value="%interpret% - %titel%"></label>`, (x, o) => ({ felder: musterLesen(o.muster, x.name) || {} })],
    tdatei: ["Tags → Dateiname nach Muster", `<label>Muster<input type="text" data-o="muster" value="%titel%"></label>`, (x, o) => { const n = musterSchreiben(o.muster, x); return x.titel && n ? { name: n } : {}; }],
    ersetzen: ["Text ersetzen", `<label>Feld<select data-o="feld">${FELDER.map((f) => `<option value="${f}">${f[0].toUpperCase() + f.slice(1)}</option>`).join("")}<option value="name">Dateiname</option></select></label><label>Suchen<input type="text" data-o="von"></label><label>Ersetzen durch<input type="text" data-o="durch"></label><label class="haken"><input type="checkbox" data-o="regex">Regulärer Ausdruck</label>`,
      (x, o) => { if (!o.von) return {}; const w = o.feld === "name" ? ohneEndung(x.name) : x[o.feld] || "", n = w.replace(o.regex ? new RegExp(o.von, "g") : new RegExp(o.von.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), o.regex ? o.durch : () => o.durch).trim(); return n === w ? {} : o.feld === "name" ? { name: n } : { felder: { [o.feld]: n } }; }],
    schreibweise: ["Groß- und Kleinschreibung", `<label>Feld<select data-o="feld">${["titel", "interpret", "album", "albuminterpret", "genre"].map((f) => `<option value="${f}">${f[0].toUpperCase() + f.slice(1)}</option>`).join("")}</select></label><label>Art<select data-o="art"><option value="wort">Jedes Wort Groß</option><option value="satz">Nur der Satzanfang</option><option value="gross">ALLES GROSS</option><option value="klein">alles klein</option></select></label>`, (x, o) => (x[o.feld] ? { felder: { [o.feld]: GROSS[o.art](x[o.feld]) } } : {})],
    feat: ["„feat.“ und „featuring“ zu „ft.“", "", (x) => ({ felder: { ...(x.interpret ? { interpret: feat(x.interpret) } : {}) } })],
    muell: ["Zusätze entfernen, z. B. (Official Video), [ quelle.cc ]", "", (x) => { const n = saeubern(ohneEndung(x.name)); return { ...(x.titel ? { felder: { titel: saeubern(x.titel) } } : {}), ...(n !== ohneEndung(x.name) ? { name: n } : {}) }; }],
    nummern: ["Tracks durchnummerieren", `<label>Beginnen mit<input type="text" inputmode="numeric" data-o="ab" value="1"></label>`, (x, o, i, n) => ({ felder: { track: `${(parseInt(o.ab, 10) || 1) + i}/${n + (parseInt(o.ab, 10) || 1) - 1}` } })],
    leeren: ["Feld leeren", `<label>Feld<select data-o="feld">${FELDER.filter((f) => f !== "titel").map((f) => `<option value="${f}">${f[0].toUpperCase() + f.slice(1)}</option>`).join("")}</select></label>`, (x, o) => ({ felder: { [o.feld]: "" } })],
  };
  const unterschied = (x, a) => [...Object.entries(a.felder || {}).filter(([f, w]) => (x[f] || "") !== w).map(([f, w]) => [B().NAMEN[f], x[f] || "", w]), ...(a.name && B().dateiname(a.name) !== ohneEndung(x.name) ? [["Dateiname", ohneEndung(x.name), B().dateiname(a.name)]] : []), ...(a.ordner && a.ordner !== x.ordner ? [["Ordner", x.ordner, a.ordner]] : []), ...(a.cover || a.coverMb ? [["Cover", x.bild ? "vorhanden" : "", a.cover ? "neu" : "neu aus dem Internet (Cover Art Archive)"]] : [])];
  const zeileNeu = (x, u, nr, { bild = "", an = true } = {}) => `<li class="mw-lied"><input type="checkbox" data-nr="${nr}" ${an ? "checked" : ""} aria-label="${escH(x.name)} übernehmen">${bild ? `<img class="mw-mini" alt="" data-klein="${escH(bild)}">` : ""}<span class="t" style="flex:1;min-width:0;overflow-wrap:anywhere;padding:8px 0">${escH(x.name)}<small>${u.map(([n, a, w]) => `${escH(n)}: ${a ? `<span class="mw-alt">${escH(a)}</span> → ` : ""}<b>${escH(w || "(leer)")}</b>`).join("<br>")}</small></span></li>`;
  function aktionen(fl, nav, ids, noch) {
    const l = nachIds(ids).filter((x) => !x.nurLesen);
    fl.innerHTML = `<label>Aktion<select data-aktion>${Object.entries(AKTIONEN).map(([k, a]) => `<option value="${k}">${escH(a[0])}</option>`).join("")}</select></label><div class="mw-felder" data-opt style="margin-top:12px"></div><p class="mu-info">Platzhalter für Muster: %titel%, %interpret%, %album%, %jahr%, %track%, %genre%, %dateiname%</p><div data-vor></div><div class="mw-unten"><span data-zahl></span><button type="button" class="mw-knopf mw-haupt" data-los>Ausgewählte speichern</button></div>`;
    const wahl = fl.querySelector("[data-aktion]"), opt = fl.querySelector("[data-opt]"), vor = fl.querySelector("[data-vor]"), los = fl.querySelector("[data-los]"); let plan = [];
    const rechnen = () => {
      const o = {}; opt.querySelectorAll("[data-o]").forEach((i) => { o[i.dataset.o] = i.type === "checkbox" ? i.checked : i.value; }); plan = []; let fehler = "";
      try { l.forEach((x, i) => { const a = AKTIONEN[wahl.value][2](x, o, i, l.length); if (unterschied(x, a).length) plan.push([x, a]); }); } catch { plan = []; fehler = "Der Ausdruck ist ungültig."; }
      vor.innerHTML = plan.length ? `<ul class="mu-liste">${plan.map(([x, a], n) => zeileNeu(x, unterschied(x, a), n)).join("")}</ul>` : `<p class="mu-info">${fehler || "Für die ausgewählten Lieder ändert sich nichts."}</p>`; zahl();
    };
    const zahl = () => { const n = vor.querySelectorAll("[data-nr]:checked").length; fl.querySelector("[data-zahl]").textContent = `${n} von ${l.length} Liedern werden geändert`; los.disabled = !n; };
    wahl.addEventListener("change", () => { opt.innerHTML = AKTIONEN[wahl.value][1]; rechnen(); }); opt.addEventListener("input", rechnen); vor.addEventListener("change", zahl);
    los.addEventListener("click", async () => { const g = [...vor.querySelectorAll("[data-nr]:checked")].map((c) => plan[c.dataset.nr]).map(([x, a]) => [x.id, a]); const r = await ausfuehren(fl, (fort, halt) => B().stapel(g, fort, { quelle: AKTIONEN[wahl.value][0], halt }), "gespeichert", g.length); if (noch() && !r.fehler && !r.schlecht.length && !r.nichtFest) { W.meldung = r; if (r.rest) r.fertig.forEach((i) => W.wahl.delete(g[i][0])); else W.wahl.clear(); nav.zurueck(); } });
    opt.innerHTML = AKTIONEN[wahl.value][1]; rechnen();
  }

  /* ---------- Vorschläge von Claude ---------- */
  const ohneHaken = new Set(), vSchluessel = (v) => `${v.nr}|${v.lied || v.id}`;   // weggenommene Haken bleiben beim Neuaufbau der Liste weg, solange die App offen ist
  function vorschlagsliste(erg, v, fl, nav, neu) {
    if (!v.length) { erg.innerHTML = `<p class="mu-info">Keine offenen Vorschläge. Claude legt sie auf Wunsch an, zum Beispiel: „Schlag Tags für die unfertigen Lieder vor.“</p>`; return; }
    // Cover: { id }, { datei: "bild.jpg" } aus dem Ordner des Liedes oder { mb } = MusicBrainz-Veröffentlichung, geladen erst beim Übernehmen. ziel: vorhandener Ordner, angelegt wird keiner
    const l = B().lieder(), coverId = (x) => x.cover?.id || B().bilder(l[x.id].ordner).find((b) => b.name.toLowerCase() === String(x.cover?.datei || "").toLowerCase())?.id;
    const pfad = (p) => String(p || "").normalize("NFC").split("/").map((t) => t.trim()).filter(Boolean).join("/"), ordner = new Map(B().ordner().map((o) => [pfad(o.pfad).toLowerCase(), o]));
    const z = v.map((x) => {
      const ziel = pfad(x.ziel), o = ordner.get(ziel.toLowerCase());
      const a = { felder: Object.fromEntries(Object.entries(x.felder || {}).filter(([f]) => FELDER.includes(f))), name: x.name, cover: coverId(x), ...(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x.cover?.mb) ? { coverMb: x.cover.mb } : {}), ...(o ? { ordnerId: o.id, ordner: o.pfad } : {}) };
      return { v: x, a, u: unterschied({ ...l[x.id] }, a), ohneZiel: ziel && !o ? `Ordner „${ziel}“ nicht gefunden` : "", pl: (Array.isArray(x.playlists) ? x.playlists : []).filter((n) => typeof n === "string" && n.trim()) };
    });
    const zeile = (x, n) => zeileNeu({ id: x.v.id, ...l[x.v.id] }, [...x.u, ...(x.ohneZiel ? [["Hinweis", "", x.ohneZiel]] : []), ...(x.v.cover && !x.a.cover && !x.a.coverMb ? [["Cover", "", x.v.cover.datei ? `Bild „${x.v.cover.datei}“ nicht gefunden` : "Bild nicht gefunden"]] : []), ...(x.pl.length ? [["Playlists", "", x.pl.join(", ")]] : []), ...(x.v.grund ? [["Hinweis", "", x.v.grund]] : [])], n, { bild: x.a.cover, an: !ohneHaken.has(vSchluessel(x.v)) });
    const gruppen = new Map(); z.forEach((x, n) => { const o = l[x.v.id].ordner; (gruppen.get(o) || gruppen.set(o, []).get(o)).push(n); });   // nach dem Ordner, in dem das Lied jetzt liegt
    erg.innerHTML = `<p class="mu-info">${z.length} ${z.length === 1 ? "Lied" : "Lieder"} aus ${gruppen.size} ${gruppen.size === 1 ? "Ordner" : "Ordnern"}. Auf einen Ordner tippen zeigt die Lieder. Geändert wird erst nach „Übernehmen“. Haken weg = bleibt offen.${z.length > 30 ? " Viele Lieder am besten am Computer im WLAN übernehmen. Sie können jederzeit anhalten. Danach oder nach einem Abbruch einfach wieder „Übernehmen“ tippen." : ""}</p><label class="haken"><input type="checkbox" data-valle>Alle (${z.length})</label>
      ${[...gruppen].map(([o, nr], i) => `<div class="mw-gruppe"><input type="checkbox" data-gruppe="${i}" aria-label="Alle aus ${escH(o)}"><details ${z.length <= 30 ? "open" : ""}><summary>${escH(o.replaceAll("/", " › "))} (${nr.length})</summary><ul class="mu-liste">${nr.map((n) => zeile(z[n], n)).join("")}</ul></details></div>`).join("")}
      <div class="mw-unten"><span data-vzahl role="status"></span><button type="button" class="mw-knopf" data-nein>Verwerfen</button><button type="button" class="mw-knopf mw-haupt" data-ja>Übernehmen</button></div>`;
    kleineBilder(erg);
    const haken = [...erg.querySelectorAll("[data-nr]")].sort((a, b) => a.dataset.nr - b.dataset.nr), gHaken = [...erg.querySelectorAll("[data-gruppe]")], inGruppe = (g) => [...g.parentElement.querySelectorAll("[data-nr]")], alleHaken = erg.querySelector("[data-valle]"), gewaehlt = () => haken.filter((c) => c.checked).map((c) => z[c.dataset.nr]);
    const zahl = () => { const n = gewaehlt().length; alleHaken.checked = n === z.length; alleHaken.indeterminate = n > 0 && n < z.length; gHaken.forEach((g) => { const k = inGruppe(g), m = k.filter((c) => c.checked).length; g.checked = m === k.length; g.indeterminate = m > 0 && m < k.length; }); erg.querySelector("[data-vzahl]").textContent = `${n} von ${z.length} Vorschlägen ausgewählt`; erg.querySelectorAll("[data-ja], [data-nein]").forEach((b) => { b.disabled = !n; }); };
    const merken = (c) => ohneHaken[c.checked ? "delete" : "add"](vSchluessel(z[c.dataset.nr].v));
    alleHaken.addEventListener("change", () => { haken.forEach((c) => { c.checked = alleHaken.checked; merken(c); }); zahl(); });
    gHaken.forEach((g) => g.addEventListener("change", () => { inGruppe(g).forEach((c) => { c.checked = g.checked; merken(c); }); zahl(); }));
    haken.forEach((c) => c.addEventListener("change", () => { merken(c); zahl(); })); zahl();
    erg.querySelector("[data-nein]").addEventListener("click", async () => { const g = gewaehlt(); if (!g.length || !confirm(`${g.length} Vorschläge verwerfen?`)) return; try { await B().vorschlagSetzen(g.map((x) => x.v), "verworfen"); neu(); } catch (e) { meldung(fl, e.message, "alert"); } });
    erg.querySelector("[data-ja]").addEventListener("click", async () => {
      const g = gewaehlt(); if (!g.length) return;
      const r = await ausfuehren(fl, async (fort, halt) => {
        const kaputt = [], name = (x) => l[x.v.id].name, schluessel = (x) => x.a.cover || x.a.coverMb;
        // Gleiche Cover hintereinander: Jedes wird einmal geladen und muss nicht bis zum Ende aufgehoben werden
        const hol = new Map(), platz = new Map(); g.forEach((x, i) => { const k = schluessel(x); if (k && !platz.has(k)) { platz.set(k, i); hol.set(k, async () => bildFertig(x.a.cover ? new Blob([(await B().bildAusOneDrive(x.a.cover)).daten]) : await netzCover(x.a.coverMb))); } });
        const plan = g.map((x, i) => [platz.get(schluessel(x)) ?? i, i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , x]) => x).filter((x) => { const nichts = x.ohneZiel && !x.u.length && !x.pl.length; if (nichts) kaputt.push({ lied: name(x), grund: x.ohneZiel }); return !nichts; });   // sonst gäbe es nichts zu tun: bleibt offen
        const s = await B().stapel(plan.map((x) => [x.v.id, { felder: x.a.felder, ...(x.a.name ? { name: x.a.name } : {}), ...(x.a.ordnerId ? { ordnerId: x.a.ordnerId, ordner: x.a.ordner } : {}), ...(schluessel(x) ? { bild: hol.get(schluessel(x)) } : {}) }]), (n, _, mehr) => fort(n + kaputt.length, g.length, { ...mehr, pech: mehr.pech + kaputt.length }), { quelle: "Vorschlag", halt,
          nachSchritt: async (nr) => {   // erst wenn Bestand und Protokoll stehen: Playlists, dann der Status
            const x = nr.map((i) => plan[i]), pl = new Map(); for (const y of x) for (const n of y.pl) (pl.get(n) || pl.set(n, []).get(n)).push(y.v.id);
            if (pl.size) await B().playlistsFuellen([...pl]); await B().vorschlagSetzen(x.map((y) => y.v), "übernommen");
          } });
        return { ...s, schlecht: [...s.schlecht, ...kaputt, ...s.fertig.map((i) => plan[i]).filter((x) => x.ohneZiel).map((x) => ({ lied: name(x), grund: x.ohneZiel }))] };
      }, "gespeichert", g.length); if (fl.isConnected) { W.meldung = r; neu(); }
    });
  }

  window.RB_WERKSTATT = { start, speichert: () => !!LAUF, FRISTEN, regeln: { ausDateiname, saeubern, feat, musterLesen, musterSchreiben, GROSS } };
})();
