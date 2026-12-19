// Kundenkarten: eigenes Logo (Bild vom Handy) – klein in der Karte gespeichert, auf Kachel und Vollbild sichtbar, entfernbar
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 300)); } };
  let daten = { version: 1, listen: [], karten: [{ id: 'k1', name: 'Testmarkt', nummer: '4006381333931', format: 'ean13', farbe: '#0050aa', person: 'Familie' }] }, et = 1;
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.addInitScript(() => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); });
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const j = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.includes('familie-daten.json?')) return j({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
    if (u.includes('familie-daten.json:/content') && m === 'PUT') { daten = JSON.parse(r.request().postData()); et++; return j({ eTag: 'e' + et }); }
    if (u.includes('/children')) return j({ value: [] });
    if (m === 'PUT' || m === 'POST') return j({ id: 'f' });
    return j({}, 404); });
  await ctx.route('https://dl.test/d', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#karten'); await p.waitForTimeout(2500);
  await p.click('[data-karte="k1"]'); await p.waitForTimeout(400); await p.click('#kv-bearb'); await p.waitForTimeout(500);
  const png = require('child_process').execFileSync('python3', ['-I', '-c', "import io,sys;from PIL import Image;b=io.BytesIO();Image.new('RGBA',(600,200),(30,90,200,255)).save(b,'PNG');sys.stdout.buffer.write(b.getvalue())"]);
  await p.setInputFiles('#f-logo', { name: 'logo.png', mimeType: 'image/png', buffer: png }); await p.click('#fform [type="submit"]'); await p.waitForTimeout(1500);
  const k = daten.karten[0];
  pr('Logo klein in der Karte gespeichert (PNG, < 60 KB)', /^data:image\/png;base64,/.test(k.logo || '') && k.logo.length < 80000, (k.logo || '').length);
  pr('Übrige Kartendaten unverändert', k.nummer === '4006381333931' && k.format === 'ean13');
  pr('Logo auf der Kachel', await p.isVisible('.kunden-karte .kk-logo'));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/logo-kachel.png' });
  pr('Logo im Vollbild (nach dem Sichern geöffnet)', await p.isVisible('dialog.karte-vollbild[open] .kv-logo'));
  await p.click('dialog.karte-vollbild [data-zu]'); await p.waitForTimeout(400);
  await p.click('[data-karte="k1"]'); await p.waitForTimeout(400);
  pr('Logo im Vollbild', await p.isVisible('dialog.karte-vollbild[open] .kv-logo'));
  await p.click('#kv-bearb'); await p.waitForTimeout(500);
  await p.check('#f-logo-weg'); await p.click('#fform [type="submit"]'); await p.waitForTimeout(1500);
  if (await p.isVisible('dialog.karte-vollbild[open]')) { await p.click('dialog.karte-vollbild [data-zu]'); await p.waitForTimeout(400); }
  pr('Logo entfernbar', !daten.karten[0].logo && !(await p.isVisible('.kunden-karte .kk-logo')));
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'LOGO: BESTANDEN' : 'LOGO: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
