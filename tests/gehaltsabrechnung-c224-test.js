// C224: Gehaltsabrechnungen am Aufbau erkennen, richtiger Ordner je Person und Jahr, Name „JJJJ-MM Arbeitgeber“. Reine Logik, alle Daten erfunden.
const fs = require("fs"), vm = require("vm"), path = require("path");
const SE = process.env.SCAN_EINGANG || path.join(__dirname, "../../scan-eingang");
const ctx = { window: {}, console, URL, localStorage: { getItem: () => null, setItem() {} } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(SE, "beleg.js"), "utf8") + "\nglobalThis.BELEG = BELEG;", ctx);
vm.runInContext(fs.readFileSync(path.join(SE, "regeln.js"), "utf8"), ctx);
const R = ctx.window.REGELN;
const ordner = ["Muster, Eva/Gesundheit", "Muster, Eva/Berufsleben/Gehaltsabrechnungen", "Muster, Eva/Berufsleben/Gehaltsabrechnungen/2022", "Muster, Adam/Gesundheit",
  "Muster, Adam/Berufsleben/Gehaltsabrechnungen/2025", "Muster, Adam/Berufsleben/Gehaltsabrechnungen/2026", "Finanzen/Rechnungen", "Muster, Adam/Finanzen/Rechnungen"];
const leer = R.lernen({ protokoll: [] }, {}), fehler = []; let n = 0;
function pruef(name, text, erwart, gelernt = leer, liste = ordner) {
  const v = R.vorschlag({ id: name, name: "scan.pdf", createdDateTime: "2026-12-28" }, { text }, gelernt, liste) || {};
  for (const [k, w] of Object.entries(erwart)) { n++; if (v[k] !== w) fehler.push(`${name}: ${k} = ${JSON.stringify(v[k])}, erwartet ${JSON.stringify(w)}`); }
}
// Wie aus einem Scan: fehlende Leerzeichen, Krankenkasse im Kopf, keine Überschrift „Gehaltsabrechnung“
const eva = (monat) => `21.12.2026 Blatt: 1 Abrechnungder Brutto/Netto-Bezüge   für   ${monat}\nPersonal-Nr. Krankenkasse SV-Nummer\n1234 Beispiel Werke GmbH & Co.KG*Musterstr. 1*12345 Musterstadt\nEva Muster\nLohnart Bezeichnung Betrag\nSteuer-Brutto Kirchensteuer SV-Brutto Gesamt-Brutto\n1.234,56 Auszahlungsbetrag IBAN DE00`;
const adam = `07.12.2026 16:32\n© 1996-2026 Lohnsoft GmbH. Nachdruck verboten.\nLohn- / Gehaltsabrechnung\nLA-Nr. Lohnart Betrag\nAbrechnungsmonat:\nNov   2026\nStKl Krankenkasse Gesamtbrutto\n[1] Muster - Handel AG + Co KG Musterstraße 12\nAdam Muster\n2.345,67 IBAN DE00`;
pruef("Brutto/Netto-Bezüge", eva("Dezember2026"), { typ: "lohn", art: "", zielordner: "Muster, Eva/Berufsleben/Gehaltsabrechnungen", dateiname: "2026-12 Beispiel Werke GmbH & Co.KG.pdf", todo: null, beleg: null });
pruef("anderer Monat", eva("Nov 2026 (1. NB)"), { dateiname: "2026-11 Beispiel Werke GmbH & Co.KG.pdf" });
pruef("März", eva("März 2026"), { dateiname: "2026-03 Beispiel Werke GmbH & Co.KG.pdf" });
pruef("zweite Person", adam, { typ: "lohn", zielordner: "Muster, Adam/Berufsleben/Gehaltsabrechnungen/2026", absender: "Muster - Handel AG + Co KG", dateiname: "2026-11 Muster - Handel AG + Co KG.pdf" });
// Gelernt: Krankenkasse auf der Abrechnung führt nicht nach Gesundheit; Vorjahresordner wird nicht übernommen
const gel = (absender, o) => R.lernen({ protokoll: [{ id: "a", absender, ordner: o, nach: "2026-11-02 Z Beitrag.pdf", zeit: "2026-11-02" }] }, {});
pruef("Kasse gelernt", eva("Dezember 2026") + "\nMusterkasse Süd", { zielordner: "Muster, Eva/Berufsleben/Gehaltsabrechnungen" }, gel("Musterkasse Süd", "Muster, Eva/Gesundheit"));
pruef("Vorjahr gelernt", adam, { zielordner: "Muster, Adam/Berufsleben/Gehaltsabrechnungen/2026", dateiname: "2026-11 Muster - Handel AG + Co KG.pdf" }, gel("Muster - Handel AG + Co KG", "Muster, Adam/Berufsleben/Gehaltsabrechnungen/2025"));
pruef("eigener Ordner gelernt", eva("Dezember 2026"), { zielordner: "Arbeit" }, gel("Beispiel Werke GmbH & Co.KG", "Arbeit"), ["Arbeit", "Muster, Eva/Gesundheit"]);
// Gegenproben: bleibt wie bisher
pruef("Krankenkasse", "Musterkasse Süd\nIhre Krankenkasse informiert\n03.12.2026 Eva Muster", { typ: "arzt", zielordner: "Muster, Eva/Gesundheit" });
pruef("Befund", "Praxis Dr. Muster Befund vom 03.12.2026 Krankenkasse", { typ: "arzt" });
pruef("Rechnung Lohnbüro", "Muster Steuerberatung GmbH\nRechnung Nr. 4711 vom 10.12.2026\nLeistung: Abrechnung der Löhne, Personalnummer 1 bis 5\nRechnungsbetrag 119,00 €\nZahlbar bis 24.12.2026 Adam Muster", { typ: "rechnung", betrag: 119, art: "R", zielordner: "Finanzen/Rechnungen" });
console.log(fehler.length ? "FEHLER\n" + fehler.join("\n") : `GEHALTSABRECHNUNG C224 BESTANDEN (${n} Prüfungen)`);
if (fehler.length) process.exitCode = 1;
