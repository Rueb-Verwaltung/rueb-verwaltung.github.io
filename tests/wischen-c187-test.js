// C187: Auf „Heute“ nach links/rechts wischen öffnet Kalender/Post (C198 getauscht), einstellbar unter „Mehr“ (echte Berührungen per CDP). Testserver auf 8780
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 600 }, hasTouch: true, isMobile: true, colorScheme: 'dark', serviceWorkers: 'block' }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  // Zielmodule nur als leere Seite: geprüft wird die Adresse
  await ctx.route((u) => u.port === '8780' && /^\/(kalender|scan-eingang|realcash|familie)\/$/.test(u.pathname), (r) => r.fulfill({ contentType: 'text/html', body: '<title>Modul</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>@view-transition{navigation:auto}</style>' }));
  await p.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const cdp = await ctx.newCDPSession(p), T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const start = async (h = '#heute') => { await p.goto('about:blank'); await p.goto('http://localhost:8780/' + h); await p.waitForTimeout(700); };
  const wisch = async ([x, y], [x2, y2], halten = 0, vorEnde) => {
    await T('touchStart', x, y); if (halten) await p.waitForTimeout(halten);
    for (let i = 1; i <= 8; i++) { await T('touchMove', x + (x2 - x) * i / 8, y + (y2 - y) * i / 8); await p.waitForTimeout(16); }
    if (vorEnde) await vorEnde(); await T('touchEnd'); await p.waitForTimeout(400);
  };
  const wo = () => { const u = new URL(p.url()); return u.pathname + u.hash; }, daheim = () => new URL(p.url()).pathname === '/';
  await start(); let s = '';
  await wisch([280, 250], [100, 258], 0, async () => { s = await p.innerText('.rb-blatt'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT }); });
  pruef('Nach links: Kalender, Seite hängt am Finger', wo() === '/kalender/#kalender' && s.trim() === 'Kalender', [wo(), s]);
  await p.goBack(); await p.waitForTimeout(500); pruef('Zurück führt wieder auf die Startseite', daheim(), wo());
  await start(); await wisch([120, 250], [280, 245]); pruef('Nach rechts: Post im Büro', wo() === '/scan-eingang/#post', wo());
  await start(); await wisch([200, 250], [230, 250], 0, () => p.waitForTimeout(200)); pruef('Kurzer Wisch öffnet nichts', daheim() && await p.locator('.rb-blatt:not(.rb-bereit)').count() === 0, wo());
  await wisch([200, 400], [230, 200]); pruef('Hochwischen scrollt nur', daheim() && await p.evaluate(() => scrollY) > 0, [wo(), await p.evaluate(() => scrollY)]);
  await start(); await wisch([8, 250], [200, 250]); pruef('Rand bleibt der Zurück-Geste', daheim(), wo());
  const f = await p.locator('#favoriten').boundingBox(); await wisch([300, f.y + f.height / 2], [100, f.y + f.height / 2]);
  pruef('Favoritenleiste scrollt weiter seitlich', daheim() && await p.evaluate(() => document.getElementById('favoriten').scrollLeft) > 0, wo());
  await start(); const m = await p.locator('.module a[href="kalender/"]').boundingBox(), n = await p.locator('.module a[href="scan-eingang/"]').boundingBox();
  await wisch([m.x + 90, m.y + 30], [n.x + 60, n.y + 30], 600);
  pruef('Festhalten verschiebt, öffnet nichts', daheim() && await p.locator('.module a').first().getAttribute('href') === 'kalender/', wo());
  await start('#ki'); await wisch([120, 250], [280, 250]); pruef('Unter „KI“ passiert nichts', daheim(), wo());
  await start('#mehr'); await p.selectOption('[data-wisch="links"]', 'realcash'); await p.selectOption('[data-wisch="rechts"]', 'aus');
  if (process.env.SHOT) { await p.locator('#wisch-wahl').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SHOT.replace('.png', '-mehr.png') }); }
  await start(); await wisch([120, 250], [280, 250]); pruef('„Aus“ schaltet die Richtung ab', daheim(), wo());
  await wisch([280, 250], [120, 250]); pruef('Eigene Wahl gilt nach Neustart', wo() === '/realcash/', wo());
  await start('#mehr'); pruef('Auswahl wird angezeigt', await p.inputValue('[data-wisch="rechts"]') === 'aus' && await p.inputValue('[data-wisch="links"]') === 'realcash');
  pruef('Keine Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'WISCHEN: BESTANDEN' : 'WISCHEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
