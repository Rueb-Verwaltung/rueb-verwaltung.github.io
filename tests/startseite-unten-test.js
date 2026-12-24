// C137: Menü (Heute/KI/Mehr) und Favoriten liegen unten in Daumennähe, nichts wird verdeckt.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('     ', JSON.stringify(i)); } };
  for (const [name, breite, hell] of [['Pixel', 412, 0], ['schmal', 340, 1]]) {
    const ctx = await b.newContext({ ...devices['Pixel 7'], viewport: { width: breite, height: 800 }, locale: 'de-DE', serviceWorkers: 'block' });
    await ctx.route(/microsoft/, (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, json: {} }));
    await ctx.addInitScript((h) => { localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.design', h ? '"hell"' : '"dunkel"'); localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); }, hell);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/'); await p.waitForTimeout(1200);
    const k = (s) => p.locator(s).first().boundingBox();
    if (process.env.BILD) await p.screenshot({ path: `${process.env.BILD}/start-${name}.png` });
    const nav = await k('.reiter'), fav = await k('#favoriten'), mik = await k('#rb-mikro'), such = await k('#suche');
    pr(name + ': Menü am unteren Rand', nav.y + nav.height >= 796, nav);
    pr(name + ': Favoriten direkt über dem Menü, eine Zeile', fav.y + fav.height <= nav.y + 1 && fav.height < 64, { fav, nav });
    pr(name + ': Mikrofon fest rechts neben dem Suchfeld (C184)', Math.abs(mik.y - such.y) < 2 && mik.x >= such.x + such.width && mik.y + mik.height <= fav.y + 1, { mik, such, fav });
    pr(name + ': Seite nicht breiter als das Display', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 0);
    await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForTimeout(200);
    const letzt = await p.locator('a.modul').last().boundingBox();
    pr(name + ': letztes Modul über der Leiste erreichbar', letzt.y + letzt.height <= fav.y, { letzt, fav });
    await p.click('.reiter a[data-ansicht="mehr"]'); await p.waitForTimeout(400);
    pr(name + ': Mehr öffnet, Favoriten nur auf Heute', await p.isVisible('#mehr') && !await p.isVisible('#favoriten'), 0);
    await p.click('.reiter a[data-ansicht="ki"]'); await p.waitForTimeout(400); pr(name + ': KI öffnet', await p.isVisible('#ki'), 0);
    await p.click('.reiter a[data-ansicht="heute"]'); await p.waitForTimeout(400); pr(name + ': Heute öffnet', await p.isVisible('#favoriten'), 0);
    pr(name + ': keine JS-Fehler', !errs.length, errs);
    await ctx.close();
  }
  await b.close(); console.log(ok ? 'STARTSEITE UNTEN: BESTANDEN' : 'STARTSEITE UNTEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
