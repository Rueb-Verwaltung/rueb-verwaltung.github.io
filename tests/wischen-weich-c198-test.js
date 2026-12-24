// C198: Wischen folgt dem Finger, aus allen Modulen zurück zur Startseite, eigene Wischgesten der Module bleiben.
// Echte Berührungen per CDP, Daten erfunden. Testserver auf 8780. Bilder nach $BILDER, falls gesetzt.
const { chromium } = require('playwright');
const rc = require('./rc-demo.json');
const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('     ', JSON.stringify(i ?? null).slice(0, 400)); } };
  const kal = { version: 1, verlauf: [], export: null, archiv: [], termine: [], aufgaben: [...Array(4)].map((_, i) => ({ id: 'a' + i, titel: 'Aufgabe ' + i, faellig: tag(i), person: 'Peter', bereich: '' })) };
  const fam = { version: 1, listen: [{ id: 'l1', name: 'Einkauf', punkte: [] }], karten: [], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], maengel: [] };
  const seite = async (extra = {}) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true, locale: 'de-DE', colorScheme: 'dark', serviceWorkers: 'block', ...extra });
    await ctx.route(/openholidays|login\.microsoft|workers\.dev/, (r) => r.fulfill({ status: 404, body: '' }));
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      const d = /(kalender|familie|realcash)-daten\.json\?/.exec(u); if (d) return json({ id: d[1], eTag: 'e1', lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/' + d[1] });
      if (r.request().method() === 'PUT') return json({ id: 'f', eTag: 'e2' });
      if (u.includes('/children') || u.includes('search(') || u.includes('/me/m')) return json({ value: [] });
      return json({}, 404);
    });
    await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ kalender: kal, familie: fam, realcash: rc }[r.request().url().split('/').pop()]) }));
    await ctx.addInitScript((h) => {
      if (location.protocol === 'about:') return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
      for (const k of ['ka', 'rb', 'se', 'fa', 'rc']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('se.konto', JSON.stringify({ name: 'T', mail: 't@x.test' })); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.export', '"0"'); localStorage.setItem('ka.cockpitTag', JSON.stringify(h)); localStorage.setItem('rb.starthilfeFertig', 'true');
      addEventListener('pagereveal', (e) => setTimeout(() => { window.WECHSEL = document.documentElement.className; }));
    }, tag(0));
    const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message)); const cdp = await ctx.newCDPSession(p);
    const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const wisch = async (x, x2, y, { vorEnde, schritte = 8, pause = 16 } = {}) => { await T('touchStart', x, y); for (let i = 1; i <= schritte; i++) { await T('touchMove', x + (x2 - x) * i / schritte, y); await p.waitForTimeout(pause); } if (vorEnde) await vorEnde(); await T('touchEnd'); await p.waitForTimeout(900); };
    const auf = async (u) => { await p.goto('about:blank'); await p.goto('http://localhost:8780/' + u); await p.waitForTimeout(1300); };
    return { ctx, p, errs, wisch, auf, wo: () => { const u = new URL(p.url()); return u.pathname + u.hash; } };
  };
  await Promise.all([async () => {
    const { ctx, p, errs, wisch, auf, wo } = await seite(); await auf('');
    // Blatt folgt dem Finger
    const lagen = []; await wisch(300, 160, 300, { schritte: 7, vorEnde: async () => { await p.waitForTimeout(50); lagen.push(await p.evaluate(() => Math.round(document.querySelector('.rb-blatt').getBoundingClientRect().left))); if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/wisch-hin.png' }); } });
    pr('Blatt hängt am Finger', Math.abs(lagen[0] - (390 - 120)) <= 2, lagen); pr('Links = Kalender', wo() === '/kalender/#kalender', wo());
    const w = await p.evaluate(() => window.WECHSEL); await p.waitForSelector('#k-gitter');
    // Monat blättert, führt nicht zur Startseite
    const titel = () => p.innerText('.kal-titel'), m0 = await titel(), k = await p.locator('#k-gitter').boundingBox();
    await wisch(120, 300, k.y + 100); const m1 = await titel(); pr('Kalender: Monat blättert zurück', wo().startsWith('/kalender/') && m1 !== m0, [m0, m1]);
    await wisch(300, 120, k.y + 100); pr('Kalender: und wieder vor', await titel() === m0);
    await wisch(120, 145, k.y + 100, { vorEnde: () => p.waitForTimeout(120) }); pr('Kalender: kurzer Wisch gleitet zurück', await titel() === m0 && await p.evaluate(() => !document.querySelector('#k-gitter').style.transform));
    // Kopf und Leiste unten: zurück
    await wisch(100, 300, 30, { vorEnde: async () => { if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/wisch-her.png' }); } }); pr('Kalender: am Kopf nach rechts zurück', wo().startsWith('/') && new URL(p.url()).pathname === '/', wo());
    pr('Startseite ohne Reste', await p.locator('.rb-blatt:not(.rb-bereit),.rb-dunkel').count() === 0);
    await auf('kalender/#aufgaben'); await wisch(100, 300, 735); pr('Kalender: auf dem Menü unten zurück', new URL(p.url()).pathname === '/', wo());
    await auf('kalender/#aufgaben'); const z = await p.locator('.a-zeile').first().boundingBox(); await wisch(100, 260, z.y + 20); pr('Aufgabe nach rechts hakt ab, bleibt im Kalender', wo().startsWith('/kalender/'), wo());
    pr('Kalender: keine JS-Fehler', !errs.length, errs); await ctx.close();
  }, async () => {
    const { ctx, p, errs, wisch, auf, wo } = await seite(); await auf(''); const daheim = () => new URL(p.url()).pathname === '/';
    await wisch(100, 280, 300); pr('Rechts = Post', wo() === '/scan-eingang/#post', wo());
    await p.waitForTimeout(600); await wisch(280, 100, 330); pr('Post: Gegenwisch nach links zurück', daheim(), wo());
    await auf('scan-eingang/#post'); await wisch(100, 280, 330); pr('Post: nach rechts zurück', daheim(), wo());
    await auf('familie/#listen'); await wisch(100, 280, 400); pr('Familie: nach rechts zurück', daheim(), wo());
    await auf('familie/#listen'); await wisch(100, 125, 400, { vorEnde: () => p.waitForTimeout(150) }); pr('Kurzer Wisch: bleibt, Blatt gleitet weg', wo() === '/familie/#listen' && await p.locator('.rb-blatt:not(.rb-bereit)').count() === 0, wo());
    await wisch(100, 160, 400, { schritte: 3, pause: 8 }); pr('Schneller kurzer Schwung reicht', daheim(), wo());
    await auf('familie/#listen'); await wisch(100, 300, 400, { vorEnde: async () => { await p.evaluate(() => 1); } }); await p.goBack().catch(() => {}); await p.waitForTimeout(700); pr('Handy-Zurück danach: kein hängendes Blatt', await p.locator('.rb-blatt:not(.rb-bereit)').count() === 0);
    await auf('realcash/#plan'); await wisch(100, 300, 300); pr('Real Cash: wechselt zuerst den Bereich', wo() === '/realcash/#heute', wo());
    await wisch(100, 300, 300); pr('Real Cash: vom ersten Bereich zurück', daheim(), wo());
    await auf('realcash/#plan'); await wisch(100, 300, 30); pr('Real Cash: am Kopf immer zurück', daheim(), wo());
    pr('Übrige Module: keine JS-Fehler', !errs.length, errs); await ctx.close();
  }, async () => {
    const { ctx, p, errs, wisch, auf, wo } = await seite({ reducedMotion: 'reduce' }); await auf(''); await wisch(300, 100, 300); pr('Weniger Bewegung: öffnet trotzdem', wo() === '/kalender/#kalender', wo());
    await p.route('**/familie/**', (r) => r.abort()); await auf('#heute'); await p.evaluate(() => { localStorage.setItem('rb.wischen', JSON.stringify({ links: 'aus' })); }); await auf('#heute'); await wisch(300, 100, 300); pr('„Aus“: kein Blatt, bleibt', wo() === '/#heute', wo());
    pr('Ruhig: keine JS-Fehler', !errs.length, errs); await ctx.close();
  }].map((f) => f()));
  await b.close(); console.log(ok ? '\nWISCHEN C198: BESTANDEN' : '\nWISCHEN C198: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch', e.message); process.exit(1); });
