/* Familie – Briefvorlagen für die Vermietung (C27): Mieterhöhung, Anschreiben Nebenkostenabrechnung, Ablesetermin.
   Im Code stehen nur Vorlagen und Rechenregeln, keine Mieterdaten. Eingaben werden auf Wunsch in der Familien-Datei
   im OneDrive gemerkt („vorlagenWerte“). Ergebnis: Text zum Kopieren oder Drucken (Drucken → als PDF sichern).
   Rechtsgrundlagen stehen im Hinweis unter dem Brief. Das ist keine Rechtsberatung; bei Streit Haus & Grund oder Anwalt. */
"use strict";

const VL_ARTEN = { staffel: "Neue Staffel", erhoehung: "Mieterhöhung", nebenkosten: "Nebenkostenabrechnung", ablesung: "Ablesetermin" };
const vlZahl = (v) => { const n = Number(String(v ?? "").replace(/\s|€/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const vlEuro = (n) => n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const vlDatum = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "…");
const vlIso = (j, m, t) => { const d = new Date(Date.UTC(j, m, t)); return d.toISOString().slice(0, 10); };
const vlPlusMonate = (iso, n) => { const d = zuDatum(iso); return vlIso(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate()); };

/* ---------- Mieterhöhung bis zur ortsüblichen Vergleichsmiete (§§ 558, 558a, 558b BGB) ---------- */
function erhoehungRechnen(w) {
  const alt = vlZahl(w.mieteAlt), neu = vlZahl(w.mieteNeu), qm = vlZahl(w.flaeche), vor3 = vlZahl(w.miete3J) ?? alt, kap = vlZahl(w.kappung) ?? 20;
  const r = { alt, neu, qm, hinweise: [], fehler: [] };
  // Staffel- oder Indexmiete schließt die Erhöhung auf die Vergleichsmiete aus (§ 557a Abs. 2 S. 2, § 557b Abs. 2 S. 2 BGB)
  if (w.vertragsart === "staffel") r.fehler.push("Staffelmiete vereinbart: Eine Erhöhung nach § 558 BGB ist ausgeschlossen (§ 557a Abs. 2 S. 2 BGB). Die Miete steigt nur über die Staffeln – Vorlage „Neue Staffel“.");
  if (w.vertragsart === "index") r.fehler.push("Indexmiete vereinbart: Eine Erhöhung nach § 558 BGB ist ausgeschlossen (§ 557b Abs. 2 S. 2 BGB). Anpassung nur nach dem Verbraucherpreisindex.");
  if (alt == null || neu == null) { r.fehler.push("Bisherige und neue Nettokaltmiete angeben."); return r; }
  r.plus = neu - alt; r.prozent = alt ? (r.plus / alt) * 100 : 0;
  if (qm) { r.qmAlt = alt / qm; r.qmNeu = neu / qm; }
  // Kappungsgrenze: in drei Jahren höchstens 20 % (15 % in Gebieten nach Landesverordnung), § 558 Abs. 3
  r.kappungMax = vor3 * (1 + kap / 100);
  if (neu > r.kappungMax + 0.005) r.fehler.push(`Kappungsgrenze überschritten: höchstens ${vlEuro(r.kappungMax)} (${kap} % auf ${vlEuro(vor3)} vor drei Jahren, § 558 Abs. 3 BGB).`);
  // Zugang beim Mieter → Überlegungsfrist bis Ende des 2. Folgemonats, neue Miete ab Beginn des 3. (§ 558b Abs. 1, 2)
  const z = w.zugang || heute(), zd = zuDatum(z);
  r.fristEnde = vlIso(zd.getUTCFullYear(), zd.getUTCMonth() + 3, 0);
  r.wirksam = vlIso(zd.getUTCFullYear(), zd.getUTCMonth() + 3, 1);
  if (w.letzteErhoehung) {
    // Sperrfrist: Verlangen frühestens 1 Jahr nach der letzten Erhöhung, Miete seit 15 Monaten unverändert (§ 558 Abs. 1)
    if (z < vlPlusMonate(w.letzteErhoehung, 12)) r.fehler.push(`Zu früh: Das Verlangen darf frühestens am ${vlDatum(vlPlusMonate(w.letzteErhoehung, 12))} zugehen (ein Jahr nach der letzten Erhöhung, § 558 Abs. 1 S. 2 BGB).`);
    if (r.wirksam < vlPlusMonate(w.letzteErhoehung, 15)) r.fehler.push(`Die neue Miete gilt frühestens ab ${vlDatum(vlPlusMonate(w.letzteErhoehung, 15))} (15 Monate unverändert, § 558 Abs. 1 S. 1 BGB).`);
  } else r.hinweise.push("Datum der letzten Mieterhöhung fehlt – Sperrfristen nicht geprüft.");
  if (w.absender != null && !/\bund\b|&|,/.test(w.absender)) r.hinweise.push("Nur ein Absender: Das Erhöhungsverlangen muss von allen Vermietern kommen, wie sie im Mietvertrag stehen.");
  if (kap === 20) r.hinweise.push("Kappungsgrenze 20 % angenommen. Steht die Gemeinde in der Kappungsgrenzen-Verordnung Baden-Württemberg, gelten 15 %.");
  if (!String(w.begruendungText || "").trim()) r.fehler.push("Begründung fehlt (Mietspiegel-Feld, drei Vergleichswohnungen oder Gutachten, § 558a BGB).");
  return r;
}
const BEGRUENDUNG = { mietspiegel: "den Mietspiegel", vergleich: "die folgenden drei vergleichbaren Wohnungen", gutachten: "das beigefügte Gutachten eines öffentlich bestellten und vereidigten Sachverständigen" };

/* ---------- Neue Staffel (§ 557a BGB): tritt von selbst in Kraft, das Schreiben ist eine Erinnerung ---------- */
function staffelRechnen(w) {
  const neu = vlZahl(w.mieteNeu), vz = vlZahl(w.vorauszahlung), alt = vlZahl(w.mieteAlt), r = { neu, vz, alt, hinweise: [], fehler: [] };
  if (neu == null) r.fehler.push("Neue Nettokaltmiete laut Staffel angeben.");
  if (!w.staffelAb) r.fehler.push("Datum der Staffel angeben.");
  r.gesamt = neu != null ? neu + (vz || 0) : null;
  if (w.staffelAb && (w.datum || heute()) > plusTage(w.staffelAb, -14)) r.hinweise.push("Weniger als zwei Wochen bis zur Staffel – der Dauerauftrag lässt sich dann oft nicht mehr rechtzeitig ändern.");
  r.hinweise.push("Vor jeder Staffel prüfen: Liegt die neue Miete mehr als 20 % über der ortsüblichen Miete? (§ 5 WiStG)");
  return r;
}

/* ---------- Nebenkosten (§§ 556, 560 BGB) ---------- */
function nebenkostenRechnen(w) {
  const erg = vlZahl(w.ergebnis), r = { erg, hinweise: [], fehler: [] };
  if (erg == null) r.fehler.push("Ergebnis der Abrechnung angeben (Nachzahlung positiv, Guthaben negativ).");
  if (!w.zeitraumBis) r.fehler.push("Abrechnungszeitraum angeben.");
  else {
    // spätestens bis zum Ablauf des 12. Monats nach Ende des Zeitraums mitteilen, sonst keine Nachforderung (§ 556 Abs. 3 S. 2, 3)
    const b = zuDatum(w.zeitraumBis); r.spaetestens = vlIso(b.getUTCFullYear(), b.getUTCMonth() + 13, 0);
    if ((w.datum || heute()) > r.spaetestens) r.fehler.push(`Frist abgelaufen: Die Abrechnung hätte bis ${vlDatum(r.spaetestens)} zugehen müssen. Eine Nachforderung ist dann in der Regel ausgeschlossen (§ 556 Abs. 3 S. 3 BGB).`);
    else r.hinweise.push(`Zugang beim Mieter spätestens am ${vlDatum(r.spaetestens)} (§ 556 Abs. 3 S. 2 BGB).`);
  }
  r.ziel = plusTage(w.datum || heute(), Number(vlZahl(w.zahlungsziel) ?? 30));
  return r;
}

/* ---------- Brieftexte ---------- */
function briefKopf(w) {
  return [w.absender || "Jana und Peter Rüb", w.absenderAdresse || "", "", w.mieter || "[Mieter]", w.mieterAdresse || "[Anschrift]", "", `${w.ort ? w.ort + ", " : ""}${vlDatum(w.datum || heute())}`, ""].join("\n");
}
const GRUSS = (w) => `\nGruß\n${w.absender || "Jana und Peter Rüb"}`;
function briefText(art, w) {
  const anrede = w.anrede || "Sehr geehrte Damen und Herren,";
  if (art === "erhoehung") {
    const r = erhoehungRechnen(w), qm = r.qmNeu ? ` (${vlEuro(r.qmNeu)} je m² bei ${String(w.flaeche).replace(".", ",")} m²)` : "";
    return briefKopf(w) + [`Mieterhöhung für die Wohnung ${w.objekt || "[Wohnung]"} – Bitte um Zustimmung nach § 558 BGB`, "", anrede, "",
      `wir bitten Sie, einer Erhöhung der Nettokaltmiete zuzustimmen:`, "",
      `1. Bisherige Nettokaltmiete: ${r.alt != null ? vlEuro(r.alt) : "…"} monatlich`,
      `2. Neue Nettokaltmiete: ${r.neu != null ? vlEuro(r.neu) : "…"} monatlich${qm}`,
      `3. Die neue Miete gilt ab ${vlDatum(r.wirksam)}. Betriebskostenvorauszahlungen bleiben unverändert.`, "",
      `Die neue Miete übersteigt die ortsübliche Vergleichsmiete nicht. Zur Begründung verweisen wir auf ${BEGRUENDUNG[w.begruendung] || BEGRUENDUNG.mietspiegel}:`,
      String(w.begruendungText || "[Begründung]").trim(), "",
      `Die Kappungsgrenze von ${vlZahl(w.kappung) ?? 20} % in drei Jahren ist eingehalten.`, "",
      `Bitte stimmen Sie bis zum ${vlDatum(r.fristEnde)} in Textform zu, zum Beispiel per E-Mail oder mit Ihrer Unterschrift auf der beigefügten Kopie.`,
      `Bei Fragen melden Sie sich gern.`, GRUSS(w)].join("\n");
  }
  if (art === "staffel") {
    const r = staffelRechnen(w), ab = vlDatum(w.staffelAb);
    return briefKopf(w) + [`Neue Miete ab ${ab} laut Staffelmiete – Wohnung ${w.objekt || "[Wohnung]"}`, "", anrede, "",
      `wie im Mietvertrag${w.vertragsstelle ? ` (${w.vertragsstelle})` : ""} vereinbart, ändert sich Ihre Miete zum ${ab}:`, "",
      `1. Nettokaltmiete: ${r.neu != null ? vlEuro(r.neu) : "…"}${r.alt != null ? ` (bisher ${vlEuro(r.alt)})` : ""}`,
      `2. Betriebskostenvorauszahlung: ${r.vz != null ? vlEuro(r.vz) : "…"} (unverändert)`,
      `3. Gesamtmiete: ${r.gesamt != null ? vlEuro(r.gesamt) : "…"} monatlich`, "",
      `Bitte passen Sie Ihren Dauerauftrag zum ${ab} an.`,
      ...(w.jobcenter === "ja" ? ["Bitte legen Sie dieses Schreiben dem Jobcenter vor, damit die Zahlung rechtzeitig angepasst wird."] : []),
      "", "Bei Fragen melden Sie sich gern.", GRUSS(w)].join("\n");
  }
  if (art === "nebenkosten") {
    const r = nebenkostenRechnen(w), erg = r.erg ?? 0;
    const zeile = erg > 0.005 ? `Es ergibt sich eine Nachzahlung von ${vlEuro(erg)}. Bitte überweisen Sie den Betrag bis zum ${vlDatum(r.ziel)} auf das bekannte Konto.`
      : erg < -0.005 ? `Es ergibt sich ein Guthaben von ${vlEuro(-erg)} zu Ihren Gunsten. Wir überweisen den Betrag bis zum ${vlDatum(r.ziel)} auf Ihr Konto.` : "Ihre Vorauszahlungen decken die Kosten genau. Es ist nichts zu zahlen.";
    const vz = vlZahl(w.neueVorauszahlung);
    return briefKopf(w) + [`Betriebskostenabrechnung ${vlDatum(w.zeitraumVon)} bis ${vlDatum(w.zeitraumBis)} – Wohnung ${w.objekt || "[Wohnung]"}`, "", anrede, "",
      "anbei erhalten Sie die Betriebskostenabrechnung für den genannten Zeitraum.", "", zeile, "",
      ...(vz != null ? [`Auf Grundlage dieser Abrechnung passen wir die monatliche Vorauszahlung auf ${vlEuro(vz)} an, erstmals zum ${vlDatum(w.vorauszahlungAb)} (§ 560 Abs. 4 BGB).`, ""] : []),
      "Die Belege können Sie nach Absprache gern einsehen.", GRUSS(w), "", "Anlage: Betriebskostenabrechnung"].join("\n");
  }
  return briefKopf(w) + [`Ablesung der Zähler – Wohnung ${w.objekt || "[Wohnung]"}`, "", anrede, "",
    `am ${wochentag(w.termin || heute())}, ${vlDatum(w.termin)}, zwischen ${w.zeitVon || "…"} und ${w.zeitBis || "…"} Uhr werden die Zähler abgelesen${w.firma ? ` (${w.firma})` : ""}.`, "",
    `1. Abgelesen werden: ${w.zaehler || "Wasser, Heizung"}.`,
    "2. Bitte sorgen Sie dafür, dass die Zähler frei zugänglich sind.",
    `3. Passt der Termin nicht, melden Sie sich bitte bis ${vlDatum(plusTage(w.termin || heute(), -3))}${w.kontakt ? ` unter ${w.kontakt}` : ""}. Wir vereinbaren dann einen anderen Termin.`, "",
    "Vielen Dank.", GRUSS(w)].join("\n");
}
const RECHT = {
  staffel: "§ 557a BGB: Die Staffel gilt von selbst, ohne Zustimmung und ohne Erhöhungsschreiben – dieser Brief ist nur eine Erinnerung. Während der Staffelmiete keine Erhöhung nach § 558 BGB (§ 557a Abs. 2 S. 2). Grenze: § 5 WiStG (mehr als 20 % über ortsüblich).",
  erhoehung: "§ 558 BGB (Vergleichsmiete, 15 Monate / 1 Jahr Sperrfrist, Kappungsgrenze), § 558a BGB (Textform, Begründung), § 558b BGB (Zustimmungsfrist bis Ende 2. Monat, neue Miete ab 3. Monat nach Zugang). Alle Vermieter müssen das Schreiben abgeben, an alle Mieter richten.",
  nebenkosten: "§ 556 Abs. 3 BGB (Abrechnung jährlich, Zugang spätestens 12 Monate nach Ende des Zeitraums, Einwendungen des Mieters 12 Monate nach Zugang), § 560 Abs. 4 BGB (Anpassung der Vorauszahlung nach Abrechnung), Betriebskostenverordnung (umlagefähige Kosten).",
  ablesung: "Pflicht zur Duldung aus dem Mietvertrag (Rücksichtnahme, § 241 Abs. 2 BGB). Üblich und angemessen: Ankündigung mit 1–2 Wochen Vorlauf, Termin zu üblichen Zeiten.",
};
const VL_FELDER = {
  staffel: [["objekt", "Wohnung (Bezeichnung)"], ["staffelAb", "Neue Staffel ab", "date"], ["mieteAlt", "Bisherige Nettokaltmiete €", "number"], ["mieteNeu", "Neue Nettokaltmiete € laut Staffel", "number"],
    ["vorauszahlung", "Betriebskostenvorauszahlung €", "number"], ["vertragsstelle", "Stelle im Mietvertrag (z. B. § 3a)"], ["jobcenter", "Zahlt das Jobcenter?", "select", [["nein", "nein"], ["ja", "ja – Hinweis aufnehmen"]]]],
  erhoehung: [["objekt", "Wohnung (Bezeichnung)"], ["vertragsart", "Mietvertrag", "select", [["normal", "feste Miete"], ["staffel", "Staffelmiete"], ["index", "Indexmiete"]]], ["mieteAlt", "Bisherige Nettokaltmiete €", "number"], ["mieteNeu", "Neue Nettokaltmiete €", "number"], ["flaeche", "Wohnfläche m²", "number"],
    ["letzteErhoehung", "Letzte Mieterhöhung wirksam seit", "date"], ["miete3J", "Nettokaltmiete vor 3 Jahren €", "number"], ["kappung", "Kappungsgrenze", "select", [["20", "20 %"], ["15", "15 % (Verordnung)"]]],
    ["begruendung", "Begründung über", "select", [["mietspiegel", "Mietspiegel"], ["vergleich", "3 Vergleichswohnungen"], ["gutachten", "Gutachten"]]], ["begruendungText", "Begründung im Einzelnen", "textarea", 3], ["zugang", "Zugang beim Mieter (voraussichtlich)", "date"]],
  nebenkosten: [["objekt", "Wohnung (Bezeichnung)"], ["zeitraumVon", "Zeitraum von", "date"], ["zeitraumBis", "Zeitraum bis", "date"], ["ergebnis", "Ergebnis € (Nachzahlung +, Guthaben −)", "number"],
    ["zahlungsziel", "Zahlungsziel in Tagen", "number"], ["neueVorauszahlung", "Neue Vorauszahlung € (leer = unverändert)", "number"], ["vorauszahlungAb", "Neue Vorauszahlung ab", "date"]],
  ablesung: [["objekt", "Wohnung (Bezeichnung)"], ["termin", "Termin", "date"], ["zeitVon", "von (Uhrzeit)"], ["zeitBis", "bis (Uhrzeit)"], ["firma", "Ablesefirma (optional)"], ["zaehler", "Welche Zähler"], ["kontakt", "Rückmeldung an (Telefon/Mail)"]],
};
const VL_GEMEINSAM = [["mieter", "Mieter (Name, alle Mieter)"], ["mieterAdresse", "Anschrift Mieter", "textarea", 2], ["anrede", "Anrede"], ["absender", "Absender (alle Vermieter)"], ["absenderAdresse", "Anschrift Absender", "textarea", 2], ["ort", "Ort"], ["datum", "Datum", "date"]];

function vorlageOeffnen(art) {
  const gemerkt = ((S.daten && S.daten.vorlagenWerte) || {})[art] || {};
  const allg = ((S.daten && S.daten.vorlagenWerte) || {}).allgemein || {};
  const w = { absender: "Jana und Peter Rüb", kappung: "20", begruendung: "mietspiegel", zahlungsziel: "30", jobcenter: "nein", vertragsart: "normal", zeitVon: "08:00", zeitBis: "12:00", ...allg, ...gemerkt, datum: heute() };
  const felder = [...VL_FELDER[art], ...VL_GEMEINSAM];
  const dlg = blattOeffnen(blattHtml(VL_ARTEN[art], `<div class="feldgruppe">${felder.map((f) => feldHtml(f, w)).join("")}</div>
      <div id="vl-pruef" class="vl-pruef"></div>
      <div class="gruppen-titel">Brief</div><pre id="vl-text" class="vl-text"></pre>
      <p class="hinweis-klein">Rechtsgrundlage: ${esc(RECHT[art])} Keine Rechtsberatung – bei Streit Haus & Grund oder Anwalt.</p>`,
    `<button type="button" class="knopf" id="vl-merken">Merken</button><button type="button" class="knopf" id="vl-druck">Drucken</button><button type="button" class="knopf primaer" id="vl-kopie">Kopieren</button>`, "vlform"));
  const lesen = () => { const x = {}; for (const [k] of felder) x[k] = ($(`#f-${k}`, dlg)?.value || "").trim(); return x; };
  const zeigen = () => {
    const x = lesen(), r = art === "erhoehung" ? erhoehungRechnen(x) : art === "staffel" ? staffelRechnen(x) : art === "nebenkosten" ? nebenkostenRechnen(x) : { fehler: [], hinweise: [] };
    $("#vl-text", dlg).textContent = briefText(art, x);
    $("#vl-pruef", dlg).innerHTML = [...r.fehler.map((t) => `<p class="neg">${esc(t)}</p>`), ...r.hinweise.map((t) => `<p>${esc(t)}</p>`),
      art === "erhoehung" && r.plus != null ? `<p>+${vlEuro(r.plus)} monatlich (${r.prozent.toLocaleString("de-DE", { maximumFractionDigits: 1 })} %)${r.qmNeu ? ` · ${vlEuro(r.qmAlt)} → ${vlEuro(r.qmNeu)} je m²` : ""} · Zustimmung bis ${vlDatum(r.fristEnde)} · neue Miete ab ${vlDatum(r.wirksam)}</p>` : ""].join("");
    return r;
  };
  dlg.addEventListener("input", zeigen); dlg.addEventListener("change", zeigen); zeigen();
  $("#vl-kopie", dlg).addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("#vl-text", dlg).textContent); status("Brief kopiert"); } catch (e) { status("Kopieren nicht möglich – Text markieren und kopieren", true); }
  });
  $("#vl-druck", dlg).addEventListener("click", () => {
    const f = window.open("", "_blank"); if (!f) { status("Bitte Pop-ups erlauben", true); return; }
    f.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(VL_ARTEN[art])}</title><style>body{font:11pt/1.5 Arial,sans-serif;margin:25mm 20mm;white-space:pre-wrap}</style></head><body>${esc($("#vl-text", dlg).textContent)}</body></html>`);
    f.document.close(); f.focus(); f.print();
  });
  $("#vl-merken", dlg).addEventListener("click", async () => {
    const x = lesen(), allgemein = {}, eigen = {};
    for (const [k] of felder) { if (k === "datum") continue; (VL_GEMEINSAM.some(([g]) => g === k) && k !== "datum" ? allgemein : eigen)[k] = x[k]; }
    try { await speichern((d) => { d.vorlagenWerte = { ...(d.vorlagenWerte || {}), allgemein, [art]: eigen }; }); status("Angaben gemerkt (OneDrive)"); } catch (e) { fehler(e); }
  });
  return dlg;
}
const vorlagenKarte = () => `<div class="karte"><div class="karte-kopf"><h2>Briefe an Mieter</h2></div>
  <div class="typ-wahl">${Object.entries(VL_ARTEN).map(([k, t]) => `<button type="button" class="knopf" data-vorlage="${k}">${t}</button>`).join("")}</div>
  <p class="hinweis-klein">Mit Prüfung von Fristen und Grenzen. Angaben bleiben in der Familien-Datei, nicht in der App.</p></div>`;
