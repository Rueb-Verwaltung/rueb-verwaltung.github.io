// Familie: Vorschlag „aendern“ ergänzt eine vorhandene Kundenkarte (Logo), ohne neue Karte anzulegen
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 300)); } };
  const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
  let daten = { version: 1, listen: [], karten: [{ id: 'k1', name: 'Testmarkt', nummer: '4006381333931', format: 'ean13' }] }, et = 1;
  const vs = { format: 'rueb-vorschlag', version: 1, von: 'Claude', art: 'aendern', titel: 'Logo für Testmarkt', sammlung: 'karten', eintraege: [{ id: 'k1', name: 'Testmarkt', felder: { logo: LOGO, id: 'boese' } }] };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.addInitScript(() => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); });
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const j = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.includes('familie-daten.json?')) return j({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
    if (u.includes('familie-daten.json:/content') && m === 'PUT') { daten = JSON.parse(r.request().postData()); et++; return j({ eTag: 'e' + et }); }
    if (u.includes('Eingang:/children')) return j({ value: [{ id: 'iv', name: 'v.json', file: {} }] });
    if (u.includes('/items/iv/content')) return j(vs);
    if (m === 'DELETE') return r.fulfill({ status: 204 });
    if (u.includes('/children')) return j({ value: [] });
    return j({}, 404); });
  await ctx.route('https://dl.test/d', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#karten'); await p.waitForTimeout(2500);
  await p.click('[data-vs-ok]'); await p.waitForTimeout(1500);
  pr('Logo an vorhandener Karte, keine neue Karte, id unverändert', daten.karten.length === 1 && daten.karten[0].id === 'k1' && daten.karten[0].logo === LOGO, daten.karten);
  pr('Logo rund auf der Kachel', await p.isVisible('.kunden-karte .kk-logo'));
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'AENDERN: BESTANDEN' : 'AENDERN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
