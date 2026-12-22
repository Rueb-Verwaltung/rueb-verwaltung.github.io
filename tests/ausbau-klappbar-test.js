// C140: Ausbauplan klappbar (Graph gemockt). Start: Testserver auf 8780, dann node tests/ausbau-klappbar-test.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const plan = { format: 'rueb-ausbau', stand: new Date().toISOString(), naechste: 'Testschritt', punkte: [
    { id: 'A', titel: 'Punkt faellig', wer: 'Peter', status: 'offen', wiedervorlage: '2020-01-01', notiz: 'lange Notiz' },
    { id: 'B', titel: 'Punkt Claude', wer: 'Claude', status: 'offen' }, { id: 'C', titel: 'Punkt fertig', wer: 'Claude', status: 'erledigt' }] };
  await ctx.route('https://graph.microsoft.com/**', (r) => {
    const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/(Startseite|Rüb Cockpit):\/children/.test(u)) return json({ value: [{ id: 'X', name: 'ausbau.json', file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/a.json' }] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(plan) }));
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const start = async (h) => { await p.goto('http://localhost:8780/?' + Math.random() + h); await p.waitForTimeout(1500); };
  const bild = (n) => process.env.SHOT && p.screenshot({ path: process.env.SHOT + n + '.png' });
  await start('#heute'); const h = p.locator('#tag details.g-ausbau');
  pruef('Heute: zugeklappt, Anzahl sichtbar', await h.count() === 1 && !(await h.evaluate((d) => d.open)) && /jetzt dran\s*1/.test(await h.innerText()) && !(await h.innerText()).includes('Punkt faellig'), await p.innerText('#tag'));
  await bild('heute-zu');
  await h.locator('summary').click(); await p.waitForTimeout(200);
  pruef('Heute: Antippen klappt auf', await p.getByText('Punkt faellig').first().isVisible());
  await start('#heute'); pruef('Offen bleibt nach Neustart offen', await h.evaluate((d) => d.open));
  await h.locator('summary').click(); await p.waitForTimeout(200); await start('#heute'); pruef('Zu bleibt zu', !(await h.evaluate((d) => d.open)));
  await start('#ki'); const k = p.locator('#ki details.ausbau');
  pruef('KI: zugeklappt', await k.count() === 1 && !(await k.evaluate((d) => d.open)));
  await k.locator('> summary').click(); await p.waitForTimeout(200); let t = await k.innerText();
  pruef('KI: Gruppen einzeln klappbar, zu', /Jetzt dran/.test(t) && /Ihre Schritte/.test(t) && /Baut Claude/.test(t) && !t.includes('Punkt Claude'), t);
  await bild('ki'); await k.locator('summary', { hasText: 'Ihre Schritte' }).click(); await p.waitForTimeout(200); t = await k.innerText();
  pruef('Punkte für „Peter“ erscheinen unter Ihre Schritte, Erledigtes nicht', t.includes('Punkt faellig') && !t.includes('Punkt fertig'), t);
  pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'AUSBAU KLAPPBAR: BESTANDEN' : 'AUSBAU KLAPPBAR: FEHLER'); process.exit(ok ? 0 : 1);
})();
