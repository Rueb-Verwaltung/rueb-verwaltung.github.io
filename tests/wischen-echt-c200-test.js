// C200: Auf dem Blatt stehen beim Wischen die echten Inhalte (letztes Bild der Seite), das Büro nur bis zum Schließen der App.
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
      if (location.protocol === 'about:' || localStorage.getItem('test.ab')) return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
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
    const { ctx, p, errs, wisch, auf, wo } = await seite(); await auf('kalender/#kalender'); await p.waitForTimeout(1800); await auf('scan-eingang/#post'); await p.waitForTimeout(1800);
    const keys = () => p.evaluate(() => [Object.keys(localStorage), Object.keys(sessionStorage)].map((l) => l.filter((k) => k.startsWith('rb.bild:'))));
    let k = await keys(); pr('Kalender auf dem Gerät, Büro nur in der Sitzung', k[0].includes('rb.bild:/kalender/#kalender') && !k[0].some((x) => x.includes('scan')) && k[1].includes('rb.bild:/scan-eingang/#post'), k);
    await auf(''); await p.waitForTimeout(2000); pr('Startseite: beide Ziele fertig gezeichnet', await p.locator('.rb-blatt.rb-bereit iframe').count() === 2);
    const im = () => p.evaluate(() => { const f = document.querySelector('.rb-blatt:not(.rb-bereit) iframe'), d = f?.contentDocument, q = (s) => d?.querySelector(s), l = (s) => { const r = q(s)?.getBoundingClientRect(); return r && [r.left, r.top, r.width, r.height].map(Math.round); };
      return d && { titel: q('.kal-titel')?.textContent, kacheln: d.querySelectorAll('a.modul').length, skripte: d.scripts.length, meldung: d.querySelectorAll('[role=status]').length, gitter: l('#k-gitter'), kopf: l('.kopf h1'), unten: l('#unten'), schrift: d.fonts.check('600 22px Barlow') }; });
    let a = null; await wisch(330, 130, 300, { vorEnde: async () => { await p.waitForTimeout(80); a = await im(); if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/echt-hin.png' }); } });
    await p.waitForSelector('#k-gitter'); await p.waitForTimeout(600);
    const e = await p.evaluate(() => { const l = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); }; return { titel: document.querySelector('.kal-titel').textContent, gitter: l('#k-gitter'), kopf: l('.kopf h1'), unten: l('#unten') }; });
    pr('Blatt zeigt den echten Kalender, ohne Skripte', a && a.titel === e.titel && a.skripte === 0 && a.meldung === 0, a); pr('Nichts springt beim Wechsel: Lage auf 1 px gleich', a && ['gitter', 'kopf', 'unten'].every((x) => a[x]?.every((v, i) => Math.abs(v - e[x][i]) <= 1)), [a, e]);
    if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/echt-da.png' });
    await p.waitForTimeout(1500); let h = null; await wisch(100, 130, 30, { vorEnde: async () => { await p.waitForTimeout(150); h = await im(); } }); pr('Zurück: echte Startseite mit Kacheln', h && h.kacheln > 4 && h.skripte === 0, h);
    pr('Abgebrochen: Bild bleibt bereit', wo().startsWith('/kalender/') && await p.locator('.rb-blatt.rb-bereit iframe').count() === 1);
    await p.locator('#k-vor').click(); const v = await p.evaluate(() => localStorage.getItem('rb.bild:/kalender/#kalender')); await p.waitForTimeout(2000); pr('Anderer Monat wird nicht gemerkt', v === await p.evaluate(() => localStorage.getItem('rb.bild:/kalender/#kalender')));
    await p.evaluate(() => { localStorage.setItem('test.ab', '1'); ['rb', 'ka', 'se', 'fa', 'rc'].forEach((x) => localStorage.removeItem(x + '.token')); }); await auf(''); await p.waitForTimeout(1200); k = await keys(); pr('Nach dem Abmelden sind alle Bilder weg', !k[0].length && !k[1].length && await p.locator('.rb-blatt').count() === 0, k);
    pr('Keine JS-Fehler', !errs.length, errs); await ctx.close();
  }, async () => {
    const { ctx, p, errs, wisch, auf, wo } = await seite(); await auf(''); let s = 0; await wisch(300, 120, 300, { vorEnde: async () => { s = await p.locator('.rb-blatt i').count(); } }); pr('Ohne Bild: Platzhalter, öffnet trotzdem', s === 3 && wo() === '/kalender/#kalender', [s, wo()]);
    // Ruhe: keine Endlosschleife beim Merken
    await p.waitForTimeout(2500); const n = await p.evaluate(async () => { let z = 0; const o = new MutationObserver((l) => { z += l.length; }); o.observe(document.body, { childList: true, subtree: true }); await new Promise((r) => setTimeout(r, 3000)); return z; }); pr('Im Ruhezustand keine laufenden Änderungen', n < 5, n);
    pr('Ohne Bild: keine JS-Fehler', !errs.length, errs); await ctx.close();
  }].map((f) => f()));
  await b.close(); console.log(ok ? '\nWISCHEN C200: BESTANDEN' : '\nWISCHEN C200: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch', e.message); process.exit(1); });
