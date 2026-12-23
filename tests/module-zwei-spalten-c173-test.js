// C173: Module auf der Startseite in zwei Spalten, nur Symbol und Name, Reihenfolge nach Nutzung.
// Start: Testserver auf 8780, dann: node tests/module-zwei-spalten-c173-test.js   (Bilder nach $BILDER, falls gesetzt)
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; console.log('     ', JSON.stringify(info)); } };
  for (const [name, breite, design] of [['iPhone', 390, 'dunkel'], ['Android', 360, 'dunkel'], ['iPhone mini', 375, 'hell'], ['schmal', 320, 'hell'], ['Desktop', 1100, 'hell']]) {
    const ctx = await b.newContext({ ...devices['iPhone 13'], viewport: { width: breite, height: 844 }, locale: 'de-DE', serviceWorkers: 'block' });
    await ctx.route(/microsoft/, (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, json: {} }));
    await ctx.addInitScript((d) => { localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.design', JSON.stringify(d)); }, design);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/'); await p.waitForTimeout(1200);
    const m = await p.evaluate(() => [...document.querySelectorAll('.module a.modul')].map((a) => {
      const n = a.querySelector('.name'), r = a.getBoundingClientRect(), w = document.createRange(); w.selectNodeContents(n);
      return { name: n.textContent, x: Math.round(r.x), y: Math.round(r.y), h: r.height, zeilen: w.getClientRects().length, passt: n.scrollWidth <= n.clientWidth, unter: a.querySelector('.zweck').getBoundingClientRect().width };
    }));
    pruef(name + ': Reihenfolge', m.map((x) => x.name).join() === 'Büro,Kalender,Real Cash,Familie,Chat,Erinnerungen,Musik,Medien,Passwörter', m);
    pruef(name + ': zwei Spalten, paarweise nebeneinander', new Set(m.map((x) => x.x)).size === 2 && m[0].y === m[1].y && m[2].y > m[0].y, m);
    pruef(name + ': Namen einzeilig und vollständig', m.every((x) => x.zeilen === 1 && x.passt), m);
    pruef(name + ': Untertitel nicht sichtbar, Tippfläche mindestens 44 px', m.every((x) => x.unter <= 1 && x.h >= 44), m);
    pruef(name + ': Seite nicht breiter als das Display', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    pruef(name + ': keine JS-Fehler', !errs.length, errs);
    if (process.env.BILDER) { await p.locator('.titel-module').evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 20)); await p.waitForTimeout(200); await p.screenshot({ path: `${process.env.BILDER}/c173-${name}.png` }); }
    await ctx.close();
  }
  await b.close(); console.log(ok ? '\nZWEI SPALTEN: BESTANDEN' : '\nZWEI SPALTEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
