// Belegauslese (beleg.js) und Lieferantenwissen (belegwissen.js): Regeln für Nummer, Lieferant, Betrag und Texterkennung.
// Alle Belege sind erfunden. Start: Testserver auf 8780, dann: node tests/beleg-regeln-test.js
const { chromium } = require('playwright');
/* PRUEFUNG-ANFANG (läuft in der Seite) */
function pruefung(BELEG, BELEGWISSEN, S) {
  const erg = [], pruef = (n, bed, info) => erg.push([n, !!bed, info]);
  const z = (...r) => r.map((q) => (Array.isArray(q) ? q : [q]).map((c) => Array.isArray(c) ? { s: c[0], x: c[1] } : { s: c, x: 50 }));
  const lies = (...r) => BELEG.ausZeilen(z(...r)) || { unsicher: [] };
  const fuss = ['Rechnungsdatum: 02.12.2026', 'Nettobetrag 100,00 €', 'Umsatzsteuer 19 % 19,00 €', 'Gesamtbetrag 119,00 €'];

  // Nummer
  let b = lies('Beispiel Handel GmbH', 'Rechnungsnummer', [['4711', 400]], 'AB-2026-17', ...fuss);
  pruef('Wert darunter: Zeile einer anderen Spalte wird übersprungen', b.nr === 'AB-2026-17', b.nr);
  b = lies('Beispiel Bau GmbH', 'Schlussrechnung Nr.: SR-26-004', ...fuss);
  pruef('Schlussrechnung Nr.', b.nr === 'SR-26-004', b.nr);
  b = lies('Beispiel Bau GmbH', 'Ersetzt Rechnungsnr. ALT-111', 'Rechnungsnummer: NEU-222', ...fuss);
  pruef('Nummer der ersetzten Rechnung zählt nicht', b.nr === 'NEU-222', b.nr);
  b = lies('INV00001234', 'Beispiel Handel GmbH', 'Ihre Rechnung', ...fuss);
  pruef('Nummer ohne Beschriftung im Kopf', b.nr === 'INV00001234', b.nr);
  b = lies('Stadt Musterstadt', 'Gebührenbescheid', 'Kassenzeichen: K00001111-0001', 'Rechnung vom 02.12.2026', 'Gesamtbetrag 50,00 €');
  pruef('Kassenzeichen nur als Notbehelf und „prüfen“', b.nr === 'K00001111-0001' && b.unsicher.includes('nr') && b.lieferant === 'Stadt Musterstadt', b);

  // Lieferant
  b = lies('muster eServices GmbH · Beispielweg 1', 'Rechnungsnummer: M-1000', ...fuss);
  pruef('Kleingeschriebene Marke gehört zum Namen', b.lieferant === 'muster eServices GmbH', b.lieferant);
  b = lies('Rechnung', 'Rechnungsnummer: M-1000', ...fuss, 'www.beispiel-handwerk.de');
  pruef('Nur Internetadresse: übernommen, aber „prüfen“', b.lieferant === 'beispiel-handwerk.de' && b.unsicher.includes('lieferant'), b);
  b = lies('Marktplatz Muster GmbH', 'Verkauft von Probe Versand', 'Rechnungsnummer: M-1000', ...fuss);
  pruef('Marktplatz: Verkäufer statt Plattform', /^Probe Versand/.test(b.lieferant), b.lieferant);

  // Betrag und Zeilen
  b = lies('Hausverwaltung Muster GmbH', 'Betriebskostenabrechnung', 'Rechnungsnummer: H-2026', 'Gesamtbetrag 900,00 €', 'Ihr Anteil 90,00 €', 'Datum: 02.12.2026');
  pruef('Umlage mit eigenem Anteil: Betrag bleibt „prüfen“', b.unsicher.includes('betrag'), b);
  const w = (str, x) => ({ str, width: 40, height: 10, transform: [1, 0, 0, 1, x, 700] });
  const doppelt = BELEG.zeilenAus([w('Rechnung', 50), w('Rechnung', 50.4)]).flat().map((c) => c.s).join('|');
  pruef('Doppelt gedruckte Fettschrift zählt einmal', doppelt === 'Rechnung', doppelt);
  b = BELEG.ausText('Rechnung\nWolkendienst Muster GmbH\nRechnungsnummer: WM-2026-0815\nRechnungsdatum: 02.12.2026\nNettobetrag 100,00 €\nUmsatzsteuer 19 % 19,00 €\nGesamtbetrag 119,00 €\nCloud-Gutschrift 0,00 €');
  pruef('Einfache Rechnung unverändert', b && b.art === 'rechnung' && b.nr === 'WM-2026-0815' && b.datum === '2026-12-02' && b.betrag === 119 && b.satz === 19 && b.lieferant === 'Wolkendienst Muster GmbH' && !b.unsicher.length, b);

  // Lieferantenwissen
  const alt = S.status, beleg = (x) => ({ lieferant: 'Beispiel Handel GmbH', ustid: '', nr: '', datum: '2026-12-02', betrag: 119, waehrung: 'EUR', art: 'rechnung', satz: 19, probe: true, quelle: 'text', unsicher: [], hinweise: [], zeilen: [], ...x });
  const profil = (n, formen, ids = []) => ({ name: 'Beispiel Handel GmbH', ids: ['n:beispielhandelgmbh', ...ids], n, serie: n, felder: { nr: { formen } } });
  try {
    S.status = { belegwissen: { a: profil(3, ['AA999999']) } };
    b = BELEGWISSEN.anwenden(beleg({ nr: 'AB12O456', quelle: 'text' }));
    pruef('Digitales PDF: Nummer wird nicht verbogen', b.nr === 'AB12O456', b.nr);
    b = BELEGWISSEN.anwenden(beleg({ nr: 'AB12O456', quelle: 'ocr' }));
    pruef('Texterkennung: O wird bei bekannter Form zu 0', b.nr === 'AB120456', b.nr);
    S.status = { belegwissen: { a: profil(5, ['AA99AA99', 'AA9A9A99', 'AAA99999']) } };
    b = BELEGWISSEN.anwenden(beleg({ nr: 'AB1OCD23', quelle: 'ocr' }));
    pruef('Wechselnder Aufbau: Nummer bleibt, wie sie gelesen wurde', b.nr === 'AB1OCD23', b.nr);
    S.status = { belegwissen: { a: profil(3, ['AA999999'], ['u:DE000000001']) } };
    b = BELEGWISSEN.anwenden(beleg({ lieferant: 'Ganz Anderer Laden KG', ustid: 'DE000000001', nr: 'X-1' }));
    pruef('Gemeinsame USt-IdNr. eines Marktplatzes: sicher gelesener Name bleibt', b.lieferant === 'Ganz Anderer Laden KG', b.lieferant);
  } finally { S.status = alt; }
  return erg;
}
/* PRUEFUNG-ENDE */
(async () => {
  const br = await chromium.launch(), p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/');
  const erg = await p.evaluate(`(${pruefung})(BELEG, BELEGWISSEN, S)`);
  erg.push(['Keine Skriptfehler', !errs.length, errs]);
  for (const [n, gut, info] of erg) { console.log((gut ? 'OK   ' : 'FEHL ') + n); if (!gut) console.log('     ', JSON.stringify(info)); }
  const ok = erg.every((x) => x[1]); await br.close(); console.log(ok ? 'ALLES OK' : 'FEHLER'); process.exit(ok ? 0 : 1);
})();
