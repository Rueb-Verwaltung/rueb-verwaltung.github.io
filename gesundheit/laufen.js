/* Gesundheit › Laufen (C250): Strecke mit dem GPS des Handys aufzeichnen.
   Eine Web-App bekommt den Standort nur, solange sie sichtbar ist. Deshalb bleibt der Bildschirm an (Wake Lock, wie bei einem Video);
   „Taschenmodus“ macht ihn schwarz und sperrt Berührungen. Mit der Seitentaste gesperrt stoppt die Erfassung: Die Lücke wird gezeigt, nicht verschwiegen.
   Der laufende Lauf liegt auf dem Gerät (sp.lauf) und übersteht Neuladen. Die Karte kommt von OpenStreetMap, GPS-Punkte gehen nur ins OneDrive. */
"use strict";
const LAUFEN = (function () {
  const ART = { laufen: "Laufen", gehen: "Gehen", rad: "Radfahren" };
  let L = LS.get("lauf", null), wache = 0, sperre = null, sperrFehler = false, uhr = 0, gps = null, gpsFehler = "", offenId = null, karte = null, linien = [], punkt = null, folgen = true, gesichert = 0, warteReicht = false;
  const laeuft = () => !!L && !L.pauseSeit, sichern = () => { gesichert = Date.now(); if (!LS.set("lauf", L)) melden("Der Speicher des Handys ist voll. Bitte den Lauf beenden.", true); };

  /* ---------- Bildschirm an ---------- */
  async function wach() {
    if (!L || document.hidden || sperre) return;
    try { sperre = await navigator.wakeLock.request("screen"); sperrFehler = false; sperre.addEventListener("release", () => { sperre = null; if (L) setTimeout(wach, 500); }); if (!L) schlaf(); } catch { sperre = null; sperrFehler = true; }
    werte();
  }
  // Alle 10 Sekunden nachsehen: Bildschirm noch wach, Standort wieder erlaubt?
  setInterval(() => { if (!L || document.hidden) return; wach(); orten(); }, 10000);
  const schlaf = () => { sperre?.release?.().catch(() => {}); sperre = null; };

  /* ---------- Standort ---------- */
  function orten() {
    if (wache) return; if (!navigator.geolocation) { gpsFehler = "Dieses Gerät liefert keinen Standort."; return; }
    wache = navigator.geolocation.watchPosition((p) => {
      gps = { ...{ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, altitude: p.coords.altitude, altitudeAccuracy: p.coords.altitudeAccuracy }, zeit: Date.now() }; gpsFehler = "";
      if (L && STRECKE.punkt(L, gps, gps.zeit)) { if (gps.zeit - gesichert > 5000) sichern(); linie(); }
      hier(); werte();
    }, (e) => { gpsFehler = e.code === 1 ? "Standort ist gesperrt. Bitte in den Browser-Einstellungen für diese Seite erlauben." : "Noch kein GPS-Signal. Am besten im Freien warten."; if (e.code === 1) nichtOrten(); werte(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }
  function nichtOrten() { if (wache) navigator.geolocation.clearWatch(wache); wache = 0; }

  /* ---------- Karte ---------- */
  const mitKarte = () => LS.get("karte", true);
  let bibliothek = null;
  const leaflet = () => (bibliothek = bibliothek || new Promise((ok, nein) => { const s = document.createElement("script"); s.src = "lib/leaflet.js?v=1"; s.onload = () => ok(window.L_KARTE = window.L); s.onerror = () => { bibliothek = null; nein(); }; document.head.append(s); }));
  async function karteBauen(punkte, live) {
    const el = $("map"); if (!el) return;
    try { await leaflet(); } catch { el.outerHTML = '<p class="hinweis">Die Karte konnte nicht geladen werden. Die Aufzeichnung läuft trotzdem.</p>'; return; }
    if (!el.isConnected) return;
    const M = window.L_KARTE; karte?.remove(); linien = []; punkt = null; folgen = true;
    karte = M.map(el, { zoomControl: true, attributionControl: true }); karte.attributionControl.setPrefix(false);
    // OpenStreetMap verlangt eine Herkunftsangabe; GPS-Punkte und Laufdaten gehen nicht dorthin, aus den geladenen Kacheln ist der ungefähre Weg aber ableitbar
    M.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, referrerPolicy: "origin", attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(karte);
    karte.on("dragstart", () => { folgen = false; });
    zeichneLinien(punkte);
    if (!live && linien.length) { karte.fitBounds(M.featureGroup(linien).getBounds(), { padding: [20, 20] }); const a = punkte[0], z = punkte.at(-1); [[a, "#1d7a3d"], [z, "#b3261e"]].forEach(([p, f]) => M.circleMarker([p[0], p[1]], { radius: 7, color: "#fff", weight: 2, fillColor: f, fillOpacity: 1 }).addTo(karte)); }
    else if (gps) karte.setView([gps.latitude, gps.longitude], 16); else if (punkte.length) karte.setView(punkte.at(-1).slice(0, 2), 16); else karte.setView([51.2, 10.4], 5);
    if (live) hier();
  }
  function zeichneLinien(punkte) { STRECKE.abschnitte(punkte).forEach((a) => linien.push(window.L_KARTE.polyline(a, { color: "#d3211a", weight: 5, opacity: .9 }).addTo(karte))); }
  function linie() { if (!karte || !$("map") || !L) return; const p = L.punkte.at(-1), v = L.punkte.at(-2); if (!v || v[4] !== p[4] || !linien.length) linien.push(window.L_KARTE.polyline([[p[0], p[1]]], { color: "#d3211a", weight: 5, opacity: .9 }).addTo(karte)); else linien.at(-1).addLatLng([p[0], p[1]]); }
  function hier() {
    if (!karte || !gps || offenId || !$("map")) return; const o = [gps.latitude, gps.longitude];
    if (!punkt) { punkt = window.L_KARTE.circleMarker(o, { radius: 8, color: "#fff", weight: 3, fillColor: "#2563b0", fillOpacity: 1 }).addTo(karte); karte.setView(o, 16); } else { punkt.setLatLng(o); if (folgen) karte.panTo(o, { animate: false }); }
  }

  /* ---------- Anzeige ---------- */
  const alle = () => meine("laeufe").sort((a, b) => b.start - a.start);
  function zeichnen(ziel) {
    karte?.remove(); karte = null; clearInterval(uhr);
    if (offenId && finde("laeufe", offenId)) return einzeln(ziel, finde("laeufe", offenId)); offenId = null;
    const ab = new Date(); ab.setHours(0, 0, 0, 0); ab.setDate(ab.getDate() - (ab.getDay() + 6) % 7);
    const V = alle(), w = V.filter((l) => l.start >= +ab), m = V.filter((l) => l.datum.startsWith(heute().slice(0, 7))), sum = (l) => l.reduce((n, x) => n + x.meter, 0), warten = LS.get("fertig", []);
    if (!L) nichtOrtenWennLeer();
    ziel.innerHTML = L || wache ? `<p class="gps" id="gps" role="status"></p><div id="hinweise"></div>${L ? `<p class="lauf-km" id="w-km"></p><p>Kilometer · ${ART[L.art]}</p><div class="zahlen drei"><div><b class="num" id="w-zeit"></b><span>Zeit</span></div><div><b class="num" id="w-tempo"></b><span>Ø min/km</span></div><div><b class="num" id="w-jetzt"></b><span>aktuell</span></div></div>` : `<div class="feldgruppe"><div class="feld"><label for="art">Art</label><select id="art">${Object.entries(ART).map(([k, n]) => `<option value="${k}"${LS.get("art", "laufen") === k ? " selected" : ""}>${n}</option>`).join("")}</select></div></div>`}
      ${mitKarte() ? '<div id="map" class="karte-map" aria-label="Karte mit Laufstrecke"></div>' : ""}<button type="button" class="knopf" id="k-schalter">${mitKarte() ? "Karte ausblenden" : "Karte einblenden"}</button>${L ? '<button type="button" class="knopf" id="t-an">Taschenmodus: Bildschirm schwarz</button>' : ""}`
      : `${warten.length ? `<p class="warnung">${warten.length === 1 ? "Ein Lauf ist" : warten.length + " Läufe sind"} noch nicht im OneDrive. Wird automatisch nachgereicht.</p>` : ""}<div class="zahlen"><div><b>${STRECKE.kmText(sum(w))} km</b><span>diese Woche, ${w.length} ${w.length === 1 ? "Lauf" : "Läufe"}</span></div><div><b>${STRECKE.kmText(sum(m))} km</b><span>dieser Monat, ${m.length} ${m.length === 1 ? "Lauf" : "Läufe"}</span></div></div>
      <h3 class="gruppen-titel">Läufe</h3>${V.length ? `<ul class="liste karte">${V.slice(0, 60).map((l) => `<li><button type="button" class="zeile" data-lauf="${esc(l.id)}"><span class="zeile-haupt"><span class="zeile-titel">${STRECKE.kmText(l.meter)} km · ${ART[l.art] || "Lauf"}</span><span class="zeile-sub">${tagText(l.datum)} · ${STRECKE.zeitText(l.dauer)} · ${STRECKE.tempo(l.dauer, l.meter)} min/km</span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></li>`).join("")}</ul>` : '<p class="leise">Noch kein Lauf aufgezeichnet.</p>'}
      <p class="hinweis">Während des Laufs bleibt der Bildschirm an. Sperrst du das Handy oder wechselst du die App, kann es die Strecke nicht erfassen. Die Karte lädt ihre Bilder von OpenStreetMap. Der Dienst kann daraus den ungefähren Weg ableiten. Wer das nicht will, blendet die Karte aus.</p>`;
    if ($("k-schalter")) $("k-schalter").onclick = () => { LS.set("karte", !mitKarte()); window.zeichnen(); };
    if ($("art")) $("art").onchange = (e) => LS.set("art", e.target.value);
    if ($("t-an")) $("t-an").onclick = tascheAn;
    if (L) aktion(L.pauseSeit ? [["l-ende", "Beenden", "", beenden], ["l-weiter", "Weiter", "primaer", () => { STRECKE.weiter(L); sichern(); window.zeichnen(); }]] : [["l-pause", "Pause", "primaer", () => { STRECKE.pause(L); sichern(); window.zeichnen(); }]]);
    else if (wache) aktion([["l-ab", "Abbrechen", "", () => { nichtOrten(); gps = null; window.zeichnen(); }], ["l-start", "Start", "primaer", starten]]);
    else aktion([["l-vor", "Lauf aufzeichnen", "primaer", () => { orten(); window.zeichnen(); }]]);
    if (L || wache) { werte(); uhr = setInterval(werte, 1000); if (mitKarte()) karteBauen(L ? L.punkte : [], true); }
  }
  const nichtOrtenWennLeer = () => { if (gpsFehler && !wache) { const t = gpsFehler; gpsFehler = ""; setTimeout(() => melden(t, true)); } };
  // Tempo der letzten rund 30 Sekunden, beim Gehen bis 90: Unter 50 m ist es zu ungenau
  function aktuell() { const p = L.punkte, z = p.at(-1); if (!z || L.pauseSeit || STRECKE.dauer(L) - z[2] > 15) return "–"; let i = p.length - 1, m = 0; while (i > 0 && p[i - 1][4] === z[4] && (m < 60 || z[2] - p[i - 1][2] <= 30) && z[2] - p[i - 1][2] <= 90) { m += STRECKE.meter(p[i - 1], p[i]); i--; } return STRECKE.tempo(z[2] - p[i][2], m); }
  function werte() {
    const g = $("gps"); if (!g) return;
    const alt = gps && Date.now() - gps.zeit > 15000, gut = gps && !alt && gps.accuracy <= 30;
    g.className = "gps " + (gpsFehler ? "weg" : gut ? "gut" : ""); g.textContent = gpsFehler || (!gps ? "GPS wird gesucht …" : alt ? "GPS-Signal fehlt gerade" : `GPS ${gut ? "gut" : "noch ungenau"}, auf ${Math.round(gps.accuracy)} m genau`);
    if ($("l-start")) $("l-start").disabled = !gps;
    if (!L) return; const s = STRECKE.dauer(L);
    $("w-km").textContent = STRECKE.kmText(L.meter); $("w-zeit").textContent = STRECKE.zeitText(s); $("w-tempo").textContent = STRECKE.tempo(s, L.meter); $("w-jetzt").textContent = aktuell();
    const h = [L.pauseSeit ? "Pause. Die Strecke wird gerade nicht erfasst." : "", sperrFehler && !L.pauseSeit ? "Der Bildschirm kann ausgehen, weil das Handy es nicht erlaubt (oft der Energiesparmodus). Bitte Energiesparmodus ausschalten." : "", L.luecken ? `${STRECKE.zeitText(L.luecken)} min ohne GPS. Dort fehlt Strecke oder sie ist eine gerade Linie.` : ""].filter(Boolean).map((t) => `<p class="warnung">${t}</p>`).join("");
    if ($("hinweise").innerHTML !== h) $("hinweise").innerHTML = h;
    if (!$("tasche").hidden) { $("ta-km").textContent = STRECKE.kmText(L.meter); $("ta-zeit").textContent = STRECKE.zeitText(s) + (gpsFehler || alt ? " · kein GPS" : ""); }
  }
  function starten() { L = STRECKE.neu(uid(), wer(), LS.get("art", "laufen"), Date.now()); if (gps && Date.now() - gps.zeit < 5000) STRECKE.punkt(L, gps, Date.now()); sichern(); wach(); window.zeichnen(); scrollTo(0, 0); }
  function tascheAn() {
    const t = $("tasche"); t.innerHTML = '<b class="num" id="ta-km"></b><span class="num" id="ta-zeit"></span><p>2 Sekunden halten zum Entsperren</p>'; t.hidden = false; werte();
    document.documentElement.requestFullscreen?.().catch(() => {});
    let halt = 0; const los = () => { clearTimeout(halt); t.classList.remove("haelt"); };
    t.onpointerdown = () => { los(); t.classList.add("haelt"); halt = setTimeout(() => { los(); t.hidden = true; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }, 2000); };
    t.onpointerup = t.onpointercancel = los; t.oncontextmenu = (e) => e.preventDefault();
  }
  function beenden() {
    const s = Math.round(STRECKE.dauer(L));
    if (L.punkte.length < 2 || L.meter < 50) return blatt("Zu kurz", "<p>Es wurden weniger als 50 Meter erfasst.</p>", [["Verwerfen", "gefahr", weg], ["Zurück", "primaer"]]);
    blatt("Lauf beenden?", `<p>${STRECKE.kmText(L.meter)} km in ${STRECKE.zeitText(s)}</p>`, [["Verwerfen", "gefahr", () => blatt("Wirklich verwerfen?", "<p>Der Lauf wird gelöscht und lässt sich nicht zurückholen.</p>", [["Verwerfen", "gefahr", weg], ["Zurück", "primaer"]])], ["Speichern", "primaer", () => {
      const l = { id: L.id, person: L.person, art: L.art, start: L.start, datum: new Date(L.start).toLocaleDateString("sv"), dauer: s, meter: Math.round(L.meter), km: L.km, anstieg: STRECKE.anstieg(L.punkte), luecken: L.luecken };
      // Erst sicher auf dem Gerät ablegen, dann den laufenden Stand löschen
      if (!LS.set("fertig", [...LS.get("fertig", []), { id: L.id, punkte: L.punkte }])) return melden("Der Speicher des Handys ist voll. Der Lauf bleibt offen.", true);
      setzen("laeufe", l.id, l); offenId = l.id; weg(); nachreichen(); melden("Lauf gespeichert");
    }]]);
  }
  function weg() { L = null; LS.set("lauf", null); nichtOrten(); gps = null; schlaf(); window.zeichnen(); scrollTo(0, 0); }
  // Strecken ins OneDrive bringen; was nicht klappt, bleibt auf dem Gerät liegen
  async function nachreichen() {
    if (warteReicht) return; warteReicht = true;
    try { for (const [id, zeit] of Object.entries(LS.get("weg", {}))) { if (Date.now() - zeit < 9000) continue; if (!finde("laeufe", id)) { await SPEICHER.streckeLoeschen(id); const r = LS.get("fertig", []).filter((x) => x.id !== id); LS.set("fertig", r.length ? r : null); } const w = LS.get("weg", {}); delete w[id]; LS.set("weg", Object.keys(w).length ? w : null); }
      for (const f of LS.get("fertig", []).filter((x) => finde("laeufe", x.id))) { await SPEICHER.streckeSchreiben(f.id, { format: "rueb-strecke", version: 1, id: f.id, felder: ["breite", "laenge", "sekunde", "hoehe", "abschnitt"], punkte: f.punkte }); const r = LS.get("fertig", []).filter((x) => x.id !== f.id); LS.set("fertig", r.length ? r : null); } } catch { clearTimeout(nachreichen.uhr); nachreichen.uhr = setTimeout(nachreichen, 60000); }
    warteReicht = false;
  }
  async function einzeln(ziel, l) {
    const km = STRECKE.jeKm(l.km || []), max = Math.max(1, ...km);
    ziel.innerHTML = `<div class="tagkopf"><h2>${STRECKE.kmText(l.meter)} km</h2><p>${ART[l.art] || "Lauf"} · ${tagText(l.datum)}, ${new Date(l.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr</p></div>
      ${mitKarte() ? '<div id="map" class="karte-map" aria-label="Karte mit Laufstrecke"></div>' : ""}<p class="hinweis" id="s-fehler" hidden></p>
      <div class="zahlen drei"><div><b class="num">${STRECKE.zeitText(l.dauer)}</b><span>Zeit</span></div><div><b class="num">${STRECKE.tempo(l.dauer, l.meter)}</b><span>Ø min/km</span></div><div><b class="num">${l.anstieg == null ? "–" : "ca. " + Math.round(+l.anstieg) + " m"}</b><span>Anstieg</span></div></div>
      ${l.luecken ? `<p class="warnung">${STRECKE.zeitText(l.luecken)} min ohne GPS. Dort fehlt Strecke oder sie ist eine gerade Linie, die Kilometer sind eher zu wenig.</p>` : ""}
      ${km.length ? `<h3 class="gruppen-titel">Zeit je Kilometer</h3><div class="karte">${km.map((s, i) => `<div class="km-zeile"><span>km ${i + 1}</span><meter min="0" max="${max}" value="${s}"></meter><b class="num">${STRECKE.zeitText(s)}</b></div>`).join("")}</div>` : ""}
      <button type="button" class="knopf" id="k-schalter">${mitKarte() ? "Karte ausblenden" : "Karte einblenden"}</button><button type="button" class="knopf gefahr" id="l-weg">Lauf löschen</button>`;
    $("k-schalter").onclick = () => { LS.set("karte", !mitKarte()); window.zeichnen(); };
    $("l-weg").onclick = () => { const alt = kopie(l); setzen("laeufe", l.id, null); LS.set("weg", { ...LS.get("weg", {}), [l.id]: Date.now() }); setTimeout(nachreichen, 10000); offenId = null; window.zeichnen(); melden("Lauf und Strecke gelöscht", false, () => setzen("laeufe", alt.id, alt)); };
    aktion([["l-zu", "Alle Läufe", "", () => { offenId = null; window.zeichnen(); scrollTo(0, 0); }]]);
    if (!mitKarte()) return;
    try { const f = LS.get("fertig", []).find((x) => x.id === l.id) || einzeln.zuletzt?.id === l.id && einzeln.zuletzt || await SPEICHER.streckeLaden(l.id); einzeln.zuletzt = { id: l.id, punkte: f.punkte }; if (offenId === l.id && $("map")) karteBauen(f.punkte, false); }
    catch (e) { if (offenId === l.id && $("map")) { $("map").remove(); $("s-fehler").hidden = false; $("s-fehler").textContent = e.message; } }
  }
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-lauf]"); if (b) { offenId = b.dataset.lauf; window.zeichnen(); scrollTo(0, 0); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { if (L) sichern(); } else wach(); });
  addEventListener("pagehide", () => { if (L) sichern(); });
  addEventListener("beforeunload", (e) => { if (laeuft() && !window.GEHEN) e.preventDefault(); });
  if (L) { orten(); wach(); if (location.hash !== "#laufen") location.hash = "#laufen"; }   // nach Neuladen weiter aufzeichnen
  return { zeichnen, laeuft, nachreichen };
})();
