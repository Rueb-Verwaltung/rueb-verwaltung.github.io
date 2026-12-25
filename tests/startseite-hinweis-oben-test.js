// Hinweis nach „Zurück“ auf der Startseite: oben, verdeckt Suche und Favoriten nicht, weg per Kreuz, Wischen oder von selbst.
// Echtes Zurück im Verlauf, echte Berührungen per CDP, Daten erfunden. Testserver auf 8780. Bilder nach $BILDER, falls gesetzt.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('     ', JSON.stringify(i ?? null).slice(0, 400)); } };
  await Promise.all([['dunkel', { colorScheme: 'dark' }], ['hell', { colorScheme: 'light' }], ['wenig Bewegung', { colorScheme: 'dark', reducedMotion: 'reduce' }]].map(async ([art, extra]) => {
    const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'de-DE', serviceWorkers: 'block', ...extra });
    await ctx.route(/openholidays|login\.microsoft|workers\.dev/, (r) => r.fulfill({ status: 404, body: '' }));
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = r.request().url(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      return u.includes('/children') || u.includes('/me/m') ? json({ value: [] }) : json({}, 404);
    });
    await ctx.addInitScript((hell) => {
      if (location.protocol === 'about:') return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
      for (const k of ['ka', 'rb', 'se', 'fa', 'rc']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('rb.design', hell ? '"hell"' : '"dunkel"');
    }, art === 'hell');
    const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message)); const cdp = await ctx.newCDPSession(p);
    const T = (type, ...punkte) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: punkte.map(([x, y], id) => ({ x, y, id })) });
    const wisch = async (x, x2, y, vorEnde) => { await T('touchStart', [x, y]); for (let i = 1; i <= 6; i++) { await T('touchMove', [x + (x2 - x) * i / 6, y]); await p.waitForTimeout(16); } if (vorEnde) await vorEnde(); await T('touchEnd'); };
    const h = p.locator('#rb-oben'), da = () => h.isVisible(), verschoben = () => h.evaluate((e) => Math.round(e.getBoundingClientRect().left) - 12);
    const zurueck = async () => { await p.goBack().catch(() => {}); await h.waitFor({ state: 'visible' }).catch(() => {}); };
    const daheim = () => new URL(p.url()).pathname === '/' && p.evaluate(() => window.SELBE === 1);
    const pruef = (n, c, i) => pr(`${art}: ${n}`, c, i);

    await p.goto('http://localhost:8780/'); await p.waitForTimeout(1500); await p.evaluate(() => { window.SELBE = 1; });
    pruef('Ohne Zurück kein Hinweis', await h.count() === 0);
    await zurueck(); pruef('Nach Zurück ist der Hinweis da', await da());
    const l = await p.evaluate(() => { const r = (s) => { const q = document.querySelector(s).getBoundingClientRect(); return { oben: q.top, unten: q.bottom, links: q.left, rechts: q.right, hoch: q.height }; }; return { h: r('#rb-oben'), x: r('#rb-oben button'), suche: r('#suche-feld'), fav: r('#favoriten') }; });
    const frei = (a, c) => c.hoch > 0 && (a.unten <= c.oben || a.oben >= c.unten);
    pruef('Hinweis steht am oberen Rand', l.h.oben >= 0 && l.h.oben <= 20 && l.h.unten < 120, l);
    pruef('Suchfeld und Favoriten sind sichtbar und frei', frei(l.h, l.suche) && frei(l.h, l.fav), l);
    pruef('Kreuz sitzt oben rechts, mindestens 44 px', Math.abs(l.x.rechts - l.h.rechts) < 1 && Math.abs(l.x.oben - l.h.oben) < 1 && l.x.hoch >= 44, l);
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/hinweis-${art.replace(' ', '-')}.png` });

    if (!await da()) await zurueck();
    await p.touchscreen.tap(l.x.rechts - 24, l.x.oben + 24); await p.waitForTimeout(100); pruef('Kreuz schließt', !await da() && await daheim());

    const y = Math.round((l.h.oben + l.h.unten) / 2);
    for (const [name, von, bis] of [['links', 280, 120], ['rechts', 100, 260]]) {
      await zurueck(); let weg = 0; await wisch(von, bis, y, async () => { weg = await verschoben(); });
      pruef(`Wischen nach ${name}: folgt dem Finger`, Math.abs(weg - (bis - von)) <= 2, weg);
      await p.waitForTimeout(400); pruef(`Wischen nach ${name} schließt, ohne die Seite zu wechseln`, !await da() && await daheim(), p.url());
      await p.waitForTimeout(700); pruef(`Wischen nach ${name}: auch danach noch Startseite`, await daheim(), p.url());
      await zurueck(); const s = await h.evaluate((e) => [getComputedStyle(e).opacity, Math.round(e.getBoundingClientRect().left)]);
      pruef(`Nach dem Wegwischen (${name}) wieder richtig da`, await da() && s[0] === '1' && s[1] === 12, s);
      await h.locator('button').tap();
    }

    await zurueck(); await wisch(180, 210, y); await p.waitForTimeout(300);
    pruef('Kurzes Anwischen federt zurück', await da() && await verschoben() === 0 && await h.evaluate((e) => getComputedStyle(e).opacity) === '1', await verschoben());
    await p.waitForTimeout(2000); pruef('Danach verschwindet er von selbst', !await da());

    await zurueck(); await T('touchStart', [180, y]); await p.waitForTimeout(2300); pruef('Finger liegt auf: bleibt stehen', await da());
    await T('touchStart', [180, y], [60, y]); await T('touchMove', [180, y], [90, y]); await p.waitForTimeout(50);
    pruef('Zweiter Finger verschiebt nichts', await verschoben() === 0, await verschoben());
    await T('touchEnd'); await p.waitForTimeout(2200); pruef('Losgelassen: Zeit läuft weiter', !await da());

    await zurueck(); await p.waitForTimeout(1000); const noch = await da(); await p.waitForTimeout(1300);
    pruef('Bleibt kurz stehen und verschwindet von selbst in gut 2 s', noch && !await da(), noch);
    await zurueck(); await zurueck(); pruef('Mehrfach Zurück bleibt auf der Startseite, nur ein Hinweis', await daheim() && await h.count() === 1);
    pruef('Keine JS-Fehler', !errs.length, errs); await ctx.close();
  }));
  await b.close(); console.log(ok ? '\nHINWEIS OBEN: BESTANDEN' : '\nHINWEIS OBEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch', e.message); process.exit(1); });
