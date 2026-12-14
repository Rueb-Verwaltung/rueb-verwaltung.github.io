// C23 Familie: Routinen-Statistik je Person (Serie, Wochenquote); Verlauf additiv, altes Feld „erledigt“ bleibt
const { chromium, devices } = require('playwright');
const iso = (d) => d.toLocaleDateString('sv');
const vor = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('    ', JSON.stringify(i).slice(0, 500)); } };
  // Peter: täglich Zähne – die letzten 3 Tage erledigt (vor 3 Tagen nicht); Jana: täglich Yoga – nur altes Feld „erledigt“ von gestern, kein Verlauf
  let daten = { version: 1, listen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], maengel: [], unbekannt: { bleibt: true },
    routinen: [
      { id: 'p1', text: 'Zähne putzen', wann: 'taeglich', zeit: 'abend', person: 'Peter', erledigt: vor(1), verlauf: [vor(6), vor(5), vor(4), vor(2), vor(1)] },
      { id: 'j1', text: 'Yoga', wann: 'taeglich', zeit: 'morgen', person: 'Jana', erledigt: vor(1) },
      { id: 'f1', text: 'Müll raus', wann: 'taeglich', zeit: 'abend' }] };
  const ctx = await b.newContext({ ...devices['iPhone 13'] }); let et = 1;
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('familie-daten.json') && m === 'GET') return json({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
    if (u.includes('familie-daten.json') && m === 'PUT') { daten = JSON.parse(r.request().postData()); et++; return json({ eTag: 'e' + et }); }
    if (m === 'PUT') return json({ id: 'x' });
    return json({ value: [] }, u.includes('children') ? 200 : 404); });
  await ctx.route('https://dl.test/d', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.addInitScript(() => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#routinen'); await p.waitForTimeout(2500);
  let t = await p.innerText('main');
  pr('Statistik-Karte da', /Statistik/.test(t), t.slice(-400));
  pr('Peter: Serie 2 Tage (heute noch offen zählt nicht)', /Peter\s*2 Tage in Folge/.test(t), t.slice(-400));
  pr('Peter: Woche 5 von 7', /5 von 7 erledigt · 71 %/.test(t), t.slice(-400));
  pr('Jana ohne Verlauf: keine Statistik', !/Jana\s*\d+ Tag/.test(t), t.slice(-400));
  // Haken setzen: Verlauf ergänzt, altes Feld bleibt
  await p.click('[data-routine="p1"]'); await p.waitForTimeout(1500);
  const r = daten.routinen.find((x) => x.id === 'p1');
  pr('Haken: erledigt = heute, Verlauf ergänzt', r.erledigt === vor(0) && r.verlauf.includes(vor(0)) && r.verlauf.length === 6, r);
  t = await p.innerText('main');
  pr('Serie springt auf 3', /Peter\s*3 Tage in Folge/.test(t), t.slice(-400));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c23-statistik.png', fullPage: true });
  await p.click('[data-routine="p1"]'); await p.waitForTimeout(1500);
  const r2 = daten.routinen.find((x) => x.id === 'p1');
  pr('Haken weg: heute aus dem Verlauf', !r2.erledigt && !r2.verlauf.includes(vor(0)) && r2.verlauf.length === 5, r2);
  pr('Unbekannte Felder bleiben', daten.unbekannt && daten.unbekannt.bleibt === true);
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC23: BESTANDEN' : '\nC23: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
