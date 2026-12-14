// C42: Einmalzahlung in Real Cash anlegen (iPhone, Testseite 8780, Beispieldaten)
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', info); } };
  let daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  daten.posten[0].zukunftsFeld = 'bleibt';
  let etag = 1;
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('realcash-daten.json:/content') && m === 'PUT') { daten = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (m === 'PUT') return json({ eTag: 'x', id: 'f' });
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e' + etag, lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'rb']) localStorage.setItem(k + '.token', t); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/realcash/#plan'); await p.waitForTimeout(1800);
  await p.click('.fab, [aria-label="Neuen Posten anlegen"]').catch(async () => { await p.click('text=+'); });
  await p.waitForTimeout(500);
  await p.fill('#f-bez', 'PV-Restrechnung');
  await p.click('[data-seg="rhythmus"][data-wert="einmalig"]'); await p.waitForTimeout(300);
  pruef('Formular zeigt Datum statt Zahltag', await p.isVisible('#f-datum') && !(await p.isVisible('#f-tag')));
  await p.fill('#f-betrag', '3500');
  await p.fill('#f-datum', '2027-03-15'); await p.dispatchEvent('#f-datum', 'input'); await p.waitForTimeout(200);
  pruef('Vorschau „einmalig am 15.03.2027“', /einmalig am 15\.03\.2027/.test(await p.innerText('#vorschau')), await p.innerText('#vorschau'));
  await p.screenshot({ path: 'c42-formular.png' });
  await p.click('#fform [type="submit"]'); await p.waitForTimeout(1800);
  const pv = daten.posten.find((x) => x.bezeichnung === 'PV-Restrechnung');
  pruef('Gespeichert mit Datum und Rhythmus einmalig', pv && pv.rhythmus === 'einmalig' && pv.datum === '2027-03-15' && pv.betrag === 3500 && pv.tag === 15 && pv.monat === 3, pv);
  pruef('Datei trägt schema 2', daten.schema === 2, daten.schema);
  const plan = (await p.innerText('main')).replace(/\s+/g, ' ');
  pruef('Plan: Abschnitt „Einmalig geplant“', /Einmalig geplant/i.test(plan) && /PV-Restrechnung/.test(plan) && /15\.03\.2027/.test(plan), plan.slice(-400));
  await p.screenshot({ path: 'c42-plan.png', fullPage: true });
  // Bearbeiten eines anderen Postens behält unbekannte Felder
  await p.click(`[data-edit="${daten.posten[0].id}"]`); await p.waitForTimeout(500);
  await p.click('#fform [type="submit"]'); await p.waitForTimeout(1500);
  pruef('Unbekanntes Feld bleibt beim Speichern erhalten', daten.posten[0].zukunftsFeld === 'bleibt', daten.posten[0]);
  // Termin offen: 500 € Einbehalt zählt sofort voll bei „Heute mindestens“
  const wert = async () => { await p.goto('http://localhost:8780/realcash/#heute'); await p.waitForTimeout(1200); return Number((await p.innerText('.pegel-karte .pegel-wert')).replace(/[^0-9-]/g, '')); };
  const vorher = await wert();
  await p.goto('http://localhost:8780/realcash/#plan'); await p.waitForTimeout(1200);
  await p.click('.fab, [aria-label="Neuen Posten anlegen"]'); await p.waitForTimeout(500);
  await p.fill('#f-bez', 'Einbehalt Küche');
  await p.click('[data-seg="rhythmus"][data-wert="einmalig"]'); await p.waitForTimeout(300);
  await p.fill('#f-betrag', '500'); await p.dispatchEvent('#f-betrag', 'input'); await p.waitForTimeout(200);
  pruef('Vorschau „Termin offen“', /Termin offen/.test(await p.innerText('#vorschau')), await p.innerText('#vorschau'));
  await p.click('#fform [type="submit"]'); await p.waitForTimeout(1800);
  const ek = daten.posten.find((x) => x.bezeichnung === 'Einbehalt Küche');
  pruef('Ohne Datum gespeichert', ek && ek.rhythmus === 'einmalig' && !('datum' in ek) && ek.betrag === 500, ek);
  pruef('Plan zeigt „Termin offen“', /Termin offen/.test((await p.innerText('main'))));
  const nachher = await wert();
  pruef('Heute mindestens +500 €', nachher - vorher === 500, [vorher, nachher]);
  const karte = (await p.innerText('.pegel-karte')).replace(/\s+/g, ' ');
  pruef('Zeile „davon Einmalzahlungen“', /davon Einmalzahlungen/i.test(karte), karte);
  await p.screenshot({ path: 'c42-heute.png' });
  await p.goto('http://localhost:8780/realcash/#kalender'); await p.waitForTimeout(1500);
  const kal = (await p.innerText('main')).replace(/\s+/g, ' ');
  pruef('Kalender: davon Einmalzahlungen', /davon Einmalzahlungen/i.test(kal), kal.slice(0, 400));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC42: BESTANDEN' : '\nC42: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
