// C185: Version und Stand der gesamten App oben rechts, kein Stand je Modul mehr (alles gemockt). Testserver auf 8780
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const ctx = await b.newContext({ viewport: { width: 320, height: 700 }, timezoneId: 'Europe/Berlin', colorScheme: 'dark', serviceWorkers: 'block' }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let weg = false, kalV = 5;
  await ctx.route('https://graph.microsoft.com/**', (r) => /(Startseite|Rüb Cockpit):\/children/.test(decodeURIComponent(r.request().url()))
    ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ value: [{ id: 'X', name: 'kalender.json', file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/k.json' }] }) })
    : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ format: 'rueb-cockpit', version: 1, modul: 'kalender', name: 'Kalender', stand: '2026-01-01T10:00:00Z', eintraege: [] }) }));
  await ctx.route((u) => u.port === '8780' && /^\/(kalender|scan-eingang|realcash|familie|passwoerter)\/$/.test(u.pathname), (r) => {
    if (weg) return r.abort();
    const kal = r.request().url().includes('/kalender/');
    r.fulfill({ contentType: 'text/html', headers: { 'last-modified': kal ? 'Sat, 05 Jan 2030 11:05:00 GMT' : 'Tue, 01 Jan 2030 08:00:00 GMT' }, body: `<link rel="stylesheet" href="app.css?v=2"><script src="app.js?v=${kal ? kalV : 1}"></script><script src="ohne.js"></script>` });
  });
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const start = async () => { await p.goto('http://localhost:8780/?' + Math.random() + '#heute'); await p.waitForTimeout(1500); return p.innerText('#app-stand'); };
  let t = await start();
  const eigene = await p.evaluate(() => [...document.querySelectorAll('script[src]')].reduce((n, e) => n + Number(e.getAttribute('src').match(/v=(\d+)/)?.[1] || 0), 0));
  pruef('Version zählt Startseite und alle fünf Module', t.includes('Version ' + (eigene + 7 + 3 * 4)), { t, eigene });
  pruef('Stand ist die jüngste Veröffentlichung in Ortszeit', /Stand .*0?5\.0?1\..* 12:05/.test(t), t);
  pruef('Kein Stand je Modul mehr', !/Kalender: Stand|bitte Modul öffnen/.test(await p.innerText('main')));
  const k = await p.locator('#app-stand').boundingBox(), h = await p.locator('h1').boundingBox();
  pruef('Rechts neben dem Titel, ohne Überlappung (320 px)', k.x >= h.x + h.width && k.x + k.width <= 305 && h.height < 40, { k, h });
  kalV = 6; pruef('Änderung in einem Modul erhöht die Version', (await start()).includes('Version ' + (eigene + 20)));
  // Langsames Skript nach cockpit.js: Die Modulseiten sind fertig, bevor die Startseite ganz gelesen ist
  await p.evaluate(() => localStorage.removeItem('rb.appStand'));
  await ctx.route((u) => u.port === '8780' && u.pathname === '/chat.js', async (r) => { await new Promise((x) => setTimeout(x, 900)); await r.continue(); });
  t = await start(); pruef('Langsames Laden: alle Skripte gezählt', t.includes('Version ' + (eigene + 20)), { t, eigene });
  weg = true; pruef('Ohne Netz bleibt der letzte Wert', (await start()).includes('Version ' + (eigene + 20)));
  pruef('Keine Fehler', !errs.length, errs);
  if (process.env.SHOT) { await p.setViewportSize({ width: 390, height: 844 }); await p.screenshot({ path: process.env.SHOT }); }
  await b.close(); console.log(ok ? 'APP-STAND: BESTANDEN' : 'APP-STAND: FEHLER'); process.exit(ok ? 0 : 1);
})();
