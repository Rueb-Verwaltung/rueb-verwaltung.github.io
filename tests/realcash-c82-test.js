// C82: Posten-Vorschläge von Claude (posten-vorschlaege.json neben der Datendatei) – Real Cash öffnet das ausgefüllte Formular, speichert erst nach Bestätigung
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  daten.posten.push({ id: 'mieteA', richtung: 'Zugang', bezeichnung: 'Mieteinnahme Wohnung A', betrag: 800, art: 'Überweisung', rhythmus: 'monatlich', tag: 3, fixVariabel: '-', kostenSparen: '-', konto: 'Girokonto', verursacher: 'Gemeinschaft', notiz: '' });
  const vorschlaege = { vorschlaege: [
    { id: 'pv-abo', art: 'neu', grund: 'Abo fehlt im Plan', posten: { bezeichnung: 'Testabo', betrag: 53.55, tag: 5, art: 'Lastschrift', rhythmus: 'monatlich' } },
    { id: 'pv-miete', art: 'aendern', postenId: 'mieteA', grund: 'Neuer Vertrag', felder: { betrag: 850, staffel: [{ ab: '2028-01-01', betrag: 870 }] } },
    { id: 'pv-kaputt', art: 'aendern', postenId: 'gibtsnicht', felder: { betrag: 1 } },
    { id: 'pv-falsch', art: 'xyz' },
  ] };
  let etag = 1, pvAbrufe = 0;
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('realcash-daten.json:/content') && m === 'PUT') { daten = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (m === 'PUT') return json({ eTag: 'x', id: 'f' });
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e' + etag, lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('posten-vorschlaege.json?')) { pvAbrufe++; return json({ id: 'pv', '@microsoft.graph.downloadUrl': 'https://dl.test/pv' }); }
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.route('https://dl.test/pv', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(vorschlaege) }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'rb']) localStorage.setItem(k + '.token', t); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/realcash/#heute'); await p.waitForTimeout(2500);
  const titel = await p.$$eval('[data-pv] .zeile-titel', (l) => l.map((x) => x.textContent));
  pruef('Karte zeigt genau die zwei gültigen Vorschläge', JSON.stringify(titel) === JSON.stringify(['Neu: Testabo', 'Ändern: Mieteinnahme Wohnung A']), titel);
  const vorher = JSON.stringify(daten);
  await p.click('[data-pv="pv-abo"]'); await p.waitForTimeout(400);
  pruef('Formular „Neuer Posten“ mit Bezeichnung und Betrag', /Neuer Posten/.test(await p.textContent('#dlg')) && (await p.inputValue('#f-bez')) === 'Testabo' && /53,55/.test(await p.inputValue('#f-betrag')));
  pruef('Nichts gespeichert vor der Bestätigung', JSON.stringify(daten) === vorher);
  await p.click('#fform [type="submit"]'); await p.waitForTimeout(1800);
  const neu = daten.posten.find((x) => x.id === 'pv-abo');
  pruef('Nach „Sichern“: Posten mit Vorschlags-id gespeichert', neu && neu.betrag === 53.55 && neu.tag === 5 && neu.richtung === 'Abgang', neu);
  const titel2 = await p.$$eval('[data-pv] .zeile-titel', (l) => l.map((x) => x.textContent));
  pruef('Umgesetzter Vorschlag verschwindet', JSON.stringify(titel2) === JSON.stringify(['Ändern: Mieteinnahme Wohnung A']), titel2);
  await p.click('[data-pv="pv-miete"]'); await p.waitForTimeout(400);
  pruef('Änderung: Formular „Posten bearbeiten“, Betrag 850, Staffel 01.01.2028', /Posten bearbeiten/.test(await p.textContent('#dlg')) && /850/.test(await p.inputValue('#f-betrag')) && /01\.01\.2028 870/.test(await p.inputValue('#f-staffel')));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  pruef('Abbrechen ändert nichts', daten.posten.find((x) => x.id === 'mieteA').betrag === 800);
  await p.click('[data-pv="pv-miete"]'); await p.waitForTimeout(400);
  await p.click('#fform [type="submit"]'); await p.waitForTimeout(1800);
  const m = daten.posten.find((x) => x.id === 'mieteA');
  pruef('Gespeichert: 850 mit Staffel, übrige Felder bleiben', m.betrag === 850 && JSON.stringify(m.staffel) === JSON.stringify([{ ab: '2028-01-01', betrag: 870 }]) && m.tag === 3 && m.konto === 'Girokonto', m);
  pruef('Karte ganz weg, wenn alles umgesetzt', (await p.$$('[data-pv]')).length === 0);
  pruef('Vorschlagsdatei nur einmal geladen', pvAbrufe === 1, pvAbrufe);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC82: BESTANDEN' : '\nC82: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
