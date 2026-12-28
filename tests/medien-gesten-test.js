// C118: Gesten im Medien-Player auf iPhone- und Android-Profil (Wischen, zwei Finger, Doppeltipp, Zurück). Graph gemockt.
// Echte Berührungen über das DevTools-Protokoll in Chromium; Safari selbst prüft das nicht. Start: Testserver auf 8780.
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const clip = fs.readFileSync(path.join(__dirname, 'medien-clip.webm'));
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#6a8"/></svg>');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = true;
  await Promise.all(['iPhone 13', 'Pixel 7'].map(async (geraet) => {
    const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + geraet + ': ' + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
    const ctx = await b.newContext({ ...devices[geraet] }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.includes('/root:/Erinnerungen')) return json(u.includes('/children') ? { value: [{ id: 'O', name: '2018', folder: { childCount: 1 } }] } : { id: 'E' });
      if (u.includes('/root:/Musik?')) return json({ id: 'M' });
      if (u.includes('/root:/Filme?')) return json({ id: 'FI' });
      if (u.includes('/items/FI/children')) return json({ value: [{ id: 'O', name: 'Urlaub', folder: { childCount: 3 } }] });
      if (u.includes('/items/O/children')) return json({ value: ['1.jpg', '2.jpg', '3.webm'].map((name, i) => ({ id: 'D' + i, name, file: {} })) });
      if (u.includes('/items/M/children')) return json({ value: [] });
      if (u.includes('/thumbnails/')) return json({ url: 'https://dl.test/bild' });
      if (u.endsWith('/items/D2')) return json({ id: 'D2', '@microsoft.graph.downloadUrl': 'https://dl.test/clip' });
      return json({}, 404);
    });
    await ctx.route('https://dl.test/**', (r) => r.fulfill(r.request().url().endsWith('bild') ? { contentType: 'image/svg+xml', body: svg } : { contentType: 'video/webm', body: clip }));
    await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
    const cdp = await ctx.newCDPSession(p);
    const tasten = (type, pkt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pkt.map(([x, y], id) => ({ x, y, id })) });
    const zug = async (von, nach) => { await tasten('touchStart', von); for (let i = 1; i <= 6; i++) await tasten('touchMove', von.map((v, k) => [v[0] + (nach[k][0] - v[0]) * i / 6, v[1] + (nach[k][1] - v[1]) * i / 6])); await tasten('touchEnd', []); await p.waitForTimeout(250); };
    const tippen = async (x, y) => { await tasten('touchStart', [[x, y]]); await tasten('touchEnd', []); };
    const nr = async () => (await p.innerText('.med-gross .leiste span')).match(/\((\d)\/3\)/)?.[1];
    const breite = () => p.$eval('.med-gross img', (i) => Math.round(i.getBoundingClientRect().width));
    const titel = () => p.innerText('.med h2'); const zurueck = async () => { await p.evaluate(() => history.back()); await p.waitForTimeout(350); };

    await p.goto('http://localhost:8780/'); await p.waitForTimeout(900);
    await p.click('a.modul[href="#medien"]'); await p.click('.med-nav a[href="#dateien"]'); await p.waitForSelector('[data-ordner="FI"]'); await p.click('[data-ordner="FI"]'); await p.waitForSelector('[data-ordner="O"]'); await p.click('[data-ordner="O"]');
    await p.waitForSelector('[data-sicht="0"]'); await p.click('[data-sicht="0"]'); await p.waitForSelector('.med-gross img');
    await zug([[300, 350]], [[120, 360]]); await p.waitForSelector('.med-gross img'); pruef('nach links wischen = nächstes', await nr() === '2', await nr());
    await zug([[120, 350]], [[300, 340]]); await p.waitForSelector('.med-gross img'); pruef('nach rechts wischen = vorheriges', await nr() === '1');
    await zug([[5, 350]], [[250, 350]]); pruef('Wischen vom Rand bleibt dem System', await nr() === '1' && await p.locator('.med-gross').count() === 1);
    const w = await breite();
    await zug([[170, 350], [220, 350]], [[95, 350], [295, 350]]); const g = await breite(); pruef('zwei Finger auseinander = größer', g > w * 2.5, [w, g]);
    await zug([[300, 350]], [[120, 350]]); pruef('vergrößert: Ziehen verschiebt, blättert nicht', await nr() === '1' && await breite() === g);
    await zug([[95, 350], [295, 350]], [[185, 350], [205, 350]]); pruef('zwei Finger zusammen = wieder normal', Math.abs(await breite() - w) < 2, await breite());
    await tippen(200, 350); await tippen(202, 351); await p.waitForTimeout(500); pruef('Doppeltipp = größer', await breite() > w * 2, await breite());
    await tippen(200, 350); await tippen(202, 351); await p.waitForTimeout(500); pruef('Doppeltipp = zurück', Math.abs(await breite() - w) < 2, await breite());
    pruef('Seite selbst nicht gezoomt', await p.evaluate(() => visualViewport.scale) === 1);
    await zug([[200, 250]], [[210, 420]]); pruef('nach unten wischen = schließen, Ordner bleibt', await p.locator('.med-gross').count() === 0 && await titel() === 'Urlaub');
    await p.click('[data-sicht="2"]'); await p.waitForFunction(() => document.querySelector('.med-gross video')?.currentTime > 0.2);
    await p.evaluate(() => { window.__v = document.querySelector('.med-gross video'); }); await zurueck();
    pruef('Zurück-Geste: Video aus, Ordner bleibt', await p.evaluate(() => __v.paused && !RB_MEDIEN.offen()) && await titel() === 'Urlaub');
    await p.click('[data-sicht="2"]'); await p.waitForSelector('.med-gross video'); await zug([[300, 300]], [[300, 302]]); await zug([[100, 300]], [[300, 300]]); pruef('Wischen über dem Video blättert', await nr() === '2', await nr());
    await p.click('.med-gross [data-zu]'); await p.waitForTimeout(350);
    await zurueck(); pruef('Zurück-Geste: ein Ordner höher', await titel() === 'Filme', await titel());
    await p.click('.med [data-zu]'); await p.waitForTimeout(350); pruef('Pfeil: ein Ordner höher', await titel() === 'Filme & Serien');
    await zurueck(); pruef('Zurück-Geste: Medien zu, App bleibt auf der Startseite', await p.locator('.med').count() === 0 && new URL(p.url()).pathname === '/' && !/#(medien|dateien|erinnerungen)/.test(p.url()), p.url());
    await p.click('a.modul[href="#medien"]'); await p.click('.med-nav a[href="#erinnerungen"]'); await p.waitForSelector('.eri [data-ordner="O"]'); await p.click('.eri [data-ordner="O"]'); await p.waitForSelector('.eri [data-i="0"]');
    await zurueck(); pruef('Erinnerungen: Zurück eine Ebene höher', await p.innerText('.eri h2') === 'Erinnerungen' && await p.locator('.eri [data-ordner="O"]').count() === 1);
    await zurueck(); pruef('Erinnerungen: dann zu', await p.locator('.eri').count() === 0 && await p.locator('.med').count() === 0);
    await p.click('a.modul[href="#medien"]'); await p.waitForSelector('.mu'); await zurueck(); pruef('Medien beginnt mit Musik (C235): Zurück schließt Medien ganz', await p.locator('.mu, .eri, .med').count() === 0 && new URL(p.url()).pathname === '/');
    pruef('Kein seitliches Überlaufen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); pruef('Keine Fehler', errs.length === 0, errs);
    await ctx.close();
  }));
  await b.close(); console.log(ok ? 'MEDIEN-GESTEN: BESTANDEN' : 'MEDIEN-GESTEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
