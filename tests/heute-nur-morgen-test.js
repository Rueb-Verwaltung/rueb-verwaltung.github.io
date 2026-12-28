// C141: „Heute“ zeigt nur Überfälliges, Heute und Morgen (Graph gemockt). Testserver auf 8780
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const e = (id, n, art = 'aufgabe') => ({ id, titel: 'Test ' + id, art, datum: tag(n) });
  let liste = [e('alt', -3), e('jetzt', 0), e('termin-jetzt', 0, 'termin'), e('morgen', 1), e('uebermorgen', 2), e('termin-woche', 5, 'termin'), e('spaet', 12)];
  await ctx.route('https://graph.microsoft.com/**', (r) => {
    const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/(Startseite|Rüb Cockpit):\/children/.test(u)) return json({ value: [{ id: 'X', name: 'kalender.json', file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/k.json' }] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ format: 'rueb-cockpit', version: 1, modul: 'kalender', name: 'Kalender', link: 'http://localhost:8780/kalender/', stand: new Date().toISOString(), eintraege: liste }) }));
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const start = async () => { await p.goto('http://localhost:8780/?' + Math.random() + '#heute'); await p.waitForTimeout(1500); await p.evaluate(() => { const h = document.querySelector('.hinweis'); if (h) h.open = true; }); return p.innerText('#tag'); };   // Liste liegt seit C236 hinter dem Hinweis
  let t = await start();
  pruef('Überfällig, heute und morgen sichtbar', ['Test alt', 'Test jetzt', 'Test termin-jetzt', 'Test morgen'].every((x) => t.includes(x)), t);
  pruef('Übermorgen und später nicht', !['Test uebermorgen', 'Test termin-woche', 'Test spaet'].some((x) => t.includes(x)), t);
  pruef('Späteres als Anzahl mit Link', t.includes('3 weitere in den nächsten 14 Tagen'), t);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  liste = [e('spaet', 12)]; t = await start();
  pruef('Nur Späteres: klare Meldung', t.includes('Heute und morgen steht nichts an') && !t.includes('Test spaet'), t);
  pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'HEUTE BIS MORGEN: BESTANDEN' : 'HEUTE BIS MORGEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
