/* Familie – gemeinsame Rechenregeln (C221): macht aus familie-daten.json die Übersicht „rueb-cockpit“ 1.
   EINE Stelle für drei Leser: Familie (app.js, schreibt damit familie.json), Startseite (cockpit.js) und Vorlesen (sprachbefehl.js).
   Rein: kein Netz, keine Oberfläche, schreibt nichts. Bei Änderungen ?v= hochzählen in familie/index.html, /index.html, /sprachbefehl.js (DIREKT). */
(function () {
"use strict";

/* ---------- Datum und Zahl ---------- */
const heute = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const zuDatum = (iso) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
const zuIso = (d) => d.toISOString().slice(0, 10);
const plusTage = (iso, n) => { const d = zuDatum(iso); d.setUTCDate(d.getUTCDate() + n); return zuIso(d); };
function plusMonate(iso, n) {
  const j = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, t = +iso.slice(8, 10);
  const jj = j + Math.floor(m / 12), mm = ((m % 12) + 12) % 12, max = new Date(Date.UTC(jj, mm + 1, 0)).getUTCDate();
  return `${jj}-${String(mm + 1).padStart(2, "0")}-${String(Math.min(t, max)).padStart(2, "0")}`;
}
const zahl = (s) => { const n = parseFloat(String(s ?? "").replace(/\./g, "").replace(",", ".")); return isFinite(n) ? n : 0; };

/* ---------- Verträge: Ende der laufenden Laufzeit und letzter Kündigungstag ---------- */
function vertragFristen(v, h = heute()) {
  if (!v.beginn || !v.laufzeit) return {};
  let ende = plusMonate(v.beginn, +v.laufzeit), i = 0;
  const verl = +v.verlaengerung || 0;
  if (!verl) {   // nach der Erstlaufzeit monatlich kündbar (§ 309 Nr. 9 BGB, Verträge ab 01.03.2022)
    if (ende > plusMonate(h, +v.frist || 0)) return { ende, kuendigenBis: plusMonate(ende, -(+v.frist || 0)) };
    return { ende: null, kuendigenBis: null, monatlich: true };
  }
  while (plusMonate(ende, -(+v.frist || 0)) < h && i++ < 200) ende = plusMonate(ende, verl);
  return { ende, kuendigenBis: plusMonate(ende, -(+v.frist || 0)) };
}

/* ---------- Übersicht (Format „rueb-cockpit“ 1, siehe README) ---------- */
// Erinnerung als UTC-Zeitpunkt: Tag um 08:00 Ortszeit
const erinnerung = (iso) => { if (!iso) return undefined; const d = new Date(`${iso}T08:00:00`); return isNaN(d) ? undefined : d.toISOString().replace(/\.\d{3}Z$/, "Z"); };
function uebersicht(d) {
  const h = heute(), bis = plusTage(h, 60), e = [];
  for (const x of d.gesundheit || []) if (x.naechste && x.naechste <= bis) e.push({ id: "g:" + x.id, art: "hinweis", titel: `${x.art || "Gesundheit"}: ${x.titel}`, datum: x.naechste, person: x.person || "", bereich: "Gesundheit", link: "https://rueb-verwaltung.github.io/gesundheit/vorsorge/", erinnerung: erinnerung(plusTage(x.naechste, -14)) });
  for (const v of d.vertraege || []) { const f = vertragFristen(v); if (f.kuendigenBis && f.kuendigenBis <= bis) e.push({ id: "v:" + v.id, art: "hinweis", titel: `Kündigungsfrist: ${v.name}`, datum: f.kuendigenBis, person: v.person || "", bereich: "Verträge", link: "https://rueb-verwaltung.github.io/familie/#geld", erinnerung: erinnerung(plusTage(f.kuendigenBis, -14)) }); }
  for (const x of d.fristen || []) if (!x.erledigt && x.datum <= bis) e.push({ id: "f:" + x.id, art: "aufgabe", titel: x.titel, datum: x.datum, bereich: x.objekt || "Frist", link: "https://rueb-verwaltung.github.io/familie/#haus", ueberfaellig: x.datum < h, erinnerung: erinnerung(plusTage(x.datum, -7)) });
  for (const a of d.angebote || []) if (a.gueltigBis && (a.status === "offen" || a.status === "nachfragen") && a.gueltigBis >= h && a.gueltigBis <= bis) e.push({ id: "a:" + a.id, art: "hinweis", titel: `Angebot ${a.gewerk ? a.gewerk + " " : ""}${a.firma}: Bindefrist endet`, datum: a.gueltigBis, bereich: a.objekt || "Angebote", link: "https://rueb-verwaltung.github.io/familie/#haus", erinnerung: erinnerung(plusTage(a.gueltigBis, -5)) });
  // C26: Darlehens-Saldo je Richtung und Person – Real Cash liest ihn nur (keine eigene Anlage dort)
  const saldo = {};
  for (const x of d.darlehen || []) { const k = `${x.richtung === "verliehen" ? "verliehen" : "geliehen"}|${x.person || "?"}`; saldo[k] = (saldo[k] || 0) + zahl(x.betrag); }
  const darlehen = Object.entries(saldo).filter(([, b]) => Math.abs(b) >= 0.005).map(([k, betrag]) => { const [richtung, person] = k.split("|"); return { richtung, person, saldo: Math.round(betrag * 100) / 100 }; });
  // C248: selbst gewählte Uhrzeiten für eine neutrale Push-Mitteilung; der Kalender nimmt sie in seinen Plan auf. Ohne Anlass, nur Person und Zeit.
  const zeiten = (d.rauchfrei || []).filter((r) => r.person && Array.isArray(r.zeiten) && r.zeiten.length).map((r) => ({ person: r.person, zeiten: r.zeiten }));
  return { format: "rueb-cockpit", version: 1, modul: "familie", name: "Familie", link: "https://rueb-verwaltung.github.io/familie/", stand: new Date().toISOString(), tage: 60, eintraege: e,
    ...(zeiten.length ? { erinnerungszeiten: zeiten } : {}),
    ...(darlehen.length ? { kennzahlen: { darlehen } } : {}) };
}
// Für Leser außerhalb von Familie: null = nicht brauchbar, dann gilt familie.json
function ausDaten(roh) {
  if (!Array.isArray(roh?.listen) && !Array.isArray(roh?.fristen)) return null;
  try { return uebersicht(roh); } catch (e) { console.warn("Familiendaten", e); return null; }
}

window.RB_TAGE_FAMILIE = { heute, zuDatum, zuIso, plusTage, plusMonate, zahl, vertragFristen, uebersicht, ausDaten };
})();
