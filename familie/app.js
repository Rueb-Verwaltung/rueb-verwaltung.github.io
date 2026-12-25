/* Familie – Oberfläche. Bereiche: Listen · Routinen · Darlehen (Verträge stehen seit C102 im Büro) · Haus (Fristen, Zähler, Mängel, Bautagebuch) · Wiki.
   Daten: eine JSON-Datei im OneDrive, Fotos als eigene Dateien. Vorschläge von Claude liegen in „Familie App/Eingang“
   und werden nur per Knopf übernommen. Übergabe an die Startseite: „Rüb Cockpit/familie.json“. */
"use strict";

const VERSION = "0.9";
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const ICON = { pfeil: "M9 6l6 6-6 6", foto: "M4 8h3l2-2.5h6L17 8h3v11H4zM12 16.5a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6z" };
const ic = (n, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;
const BEREICHE = [["listen", "Listen"], ["routinen", "Routinen"], ["geld", "Darlehen"], ["haus", "Haus"], ["gesundheit", "Gesundheit"], ["wiki", "Wiki"], ["karten", "Kundenkarten"]];
const aktuellerBereich = () => { const h = location.hash.slice(1).split("/")[0]; return BEREICHE.some(([x]) => x === h) ? h : "listen"; };
// C80: #listen/<Name> zeigt nur diese Liste (Schnellzugriff „Einkauf“)
const nurListe = () => { const t = location.hash.split("/")[1]; try { return t ? decodeURIComponent(t) : ""; } catch { return ""; } };
const ICH = ["Peter", "Jana"];
// Person dieses Geräts: in Familie gewählt, sonst die auf der Startseite gewählte (gleiche Adresse)
const geraetePerson = () => { try { const n = JSON.parse(localStorage.getItem("rb.person") || '""'); return ICH.includes(n) ? n : ""; } catch { return ""; } };
const wer = () => LS.get("ich", "") || geraetePerson();

/* ---------- Datum ---------- */
const heute = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const zuDatum = (iso) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
const zuIso = (d) => d.toISOString().slice(0, 10);
const plusTage = (iso, n) => { const d = zuDatum(iso); d.setUTCDate(d.getUTCDate() + n); return zuIso(d); };
function plusMonate(iso, n) {
  const j = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, t = +iso.slice(8, 10);
  const jj = j + Math.floor(m / 12), mm = ((m % 12) + 12) % 12, max = new Date(Date.UTC(jj, mm + 1, 0)).getUTCDate();
  return `${jj}-${String(mm + 1).padStart(2, "0")}-${String(Math.min(t, max)).padStart(2, "0")}`;
}
const datumDe = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "");
const WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const wochentag = (iso) => WT[zuDatum(iso).getUTCDay()];
const euro = (n) => (isFinite(n) ? n.toLocaleString("de-DE", { style: "currency", currency: "EUR" }) : "");
const zahl = (s) => { const n = parseFloat(String(s ?? "").replace(/\./g, "").replace(",", ".")); return isFinite(n) ? n : 0; };
const PERSON_VAR = { "Peter": "var(--p-peter)", "Jana": "var(--p-jana)", "Peter & Jana": "var(--p-beide)", "Kinder": "var(--p-kinder)", "Familie": "var(--p-familie)" };

/* ---------- Fachlogik ---------- */
// Routinen: wann = "taeglich" | "mo".."so" | "monatsanfang" (die ersten zwei Arbeitstage im Monat)
const WT_KURZ = ["so", "mo", "di", "mi", "do", "fr", "sa"];
const WANN = [["taeglich", "täglich"], ["mo", "montags"], ["di", "dienstags"], ["mi", "mittwochs"], ["do", "donnerstags"], ["fr", "freitags"], ["sa", "samstags"], ["so", "sonntags"], ["monatsanfang", "erste 2 Arbeitstage im Monat"]];
const TAGESZEIT = [["morgen", "Morgen"], ["tag", "Tagsüber"], ["abend", "Abend"]];
function ersteArbeitstage(iso) {
  const aus = []; let d = iso.slice(0, 8) + "01";
  while (aus.length < 2) { const w = zuDatum(d).getUTCDay(); if (w !== 0 && w !== 6) aus.push(d); d = plusTage(d, 1); }
  return aus;
}
// Routinen gehören einer Person; ohne Person oder „Peter & Jana“/„Familie“ gelten sie für alle
const meineRoutine = (r, ich = wer()) => !ich || !r.person || r.person === ich || r.person === "Familie" || (r.person.includes("&") && r.person.includes(ich));
const routineAnsicht = () => LS.get("routinenAlle", false) ? "alle" : "meine";
// C23: erledigt-Verlauf je Routine (additiv, höchstens 60 Tage)
function verlaufSetzen(r, tag, an) {
  const v = new Set(Array.isArray(r.verlauf) ? r.verlauf : []);
  if (r.erledigt && /^\d{4}-\d{2}-\d{2}$/.test(r.erledigt)) v.add(r.erledigt);   // bisherigen Haken mitnehmen
  if (an) v.add(tag); else v.delete(tag);
  r.verlauf = [...v].sort().slice(-60);
}
const routineHeute = (r, h = heute()) => r.wann === "taeglich" || r.wann === WT_KURZ[zuDatum(h).getUTCDay()] || (r.wann === "monatsanfang" && ersteArbeitstage(h).includes(h));

// Verträge: Ende der laufenden Laufzeit und letzter Kündigungstag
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
const proMonat = (v) => zahl(v.betrag) / ({ monat: 1, quartal: 3, halbjahr: 6, jahr: 12 }[v.intervall] || 1);

/* ---------- Vorschläge von Claude ---------- */
const SAMMLUNG_BEREICH = { staende: "haus", abhaken: "listen", gesundheit: "gesundheit", punkte: "listen", listen: "listen", routinen: "routinen", vertraege: "geld", darlehen: "geld", zaehler: "haus", fristen: "haus", tagebuch: "haus", maengel: "haus", wiki: "wiki", karten: "karten" };
const SAMMLUNG_TEXT = { staende: "Zählerstände", abhaken: "Abhaken", gesundheit: "Gesundheit", punkte: "Punkte", listen: "Listen", routinen: "Routinen", vertraege: "Verträge", darlehen: "Darlehen", zaehler: "Zähler", fristen: "Fristen", tagebuch: "Bautagebuch", maengel: "Mängel", wiki: "Wiki-Seiten", karten: "Kundenkarten" };
const offlineText = () => { const n = OFFLINE.anzahl(); return n ? `Offline · ${n} Eingabe${n === 1 ? "" : "n"} warte${n === 1 ? "t" : "n"}` : S.offline ? "Offline · letzter Stand" : ""; };
async function vorschlaegeLaden() {
  try {
    const dateien = (await OD.liste(CFG.eingang)).filter((f) => f.file && /\.json$/i.test(f.name) && (f["@microsoft.graph.downloadUrl"] || f.id));
    S.vorschlaege = (await Promise.all(dateien.map(async (f) => {
      try { const j = await OD.listenJson(f); return j?.format === "rueb-vorschlag" && SAMMLUNG_BEREICH[j.sammlung] && Array.isArray(j.eintraege) ? { ...j, datei: f.name } : null; } catch { return null; }
    }))).filter(Boolean);
  } catch (e) { console.warn("Vorschläge", e); S.vorschlaege = []; }
}
function vorschlagHtml(bereich) {
  return (S.vorschlaege || []).filter((v) => SAMMLUNG_BEREICH[v.sammlung] === bereich).map((v) => `<div class="karte vorschlag">
    <div class="karte-kopf"><h2>Vorschlag von Claude</h2><span class="neben">${v.eintraege.length} ${SAMMLUNG_TEXT[v.sammlung]}</span></div>
    <p class="hinweis" style="margin:0 0 10px">${esc(v.titel || "")}</p>
    <ul class="vorschau-liste">${v.eintraege.slice(0, 8).map((e) => `<li>${esc(e.titel || e.text || e.name || e.bemerkung || "")}</li>`).join("")}${v.eintraege.length > 8 ? `<li>… und ${v.eintraege.length - 8} weitere</li>` : ""}</ul>
    <div class="knopf-reihe"><button type="button" class="knopf" data-vs-weg="${esc(v.datei)}">Verwerfen</button><button type="button" class="knopf primaer" data-vs-ok="${esc(v.datei)}">Übernehmen</button></div>
  </div>`).join("");
}
async function vorschlagErledigen(datei, uebernehmen) {
  const v = S.vorschlaege.find((x) => x.datei === datei);
  if (!v) return;
  try {
    // art „aendern“: vorhandene Einträge ergänzen (z. B. Logo einer Kundenkarte) – Ziel per id, sonst per Name
    if (uebernehmen && v.art === "aendern") await speichern((d) => {
      for (const e of v.eintraege) {
        const x = (d[v.sammlung] || []).find((y) => (e.id && y.id === e.id) || (!e.id && e.name && y.name === e.name));
        if (x && e.felder) { const { id, ...felder } = e.felder; Object.assign(x, felder); }
      }
    });
    else if (uebernehmen) await speichern((d) => { d[v.sammlung] = d[v.sammlung] || []; d[v.sammlung].push(...v.eintraege.map((e) => ({ ...(v.sammlung === "routinen" && !e.person && wer() ? { person: wer() } : {}), ...e, id: uid() }))); });
    await OD.loeschen(`${CFG.eingang}/${datei}`).catch(() => {});
    S.vorschlaege = S.vorschlaege.filter((x) => x !== v);
    status(uebernehmen ? `${v.eintraege.length} ${SAMMLUNG_TEXT[v.sammlung]} übernommen` : "Vorschlag verworfen");
    render();
  } catch (e) { fehler(e); }
}

// Bestätigte Sprachbefehle („sofort“) ohne Rückfrage übernehmen
async function sofortAnwenden() {
  const liste = (S.vorschlaege || []).filter((v) => v.sofort);
  if (!liste.length) return;
  for (const v of liste) {
    try {
      if (v.sammlung === "abhaken") {
        const norm = (s) => String(s || "").toLowerCase().replace(/[^a-zäöüß0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2);
        const trifft = (a, b) => { const q = norm(a), w = norm(b); return q.length && q.filter((x) => w.some((y) => y.startsWith(x) || x.startsWith(y))).length / q.length >= 0.5; };
        let n = 0;
        await speichern((d) => {
          for (const e of v.eintraege) {
            for (const l of d.listen) for (const p of l.punkte) if (!p.erledigt && trifft(e.titel, p.text)) { p.erledigt = true; n++; }
            for (const r of d.routinen) if (meineRoutine(r) && routineHeute(r) && r.erledigt !== heute() && trifft(e.titel, r.text)) { r.erledigt = heute(); verlaufSetzen(r, heute(), true); n++; }
          }
        });
        await OD.loeschen(`${CFG.eingang}/${v.datei}`).catch(() => {});
        S.vorschlaege = S.vorschlaege.filter((x) => x !== v);
        if (n) status(`${n} abgehakt`);
        continue;
      }
      if (v.sammlung === "staende") {
        // Zählerstand per Sprache (C38): Zähler über den Namen finden, sonst neu anlegen
        const norm = (s) => String(s || "").toLowerCase().replace(/[^a-zäöüß0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 1);
        const namen = [];
        await speichern((d) => {
          d.zaehler = d.zaehler || [];
          for (const e of v.eintraege) {
            const q = norm(e.zaehler);
            const treffer = d.zaehler.filter((z) => { const w = norm(z.name); return q.length && q.every((x) => w.some((y) => y.startsWith(x) || x.startsWith(y))); });
            let z = treffer.length === 1 ? treffer[0] : null;
            if (!z) { z = { id: uid(), name: String(e.zaehler || "Zähler"), staende: [], angelegt: new Date().toISOString(), von: v.von || wer() }; d.zaehler.push(z); }
            (z.staende = z.staende || []).push({ datum: e.datum || heute(), wert: String(e.wert), von: v.von || wer() });
            namen.push(z.name);
          }
        });
        await OD.loeschen(`${CFG.eingang}/${v.datei}`).catch(() => {});
        S.vorschlaege = S.vorschlaege.filter((x) => x !== v);
        status(`Zählerstand gesichert: ${namen.join(", ")}`);
        continue;
      }
      if (v.sammlung === "punkte") {
        await speichern((d) => {
          const name = String(v.liste || "Einkauf").trim();
          let l = d.listen.find((x) => x.name.toLowerCase().startsWith(name.toLowerCase()) || name.toLowerCase().startsWith(x.name.toLowerCase()));
          if (!l) { l = { id: uid(), name, punkte: [], angelegt: new Date().toISOString(), von: v.von || wer() }; d.listen.push(l); }
          for (const e of v.eintraege) punktDazu(l, e.text, v.von || wer());
        });
        await OD.loeschen(`${CFG.eingang}/${v.datei}`).catch(() => {});
        S.vorschlaege = S.vorschlaege.filter((x) => x !== v);
        status(`${v.eintraege.length} auf „${v.liste}“ gesetzt`);
      } else await vorschlagErledigen(v.datei, true);
    } catch (e) { fehler(e); }
  }
  render();
}

/* ---------- Ansichten ---------- */
function render() {
  const b = aktuellerBereich();
  $$(".nav a").forEach((a) => a.setAttribute("aria-current", a.dataset.b === b ? "page" : "false"));
  $("#titel").textContent = BEREICHE.find(([x]) => x === b)[1];
  $(".nav").hidden = false; $(".plus").hidden = false;
  const main = $("#inhalt");
  main.innerHTML = vorschlagHtml(b) + ({ listen: viewListen, routinen: viewRoutinen, geld: viewGeld, haus: viewHaus, gesundheit: viewGesundheit, wiki: viewWiki, karten: viewKarten }[b])();
  kartenMerken();
  binde(main);
  const o = (S.daten.routinen || []).filter((r) => meineRoutine(r) && routineHeute(r) && r.erledigt !== heute()).length;
  $("#stand").textContent = [offlineText(), o ? `${o} Routinen offen` : ""].filter(Boolean).join(" · ");
  document.documentElement.style.setProperty("--nav-h", $(".nav").offsetHeight + "px");
}
const leerKarte = (t) => `<div class="karte"><p class="leer">${t}</p></div>`;

const KARTEN_LINK = () => `<a class="karten-link" href="#karten"><span>Kundenkarten</span><span class="neben">${(S.daten.karten || []).length || "anlegen"}</span>${ic("pfeil", "pfeil")}</a>`;
function viewListen() {
  let l = S.daten.listen, kopf = KARTEN_LINK();
  const nur = aktuellerBereich() === "listen" ? nurListe() : "";
  if (nur) {
    const t = l.filter((x) => x.name.trim().toLowerCase() === nur.trim().toLowerCase());
    kopf = `<a class="karten-link" href="#listen"><span>Alle Listen</span><span class="neben">${l.length}</span>${ic("pfeil", "pfeil")}</a>`;
    if (!t.length) return kopf + leerKarte(`Die Liste „${esc(nur)}“ gibt es noch nicht. Mit + anlegen.`);
    l = t;
  }
  if (!l.length) return KARTEN_LINK() + leerKarte("Noch keine Liste. Mit + anlegen, zum Beispiel „Einkauf“ oder „Packliste Urlaub“.");
  return kopf + l.map(listeHtml).join("");
}

// C23: Serie (Tage in Folge, an denen alles Fällige erledigt war) und Wochenquote (letzte 7 Tage) je Person
function routinenStatistik(person) {
  const l = (S.daten.routinen || []).filter((r) => r.person && meineRoutine(r, person));
  const erledigtAm = (r, t) => (Array.isArray(r.verlauf) && r.verlauf.includes(t)) || r.erledigt === t;
  const start = l.flatMap((r) => (Array.isArray(r.verlauf) ? r.verlauf : [])).sort()[0];
  if (!l.length || !start) return null;
  const h = heute();
  let faellig = 0, erledigt = 0;
  for (let i = 0; i < 7; i++) {
    const t = plusTage(h, -i); if (t < start) break;
    for (const r of l) if (routineHeute(r, t)) { faellig++; if (erledigtAm(r, t)) erledigt++; }
  }
  let serie = 0;
  for (let i = 0; i < 60; i++) {
    const t = plusTage(h, -i); if (t < start) break;
    const f = l.filter((r) => routineHeute(r, t)); if (!f.length) continue;   // Tage ohne Fälliges unterbrechen nicht
    if (f.every((r) => erledigtAm(r, t))) serie++;
    else if (i === 0) continue;   // heute zählt erst, wenn alles erledigt ist
    else break;
  }
  return { serie, quote: faellig ? Math.round((erledigt / faellig) * 100) : null, faellig, erledigt };
}
function statistikKarte() {
  const zeilen = ["Peter", "Jana"].map((p) => [p, routinenStatistik(p)]).filter(([, x]) => x);
  if (!zeilen.length) return `<p class="fuss">Statistik je Person startet mit dem ersten Haken.</p>`;
  return `<div class="karte"><div class="karte-kopf"><h2>Statistik</h2><span class="neben">letzte 7 Tage</span></div><ul class="liste">${zeilen.map(([p, x]) => `<li><div class="zeile statistik-zeile">
    <span class="chip chip-person" style="--pf:${PERSON_VAR[p]}">${esc(p)}</span>
    <span class="zeile-haupt"><span class="zeile-titel">${x.serie === 1 ? "1 Tag" : x.serie + " Tage"} in Folge</span>
    <span class="zeile-sub"><span>${x.quote == null ? "diese Woche nichts fällig" : `${x.erledigt} von ${x.faellig} erledigt · ${x.quote} %`}</span></span></span>
    ${x.quote == null ? "" : `<span class="quote-balken" aria-hidden="true"><i style="width:${x.quote}%"></i></span>`}</div></li>`).join("")}</ul></div>`;
}
function viewRoutinen() {
  const ich = wer(), alle = routineAnsicht() === "alle" || !ich, h = heute();
  const r = S.daten.routinen.filter((x) => alle || meineRoutine(x, ich));
  const umschalter = ich ? `<div class="segment" role="group" aria-label="Ansicht" style="margin-bottom:10px">${[["meine", `Meine (${esc(ich)})`], ["alle", "Alle"]].map(([w, t]) => `<button type="button" data-routinen-ansicht="${w}" aria-pressed="${(alle ? "alle" : "meine") === w}">${t}</button>`).join("")}</div>` : "";
  if (!r.length) return umschalter + leerKarte(alle ? "Noch keine Routinen. Mit + anlegen: Was, wann (täglich, montags, Monatsanfang) und Tageszeit." : `Noch keine eigenen Routinen für ${ich}. Mit + anlegen – jede Person pflegt ihre eigenen.`);
  const jetzt = r.filter((x) => routineHeute(x)), sonst = r.filter((x) => !routineHeute(x));
  const zeile = (x) => `<li class="a-zeile"><button type="button" class="haken${x.erledigt === h ? " an" : ""}" data-routine="${esc(x.id)}" aria-label="„${esc(x.text)}“ heute erledigt"></button>
    <button class="zeile" data-routine-bearb="${esc(x.id)}"><span class="zeile-haupt"><span class="zeile-titel${x.erledigt === h ? " erledigt" : ""}">${esc(x.text)}</span>
    <span class="zeile-sub"><span>${esc(WANN.find(([w]) => w === x.wann)?.[1] || "")}</span>${x.person ? `<span class="chip chip-person" style="--pf:${PERSON_VAR[x.person] || "var(--p-ohne)"}">${esc(x.person)}</span>` : ""}</span></span>${ic("pfeil", "pfeil")}</button></li>`;
  const erledigt = jetzt.filter((x) => x.erledigt === h).length;
  return umschalter + `${TAGESZEIT.map(([k, t]) => { const l = jetzt.filter((x) => (x.zeit || "tag") === k); return l.length ? `<div class="karte"><div class="karte-kopf"><h2>${t}</h2><span class="neben">${l.filter((x) => x.erledigt === h).length}/${l.length}</span></div><ul class="liste">${l.map(zeile).join("")}</ul></div>` : ""; }).join("")}
  ${jetzt.length ? `<p class="fuss">Heute ${erledigt} von ${jetzt.length} erledigt. Die Haken gelten nur für heute.</p>` : leerKarte("Heute steht keine Routine an.")}
  ${sonst.length ? `<details class="karte klapp"><summary class="karte-kopf"><h2>Nicht heute</h2><span class="neben">${sonst.length}</span></summary><ul class="liste">${sonst.map(zeile).join("")}</ul></details>` : ""}
  ${statistikKarte()}`;
}

function viewGeld() {
  const h = heute();
  const v = S.daten.vertraege.map((x) => ({ x, f: vertragFristen(x) })).sort((a, b) => (a.f.kuendigenBis || "9999").localeCompare(b.f.kuendigenBis || "9999"));
  const summe = S.daten.vertraege.reduce((s, x) => s + proMonat(x), 0);
  const vz = ({ x, f }) => {
    const bald = f.kuendigenBis && f.kuendigenBis <= plusTage(h, 30);
    return `<li><button class="zeile" data-vertrag="${esc(x.id)}"><span class="zeile-haupt"><span class="zeile-titel">${esc(x.name)}</span>
      <span class="zeile-sub">${x.betrag ? `<span>${euro(zahl(x.betrag))} / ${esc({ monat: "Monat", quartal: "Quartal", halbjahr: "Halbjahr", jahr: "Jahr" }[x.intervall] || "Monat")}</span>` : ""}
      ${f.kuendigenBis ? `<span class="${bald ? "neg" : ""}">kündigen bis ${datumDe(f.kuendigenBis)}</span>` : f.monatlich ? "<span>monatlich kündbar</span>" : x.beginn || /Mitgliedschaft|Abo/.test(x.art || "") ? "" : "<span>Laufzeit fehlt</span>"}
      ${x.art && x.art !== "Vertrag" ? `<span class="chip">${esc(x.art)}</span>` : ""}${x.kategorie ? `<span class="chip">${esc(x.kategorie)}</span>` : ""}${x.unterlagen ? `<a class="foto-link" href="${esc(x.unterlagen)}" target="_blank" rel="noopener">Unterlagen</a>` : ""}</span></span>${ic("pfeil", "pfeil")}</button></li>`;
  };
  const d = S.daten.darlehen;
  const saldo = {}; for (const x of d) { const k = `${x.richtung === "verliehen" ? "Verliehen an" : "Geliehen von"} ${x.person || "?"}`; saldo[k] = (saldo[k] || 0) + zahl(x.betrag); }
  // C102: Verträge führt das Büro (Excel). Die alte Liste erscheint nur noch, wenn darin Einträge stehen – nichts geht still verloren.
  return `${v.length ? `<div class="karte"><div class="karte-kopf"><h2>Alte Vertragsliste</h2><span class="neben">${euro(summe)} / Monat</span></div>
    <p class="hinweis-klein">Neue Verträge bitte im Büro eintragen.</p>
    <ul class="liste">${v.map(vz).join("")}</ul></div>` : ""}
  <div class="karte"><div class="karte-kopf"><h2>Darlehen und Leihgaben</h2><span class="neben">${d.length || ""}</span></div>
    ${Object.keys(saldo).length ? `<div class="feldgruppe" style="margin-bottom:10px">${Object.entries(saldo).map(([k, s]) => `<div class="feld"><span class="lbl">${esc(k)}</span><span class="wert num">${euro(s)}</span></div>`).join("")}</div>` : ""}
    ${d.length ? `<ul class="liste">${[...d].sort((a, b) => (b.datum || "").localeCompare(a.datum || "")).map((x) => `<li><button class="zeile" data-darlehen="${esc(x.id)}"><span class="zeile-haupt"><span class="zeile-titel">${esc(x.bemerkung || "–")}</span><span class="zeile-sub"><span>${datumDe(x.datum)}</span><span class="num">${euro(zahl(x.betrag))}</span><span>${esc(x.richtung === "verliehen" ? "an" : "von")} ${esc(x.person || "")}</span></span></span>${ic("pfeil", "pfeil")}</button></li>`).join("")}</ul>` : `<p class="leer">Noch nichts eingetragen.</p>`}</div>`;
}

function viewHaus() {
  const h = heute(), D = S.daten;
  const fr = [...D.fristen].filter((x) => !x.erledigt).sort((a, b) => (a.datum || "").localeCompare(b.datum || ""));
  const ma = [...D.maengel].sort((a, b) => (a.status === "erledigt") - (b.status === "erledigt") || (b.datum || "").localeCompare(a.datum || ""));
  const foto = (x) => (x.foto ? `<a class="foto-link" href="${esc(x.foto)}" data-foto target="_blank" rel="noopener">${ic("foto")}Foto</a>` : "");
  return `<div class="karte"><div class="karte-kopf"><h2>Fristen</h2><span class="neben">${fr.length || ""}</span></div>
    ${fr.length ? `<ul class="liste">${fr.map((x) => `<li class="a-zeile"><button type="button" class="haken" data-frist-ok="${esc(x.id)}" aria-label="„${esc(x.titel)}“ erledigt"></button><button class="zeile" data-frist="${esc(x.id)}"><span class="zeile-haupt"><span class="zeile-titel">${esc(x.titel)}</span><span class="zeile-sub"><span class="${x.datum < h ? "neg" : x.datum <= plusTage(h, 30) ? "bald" : ""}">${wochentag(x.datum)} ${datumDe(x.datum)}</span>${x.objekt ? `<span class="chip">${esc(x.objekt)}</span>` : ""}</span></span>${ic("pfeil", "pfeil")}</button></li>`).join("")}</ul>` : `<p class="leer">Keine offenen Fristen (z. B. Nebenkostenabrechnung, Mietanpassung, Wartung).</p>`}</div>
  <div class="karte"><div class="karte-kopf"><h2>Zähler</h2><span class="neben">${D.zaehler.length || ""}</span></div>
    ${D.zaehler.length ? `<ul class="liste">${D.zaehler.map((z) => { const l = [...(z.staende || [])].sort((a, b) => b.datum.localeCompare(a.datum)); const v = l[1] && l[0] ? zahl(l[0].wert) - zahl(l[1].wert) : null;
      return `<li><button class="zeile" data-zaehler="${esc(z.id)}"><span class="zeile-haupt"><span class="zeile-titel">${esc(z.name)}</span><span class="zeile-sub">${l[0] ? `<span class="num">${esc(l[0].wert)} ${esc(z.einheit || "")}</span><span>${datumDe(l[0].datum)}</span>${v != null ? `<span class="num">+${v.toLocaleString("de-DE")} seit ${datumDe(l[1].datum)}</span>` : ""}` : "<span>noch kein Stand</span>"}${z.objekt ? `<span class="chip">${esc(z.objekt)}</span>` : ""}</span></span>${ic("pfeil", "pfeil")}</button></li>`; }).join("")}</ul>` : `<p class="leer">Noch keine Zähler (Strom, Wasser, Gas, PV-Erzeugung).</p>`}</div>
  <div class="karte"><div class="karte-kopf"><h2>Mängel</h2><span class="neben">${ma.filter((x) => x.status !== "erledigt").length} offen</span></div>
    ${ma.length ? `<ul class="liste">${ma.map((x) => `<li><button class="zeile" data-mangel="${esc(x.id)}"><span class="zeile-haupt"><span class="zeile-titel${x.status === "erledigt" ? " erledigt" : ""}">${esc(x.titel)}</span><span class="zeile-sub"><span>${datumDe(x.datum)}</span>${x.gewerk ? `<span class="chip">${esc(x.gewerk)}</span>` : ""}${x.ort ? `<span>${esc(x.ort)}</span>` : ""}${foto(x)}</span></span>${ic("pfeil", "pfeil")}</button></li>`).join("")}</ul>` : `<p class="leer">Keine Mängel erfasst.</p>`}</div>
  <div class="karte"><div class="karte-kopf"><h2>Bautagebuch</h2><span class="neben">${D.tagebuch.length || ""}</span></div>
    ${D.tagebuch.length ? `<ul class="liste">${[...D.tagebuch].sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 30).map((x) => `<li><button class="zeile" data-tagebuch="${esc(x.id)}"><span class="zeile-haupt"><span class="zeile-titel">${esc(x.text.split("\n")[0].slice(0, 80))}</span><span class="zeile-sub"><span>${wochentag(x.datum)} ${datumDe(x.datum)}</span>${x.objekt ? `<span class="chip">${esc(x.objekt)}</span>` : ""}${foto(x)}</span></span>${ic("pfeil", "pfeil")}</button></li>`).join("")}</ul>` : `<p class="leer">Noch keine Einträge. Täglich kurz: wer war da, was ist passiert, Foto.</p>`}</div>
  ${angebotsKarte()}
  ${vorlagenKarte()}`;
}

function md(text) {
  const inl = (z) => esc(z).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  let html = "", liste = "";
  const zu = () => { if (liste) { html += `</${liste}>`; liste = ""; } };
  for (const z of String(text || "").split(/\r?\n/)) {
    let m;
    if ((m = /^(#{1,3})\s+(.*)$/.exec(z))) { zu(); html += `<h${m[1].length + 2}>${inl(m[2])}</h${m[1].length + 2}>`; }
    else if ((m = /^\s*[-*•]\s+(.*)$/.exec(z))) { if (liste !== "ul") { zu(); html += "<ul>"; liste = "ul"; } html += `<li>${inl(m[1])}</li>`; }
    else if (!z.trim()) zu();
    else { zu(); html += `<p>${inl(z)}</p>`; }
  }
  zu(); return html;
}
const G_ARTEN = [["Vorsorge", "Vorsorge / Check-up"], ["Impfung", "Impfung"], ["Befund", "Befund / Arztbrief"], ["Medikament", "Medikament / Ergänzung"], ["Arzt", "Arzt / Praxis"], ["Allergie", "Allergie / Unverträglichkeit"]];
function viewGesundheit() {
  const h = heute(), G = S.daten.gesundheit || [];
  const zeile = (x) => `<li><button class="zeile" data-gesundheit="${esc(x.id)}"><span class="zeile-haupt"><span class="zeile-titel">${esc(x.titel)}</span>
    <span class="zeile-sub">${x.person ? `<span class="chip chip-person" style="--pf:${PERSON_VAR[x.person] || "var(--p-ohne)"}">${esc(x.person)}</span>` : ""}${x.datum ? `<span>${datumDe(x.datum)}</span>` : ""}${x.naechste ? `<span class="${x.naechste < h ? "neg" : x.naechste <= plusTage(h, 60) ? "bald" : ""}">nächste ${datumDe(x.naechste)}</span>` : ""}${x.dosis ? `<span>${esc(x.dosis)}</span>` : ""}${x.datei ? `<a class="foto-link" href="${esc(x.datei)}" data-foto target="_blank" rel="noopener">${ic("foto")}Dokument</a>` : ""}</span></span>${ic("pfeil", "pfeil")}</button></li>`;
  const faellig = G.filter((x) => x.naechste && x.naechste <= plusTage(h, 60)).sort((a, b) => a.naechste.localeCompare(b.naechste));
  const gruppe = (art, titel) => { const l = G.filter((x) => x.art === art).sort((a, b) => (b.datum || "").localeCompare(a.datum || "")); return l.length ? `<div class="karte"><div class="karte-kopf"><h2>${titel}</h2><span class="neben">${l.length}</span></div><ul class="liste">${l.map(zeile).join("")}</ul></div>` : ""; };
  return `${faellig.length ? `<div class="karte"><div class="karte-kopf"><h2>Fällig in 60 Tagen</h2><span class="neben">${faellig.length}</span></div><ul class="liste">${faellig.map(zeile).join("")}</ul></div>` : ""}
    ${G.length ? G_ARTEN.map(([a, t]) => gruppe(a, t)).join("") : leerKarte("Noch nichts erfasst. Mit + anlegen: Vorsorge (mit nächstem Termin), Impfungen (mit Auffrischung), Medikamente, Befunde, Ärzte.")}
    <p class="fuss">Gesundheitsdaten liegen nur in eurem OneDrive. Fällige Vorsorge und Auffrischungen erscheinen auf „Heute“.</p>`;
}
let offeneSeite = null;
function viewWiki() {
  const w = [...S.daten.wiki].sort((a, b) => a.titel.localeCompare(b.titel, "de"));
  const seite = w.find((x) => x.id === offeneSeite);
  const einst = `<div class="gruppe"><h2>Dieses Gerät</h2><div class="seg-feld"><span class="lbl">Wer nutzt dieses Gerät?</span><div class="segment" id="m-ich">${ICH.map((p) => `<button type="button" data-w="${p}" aria-pressed="${wer() === p}">${p}</button>`).join("")}</div></div></div>
    <div class="gruppe"><h2>Konto</h2><div class="eintrag"><span class="e-text">${esc(LS.get("konto", null)?.name || "Angemeldet")}<span class="e-sub">Daten: ${esc(CFG.datei)}</span></span></div>
    <button class="eintrag gefahr" id="m-ab"><span class="e-text">Abmelden</span></button></div><p class="fuss">Familie ${VERSION}</p>`;
  if (seite) return `<div class="karte"><div class="karte-kopf"><button type="button" class="knopf knopf-klein" id="w-zurueck">Alle Seiten</button><button type="button" class="knopf knopf-klein" data-wiki="${esc(seite.id)}">Bearbeiten</button></div>
    <h2 style="margin:10px 0 6px">${esc(seite.titel)}</h2><div class="md">${md(seite.text)}</div><p class="hinweis">Geändert ${seite.geaendert ? new Date(seite.geaendert).toLocaleString("de-DE") : ""}${seite.von ? " von " + esc(seite.von) : ""}</p></div>`;
  return `<div class="karte"><div class="karte-kopf"><h2>Familien-Wiki</h2><span class="neben">${w.length || ""}</span></div>
    <p class="hinweis" style="margin:0 0 8px">Wichtige Nummern, Notfallinfos, Versicherungen, Hausinfos. <b>Keine Passwörter</b> – die gehören in den Passwortmanager.</p>
    ${w.length ? `<ul class="liste">${w.map((x) => `<li><button class="zeile" data-seite="${esc(x.id)}"><span class="zeile-haupt"><span class="zeile-titel">${esc(x.titel)}</span><span class="zeile-sub"><span>${esc((x.text || "").replace(/[#*\-]/g, "").trim().slice(0, 60))}</span></span></span>${ic("pfeil", "pfeil")}</button></li>`).join("")}</ul>` : `<p class="leer">Noch keine Seite. Mit + anlegen.</p>`}</div>${einst}`;
}

/* ---------- Formulare ---------- */
const blattHtml = (titel, inhalt, leiste, formId = "bform") =>
  `<form class="blatt-form" id="${formId}" novalidate><header class="blatt-titel"><h2 id="dlg-titel">${titel}</h2></header><div class="blatt-inhalt">${inhalt}</div><footer class="blatt-leiste">${leiste}</footer></form>`;
function blattOeffnen(html, { dlg = $("#dlg"), klein = false } = {}) {
  dlg.className = "blatt" + (klein ? " klein" : ""); dlg.innerHTML = html;
  $$("[data-zu]", dlg).forEach((b) => b.addEventListener("click", () => dlg.close()));
  if (!dlg.open) dlg.showModal();
  return dlg;
}
for (const id of ["dlg", "dlg2"]) { const d = document.getElementById(id); d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); }
function frage(titel, text, ja = "Löschen") {
  return new Promise((fertig) => {
    const dlg = $("#dlg2"); let antwort = false;
    blattOeffnen(blattHtml(titel, `<p style="margin:4px 4px 8px;color:var(--text-2)">${esc(text)}</p>`, `<button type="button" class="knopf" data-zu>Abbrechen</button><button type="submit" class="knopf primaer">${esc(ja)}</button>`, "frform"), { dlg, klein: true });
    $("#frform").addEventListener("submit", (e) => { e.preventDefault(); antwort = true; dlg.close(); });
    dlg.addEventListener("close", () => fertig(antwort), { once: true });
  });
}
// felder: [key, label, typ, optionen]; typ: text | date | number | select | textarea | foto
function feldHtml([k, label, typ = "text", opt], w) {
  const v = w[k] ?? "";
  if (typ === "textarea") return `<div class="feld block"><label for="f-${k}">${label}</label><textarea id="f-${k}" rows="${opt || 4}">${esc(v)}</textarea></div>`;
  if (typ === "select") return `<div class="feld"><label for="f-${k}">${label}</label><select id="f-${k}">${opt.map(([o, t]) => `<option value="${esc(o)}" ${String(v) === String(o) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></div>`;
  if (typ === "logo") return `<div class="feld block"><label for="f-${k}">${label}</label>${logoOk(v) ? `<div class="logo-vorschau"><img src="${esc(v)}" alt=""><label class="logo-weg"><input type="checkbox" id="f-${k}-weg"> entfernen</label></div>` : ""}<input type="file" id="f-${k}" accept="image/*"></div>`;
  if (typ === "foto") return `<div class="feld"><label for="f-${k}">${label}${v ? ` · <a href="${esc(v)}" data-foto target="_blank" rel="noopener">ansehen</a>` : ""}</label><input type="file" id="f-${k}" accept="image/*" capture="environment"></div>`;
  return `<div class="feld${typ === "text" ? " block" : ""}"><label for="f-${k}">${label}</label><input id="f-${k}" type="${typ === "number" ? "text" : typ}" ${typ === "number" ? 'inputmode="decimal"' : ""} value="${esc(v)}" autocomplete="off"></div>`;
}
// Logo: klein (max. 240 px) als Bild direkt in der Karte gespeichert – damit es auch ohne Netz da ist
const logoOk = (v) => typeof v === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(v);
async function logoVerkleinern(datei) {
  const bild = await createImageBitmap(datei);
  const f = Math.min(1, 240 / Math.max(bild.width, bild.height));
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bild.width * f)); c.height = Math.max(1, Math.round(bild.height * f));
  c.getContext("2d").drawImage(bild, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}
// Fotos in der App zeigen statt in OneDrive (C118); weitere Fotos derselben Karte zum Durchwischen
const fotoName = (url) => { try { return decodeURIComponent(new URL(url).pathname.split("/").pop()); } catch { return ""; } };
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[data-foto]"); if (!a || !window.RB_MEDIEN || e.ctrlKey || e.metaKey) return;
  if (!RB_MEDIEN.istBild({ name: fotoName(a.href) })) return;   // anderes Format: wie bisher in OneDrive
  e.preventDefault(); e.stopPropagation();
  const alle = [...(a.closest(".karte, .feldgruppe") || document).querySelectorAll("a[data-foto]")].filter((x) => RB_MEDIEN.istBild({ name: fotoName(x.href) }));
  RB_MEDIEN.zeigen(alle.map((x) => { const name = fotoName(x.href); return { name, webUrl: x.href, finden: async () => { const m = await graph(`${pfadUrl(`${CFG.fotos}/${name}`)}?$select=id`); if (!m?.id) throw new Error("Foto nicht gefunden – evtl. verschoben oder gelöscht."); return m.id; } }; }), alle.indexOf(a));
}, true);
async function fotoHochladen(datei) {
  // verkleinern auf max. 1600 px, JPEG – passt in einen Schritt (< 4 MB)
  const bild = await createImageBitmap(datei);
  const f = Math.min(1, 1600 / Math.max(bild.width, bild.height));
  const c = document.createElement("canvas"); c.width = Math.round(bild.width * f); c.height = Math.round(bild.height * f);
  c.getContext("2d").drawImage(bild, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
  await OD.ordnerSicher(CFG.fotos);
  const m = await OD.dateiSchreiben(`${CFG.fotos}/${heute()} ${uid()}.jpg`, blob, "image/jpeg");
  return m?.webUrl || "";
}
function formular({ titel, felder, werte = {}, sammlung, pflicht = "titel", nachSpeichern }) {
  const neu = !werte.id;
  const dlg = blattOeffnen(blattHtml(titel, `<div class="feldgruppe">${felder.map((f) => feldHtml(f, werte)).join("")}</div>`,
    `${neu ? `<button type="button" class="knopf" data-zu>Abbrechen</button>` : `<button type="button" class="knopf gefahr" id="f-loeschen">Löschen</button>`}<button type="submit" class="knopf primaer">Sichern</button>`, "fform"));
  $("#f-loeschen", dlg)?.addEventListener("click", async () => {
    if (!(await frage("Löschen?", "Der Eintrag wird gelöscht."))) return;
    try { await speichern((d) => { d[sammlung] = d[sammlung].filter((x) => x.id !== werte.id); }); dlg.close(); offeneSeite = null; status("Gelöscht"); render(); } catch (e) { fehler(e); }
  });
  $("#fform").addEventListener("submit", async (e) => {
    e.preventDefault();
    const w = {};
    for (const [k, , typ] of felder) {
      if (typ === "logo") { const f = $(`#f-${k}`, dlg).files[0]; w[k] = f ? await logoVerkleinern(f).catch((err) => { fehler(err); return werte[k] || ""; }) : $(`#f-${k}-weg`, dlg)?.checked ? "" : (werte[k] || ""); continue; }
      if (typ === "foto") { const f = $(`#f-${k}`, dlg).files[0]; if (f) { status("Foto wird hochgeladen …"); w[k] = await fotoHochladen(f).catch((err) => { fehler(err); return werte[k] || ""; }); } else w[k] = werte[k] || ""; }
      else w[k] = $(`#f-${k}`, dlg).value.trim();
    }
    if (pflicht && !w[pflicht]) { $(`#f-${pflicht}`, dlg)?.focus(); status("Bitte ausfüllen: " + felder.find(([k]) => k === pflicht)[1], true); return; }
    try {
      let id = werte.id;
      await speichern((d) => {
        if (neu) { id = uid(); d[sammlung].push({ id, ...werte, ...w, angelegt: new Date().toISOString(), von: wer() }); }
        else Object.assign(d[sammlung].find((x) => x.id === werte.id), w, sammlung === "wiki" ? { geaendert: new Date().toISOString(), von: wer() } : {});
      });
      dlg.close(); status("Gesichert"); if (nachSpeichern) nachSpeichern(id); render();
    } catch (err) { fehler(err); }
  });
}
const PERSONEN = [["", "–"], ["Peter", "Peter"], ["Jana", "Jana"], ["Peter & Jana", "Peter & Jana"], ["Kinder", "Kinder"], ["Familie", "Familie"]];
const F = {
  angebot: (x = {}) => angebotForm(x),
  liste: (x = {}) => formular({ titel: x.id ? "Liste" : "Neue Liste", sammlung: "listen", pflicht: "name", werte: { punkte: [], ...x }, felder: [["name", "Name der Liste"], ["art", "Art", "select", LISTENARTEN], ["sortierung", "Reihenfolge", "select", SORTIERUNGEN], ["erledigte", "Erledigte / alte Artikel", "select", ERLEDIGTE]] }),
  routine: (x = {}) => formular({ titel: x.id ? "Routine" : "Neue Routine", sammlung: "routinen", pflicht: "text", werte: { wann: "taeglich", zeit: "morgen", person: x.id ? "" : wer(), ...x },
    felder: [["text", "Was?"], ["wann", "Wann", "select", WANN], ["zeit", "Tageszeit", "select", TAGESZEIT], ["person", "Person", "select", PERSONEN]] }),
  vertrag: (x = {}) => formular({ titel: x.id ? "Vertrag" : "Neuer Vertrag", sammlung: "vertraege", pflicht: "name", werte: { intervall: "monat", verlaengerung: "12", ...x },
    felder: [["name", "Name (z. B. Haftpflicht, Sportverein, Netflix)"], ["art", "Art", "select", [["Vertrag", "Vertrag"], ["Versicherung", "Versicherung"], ["Mitgliedschaft", "Mitgliedschaft"], ["Abo", "Abo"]]], ["anbieter", "Anbieter / Verein"], ["kategorie", "Kategorie"], ["betrag", "Betrag in €", "number"],
      ["intervall", "Zahlweise", "select", [["monat", "monatlich"], ["quartal", "vierteljährlich"], ["halbjahr", "halbjährlich"], ["jahr", "jährlich"]]],
      ["beginn", "Vertragsbeginn", "date"], ["laufzeit", "Erstlaufzeit in Monaten", "number"], ["frist", "Kündigungsfrist in Monaten", "number"],
      ["verlaengerung", "Verlängerung danach", "select", [["12", "um 12 Monate"], ["24", "um 24 Monate"], ["1", "um 1 Monat"], ["0", "monatlich kündbar"]]],
      ["vertragsnummer", "Vertrags- / Mitgliedsnummer"], ["person", "Person", "select", PERSONEN], ["unterlagen", "Unterlagen (Link zum OneDrive-Ordner)"], ["notiz", "Notiz", "textarea", 3]] }),
  darlehen: (x = {}) => formular({ titel: x.id ? "Darlehen" : "Neuer Eintrag", sammlung: "darlehen", pflicht: "betrag", werte: { richtung: "geliehen", datum: heute(), ...x },
    felder: [["richtung", "Richtung", "select", [["geliehen", "wir haben geliehen (Schuld)"], ["verliehen", "wir haben verliehen (Forderung)"]]], ["person", "Von / an"], ["datum", "Datum", "date"], ["betrag", "Betrag in € (Tilgung negativ)", "number"], ["bemerkung", "Bemerkung"]] }),
  gesundheit: (x = {}) => formular({ titel: x.id ? "Gesundheit" : "Neu: Gesundheit", sammlung: "gesundheit", werte: { art: "Vorsorge", person: wer(), datum: heute(), ...x },
    felder: [["titel", "Was? (z. B. Hautkrebs-Screening, Tetanus, Vitamin D)"], ["art", "Art", "select", G_ARTEN], ["person", "Person", "select", PERSONEN], ["datum", "Datum (zuletzt)", "date"],
      ["naechste", "Nächster Termin / Auffrischung", "date"], ["dosis", "Dosis / Wert"], ["arzt", "Arzt / Praxis"], ["datei", "Dokument / Foto", "foto"], ["notiz", "Notiz", "textarea", 3]] }),
  frist: (x = {}) => formular({ titel: x.id ? "Frist" : "Neue Frist", sammlung: "fristen", werte: { datum: heute(), ...x }, felder: [["titel", "Was?"], ["datum", "Bis wann", "date"], ["objekt", "Objekt"], ["notiz", "Notiz", "textarea", 3]] }),
  zaehler: (x = {}) => formular({ titel: x.id ? "Zähler" : "Neuer Zähler", sammlung: "zaehler", pflicht: "name", werte: { staende: [], ...x }, felder: [["name", "Zähler (z. B. Strom Wohnung VS)"], ["nummer", "Zählernummer"], ["einheit", "Einheit", "select", [["kWh", "kWh"], ["m³", "m³"], ["l", "Liter"], ["", "–"]]], ["objekt", "Objekt"]] }),
  mangel: (x = {}) => formular({ titel: x.id ? "Mangel" : "Neuer Mangel", sammlung: "maengel", werte: { datum: heute(), status: "offen", ...x },
    felder: [["titel", "Was ist kaputt / fehlt?"], ["ort", "Wo (Raum)"], ["gewerk", "Gewerk / Firma"], ["datum", "Festgestellt am", "date"], ["status", "Status", "select", [["offen", "offen"], ["gemeldet", "gemeldet"], ["erledigt", "erledigt"]]], ["foto", "Foto", "foto"], ["notiz", "Notiz", "textarea", 3]] }),
  tagebuch: (x = {}) => formular({ titel: x.id ? "Bautagebuch" : "Neuer Eintrag", sammlung: "tagebuch", pflicht: "text", werte: { datum: heute(), ...x },
    felder: [["datum", "Datum", "date"], ["objekt", "Objekt"], ["text", "Was ist passiert? Wer war da?", "textarea", 5], ["foto", "Foto", "foto"]] }),
  karte: (x = {}) => formular({ titel: x.id ? "Kundenkarte" : "Neue Kundenkarte", sammlung: "karten", pflicht: "name", werte: { format: "code128", farbe: KARTEN_FARBEN[0][0], person: x.id ? "" : "Familie", ...x },
    felder: [["name", "Name (z. B. Rewe, Payback, dm)"], ["nummer", "Kartennummer (von der Karte oder aus der App)"], ["format", "Code-Art", "select", KARTEN_FORMATE], ["farbe", "Farbe", "select", KARTEN_FARBEN], ["person", "Wessen Karte", "select", PERSONEN], ["logo", "Logo (optional, Bild vom Handy – z. B. Ausschnitt vom App-Symbol)", "logo"], ["notiz", "Notiz (z. B. Coupons vorher in der App aktivieren)", "textarea", 2]],
    nachSpeichern: (id) => setTimeout(() => karteZeigen(id), 80) }),
  wiki: (x = {}) => formular({ titel: x.id ? "Seite bearbeiten" : "Neue Seite", sammlung: "wiki", werte: x, felder: [["titel", "Titel"], ["text", "Inhalt (# Überschrift, - Liste, **fett**)", "textarea", 12]], nachSpeichern: (id) => { offeneSeite = id; } }),
};
function zaehlerStand(z) {
  const dlg = blattOeffnen(blattHtml(z.name, `<div class="feldgruppe">${feldHtml(["datum", "Datum", "date"], { datum: heute() })}${feldHtml(["wert", `Stand${z.einheit ? " in " + z.einheit : ""}`, "number"], {})}${feldHtml(["foto", "Foto vom Zähler", "foto"], {})}</div>
    ${(z.staende || []).length ? `<div class="gruppen-titel">Bisherige Stände</div><div class="feldgruppe">${[...z.staende].sort((a, b) => b.datum.localeCompare(a.datum)).map((s) => `<div class="feld"><span class="lbl">${datumDe(s.datum)}</span><span class="wert num">${esc(s.wert)} ${esc(z.einheit || "")}${s.foto ? ` · <a href="${esc(s.foto)}" data-foto target="_blank" rel="noopener">Foto</a>` : ""}</span></div>`).join("")}</div>` : ""}`,
    `<button type="button" class="knopf" id="z-bearb">Zähler bearbeiten</button><button type="submit" class="knopf primaer">Stand sichern</button>`, "zform"));
  $("#z-bearb", dlg).addEventListener("click", () => F.zaehler(z));
  $("#zform").addEventListener("submit", async (e) => {
    e.preventDefault();
    const s = { datum: $("#f-datum", dlg).value, wert: $("#f-wert", dlg).value.trim() };
    if (!s.datum) { $("#f-datum", dlg).focus(); status("Bitte das Datum angeben.", true); return; }
    if (!s.wert) { $("#f-wert", dlg).focus(); status("Bitte den Zählerstand als Zahl angeben.", true); return; }
    const f = $("#f-foto", dlg).files[0];
    if (f) { status("Foto wird hochgeladen …"); s.foto = await fotoHochladen(f).catch(() => ""); }
    try { await speichern((d) => { const y = d.zaehler.find((x) => x.id === z.id); (y.staende = y.staende || []).push(s); }); dlg.close(); status("Stand gesichert"); render(); } catch (err) { fehler(err); }
  });
}
function neuWahl() {
  const b = aktuellerBereich();
  if (b === "listen") return F.liste();
  if (b === "routinen") return F.routine();
  if (b === "wiki") return F.wiki();
  if (b === "gesundheit") return F.gesundheit();
  if (b === "karten") return F.karte();
  if (b === "geld") return F.darlehen();
  const wahl = [["frist", "Frist"], ["zaehler", "Zähler"], ["mangel", "Mangel"], ["tagebuch", "Bautagebuch"], ["angebot", "Angebot"]];
  const dlg = blattOeffnen(blattHtml("Neu", `<div class="typ-wahl">${wahl.map(([k, t]) => `<button type="button" class="knopf" data-neu="${k}">${t}</button>`).join("")}</div>`, `<button type="button" class="knopf" data-zu>Abbrechen</button>`), { klein: true });
  $$("[data-neu]", dlg).forEach((x) => x.addEventListener("click", () => F[x.dataset.neu]()));
}

/* ---------- Ereignisse ---------- */
const finde = (s, id) => S.daten[s].find((x) => x.id === id);
function binde(main) {
  listenBinden(main);
  $$("[data-vs-ok]", main).forEach((b) => b.addEventListener("click", () => vorschlagErledigen(b.dataset.vsOk, true)));
  $$("[data-vs-weg]", main).forEach((b) => b.addEventListener("click", () => vorschlagErledigen(b.dataset.vsWeg, false)));
  $$("[data-liste]", main).forEach((b) => b.addEventListener("click", () => F.liste(finde("listen", b.dataset.liste))));
  $$("[data-neu-punkt]", main).forEach((f) => f.addEventListener("submit", async (e) => {
    e.preventDefault(); const t = f.t.value.trim(); if (!t) { f.t.focus(); status("Bitte erst eintippen, was auf die Liste soll.", true); return; }
    try { let neu; await speichern((d) => { neu = punktDazu(d.listen.find((x) => x.id === f.dataset.neuPunkt), t, wer()); }); render();
      if (listenArt(finde("listen", f.dataset.neuPunkt)) === "leihe") { punktBlatt(f.dataset.neuPunkt, neu.id); return; }   // gleich eintragen, wer es hat
      $(`[data-neu-punkt="${f.dataset.neuPunkt}"] input`)?.focus(); } catch (err) { fehler(err); }
  }));
  $$("[data-punkt]", main).forEach((b) => b.addEventListener("click", async () => {
    const [l, p] = b.dataset.punkt.split("|"); b.disabled = true;   // Doppeltipp nicht zweimal zählen
    try { await speichern((d) => { const x = d.listen.find((y) => y.id === l); punktUmschalten(x.punkte.find((y) => y.id === p), listenArt(x)); }); render(); } catch (e) { b.disabled = false; fehler(e); }
  }));
  $$("[data-aufraeumen]", main).forEach((b) => b.addEventListener("click", async () => {
    // bewusst gewählte Sammellöschung: Datenwächter freigeben
    try { await DATENWAECHTER.erlauben(() => speichern((d) => { const x = d.listen.find((y) => y.id === b.dataset.aufraeumen); x.punkte = x.punkte.filter((p) => !p.erledigt); })); render(); } catch (e) { fehler(e); }
  }));
  $$("[data-routine]", main).forEach((b) => b.addEventListener("click", async () => {
    try { await speichern((d) => { const x = d.routinen.find((y) => y.id === b.dataset.routine); const an = x.erledigt !== heute(); x.erledigt = an ? heute() : null; verlaufSetzen(x, heute(), an); }); render(); } catch (e) { fehler(e); }
  }));
  $$("[data-routinen-ansicht]", main).forEach((b) => b.addEventListener("click", () => { LS.set("routinenAlle", b.dataset.routinenAnsicht === "alle"); render(); }));
  $$("[data-routine-bearb]", main).forEach((b) => b.addEventListener("click", () => F.routine(finde("routinen", b.dataset.routineBearb))));
  $$("[data-vertrag]", main).forEach((b) => b.addEventListener("click", () => F.vertrag(finde("vertraege", b.dataset.vertrag))));
  $$("[data-darlehen]", main).forEach((b) => b.addEventListener("click", () => F.darlehen(finde("darlehen", b.dataset.darlehen))));
  $$("[data-frist]", main).forEach((b) => b.addEventListener("click", () => F.frist(finde("fristen", b.dataset.frist))));
  $$("[data-frist-ok]", main).forEach((b) => b.addEventListener("click", async () => {
    b.classList.add("an");
    try { await speichern((d) => { d.fristen.find((y) => y.id === b.dataset.fristOk).erledigt = heute(); }); status("Frist erledigt"); render(); } catch (e) { fehler(e); }
  }));
  $$("[data-zaehler]", main).forEach((b) => b.addEventListener("click", () => zaehlerStand(finde("zaehler", b.dataset.zaehler))));
  $$("[data-gesundheit]", main).forEach((b) => b.addEventListener("click", () => F.gesundheit(finde("gesundheit", b.dataset.gesundheit))));
  $$("[data-mangel]", main).forEach((b) => b.addEventListener("click", () => F.mangel(finde("maengel", b.dataset.mangel))));
  $$(".foto-link", main).forEach((a) => a.addEventListener("click", (e) => e.stopPropagation()));
  $$("[data-tagebuch]", main).forEach((b) => b.addEventListener("click", () => F.tagebuch(finde("tagebuch", b.dataset.tagebuch))));
  $$("[data-seite]", main).forEach((b) => b.addEventListener("click", () => { offeneSeite = b.dataset.seite; render(); }));
  $$("[data-karte]", main).forEach((b) => b.addEventListener("click", () => karteZeigen(b.dataset.karte)));
  $$("[data-ang-gewerk]", main).forEach((b) => b.addEventListener("click", () => angebotVergleichZeigen(b.dataset.angGewerk)));
  $$("[data-vorlage]", main).forEach((b) => b.addEventListener("click", () => vorlageOeffnen(b.dataset.vorlage)));
  $$("[data-wiki]", main).forEach((b) => b.addEventListener("click", () => F.wiki(finde("wiki", b.dataset.wiki))));
  $("#w-zurueck", main)?.addEventListener("click", () => { offeneSeite = null; render(); });
  $$("#m-ich button", main).forEach((b) => b.addEventListener("click", () => { LS.set("ich", b.dataset.w); render(); }));
  $("#m-ab", main)?.addEventListener("click", () => AUTH.abmelden());
}
$(".plus").addEventListener("click", neuWahl);
addEventListener("hashchange", () => { offeneSeite = null; if (S.daten) render(); });

/* ---------- Übergabe an die Startseite ---------- */
// Erinnerung als UTC-Zeitpunkt: Tag um 08:00 Ortszeit
const erinnerung = (iso) => { if (!iso) return undefined; const d = new Date(`${iso}T08:00:00`); return isNaN(d) ? undefined : d.toISOString().replace(/\.\d{3}Z$/, "Z"); };
function cockpitDaten() {
  const h = heute(), bis = plusTage(h, 60), e = [];
  for (const x of S.daten.gesundheit || []) if (x.naechste && x.naechste <= bis) e.push({ id: "g:" + x.id, art: "hinweis", titel: `${x.art || "Gesundheit"}: ${x.titel}`, datum: x.naechste, person: x.person || "", bereich: "Gesundheit", link: "https://rueb-verwaltung.github.io/familie/#gesundheit", erinnerung: erinnerung(plusTage(x.naechste, -14)) });
  for (const v of S.daten.vertraege) { const f = vertragFristen(v); if (f.kuendigenBis && f.kuendigenBis <= bis) e.push({ id: "v:" + v.id, art: "hinweis", titel: `Kündigungsfrist: ${v.name}`, datum: f.kuendigenBis, person: v.person || "", bereich: "Verträge", link: "https://rueb-verwaltung.github.io/familie/#geld", erinnerung: erinnerung(plusTage(f.kuendigenBis, -14)) }); }
  for (const x of S.daten.fristen) if (!x.erledigt && x.datum <= bis) e.push({ id: "f:" + x.id, art: "aufgabe", titel: x.titel, datum: x.datum, bereich: x.objekt || "Frist", link: "https://rueb-verwaltung.github.io/familie/#haus", ueberfaellig: x.datum < h, erinnerung: erinnerung(plusTage(x.datum, -7)) });
  for (const a of S.daten.angebote || []) if (a.gueltigBis && (a.status === "offen" || a.status === "nachfragen") && a.gueltigBis >= h && a.gueltigBis <= bis) e.push({ id: "a:" + a.id, art: "hinweis", titel: `Angebot ${a.gewerk ? a.gewerk + " " : ""}${a.firma}: Bindefrist endet`, datum: a.gueltigBis, bereich: a.objekt || "Angebote", link: "https://rueb-verwaltung.github.io/familie/#haus", erinnerung: erinnerung(plusTage(a.gueltigBis, -5)) });
  // C26: Darlehens-Saldo je Richtung und Person – Real Cash liest ihn nur (keine eigene Anlage dort)
  const saldo = {};
  for (const x of S.daten.darlehen || []) { const k = `${x.richtung === "verliehen" ? "verliehen" : "geliehen"}|${x.person || "?"}`; saldo[k] = (saldo[k] || 0) + zahl(x.betrag); }
  const darlehen = Object.entries(saldo).filter(([, b]) => Math.abs(b) >= 0.005).map(([k, betrag]) => { const [richtung, person] = k.split("|"); return { richtung, person, saldo: Math.round(betrag * 100) / 100 }; });
  return { format: "rueb-cockpit", version: 1, modul: "familie", name: "Familie", link: "https://rueb-verwaltung.github.io/familie/", stand: new Date().toISOString(), tage: 60, eintraege: e,
    ...(darlehen.length ? { kennzahlen: { darlehen } } : {}) };
}
function cockpitBald() {
  clearTimeout(cockpitBald.t);
  cockpitBald.t = setTimeout(async () => {
    try { await OD.ordnerSicher(CFG.cockpit.split("/").slice(0, -1).join("/")); await OD.dateiSchreiben(CFG.cockpit, JSON.stringify(cockpitDaten(), null, 1), "application/json"); LS.set("cockpitTag", heute()); }
    catch (e) { console.warn("Cockpit", e); }
  }, 3000);
}

/* ---------- Meldungen, Start ---------- */
function status(t, istFehler = false) {
  const el = $("#meldung");
  el.textContent = t; el.classList.toggle("fehler", istFehler); el.classList.add("an");
  clearTimeout(status.t);
  if (window.RB_MELDUNG) RB_MELDUNG.unten(el, t, istFehler); else status.t = setTimeout(() => el.classList.remove("an"), istFehler ? 6000 : 2800);
}
function fehler(e) { console.error(e); if (e instanceof NichtAngemeldet) zeigeLogin("Bitte erneut anmelden."); else status(e.message || String(e), true); }
function zeigeLogin(text) {
  $("#stand").textContent = ""; $(".nav").hidden = true; $(".plus").hidden = true;
  $("#inhalt").innerHTML = `<div class="login"><img src="icons/icon-192.png" alt="" width="72" height="72" style="border-radius:18px;margin:0 auto 18px;display:block">
    <h2>Anmelden</h2><p>${esc(text || "Mit dem Microsoft-Konto anmelden. Listen, Routinen, Verträge und Hausdaten liegen in eurem OneDrive.")}</p>
    <button class="knopf primaer" id="btn-login">Mit Microsoft anmelden</button></div>`;
  $("#btn-login").addEventListener("click", () => AUTH.anmelden());
}
(function design() {
  const t = LS.get("design", "dunkel"), r = document.documentElement;
  if (t === "dunkel") r.setAttribute("data-theme", "dark"); else if (t === "hell") r.setAttribute("data-theme", "light"); else if (window.RB_THEMA) RB_THEMA.anwenden(); else r.removeAttribute("data-theme");
})();
// Sprachbefehl (C60): „Neue Routine jeden Montag Altpapier“ → Formular vorausgefüllt, Sichern tippt der Mensch
function auftragAusfuehren() {
  let a = null;
  try { a = JSON.parse(sessionStorage.getItem("rb.auftrag") || "null"); } catch { a = null; }
  if (!a || a.modul !== "familie" || !S.daten || Date.now() - (a.zeit || 0) > 10 * 60e3) return;
  sessionStorage.removeItem("rb.auftrag");
  if (a.art === "routine") {
    F.routine({ text: a.text || "", wann: WANN.some(([w]) => w === a.wann) ? a.wann : "taeglich", zeit: TAGESZEIT.some(([z]) => z === a.tageszeit) ? a.tageszeit : "morgen", person: wer() });
    status("Routine vorbereitet – bitte prüfen und sichern");
  }
  // C95: Sprachbefehl → Formular vorausgefüllt, gespeichert wird erst mit „Sichern“ / „Hinzufügen“
  if (a.art === "frist") { F.frist({ titel: a.titel || "", datum: a.datum || heute(), notiz: "per Sprache" }); status("Frist vorbereitet – bitte prüfen und sichern"); }
  // C102: Verträge stehen im Büro; ein Auftrag aus einer älteren Fassung wird dorthin weitergereicht
  if (a.art === "vertrag") { sessionStorage.setItem("rb.auftrag", JSON.stringify({ ...a, modul: "buero" })); location.href = "/scan-eingang/#vertraege"; return; }
  if (a.art === "liste") listeVorschlag(a.liste || "Einkauf", (a.punkte || []).filter(Boolean));
}
function listeVorschlag(name, punkte) {
  const listen = S.daten.listen || [];
  const passend = listen.find((l) => String(l.name).toLowerCase() === name.toLowerCase())
    || listen.find((l) => String(l.name).toLowerCase().startsWith(name.toLowerCase().slice(0, 5)));
  const dlg = blattOeffnen(`<form class="blatt-form" id="lv-form" novalidate>
    <header class="blatt-titel"><h2>Auf die Liste setzen</h2></header>
    <div class="blatt-inhalt">
      <div class="feld"><label for="lv-liste">Liste</label><select id="lv-liste">${listen.map((l) => `<option value="${esc(l.id)}" ${passend && passend.id === l.id ? "selected" : ""}>${esc(l.name)}</option>`).join("")}<option value="" ${passend ? "" : "selected"}>Neue Liste „${esc(name)}“</option></select></div>
      <ul class="lv-punkte">${punkte.map((p, i) => `<li><label><input type="checkbox" checked data-lv="${i}"> <input type="text" value="${esc(p)}" data-lv-text="${i}" aria-label="Punkt ${i + 1}"></label></li>`).join("")}</ul>
    </div>
    <footer class="blatt-leiste"><button type="button" class="knopf" data-zu>Abbrechen</button><button type="submit" class="knopf primaer">Hinzufügen</button></footer></form>`);
  $("#lv-form", dlg).addEventListener("submit", async (e) => {
    e.preventDefault();
    const neu = punkte.map((_, i) => $(`[data-lv="${i}"]`, dlg).checked ? $(`[data-lv-text="${i}"]`, dlg).value.trim() : "").filter(Boolean);
    if (!neu.length) { status("Bitte mindestens einen Punkt anhaken und ausfüllen.", true); return; }
    const id = $("#lv-liste", dlg).value;
    try {
      await speichern((d) => {
        let l = id && d.listen.find((x) => x.id === id);
        if (!l) { l = { id: uid(), name: name.charAt(0).toUpperCase() + name.slice(1), punkte: [] }; d.listen.push(l); }
        for (const t of neu) punktDazu(l, t, wer());
      });
      dlg.close(); render(); status(`${neu.length} auf die Liste gesetzt`);
    } catch (err) { fehler(err); }
  });
  status("Bitte prüfen und „Hinzufügen“ tippen");
}
document.addEventListener("rb-auftrag", () => setTimeout(auftragAusfuehren, 50));
function kartenOhneNetz() {
  $("#titel").textContent = "Kundenkarten"; $(".nav").hidden = false;
  const main = $("#inhalt"); main.innerHTML = viewKarten(); binde(main);
}
async function start() {
  $("#stand").textContent = "Laden …";
  try {
    await AUTH.rueckkehr();
    if (aktuellerBereich() === "karten" && kartenCache().length) kartenOhneNetz();
    if (!LS.get("token", null)) { if (!(aktuellerBereich() === "karten" && kartenCache().length)) zeigeLogin(); return; }
    OFFLINE.beobachten();
    const sofort = aktuellerBereich() !== "karten" && ausSpeicher(), vorher = sofort && JSON.stringify(S.daten);
    if (sofort) { render(); $("#stand").textContent = "Aktualisiere …"; }
    try { await ladenStarten(); }
    catch (e) { if (aktuellerBereich() === "karten" && kartenCache().length && !(e instanceof NichtAngemeldet)) { kartenOhneNetz(); $("#stand").textContent = "Offline"; return; } throw e; }
    if (sofort && JSON.stringify(S.daten) !== vorher) render();
    await vorschlaegeLaden();
    render();
    await sofortAnwenden();
    auftragAusfuehren();
    if (LS.get("cockpitTag") !== heute()) cockpitBald();
  } catch (e) {
    if (e instanceof NichtAngemeldet) zeigeLogin();
    else if (S.daten) fehler(e);
    else zeigeLogin("Fehler: " + (e.message || e));   // nie ohne Anmeldeknopf stehen bleiben (C136)
  }
}
document.addEventListener("visibilitychange", async () => {
  if (document.hidden || !S.daten || $("#dlg").open || Date.now() - S.geladenUm < 30000) return;
  try { await laden(); await vorschlaegeLaden(); render(); await sofortAnwenden(); } catch (e) { if (!(e instanceof NichtAngemeldet)) console.warn(e); }
});
document.addEventListener("rb-sprachbefehl", async (e) => {
  if (e.detail.art !== "liste") return;
  try { await vorschlaegeLaden(); await sofortAnwenden(); } catch (err) { fehler(err); }
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
start();
