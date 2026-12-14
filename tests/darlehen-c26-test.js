// C26: Familie übergibt den Darlehens-Saldo (kennzahlen.darlehen), Real Cash zeigt ihn nur lesend – keine eigene Anlage, nichts geschrieben
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  const tok = () => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'rb', 'fa']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); };

  // 1. Familie: Übergabedatei enthält den Saldo je Richtung und Person
  let fam = { version: 1, listen: [], routinen: [], vertraege: [], zaehler: [], fristen: [], maengel: [],
    darlehen: [{ id: 'd1', richtung: 'geliehen', person: 'Eltern', betrag: 20000, datum: '2025-03-01' }, { id: 'd2', richtung: 'geliehen', person: 'Eltern', betrag: 10000, datum: '2025-09-01' }, { id: 'd3', richtung: 'verliehen', person: 'Tom', betrag: 150, datum: '2026-11-01' }] };
  let cockpit = null;
  let ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' }); await ctx.addInitScript(tok);
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('familie-daten.json') && m === 'GET') return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/f' });
    if (/familie\.json:\/content/.test(u) && m === 'PUT') { cockpit = JSON.parse(r.request().postData()); return json({ id: 'c' }); }
    if (m === 'PUT') return json({ id: 'x' });
    if (u.includes('/children')) return json({ value: [] });
    return json({}, 404); });
  await ctx.route('https://dl.test/f', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(fam) }));
  let p = await ctx.newPage(); let errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#vertraege'); await p.waitForTimeout(2000);
  const k = await p.evaluate(() => cockpitDaten());
  pruef('Familie: kennzahlen.darlehen je Richtung/Person', JSON.stringify(k.kennzahlen) === JSON.stringify({ darlehen: [{ richtung: 'geliehen', person: 'Eltern', saldo: 30000 }, { richtung: 'verliehen', person: 'Tom', saldo: 150 }] }), k.kennzahlen);
  pruef('Familie: Einträge unverändert da', Array.isArray(k.eintraege) && k.format === 'rueb-cockpit' && k.version === 1);
  pruef('Familie ohne Fehler', !errs.length, errs); await ctx.close();

  // 2. Real Cash: liest familie.json, zeigt Karte, schreibt nichts in realcash-daten.json
  let daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  daten.vermoegen = [{ id: 'v1', typ: 'depot', name: 'Tagesgeld', wert: 5000, wertDatum: '2026-12-01' }];
  const vorher = JSON.stringify(daten.vermoegen); const schreibt = [];
  ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' }); await ctx.addInitScript(tok);
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (m !== 'GET') { schreibt.push(m + ' ' + u.replace(/^.*root:/, '')); }
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e1', lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('familie.json?')) return json({ id: 'fc', '@microsoft.graph.downloadUrl': 'https://dl.test/fc' });
    if (m === 'PUT') return json({ eTag: 'x', id: 'f' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404); });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.route('https://dl.test/fc', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...k, stand: '2026-12-14T20:00:00Z' }) }));
  p = await ctx.newPage(); errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/realcash/#vermoegen'); await p.waitForTimeout(3000);
  const t = (await p.innerText('main')).replace(/\s+/g, ' ');
  pruef('Real Cash: Karte „Privat-Darlehen aus Familie“', /Privat-Darlehen aus Familie/i.test(t), t.slice(0, 500));
  pruef('Real Cash: Saldo Eltern −30.000 und Tom 150', /Geliehen von Eltern −30\.000/.test(t) && /Verliehen an Tom 150/.test(t), t.slice(0, 700));
  pruef('Real Cash: Hinweis nur Anzeige, nicht im Nettovermögen', /Nicht im Nettovermögen enthalten/.test(t));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c26-realcash.png', fullPage: true });
  pruef('Real Cash: keine eigene Anlage, nichts in realcash-daten.json geschrieben', !schreibt.some((x) => x.includes('realcash-daten.json')) && JSON.stringify(daten.vermoegen) === vorher, schreibt);
  pruef('Real Cash ohne Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC26: BESTANDEN' : '\nC26: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
