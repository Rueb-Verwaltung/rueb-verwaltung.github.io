// Start: Testseite auf Port 8780 wie bei ordner-test.js, dann: node tests/installieren-c101-test.js
// C101: Installationshilfe passend zu System und Browser; große Bildschirme und Bedienung nur mit Tastatur
const { chromium, devices } = require('playwright');
const HOST = process.env.SEITE || 'http://localhost:8780/';
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  const seite = async (opt, vorher) => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', ...opt });
    await ctx.route(/graph\.microsoft|microsoftonline|workers\.dev|openholidays/, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
    if (vorher) await ctx.addInitScript(vorher);
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
    await p.goto(HOST); await p.waitForTimeout(900); return p;
  };
  const W = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ', M = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ', L = 'Mozilla/5.0 (X11; Linux x86_64) ', A = 'Mozilla/5.0 (Linux; Android 14; SM-S911B) ';
  const CH = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
  const faelle = [
    ['Windows Edge', W + CH + ' Edg/140.0.0.0', 'Windows', true, /Diese Website als App installieren/],
    ['Windows Chrome', W + CH, 'Windows', true, /Seite als App installieren/],
    ['Windows Firefox', W.replace(') ', '; rv:140.0) ') + 'Gecko/20100101 Firefox/140.0', 'Windows', false, /Edge oder Chrome/],
    ['Mac Safari', M + 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', 'Mac', true, /Ablage.*Zum Dock hinzufügen/],
    ['Mac Safari alt', M + 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15', 'Mac', false, /zu alt/],
    ['Mac Chrome', M + CH, 'Mac', true, /Seite als App installieren/],
    ['Mac Firefox', M + 'Gecko/20100101 Firefox/140.0', 'Mac', false, /Chrome oder Edge/],
    ['Linux Chrome', L + CH, 'Linux', true, /Seite als App installieren/],
    ['Linux Firefox', L + 'Gecko/20100101 Firefox/140.0', 'Linux', false, /Chrome oder Edge/],
    ['Android Chrome', A + CH.replace('Safari', 'Mobile Safari'), 'Android', true, /Zum Startbildschirm hinzufügen/],
    ['Android Samsung', A + 'AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36', 'Android', true, /Seite hinzufügen zu/],
  ];
  const p = await seite({});
  for (const [n, ua, system, geht, text] of faelle) {
    const w = await p.evaluate((u) => installWeg(u, false), ua);
    pruef(`${n}: richtiger Weg`, w.system === system && w.geht === geht && text.test(w.weg), w);
  }
  const ip = await p.evaluate((u) => installWeg(u, true), devices['iPhone 13'].userAgent);
  pruef('iPhone Safari: Zum Home-Bildschirm', ip.geht && /Zum Home-Bildschirm/.test(ip.weg), ip);

  const s = await seite({ userAgent: faelle[3][1] });
  pruef('Starthilfe am Mac nennt „Zum Dock hinzufügen“ statt Startbildschirm', /Als App installieren[\s\S]*Zum Dock hinzufügen/.test(await s.textContent('#start-hilfe')), await s.textContent('#start-hilfe'));
  const an = await seite({ ...devices['Pixel 7'] });
  pruef('Starthilfe Android: Startbildschirm', /Auf den Startbildschirm legen/.test(await an.textContent('#start-hilfe')));

  await p.goto(HOST + '#mehr'); await p.waitForSelector('#m-install');
  pruef('Mehr: Karte mit Anleitung für dieses Gerät und alle anderen', /Linux:/.test(await p.textContent('#m-install')) && await p.locator('#m-install li').count() === 5);
  await p.focus('#m-install summary'); await p.keyboard.press('Enter');
  pruef('Karte lässt sich mit der Tastatur aufklappen', await p.isVisible('#m-install li'));
  for (const [w, h] of [[1024, 768], [1440, 900], [2560, 1440], [390, 844]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const a of ['#heute', '#mehr', '#ki']) {
      await p.evaluate((x) => { location.hash = x; }, a); await p.waitForTimeout(120);
      const m = await p.evaluate(() => ({ breit: document.documentElement.scrollWidth, fenster: innerWidth }));
      pruef(`${w} Pixel, ${a}: nichts ragt seitlich hinaus`, m.breit <= m.fenster, m);
    }
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  const t = await seite({}, () => localStorage.setItem('rb.starthilfeFertig', 'true')), ziele = new Set();
  for (let i = 0; i < 45; i++) {
    await t.keyboard.press('Tab');
    const z = await t.evaluate(() => { const e = document.activeElement; return !e || e === document.body ? '' : (e.getAttribute('href') || e.id || e.className || e.tagName) + ''; });
    if (z) ziele.add(z);
  }
  pruef('Tastatur: alle Module, Suche und Menü erreichbar', ['kalender/', 'familie/', 'realcash/', 'scan-eingang/'].every((x) => [...ziele].some((z) => z.endsWith(x))) && ziele.has('suche') && ziele.has('#mehr'), [...ziele]);
  pruef('Keine Fehler', ![p, s, an, t].some((x) => x.errs.length), [p, s, an, t].flatMap((x) => x.errs));
  if (process.env.BILD) { await p.goto(HOST + '#mehr'); await p.waitForSelector('#m-install'); await p.locator('#m-install details').evaluate((d) => { d.open = true; }); await p.locator('#m-install').screenshot({ path: process.env.BILD }); }
  await b.close(); console.log(ok ? 'ALLE BESTANDEN' : 'NICHT BESTANDEN'); process.exit(ok ? 0 : 1);
})();
