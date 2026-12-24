// Büro: Stichwortkatalog (Art, Ordner, To-Do, Frist, Betrag) ohne Claude – reine Logik, ohne Browser.
const fs = require("fs"), vm = require("vm"), path = require("path");
const ctx = { window: {}, console, URL, localStorage: { getItem: () => null, setItem() {} } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../../scan-eingang/beleg.js"), "utf8") + "\nglobalThis.BELEG = BELEG;", ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../../scan-eingang/regeln.js"), "utf8"), ctx);
const R = ctx.window.REGELN;
const ordner = ["Finanzen/Rechnungen", "Finanzen/Bank", "Steuer/2026", "Verträge/Versicherungen", "Verträge", "Gesundheit", "Haus/Angebote Handwerker", "Behörden"];
const leer = R.lernen({ protokoll: [] }, {});
const fehler = [];
const pruef = (name, text, erwart) => {
  const v = R.vorschlag({ id: name, name: "scan.pdf", createdDateTime: "2026-12-19" }, { text }, leer, ordner);
  for (const [k, w] of Object.entries(erwart)) {
    const ist = k === "todo" ? (v && v.todo ? v.todo.text : null) : k === "frist" ? v && v.todo && v.todo.frist : v && v[k];
    if (w instanceof RegExp ? !w.test(String(ist)) : ist !== w) fehler.push(`${name}: ${k} = ${JSON.stringify(ist)}, erwartet ${w}`);
  }
  return v;
};
pruef("rechnung", "Muster Elektro GmbH\nRechnung Nr. 4711 vom 10.12.2026\nRechnungsbetrag 1.234,56 €\nZahlbar bis 24.12.2026 ohne Abzug. IBAN DE00",
  { typ: "rechnung", art: "R", zielordner: "Finanzen/Rechnungen", todo: /Rechnung bezahlen \(1\.234,56 €\)/, frist: "2026-12-24", betrag: 1234.56, absender: /Muster Elektro GmbH/ });
pruef("bis-zum", "Muster GmbH Rechnung vom 03.12.2026 Rechnungsbetrag 1.234,56 € Bitte überweisen Sie den Betrag von 1.234,56 € bis zum 24.12.2026 auf unser Konto.", { frist: "2026-12-24", datum: "2026-12-03" });
pruef("bis-zum-zuerst", "Muster GmbH Rechnung Bitte überweisen Sie bis zum 24.12.2026. Leistung am 03.12.2026", { frist: "2026-12-24", datum: "2026-12-03" });
pruef("bis-monat", "Rechnung vom 03.12.2026 Bitte begleichen Sie die Rechnung bis spätestens 5. Januar 2027", { frist: "2027-01-05" });
pruef("zeitraum", "Rechnung vom 03.12.2026 Betrag für die Zeit vom 01.01.2026 bis zum 30.11.2026: 80,00 €", { frist: "2026-12-17" });
pruef("rechnung-tage", "Rechnung vom 01.12.2026 Gesamtbetrag 89,90 EUR zahlbar innerhalb von 14 Tagen", { frist: "2026-12-15" });
pruef("lastschrift", "Rechnung 05.12.2026 Betrag 45,00 € wird per SEPA-Lastschrift am 20.12.2026 eingezogen. Mandatsreferenz", { todo: /Abbuchung kontrollieren/ });
pruef("mahnung", "Zahlungserinnerung vom 15.12.2026 offener Betrag 120,00 €", { typ: "mahnung", todo: /sofort/, dringend: true });
pruef("bescheid", "Finanzamt Singen\nBescheid für 2025 über Einkommensteuer\nvom 10.12.2026\nRechtsbehelfsbelehrung", { typ: "steuerbescheid", zielordner: "Steuer/2026", frist: "2027-01-14", todo: /Einspruch/ });
pruef("angebot", "Kostenvoranschlag vom 18.12.2026 gültig bis 31.01.2027", { typ: "angebot", zielordner: "Haus/Angebote Handwerker", frist: "2027-01-31" });
pruef("preis", "Ihre Beitragsanpassung zum 01.01.2027 Versicherungsschein 123", { typ: "preiserhoehung", zielordner: "Verträge/Versicherungen" });
pruef("konto", "Kontoauszug 12/2026 vom 30.11.2026 IBAN", { typ: "kontoauszug", zielordner: "Finanzen/Bank", todo: null });
pruef("arzt", "Praxis Dr. Muster Befund vom 03.12.2026", { typ: "arzt", zielordner: "Gesundheit" });
const nix = R.vorschlag({ id: "x", name: "a.pdf" }, { text: "Hallo zusammen, schöne Grüße" }, leer, ordner);
if (nix) fehler.push("ohne Treffer sollte kein Vorschlag entstehen");
// gelernter Absender hat Vorrang beim Ordner, Katalog liefert To-Do
const gel = R.lernen({ protokoll: [{ id: "a", absender: "Stadtwerke Stockach", ordner: "Haus/Strom", nach: "2026-01-01 R Strom - Rüb, Peter.pdf", zeit: "2026-01-02" }] }, {});
const v = R.vorschlag({ id: "y", name: "s.pdf" }, { text: "Stadtwerke Stockach Rechnung vom 01.12.2026 Rechnungsbetrag 99,00 € zahlbar bis 20.12.2026" }, gel, ordner);
if (!v || v.zielordner !== "Haus/Strom" || !v.todo || v.todo.frist !== "2026-12-20" || v.sicherheit !== "hoch") fehler.push("gelernt+Katalog: " + JSON.stringify(v));
console.log(fehler.length ? "FEHLER\n" + fehler.join("\n") : "BÜRO-KATALOG BESTANDEN");
