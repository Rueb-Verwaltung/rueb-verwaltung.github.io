// Kundenkarte als Vorschlag aus dem Eingang übernehmen
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log(JSON.stringify(i).slice(0, 400)); } };
  let daten = { version: 1, listen: [], karten: [] }, et = 1;
  const vs = { format: 'rueb-vorschlag', version: 1, von: 'Claude', titel: 'Bonus-Karte aus Foto', sammlung: 'karten', eintraege: [{ name: 'Testmarkt Bonus', nummer: '4006381333931', format: 'ean13', person: 'Familie' }] };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.addInitScript(() => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); });
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const j = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.includes('familie.json?') || u.includes('familie-daten.json?')) return j({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
    if (/familie(-daten)?\.json:\/content/.test(u) && m === 'PUT') { daten = JSON.parse(r.request().postData()); et++; return j({ eTag: 'e' + et }); }
    if (u.includes('Eingang') && u.includes('/children')) return j({ value: [{ name: 'v.json', file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/v' }] });
    if (m === 'DELETE') return r.fulfill({ status: 204 });
    if (u.includes('/children')) return j({ value: [] });
    if (m === 'PUT' || m === 'POST') return j({ id: 'f' });
    return j({}, 404); });
  await ctx.route('https://dl.test/d', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.route('https://dl.test/v', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(vs) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#karten'); await p.waitForTimeout(2500);
  pr('Vorschlag in Kundenkarten sichtbar', /Testmarkt Bonus/.test(await p.innerText('main')), await p.innerText('main'));
  await p.click('[data-vs-ok]'); await p.waitForTimeout(1500);
  pr('Karte übernommen', daten.karten.some((k) => k.nummer === '4006381333931' && k.format === 'ean13'), daten);
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'KV: BESTANDEN' : 'KV: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
