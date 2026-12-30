/* Familie – Rauchfrei-Begleiter (C248), Unterseite von Gesundheit: #gesundheit/rauchfrei.
   Vor dem Starttag: Zigaretten und Verlangen mitschreiben. Ab dem Starttag: Zähler, Hilfe bei Verlangen, Auslöser, Ausrutscher.
   Ein Ausrutscher setzt den Zähler nicht zurück, er wird abgezogen.
   Daten: Sammlung „rauchfrei“ in der Familien-Datei im OneDrive, ein Eintrag je Person. Nichts davon im Code.
   Andere Personen sehen nur nach Freigabe die Zählerkarte, nie Auslöser oder Verlauf. */
"use strict";

const RF_AUSLOESER = ["Kaffee", "Auto", "Arbeit", "Stress", "Nach dem Essen", "Alkohol", "Langeweile", "Andere rauchen"];
const RF_MINUTEN = 10;
const rfAktiv = () => aktuellerBereich() === "gesundheit" && location.hash.split("/")[1] === "rauchfrei";
const rfVon = (person) => (S.daten.rauchfrei || []).find((x) => x.person === person);
const rfTag = (zeit) => { const d = new Date(zeit); return isNaN(d) ? "" : d.toLocaleDateString("sv"); };
const rfUhr = (zeit) => new Date(zeit).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const rfTage = (a, b) => Math.round((zuDatum(b) - zuDatum(a)) / 864e5);

/* ---------- Rechnen ---------- */
// Gezählt werden abgeschlossene Tage: Am Starttag selbst ist noch nichts gespart.
function rfRechnen(r, h = heute()) {
  const e = r.ereignisse || [], vor = !r.start || h < r.start;
  if (vor) return { vor: true, bis: r.start ? rfTage(h, r.start) : null };
  const voll = rfTage(r.start, h), zig = e.filter((x) => x.art === "zigarette" && rfTag(x.zeit) >= r.start && rfTag(x.zeit) <= h);
  const mitZig = new Set(zig.map((x) => rfTag(x.zeit)).filter((t) => t < h)).size;
  const nicht = Math.max(0, Math.round(voll * zahl(r.proTag)) - zig.length);
  const stueck = zahl(r.proPackung) || 20;
  return { vor: false, tag: voll + 1, frei: voll - mitZig, nicht, gespart: nicht * zahl(r.preis) / stueck, zigaretten: zig.length,
    geschafft: e.filter((x) => x.art === "verlangen" && rfTag(x.zeit) >= r.start).length };
}
// Häufigste Auslöser der letzten 28 Tage, mit mittlerer Stärke
function rfAusloeser(r, h = heute()) {
  const z = {}, ab = plusTage(h, -27);
  for (const x of r.ereignisse || []) {
    if (!x.ausloeser || rfTag(x.zeit) < ab) continue;
    const a = (z[x.ausloeser] = z[x.ausloeser] || { name: x.ausloeser, anzahl: 0, summe: 0, mit: 0 });
    a.anzahl++; if (x.staerke) { a.summe += x.staerke; a.mit++; }
  }
  return Object.values(z).map((a) => ({ name: a.name, anzahl: a.anzahl, staerke: a.mit ? a.summe / a.mit : null })).sort((a, b) => b.anzahl - a.anzahl || a.name.localeCompare(b.name, "de"));
}
// „07:30, 12.45“ → ["07:30", "12:45"]; null = nicht lesbar
function rfZeiten(text) {
  const aus = [];
  for (const t of String(text || "").split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d{1,2})[:.](\d{2})$/.exec(t);
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    aus.push(m[1].padStart(2, "0") + ":" + m[2]);
  }
  return [...new Set(aus)].sort();
}

/* ---------- Ansicht ---------- */
const rfFeld = (wert, text) => `<div class="rf-feld"><b class="num">${wert}</b><span>${text}</span></div>`;
function rfZaehler(r, fremd = false) {
  const z = rfRechnen(r);
  if (z.vor) return z.bis == null ? `<p class="leer">Noch kein Starttag festgelegt.</p>`
    : `<p class="rf-gross num">${z.bis === 1 ? "Noch 1 Tag" : `Noch ${z.bis} Tage`}</p><p class="hinweis rf-mitte">bis zum Starttag, ${wochentag(r.start)} ${datumDe(r.start)}</p>`;
  return `<p class="rf-gross num">Tag ${z.tag}</p><div class="rf-raster">${rfFeld(z.frei, z.frei === 1 ? "rauchfreier Tag" : "rauchfreie Tage")}${rfFeld(z.nicht, "nicht geraucht")}${rfFeld(euro(z.gespart), "gespart")}</div>
    ${z.zigaretten && !fremd ? `<p class="hinweis rf-mitte">${z.zigaretten === 1 ? "1 Ausrutscher" : `${z.zigaretten} Ausrutscher`} abgezogen. Der Zähler läuft weiter.</p>` : ""}`;
}
function rfLinks() {
  const ich = wer(), mein = ich && rfVon(ich);
  const fremd = (S.daten.rauchfrei || []).filter((x) => x.person !== ich && x.freigabe === "ja" && x.start);
  let neben = "einrichten";
  if (mein) { const z = rfRechnen(mein); neben = z.vor ? (z.bis == null ? "" : z.bis === 1 ? "noch 1 Tag" : `noch ${z.bis} Tage`) : `Tag ${z.tag}`; }
  return `<a class="karten-link" href="#gesundheit/rauchfrei"><span>Rauchfrei-Begleiter</span><span class="neben">${neben}</span>${ic("pfeil", "pfeil")}</a>` +
    fremd.map((r) => `<div class="karte"><div class="karte-kopf"><h2>Rauchfrei: ${esc(r.person)}</h2></div>${rfZaehler(r, true)}</div>`).join("");
}
function viewRauchfrei() {
  const zurueck = `<a class="karten-link" href="#gesundheit"><span>Alle Gesundheitsdaten</span>${ic("pfeil", "pfeil")}</a>`;
  const ich = wer(), r = ich && rfVon(ich);
  if (!ich) return zurueck + leerKarte("Bitte zuerst unter Wiki einstellen, wer dieses Gerät nutzt.");
  if (!r) return zurueck + `<div class="karte"><h2>Rauchfrei-Begleiter</h2><p>Er zählt mit, hilft durch die zehn Minuten Verlangen und zeigt, was es auslöst.</p><button type="button" class="knopf primaer" data-rf="einst">Einrichten</button></div>`;
  const z = rfRechnen(r), aus = rfAusloeser(r), max = aus[0]?.anzahl || 1;
  const ev = [...(r.ereignisse || [])].sort((a, b) => b.zeit.localeCompare(a.zeit)), hZ = ev.filter((x) => rfTag(x.zeit) === heute());
  const wd = r.wennDann || [];
  return zurueck + `<div class="karte"><div class="karte-kopf"><h2>${z.vor ? "Vorbereitung" : "Rauchfrei"}</h2><button type="button" class="knopf knopf-klein rf-schmal" data-rf="einst">Einstellungen</button></div>${rfZaehler(r)}
      ${z.vor ? `<p class="hinweis rf-mitte">Bis dahin mitschreiben: Jede Zigarette mit Auslöser zeigt, worauf du dich vorbereiten musst. Heute: ${hZ.filter((x) => x.art === "zigarette").length}</p>` : z.geschafft ? `<p class="hinweis rf-mitte">${z.geschafft} Mal Verlangen überstanden.</p>` : ""}</div>
    <div class="karte"><div class="karte-kopf"><h2>Häufigste Auslöser</h2><span class="neben">letzte 28 Tage</span></div>
      ${aus.length ? `<ul class="liste">${aus.slice(0, 5).map((a) => `<li><div class="zeile statistik-zeile"><span class="zeile-haupt"><span class="zeile-titel">${esc(a.name)}</span><span class="zeile-sub"><span>${a.anzahl} Mal${a.staerke ? ` · Stärke im Schnitt ${a.staerke.toLocaleString("de-DE", { maximumFractionDigits: 1 })}` : ""}</span></span></span><span class="quote-balken" aria-hidden="true"><i style="width:${Math.round(a.anzahl / max * 100)}%"></i></span></div></li>`).join("")}</ul>` : `<p class="leer">Noch nichts erfasst.</p>`}</div>
    <div class="karte"><div class="karte-kopf"><h2>Meine Wenn-dann-Sätze</h2></div>${wd.length ? `<ul class="rf-saetze">${wd.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : `<p class="leer">Noch keine. In den Einstellungen eintragen, z. B. „Wenn ich Kaffee trinke, dann bleibe ich am Tisch sitzen.“</p>`}</div>
    ${ev.length ? `<details class="karte klapp"><summary class="karte-kopf"><h2>Verlauf</h2><span class="neben">${ev.length}</span></summary><ul class="liste">${ev.slice(0, 50).map((x) => `<li><button class="zeile" data-rf-ereignis="${esc(x.id)}"><span class="zeile-haupt"><span class="zeile-titel">${x.art === "zigarette" ? "Zigarette" : "Verlangen überstanden"}</span><span class="zeile-sub"><span>${datumDe(rfTag(x.zeit))} ${rfUhr(x.zeit)}</span>${x.ausloeser ? `<span class="chip">${esc(x.ausloeser)}</span>` : ""}${x.staerke ? `<span>Stärke ${x.staerke}</span>` : ""}</span></span>${ic("pfeil", "pfeil")}</button></li>`).join("")}</ul>${ev.length > 50 ? `<p class="hinweis">Die neuesten 50 von ${ev.length}.</p>` : ""}</details>` : ""}
    <p class="fuss">Ersetzt weder Arzt noch Medikament. Beratung zum Rauchstopp: <a href="tel:08008313131">0800 8 31 31 31</a> (kostenfrei).</p>`;
}
// Die beiden Knöpfe hängen wie der Plus-Knopf am unteren Bereich, damit sie über Suchleiste und Navigation bleiben
function rfLeiste() {
  let l = $("#rf-leiste");
  if (!l) { l = document.createElement("div"); l.id = "rf-leiste"; l.className = "rf-leiste"; $("#unten").append(l); }
  const r = rfAktiv() && S.daten && wer() && rfVon(wer());
  l.hidden = !r; $("#unten").classList.toggle("mit-rf", !!r);   // Meldungen liegen dann über den Knöpfen
  l.innerHTML = r ? `<button type="button" class="knopf" data-rf="zigarette">${rfRechnen(r).vor ? "Zigarette" : "Ausrutscher"}</button><button type="button" class="knopf primaer" data-rf="verlangen">${rfLauf() ? "Verlangen: weiter" : "Verlangen"}</button>` : "";
  return l;
}

/* ---------- Eingaben ---------- */
const rfChips = (gewaehlt) => `<div class="rf-chips" role="group" aria-label="Auslöser">${RF_AUSLOESER.map((a) => `<button type="button" data-rf-a="${esc(a)}" aria-pressed="${a === gewaehlt}">${esc(a)}</button>`).join("")}</div>`;
const rfStaerke = (n) => `<div class="rf-staerke" role="group" aria-label="Stärke von 1 bis 10">${Array.from({ length: 10 }, (_, i) => `<button type="button" data-rf-s="${i + 1}" aria-pressed="${n === i + 1}">${i + 1}</button>`).join("")}</div>`;
function rfWahl(dlg, w, geaendert = () => {}) {
  const zeigen = () => { $$("[data-rf-a]", dlg).forEach((b) => b.setAttribute("aria-pressed", b.dataset.rfA === w.ausloeser)); $$("[data-rf-s]", dlg).forEach((b) => b.setAttribute("aria-pressed", +b.dataset.rfS === w.staerke)); };
  $$("[data-rf-a]", dlg).forEach((b) => b.addEventListener("click", () => { w.ausloeser = w.ausloeser === b.dataset.rfA ? "" : b.dataset.rfA; zeigen(); geaendert(); }));
  $$("[data-rf-s]", dlg).forEach((b) => b.addEventListener("click", () => { w.staerke = w.staerke === +b.dataset.rfS ? 0 : +b.dataset.rfS; zeigen(); geaendert(); }));
}
const rfLokal = (zeit) => { const d = new Date(zeit); return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); };
async function rfSichern(person, ereignis) {
  const id = ereignis.id || uid();   // fest vor dem Speichern: Wiederholung nach Kollision legt nichts doppelt an
  await speichern((d) => {
    const r = (d.rauchfrei || []).find((x) => x.person === person);
    if (!r) throw new Error("Nicht gespeichert: Der Begleiter ist nicht eingerichtet.");
    r.ereignisse = r.ereignisse || [];
    const alt = r.ereignisse.find((x) => x.id === id);
    if (alt) Object.assign(alt, ereignis); else r.ereignisse.push({ ...ereignis, id });
  });
}
// Zigarette (Vorbereitung), Ausrutscher (danach) oder vorhandenen Eintrag ändern
function rfEreignis(x = {}) {
  const ich = wer(), r = rfVon(ich), w = { ausloeser: x.ausloeser || "", staerke: x.staerke || 0 };
  const titel = x.id ? (x.art === "verlangen" ? "Verlangen" : "Zigarette") : rfRechnen(r).vor ? "Zigarette" : "Ausrutscher";
  const dlg = blattOeffnen(blattHtml(titel, `${titel === "Ausrutscher" ? `<p class="hinweis" style="margin:0 0 10px">Kein Neustart. Ein Ausrutscher ist kein Rückfall, der Zähler läuft weiter.</p>` : ""}
    <div class="gruppen-titel">Auslöser</div>${rfChips(w.ausloeser)}<div class="gruppen-titel">Wie stark war das Verlangen?</div>${rfStaerke(w.staerke)}
    <div class="feldgruppe" style="margin-top:12px"><div class="feld"><label for="rf-wann">Wann</label><input id="rf-wann" type="datetime-local" value="${rfLokal(x.zeit || Date.now())}"></div></div>`,
    `${x.id ? `<button type="button" class="knopf gefahr" id="rf-weg">Löschen</button>` : `<button type="button" class="knopf" data-zu>Abbrechen</button>`}<button type="submit" class="knopf primaer">Sichern</button>`, "rfform"));
  rfWahl(dlg, w);
  $("#rf-weg", dlg)?.addEventListener("click", async () => {
    if (!(await frage("Löschen?", "Der Eintrag wird gelöscht."))) return;
    try { await speichern((d) => { const y = d.rauchfrei.find((q) => q.person === ich); y.ereignisse = y.ereignisse.filter((q) => q.id !== x.id); }); dlg.close(); status("Gelöscht"); render(); } catch (e) { fehler(e); }
  });
  const id = x.id || uid();
  $("#rfform").addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = new Date($("#rf-wann", dlg).value), knopf = $("#rfform .primaer");
    if (isNaN(t)) { status("Bitte Datum und Uhrzeit angeben.", true); return; }
    if (t > Date.now() + 60e3) { status("Der Zeitpunkt liegt in der Zukunft.", true); return; }
    knopf.disabled = true;
    try { await rfSichern(ich, { id, art: x.art || "zigarette", zeit: t.toISOString(), ausloeser: w.ausloeser, staerke: w.staerke }); dlg.close(); status("Gesichert"); render(); } catch (err) { knopf.disabled = false; fehler(err); }
  });
}

/* ---------- Hilfe bei Verlangen: 10 Minuten, Atmen, eigene Sätze ---------- */
// Läuft auf dem Gerät weiter, auch wenn das Blatt oder die App zugeht
// Nach einer Stunde zählt es als neues Verlangen, sonst stünde die Uhr beim nächsten Mal schon auf null
const rfLauf = () => { const l = LS.get("rfLauf", null); return l && l.person === wer() && Date.now() - Date.parse(l.zeit) < 3600e3 ? l : null; };
function rfVerlangen() {
  const ich = wer(), r = rfVon(ich), l = rfLauf() || { id: uid(), person: ich, zeit: new Date().toISOString(), ausloeser: "", staerke: 0 };
  LS.set("rfLauf", l);
  const wd = r.wennDann || [];
  const dlg = blattOeffnen(blattHtml("Das geht vorbei", `<div class="rf-atem"><div class="rf-kreis"><span id="rf-atem">Einatmen</span></div><p class="rf-gross num" id="rf-uhr" role="timer"></p><p class="hinweis rf-mitte" id="rf-text">Durch die Nase ein, langsam durch den Mund aus.</p></div>
    ${wd.length ? `<div class="gruppen-titel">Mein Plan</div><ul class="rf-saetze">${wd.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
    <div class="gruppen-titel">Was hat es ausgelöst?</div>${rfChips(l.ausloeser)}<div class="gruppen-titel">Wie stark?</div>${rfStaerke(l.staerke)}
    <button type="button" class="knopf gefahr" id="rf-verwerfen">Nicht eintragen</button>`,
    `<button type="button" class="knopf" id="rf-geraucht">Geraucht</button><button type="submit" class="knopf primaer">Überstanden</button>`, "rfform"));
  rfWahl(dlg, l, () => LS.set("rfLauf", l));
  const takt = () => {
    const s = Math.max(0, (Date.now() - Date.parse(l.zeit)) / 1000), rest = Math.max(0, RF_MINUTEN * 60 - Math.floor(s));
    $("#rf-uhr", dlg).textContent = `${String(Math.floor(rest / 60)).padStart(2, "0")}:${String(rest % 60).padStart(2, "0")}`;
    const ein = s % 10 < 4; $("#rf-atem", dlg).textContent = ein ? "Einatmen" : "Ausatmen"; $(".rf-kreis", dlg).classList.toggle("ein", ein);
    if (!rest) $("#rf-text", dlg).textContent = "Zehn Minuten sind um.";
  };
  takt(); const uhr = setInterval(takt, 250);
  dlg.addEventListener("close", () => { clearInterval(uhr); if (rfAktiv() && !$("#btn-login")) render(); }, { once: true });
  const fertig = async (art) => {
    const knoepfe = $$(".blatt-leiste .knopf, #rf-verwerfen", dlg); knoepfe.forEach((b) => (b.disabled = true));
    try { await rfSichern(ich, { id: l.id, art, zeit: l.zeit, ausloeser: l.ausloeser, staerke: l.staerke }); LS.set("rfLauf", null); dlg.close(); status(art === "verlangen" ? "Überstanden. Eingetragen." : "Eingetragen. Der Zähler läuft weiter."); }
    catch (e) { knoepfe.forEach((b) => (b.disabled = false)); fehler(e); if (e instanceof NichtAngemeldet) dlg.close(); }
  };
  $("#rfform").addEventListener("submit", (e) => { e.preventDefault(); fertig("verlangen"); });
  $("#rf-geraucht", dlg).addEventListener("click", () => fertig("zigarette"));
  $("#rf-verwerfen", dlg).addEventListener("click", () => { LS.set("rfLauf", null); dlg.close(); });
}

/* ---------- Einstellungen ---------- */
// „8.50 €“ wird „8,50“ (zahl() liest den Punkt als Tausendertrennung); leer = keine lesbare Zahl
const rfZahl = (s) => { const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(s.replace(/[\s€]/g, "")); return m ? m[1] + (m[2] ? "," + m[2] : "") : ""; };
function rfEinstellungen() {
  const ich = wer(), r = rfVon(ich) || { proPackung: "20", freigabe: "" };
  const andere = ICH.find((p) => p !== ich);
  const felder = [["start", "Starttag (erster Tag ohne)", "date"], ["proTag", "Zigaretten am Tag bisher", "number"], ["preis", "Preis je Packung in €", "number"], ["proPackung", "Zigaretten je Packung", "number"],
    ["wennDann", "Wenn-dann-Sätze, einer je Zeile", "textarea", 4], ["zeiten", "Push-Erinnerungen, höchstens 4 (z. B. 07:30, 12:45)"], ["freigabe", `Darf ${andere} den Zähler sehen?`, "select", [["", "nein"], ["ja", "ja, nur den Zähler"]]]];
  const werte = { ...r, wennDann: (r.wennDann || []).join("\n"), zeiten: (r.zeiten || []).join(", ") };
  const dlg = blattOeffnen(blattHtml("Rauchfrei-Begleiter", `<div class="feldgruppe">${felder.map((f) => feldHtml(f, werte)).join("")}</div>
    <p class="hinweis">Die Mitteilung nennt weder Rauchen noch Gesundheit. Neue Zeiten gelten, sobald der Kalender das nächste Mal geöffnet wird. Er plant 14 Tage voraus. Push muss auf diesem Handy eingeschaltet sein (Startseite › Mehr).</p>`,
    `<button type="button" class="knopf" data-zu>Abbrechen</button><button type="submit" class="knopf primaer">Sichern</button>`, "rfform"));
  $("#rfform").addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = (k) => (["proTag", "preis", "proPackung"].includes(k) ? rfZahl : String)($(`#f-${k}`, dlg).value.trim()), halt = (k, t) => { $(`#f-${k}`, dlg).focus(); status(t, true); };
    if (!v("start")) return halt("start", "Bitte den Starttag angeben.");
    for (const [k, t] of [["proTag", "Zigaretten am Tag"], ["preis", "Preis je Packung"], ["proPackung", "Zigaretten je Packung"]]) if (!(zahl(v(k)) > 0)) return halt(k, `Bitte als Zahl angeben: ${t}`);
    const zeiten = rfZeiten(v("zeiten"));
    if (!zeiten || zeiten.length > 4) return halt("zeiten", zeiten ? "Höchstens 4 Uhrzeiten." : "Uhrzeiten bitte als 07:30, 12:45 eingeben.");
    const w = { start: v("start"), proTag: v("proTag"), preis: v("preis"), proPackung: v("proPackung"), wennDann: v("wennDann").split(/\r?\n/).map((s) => s.trim()).filter(Boolean), zeiten, freigabe: v("freigabe") };
    const id = "rf-" + ich.toLowerCase();   // fest je Person: zwei Geräte ohne Netz legen denselben Eintrag an, nicht zwei
    try {
      await speichern((d) => {
        d.rauchfrei = d.rauchfrei || [];
        const x = d.rauchfrei.find((y) => y.person === ich);
        if (x) Object.assign(x, w); else d.rauchfrei.push({ id, person: ich, ...w, ereignisse: [], angelegt: new Date().toISOString() });
      });
      if (!S.offline) await cockpitJetzt();   // sofort, damit der Kalender die neuen Zeiten schon vorfindet
      dlg.close(); status("Gesichert"); render();
    } catch (err) { fehler(err); }
  });
}
function rauchfreiBinden(main) {
  const tun = { einst: rfEinstellungen, zigarette: () => rfEreignis(), verlangen: rfVerlangen };
  [...$$("[data-rf]", main), ...$$("[data-rf]", rfLeiste())].forEach((b) => b.addEventListener("click", () => tun[b.dataset.rf]()));
  $$("[data-rf-ereignis]", main).forEach((b) => b.addEventListener("click", () => { const x = rfVon(wer())?.ereignisse.find((y) => y.id === b.dataset.rfEreignis); if (x) rfEreignis(x); }));
}
