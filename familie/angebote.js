/* Familie – Angebotsvergleich Handwerker (C28). Angebote je Gewerk erfassen, auf einen Wertungspreis bringen
   (brutto nach Nachlass und Skonto plus Eventual-/Stundenlohnposten), Positionen nachrechnen und quer vergleichen,
   Risiken markieren (Gewährleistung, Vorauszahlung, abgelaufen, Lücken) und eine Empfehlung geben.
   Daten liegen in der Familien-Datei im OneDrive (Sammlung „angebote“), nichts davon im Code. */
"use strict";

const ANG_STATUS = [["offen", "offen"], ["nachfragen", "Rückfrage läuft"], ["beauftragt", "beauftragt"], ["abgelehnt", "abgelehnt"]];
const ANG_VERTRAG = [["BGB", "BGB-Werkvertrag"], ["VOB", "VOB/B vereinbart"]];
const vlZahl = (v) => { const n = Number(String(v ?? "").replace(/\s|€/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const angZahl = (v) => { const n = vlZahl(v); return n == null ? 0 : n; };
const angEuro = (n) => Math.round(n).toLocaleString("de-DE") + " €";
const angSchluessel = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9äöüß]+/g, " ").trim();

// Positionen: eine je Zeile „Bezeichnung; Menge; Einheit; Einzelpreis netto“ (auch Tabulator aus Excel)
function angPositionen(text) {
  const p = [];
  for (const z of String(text || "").split(/\r?\n/)) {
    const t = z.split(/\t|;/).map((s) => s.trim());
    if (!t[0] || t.length < 2) continue;
    const menge = t.length >= 4 ? vlZahl(t[1]) : 1, ep = vlZahl(t[t.length - 1]);
    if (ep == null) continue;
    p.push({ text: t[0], menge: menge ?? 1, einheit: t.length >= 4 ? t[2] : "psch", ep, gp: (menge ?? 1) * ep, schluessel: angSchluessel(t[0]) });
  }
  return p;
}

function angebotRechnen(a, h = heute()) {
  const netto = angZahl(a.netto), mwst = a.mwst === "" || a.mwst == null ? 19 : angZahl(a.mwst);
  const brutto = netto * (1 + mwst / 100), nachNachlass = brutto * (1 - angZahl(a.nachlass) / 100);
  const eventual = angZahl(a.eventual) * (1 + mwst / 100);
  const wertung = nachNachlass * (1 - angZahl(a.skonto) / 100) + eventual;
  const pos = angPositionen(a.positionen), posSumme = pos.reduce((s, x) => s + x.gp, 0);
  const rot = [], gelb = [];
  if (pos.length && netto && Math.abs(posSumme - netto) > 1) rot.push(`Positionen ergeben ${angEuro(posSumme)} netto, das Angebot nennt ${angEuro(netto)} – nachrechnen lassen.`);
  const gw = a.gewaehrleistung === "" || a.gewaehrleistung == null ? null : angZahl(a.gewaehrleistung);
  if (gw == null) gelb.push("Gewährleistung nicht angegeben – gesetzlich 5 Jahre bei Bauwerken (§ 634a Abs. 1 Nr. 2 BGB).");
  else if (gw < 5) (a.vertrag === "VOB" && gw >= 4 ? gelb : rot).push(`Gewährleistung nur ${String(gw).replace(".", ",")} Jahre – BGB: 5 Jahre (§ 634a BGB)${a.vertrag === "VOB" ? ", VOB/B: 4 Jahre (§ 13 Abs. 4 VOB/B)" : ""}. Auf 5 Jahre verhandeln.`);
  if (angZahl(a.anzahlung) > 0) rot.push(`Vorauszahlung ${String(a.anzahlung).replace(".", ",")} % vor Leistung – Geld weg, wenn die Firma ausfällt. Besser Abschläge nur nach Baufortschritt (§ 632a BGB) oder Bürgschaft verlangen.`);
  if (a.gueltigBis && a.gueltigBis < h) gelb.push(`Bindefrist abgelaufen (${datumDe(a.gueltigBis)}) – Preis schriftlich bestätigen lassen.`);
  if (angZahl(a.eventual) > 0) gelb.push(`${angEuro(angZahl(a.eventual))} netto in Eventual- oder Stundenlohnposten – im Wertungspreis enthalten.`);
  if (!netto) rot.push("Kein Nettobetrag erfasst.");
  return { netto, brutto, nachNachlass, eventual, wertung, pos, posSumme, rot, gelb };
}

function angGewerke(liste = S.daten.angebote || []) {
  const g = {};
  for (const a of liste) (g[a.gewerk || "Ohne Gewerk"] ||= []).push(a);
  return Object.entries(g).sort((a, b) => a[0].localeCompare(b[0], "de"));
}

function angVergleich(liste) {
  const aktiv = liste.filter((a) => a.status !== "abgelehnt");
  const r = aktiv.map((a) => ({ a, ...angebotRechnen(a) })).sort((x, y) => x.wertung - y.wertung);
  const min = r.length ? r[0].wertung : 0;
  r.forEach((x) => { x.diff = x.wertung - min; x.prozent = min ? (x.diff / min) * 100 : 0; });
  // Positionen quer: welche Leistung fehlt bei wem (Lücke = späterer Nachtrag)?
  const alle = new Map();
  for (const x of r) for (const p of x.pos) if (!alle.has(p.schluessel)) alle.set(p.schluessel, p.text);
  const matrix = [...alle].map(([k, text]) => ({ text, je: r.map((x) => x.pos.find((p) => p.schluessel === k) || null) }));
  for (const x of r) { const fehlt = matrix.filter((m) => !m.je[r.indexOf(x)]).map((m) => m.text); if (fehlt.length && x.pos.length) x.gelb.push(`Fehlt im Angebot: ${fehlt.slice(0, 4).join(", ")}${fehlt.length > 4 ? " …" : ""} – sonst Nachtrag.`); }
  const beauftragt = liste.find((a) => a.status === "beauftragt");
  let empfehlung = "";
  if (beauftragt) empfehlung = `Beauftragt: ${beauftragt.firma}.`;
  else if (!r.length) empfehlung = "Noch kein Angebot.";
  else {
    const sauber = r.find((x) => !x.rot.length);
    const best = r[0];
    if (sauber) sauber.empfohlen = true;
    if (sauber === best) empfehlung = `Empfehlung: ${best.a.firma} – günstigster Wertungspreis ohne rote Punkte.`;
    else if (sauber) empfehlung = `Empfehlung: ${sauber.a.firma} (+${angEuro(sauber.diff)}). ${best.a.firma} ist günstiger, hat aber rote Punkte – die erst klären, dann neu vergleichen.`;
    else empfehlung = `Alle Angebote haben rote Punkte. Am günstigsten: ${best.a.firma}. Erst nachverhandeln.`;
    if (r.length < 3) empfehlung += ` Üblich sind drei Angebote je Gewerk – ${3 - r.length} ${r.length === 2 ? "fehlt" : "fehlen"}.`;
  }
  return { r, matrix, empfehlung };
}

const angebotFelder = [["gewerk", "Gewerk (z. B. Elektro, Dach, Heizung)"], ["firma", "Firma"], ["objekt", "Objekt"], ["datum", "Angebot vom", "date"], ["gueltigBis", "Gültig bis (Bindefrist)", "date"],
  ["netto", "Angebotssumme netto €", "number"], ["mwst", "MwSt. %", "number"], ["nachlass", "Nachlass %", "number"], ["skonto", "Skonto %", "number"], ["skontoTage", "Skonto bei Zahlung in Tagen", "number"],
  ["eventual", "Eventual-/Stundenlohnposten netto € (geschätzt)", "number"], ["vertrag", "Vertragsgrundlage", "select", ANG_VERTRAG], ["gewaehrleistung", "Gewährleistung in Jahren", "number"],
  ["anzahlung", "Vorauszahlung vor Leistung %", "number"], ["zahlungsplan", "Zahlungsplan / Abschläge", "textarea", 2], ["ausfuehrung", "Ausführung (Zeitraum)"],
  ["positionen", "Positionen: je Zeile Bezeichnung; Menge; Einheit; Einzelpreis netto", "textarea", 6], ["datei", "Angebot (Link zur PDF im OneDrive)"],
  ["status", "Status", "select", ANG_STATUS], ["notiz", "Notiz", "textarea", 3]];

function angebotForm(x = {}) {
  return formular({ titel: x.id ? "Angebot" : "Neues Angebot", sammlung: "angebote", pflicht: "firma", werte: { datum: heute(), mwst: "19", vertrag: "BGB", gewaehrleistung: "5", status: "offen", ...x }, felder: angebotFelder });
}

function angebotsKarte() {
  const g = angGewerke();
  if (!g.length) return ""; // nur zeigen, wenn es Angebote gibt (Bau Stockach abgeschlossen); anlegen über + → Angebot
  return `<div class="karte"><div class="karte-kopf"><h2>Angebote</h2><span class="neben">${(S.daten.angebote || []).length || ""}</span></div>
    ${g.length ? `<ul class="liste">${g.map(([gewerk, l]) => { const v = angVergleich(l), b = l.find((a) => a.status === "beauftragt"), rot = v.r.some((x) => x.rot.length);
      return `<li><button class="zeile" data-ang-gewerk="${esc(gewerk)}"><span class="zeile-haupt"><span class="zeile-titel">${esc(gewerk)}</span><span class="zeile-sub"><span>${l.length} Angebot${l.length === 1 ? "" : "e"}</span>${v.r.length ? `<span class="num">ab ${angEuro(v.r[0].wertung)}</span>` : ""}${b ? `<span class="chip">beauftragt: ${esc(b.firma)}</span>` : rot ? `<span class="neg">klären</span>` : ""}</span></span>${ic("pfeil", "pfeil")}</button></li>`; }).join("")}</ul>`
      : `<p class="leer">Noch keine Angebote. Mit + → „Angebot“ erfassen; je Gewerk vergleicht die App Preis, Gewährleistung, Zahlung und Lücken.</p>`}</div>`;
}

function angebotVergleichZeigen(gewerk) {
  const liste = (S.daten.angebote || []).filter((a) => (a.gewerk || "Ohne Gewerk") === gewerk);
  const v = angVergleich(liste), abg = liste.filter((a) => a.status === "abgelehnt");
  const zeile = (x, i) => `<div class="ang-zeile${x.empfohlen || x.a.status === "beauftragt" ? " ang-best" : ""}"><button type="button" class="ang-kopf" data-ang="${esc(x.a.id)}">
      <span class="ang-firma">${esc(x.a.firma)}${x.a.status !== "offen" ? ` <span class="chip">${esc(ANG_STATUS.find(([k]) => k === x.a.status)?.[1] || "")}</span>` : ""}</span>
      <span class="ang-preis num">${angEuro(x.wertung)}</span></button>
    <div class="ang-sub">${i ? `<span class="num">+${angEuro(x.diff)} (${x.prozent.toLocaleString("de-DE", { maximumFractionDigits: 1 })} %)</span>` : "<span>günstigster Wertungspreis</span>"}
      <span>Gewährleistung ${esc(x.a.gewaehrleistung || "?")} J.</span>${angZahl(x.a.skonto) ? `<span>${esc(x.a.skonto)} % Skonto${x.a.skontoTage ? ` in ${esc(x.a.skontoTage)} T.` : ""}</span>` : ""}${x.a.ausfuehrung ? `<span>${esc(x.a.ausfuehrung)}</span>` : ""}
      ${x.a.datei ? `<a class="foto-link" href="${esc(x.a.datei)}" target="_blank" rel="noopener">${ic("foto")}PDF</a>` : ""}</div>
    ${[...x.rot.map((t) => `<p class="neg">${esc(t)}</p>`), ...x.gelb.map((t) => `<p class="bald">${esc(t)}</p>`)].join("")}</div>`;
  const matrix = v.matrix.length && v.r.length > 1 ? `<div class="gruppen-titel">Positionen (Einzelpreis netto)</div><div class="ang-tab-wrap"><table class="ang-tab"><thead><tr><th>Leistung</th>${v.r.map((x) => `<th>${esc(x.a.firma)}</th>`).join("")}</tr></thead><tbody>
      ${v.matrix.map((m) => { const preise = m.je.filter(Boolean).map((p) => p.ep), lo = Math.min(...preise);
        return `<tr><td>${esc(m.text)}</td>${m.je.map((p) => p ? `<td class="num${p.ep === lo && preise.length > 1 ? " ang-lo" : ""}">${p.ep.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>` : `<td class="neg">fehlt</td>`).join("")}</tr>`; }).join("")}</tbody></table></div>` : "";
  const dlg = blattOeffnen(blattHtml(`Angebote ${esc(gewerk)}`, `<p class="ang-empf">${esc(v.empfehlung)}</p>${v.r.map(zeile).join("")}${matrix}
      ${abg.length ? `<p class="hinweis-klein">Abgelehnt: ${abg.map((a) => `<button type="button" class="link" data-ang="${esc(a.id)}">${esc(a.firma)}</button>`).join(", ")}</p>` : ""}
      <p class="hinweis-klein">Wertungspreis = brutto nach Nachlass und Skonto plus Eventual- und Stundenlohnposten. Vor Auftrag: Festpreis, Ausführungstermin, Abschläge nur nach Baufortschritt und 5 Jahre Gewährleistung schriftlich festhalten. Bei großen Summen Vertrag prüfen lassen (Architekt, Bauherrenberatung oder Anwalt).</p>`,
    `<button type="button" class="knopf" data-zu>Schließen</button><button type="button" class="knopf primaer" id="ang-neu">Angebot dazu</button>`, "angform"));
  $$("[data-ang]", dlg).forEach((b) => b.addEventListener("click", () => angebotForm(S.daten.angebote.find((a) => a.id === b.dataset.ang))));
  $("#ang-neu", dlg).addEventListener("click", () => angebotForm({ gewerk: gewerk === "Ohne Gewerk" ? "" : gewerk, objekt: liste[0]?.objekt || "" }));
  return dlg;
}
