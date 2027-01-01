// C180: Module und Favoriten durch Festhalten verschieben, mit echten Berührungen (CDP). Testserver auf 8780
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark', serviceWorkers: 'block' }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const cdp = await ctx.newCDPSession(p), T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const start = async () => { await p.goto('http://localhost:8780/?' + Math.random() + '#heute'); await p.waitForTimeout(1200); await p.evaluate(() => document.querySelector('.titel-module').scrollIntoView()); await p.waitForTimeout(200); };
  const mod = () => p.$$eval('.module .name', (l) => l.map((e) => e.textContent)), fav = () => p.$$eval('#favoriten a', (l) => l.map((e) => e.textContent));
  const mitte = async (s) => { const r = await p.locator(s).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const ziehen = async (von, nach, halten = 600) => {
    await T('touchStart', ...von); await p.waitForTimeout(halten);
    for (let i = 1; i <= 12; i++) { await T('touchMove', von[0] + (nach[0] - von[0]) * i / 12, von[1] + (nach[1] - von[1]) * i / 12); await p.waitForTimeout(25); }
    await p.waitForTimeout(80); if (process.env.SHOT && halten > 400) await p.screenshot({ path: process.env.SHOT });
    await T('touchEnd'); await p.waitForTimeout(250);
  };
  const M = (h) => `.module a[href="${h}"]`;
  await start(); const m0 = await mod(), f0 = await fav(), url = p.url();
  await ziehen(await mitte(M('realcash/')), await mitte(M('scan-eingang/')));
  let m = await mod(); pruef('Modul nach vorn gezogen, Rest rückt nach', m.join() === ['Finanzen', 'Büro', 'Kalender', ...m0.slice(3)].join(), m);
  pruef('Loslassen öffnet das Modul nicht', p.url() === url, p.url());
  await ziehen(await mitte(M('realcash/')), await mitte(M('familie/')));
  m = await mod(); pruef('Modul nach hinten gezogen', m.slice(0, 4).join() === 'Büro,Kalender,Familie,Finanzen', m);
  await start(); pruef('Reihenfolge bleibt nach Neustart', (await mod()).join() === m.join(), await mod());
  // C256: dieselbe Reihenfolge in „Alle Bereiche“, auch dort durch Festhalten zu ändern
  const ber = () => p.$$eval('#bereiche .b-modul', (l) => l.map((e) => e.textContent)), Z = (h) => `#bereiche .b-zeile[data-modul="${h}"] .b-modul`;
  const rolle = (h) => p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), Z(h)).then(() => p.waitForTimeout(200));
  pruef('„Alle Bereiche“ folgt den Kacheln', (await ber()).join() === m.join(), await ber());
  await p.click('#bereiche > summary'); await rolle('familie/'); await ziehen(await mitte(Z('realcash/')), await mitte(Z('kalender/')));
  let n = await ber(); pruef('In „Alle Bereiche“ gezogen: Finanzen vor Kalender', n.slice(0, 4).join() === 'Büro,Finanzen,Kalender,Familie', n);
  pruef('Die Kacheln folgen sofort', (await mod()).join() === n.join(), await mod());
  pruef('Loslassen öffnet nichts', new URL(p.url()).pathname === '/', p.url());
  await start(); pruef('Auch das bleibt nach Neustart', (await mod()).join() === n.join() && (await ber()).join() === n.join(), await mod());
  await ziehen(await mitte(M('realcash/')), await mitte(M('familie/'))); pruef('Zurückgezogen', (await mod()).join() === m.join() && (await ber()).join() === m.join(), await mod());
  await p.setViewportSize({ width: 390, height: 600 }); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
  const y0 = await p.evaluate(() => scrollY); await ziehen([200, 400], [200, 250], 30);
  pruef('Wischen über den Modulen scrollt und verschiebt nicht', (await mod()).join() === m.join() && await p.evaluate(() => scrollY) > y0, [y0, await p.evaluate(() => scrollY)]);
  await p.setViewportSize({ width: 390, height: 844 });
  await start(); const a = await mitte('#favoriten a:nth-child(1)'), r3 = await p.locator('#favoriten a:nth-child(2)').boundingBox();
  await ziehen(a, [r3.x + r3.width - 6, a[1]]);
  let f = await fav(); pruef('Favorit verschoben', f.join() === [f0[1], f0[0], ...f0.slice(2)].join(), { f0, f });
  await start(); pruef('Favoriten bleiben nach Neustart', (await fav()).join() === f.join(), await fav());
  const c = await mitte('#favoriten a:nth-child(2)'); await ziehen(c, [(await p.locator('#favoriten a:nth-child(1)').boundingBox()).x + 6, c[1]]);
  pruef('Favorit wieder nach vorn', (await fav()).join() === f0.join(), await fav());
  await p.evaluate(() => { const l = JSON.parse(localStorage.getItem('rb.modulReihe')); localStorage.setItem('rb.modulReihe', JSON.stringify(l.filter((x) => x !== 'kalender/'))); });
  await start(); m = await mod(); pruef('Unbekanntes (neues) Modul erscheint hinten, keins fehlt', m.length === m0.length && m[m.length - 1] === 'Kalender', m);
  await p.touchscreen.tap(...await mitte(M('#chat'))); await p.waitForTimeout(500); pruef('Kurz tippen öffnet weiterhin', p.url().endsWith('#chat'), p.url());
  pruef('Keine Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'VERSCHIEBEN: BESTANDEN' : 'VERSCHIEBEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
