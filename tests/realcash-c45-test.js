// C45: Kontoauszug (CSV) in Real Cash abgleichen – nur auf dem Gerät, nichts gespeichert; Kontostand erst nach Bestätigung
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  const schreibt = []; let etag = 1;
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (m !== 'GET') schreibt.push(m + ' ' + u.replace(/^.*root:/, ''));
    if (u.includes('realcash-daten.json:/content') && m === 'PUT') { daten = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (m === 'PUT') return json({ eTag: 'x', id: 'f' });
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e' + etag, lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'rb']) localStorage.setItem(k + '.token', t); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/realcash/#kalender'); await p.waitForTimeout(2000);
  pruef('Knopf „Kontoauszug abgleichen“ beim Kontostand', await p.isVisible('[data-auszug]'));
  // ING-ähnlicher Export: Vorspann, ; getrennt, Komma-Dezimal, Saldo-Spalte, Anführungszeichen mit ;
  const csv = ['Umsatzanzeige;Datei erstellt am: 01.12.2026', 'IBAN;DE00 0000', '', 'Buchung;Valuta;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung',
    '28.11.2026;28.11.2026;Arbeitgeber A GmbH;Gehalt/Rente;Gehalt November;9.876,54;EUR;3.900,00;EUR',
    '27.11.2026;27.11.2026;Online Shop;Lastschrift;"Bestellung 123; Versand";5.976,54;EUR;-54,99;EUR',
    '16.11.2026;15.11.2026;Stadtwerke Strom;Lastschrift;Abschlag November;6.031,53;EUR;-92,00;EUR',
    '02.11.2026;01.11.2026;Vermieter;Dauerauftrag;Miete November;6.123,53;EUR;-1.250,00;EUR'].join('\r\n');
  const e = await p.evaluate((t) => { const a = kontoauszugLesen(t); const r = kontoauszugZeigen('Girokonto', a, 'x.csv');
    return { n: a.buchungen.length, saldo: a.saldo, von: a.von.toISOString().slice(0, 10), passt: r.passt.map((x) => x.p.p.bezeichnung), ab: r.abweichend.map((x) => [x.p.p.bezeichnung, Math.round(x.diff * 100) / 100]),
      fehlt: r.fehlt.map((x) => x.p.p.bezeichnung), ungeplant: r.ungeplant.map((x) => x.name), zweck: a.buchungen[1].zweck }; }, csv);
  pruef('CSV gelesen: 4 Buchungen, Endsaldo der jüngsten', e.n === 4 && e.saldo === 9876.54, e);
  pruef('Anführungszeichen mit ; im Verwendungszweck', /Bestellung 123; Versand/.test(e.zweck), e.zweck);
  pruef('Wie geplant: Gehalt A, Miete', e.passt.includes('Gehalt Person A') && e.passt.includes('Miete'), e.passt);
  pruef('Betrag weicht ab: Strom −7 €', JSON.stringify(e.ab) === JSON.stringify([['Strom', -7]]), e.ab);
  pruef('Nicht gefunden u. a. Kindergeld', e.fehlt.includes('Kindergeld'), e.fehlt);
  pruef('Nicht im Plan: Online Shop', e.ungeplant.includes('Online Shop'), e.ungeplant);
  const t = (await p.innerText('#dlg')).replace(/\s+/g, ' ');
  pruef('Ergebnisblatt zeigt Zählungen und Saldo', /Wie geplant/.test(t) && /Kontostand laut Auszug/.test(t) && /9\.876,54/.test(t), t.slice(0, 400));
  await p.waitForTimeout(600); await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c45-abgleich.png' });
  pruef('Nichts gespeichert durch den Abgleich', !schreibt.some((x) => x.includes('realcash-daten')), schreibt);
  pruef('Alter Auszug: kein Knopf „Kontostand übernehmen“', !(await p.isVisible('#ab-stand')));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  const h = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  await p.evaluate((t) => kontoauszugZeigen('Girokonto', kontoauszugLesen(t), 'y.csv'), ['Buchung;Auftraggeber/Empfänger;Verwendungszweck;Saldo;Betrag', h + ';Test;x;9.876,54;-1,00'].join('\n'));
  await p.waitForTimeout(400);
  await p.click('#ab-stand'); await p.waitForTimeout(500);
  const feld = await p.$eval('dialog[open] input', (x) => x.value).catch(() => '');
  pruef('Kontostand-Dialog vorbelegt, noch nicht gespeichert', /9\.876,54/.test(feld) && !schreibt.some((x) => x.includes('realcash-daten')), feld);
  await p.click('dialog[open] [type="submit"]'); await p.waitForTimeout(1500);
  pruef('Nach Bestätigung: istStand gespeichert', daten.einstellungen.istStand && daten.einstellungen.istStand.Girokonto && daten.einstellungen.istStand.Girokonto.betrag === 9876.54, daten.einstellungen.istStand);
  // Fehlerfall: falsche Datei
  const fehler = await p.evaluate(() => { try { kontoauszugLesen('a;b\n1;2'); return ''; } catch (x) { return x.message; } });
  pruef('Falsche Datei: verständliche Meldung', /Keine Kontoauszug-Spalten/.test(fehler), fehler);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC45: BESTANDEN' : '\nC45: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
