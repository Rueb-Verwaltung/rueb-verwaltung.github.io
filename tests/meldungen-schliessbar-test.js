// Kurze Meldungen überall gleich schließbar (RB_MELDUNG in gemeinsam.js): Kreuz, Wischen, Dauer, „Rückgängig“, Update-Leiste.
// Echte Berührungen per CDP, Daten erfunden. Testserver auf 8780. Bilder nach $BILDER, falls gesetzt.
const { chromium } = require('playwright');
const rc = require('./rc-demo.json');
const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('     ', JSON.stringify(i ?? null).slice(0, 400)); } };
  const fam = { version: 1, listen: [{ id: 'l1', name: 'Einkauf', punkte: [] }], karten: [], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], maengel: [] };
  const seite = async (pfad, hell) => {
    const kal = { version: 1, verlauf: [], export: null, archiv: [], termine: [], aufgaben: [1, 2, 3, 4].map((i) => ({ id: 'a' + i, titel: 'Aufgabe ' + i, faellig: tag(0), person: 'Peter', bereich: '' })) };
    const ctx = await b.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'de-DE', serviceWorkers: 'block', colorScheme: hell ? 'light' : 'dark' });
    const puts = [], zustand = { neu: 0, spaet: 0 };   // spaet: so viele ms kommt die nächste erste Versionsabfrage nach dem Laden später an
    await ctx.route(/openholidays|login\.microsoft|workers\.dev/, (r) => r.fulfill({ status: 404, body: '' }));
    await ctx.route((u) => u.port === '8780' && u.search.includes('pruefen='), async (r) => { const warte = zustand.abfrage === 1 ? zustand.spaet : 0; if (zustand.abfrage) zustand.abfrage--; const a = await r.fetch(); let t = await a.text(); if (warte) await new Promise((f) => setTimeout(f, warte)); if (zustand.neu) t = t.replace(/(app|cockpit|ui)\.js\?v=\d+/, '$1.js?v=' + (900 + zustand.neu)); r.fulfill({ response: a, body: t }); });
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (r.request().method() === 'PUT') { puts.push(u); if (/kalender-daten\.json/.test(u) && !/Sicherung/.test(u)) Object.assign(kal, JSON.parse(r.request().postData())); return json({ id: 'f', eTag: 'e' + puts.length }); }
      const d = /(kalender|familie|realcash)-daten\.json\?/.exec(u); if (d) return json({ id: d[1], eTag: 'e1', lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/' + d[1] });
      return u.includes('/children') || u.includes('search(') || u.includes('/me/m') ? json({ value: [] }) : json({}, 404);
    });
    await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ kalender: kal, familie: fam, realcash: rc }[r.request().url().split('/').pop()]) }));
    await ctx.addInitScript(([h, hell]) => {
      if (location.protocol === 'about:') return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
      for (const k of ['ka', 'rb', 'se', 'fa', 'rc']) { localStorage.setItem(k + '.token', t); localStorage.setItem(k + '.design', hell ? '"hell"' : '"dunkel"'); }
      localStorage.setItem('se.konto', JSON.stringify({ name: 'T', mail: 't@x.test' })); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('ka.export', '"0"'); localStorage.setItem('ka.cockpitTag', JSON.stringify(h)); localStorage.setItem('rb.starthilfeFertig', 'true');
    }, [tag(0), !!hell]);
    const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message)); const cdp = await ctx.newCDPSession(p);
    const T = (type, ...q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q.map(([x, y], id) => ({ x, y, id })) });
    const wisch = async (sel, weg, vorEnde) => { const r = await p.locator(sel).boundingBox(), x = r.x + (weg > 0 ? 20 : Math.min(r.width / 2, 110)), y = r.y + r.height / 2; await T('touchStart', [x, y]); for (let i = 1; i <= 6; i++) { await T('touchMove', [x + weg * i / 6, y]); await p.waitForTimeout(16); } if (vorEnde) await vorEnde(r); await T('touchEnd'); };
    await p.goto('http://localhost:8780/' + pfad); await p.waitForTimeout(2000); await p.evaluate(() => { window.SELBE = 1; });
    return { ctx, p, errs, puts, zustand, wisch, T, kal, selbe: () => p.evaluate(() => window.SELBE === 1).catch(() => false), bild: async (n) => { if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/meldung-${n}.png` }); } };
  };
  const an = (p) => p.evaluate(() => { const m = document.querySelector('#meldung'), c = getComputedStyle(m); return m.classList.contains('an') && +c.opacity > 0.9 && c.pointerEvents === 'auto'; });
  // Was ein Tipp an der Stelle der (früheren) Meldung trifft
  const trifft = (p, r) => p.evaluate((r) => !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#meldung'), r);

  const modul = async (name, pfad, hell) => {
    const s = await seite(pfad, hell), { p, wisch } = s, zeig = async (t, f) => { await p.evaluate(([t, f]) => status(t, f), [t, !!f]); await p.waitForTimeout(260); };
    await zeig('Gespeichert'); const r = await p.locator('#meldung').boundingBox(), x = await p.locator('#meldung .rb-zu').boundingBox(); await s.bild(name + '-kurz');
    pr(`${name}: Meldung mittig, Kreuz mindestens 44 px`, await an(p) && Math.abs(r.x + r.width / 2 - 187.5) < 1.5 && x.width >= 44 && x.height >= 44, [r, x]);
    await p.touchscreen.tap(x.x + x.width / 2, x.y + x.height / 2); await p.waitForTimeout(300);
    pr(`${name}: Kreuz schließt, unsichtbare Meldung fängt keinen Tipp ab`, !await an(p) && !await trifft(p, r) && await p.locator('#meldung .rb-zu').isDisabled());
    for (const weg of [-150, 150]) {
      await zeig('Einkaufsliste gespeichert'); let v = 0; await wisch('#meldung', weg, async (r) => { v = (await p.locator('#meldung').boundingBox()).x - r.x; });
      pr(`${name}: folgt dem Finger (${weg})`, Math.abs(v - weg) <= 2, v);
      await p.waitForTimeout(1000); pr(`${name}: Wischen (${weg}) schließt ohne Seitenwechsel`, !await an(p) && await s.selbe() && await p.locator('.rb-dunkel').count() === 0, p.url());
    }
    await zeig('Einkaufsliste gespeichert'); const v0 = (await p.locator('#meldung').boundingBox()).x; await wisch('#meldung', 30); await p.waitForTimeout(260);
    pr(`${name}: kurzes Anwischen federt mittig zurück`, await an(p) && Math.abs((await p.locator('#meldung').boundingBox()).x - v0) < 1);
    await p.waitForTimeout(2200); pr(`${name}: danach von selbst weg`, !await an(p));
    await zeig('Gespeichert'); await p.waitForTimeout(1300); const noch = await an(p); await p.waitForTimeout(800); pr(`${name}: Erfolg rund 2 s`, noch && !await an(p), noch);
    await zeig('Nicht gespeichert: keine Verbindung zum Server. Bitte später noch einmal versuchen.', true); await s.bild(name + '-fehler');
    const f = await p.evaluate(() => { const m = document.querySelector('#meldung').getBoundingClientRect(), z = document.querySelector('#meldung .rb-zu').getBoundingClientRect(); return { breit: m.width, links: m.left, rechts: m.right, frei: !!document.elementFromPoint(z.left + 24, z.top + z.height / 2)?.closest('.rb-zu') }; });
    pr(`${name}: Fehler ganz im Bild, Kreuz nicht verdeckt`, f.links >= 0 && f.rechts <= 375 && f.frei, f);
    await p.waitForTimeout(4500); const lang = await an(p); await p.locator('#meldung .rb-zu').tap(); await p.waitForTimeout(260); pr(`${name}: Fehler bleibt länger, sofort schließbar`, lang && !await an(p), lang);
    pr(`${name}: keine JS-Fehler`, !s.errs.length, s.errs); await s.ctx.close();
  };

  const rueckgaengig = async () => {
    const s = await seite('kalender/#aufgaben'), { p, wisch } = s, offen = () => s.kal.aufgaben.map((a) => a.id).join();
    const ab = async (id) => { await p.locator(`[data-erledigt="${id}"]`).first().click(); await p.waitForSelector('#meldung.an .meldung-aktion'); await p.waitForTimeout(260); };
    await ab('a1'); await s.bild('rueckgaengig'); await p.locator('#meldung .rb-zu').tap(); await p.waitForTimeout(900); pr('Rückgängig: Kreuz schließt nur, Aufgabe bleibt erledigt', !await an(p) && offen() === 'a2,a3,a4', offen());
    await ab('a2'); await wisch('#meldung', 150); await p.waitForTimeout(900); pr('Rückgängig: Wegwischen löst nichts aus', !await an(p) && offen() === 'a3,a4' && await s.selbe(), offen());
    await ab('a3'); await p.waitForTimeout(4700); const noch = await an(p); await p.waitForTimeout(1500); pr('Rückgängig: weiterhin 6 s', noch && !await an(p), noch);
    await ab('a4'); await p.locator('.meldung-aktion').tap(); await p.waitForTimeout(1200); pr('Rückgängig: Knopf holt die Aufgabe zurück', offen().includes('a4'), offen());
    await ab('a4'); const r = await p.locator('#meldung').boundingBox(); await s.T('touchStart', [r.x + 20, r.y + r.height / 2]); await p.waitForTimeout(6300); pr('Rückgängig: Finger verlängert die Frist nicht', !await an(p)); await s.T('touchEnd');
    pr('Rückgängig: keine JS-Fehler', !s.errs.length, s.errs); await s.ctx.close();
  };

  const update = async () => {
    const s = await seite('familie/#listen'), { p, zustand, wisch } = s, da = () => p.locator('#rb-update').isVisible(), pruefe = async () => { await p.evaluate(() => RB_UPDATE.pruefen()); await p.waitForTimeout(700); };
    await p.evaluate(() => { const i = document.createElement('input'); i.id = 'feld'; document.querySelector('main').prepend(i); i.focus(); });
    zustand.neu = 1; await pruefe(); await s.bild('update'); pr('Update-Leiste erscheint, solange ein Feld aktiv ist', await da());
    await p.waitForTimeout(3000); pr('Update-Leiste bleibt stehen', await da());
    await p.locator('#rb-update .rb-zu').tap(); await p.evaluate(() => document.querySelector('#feld').focus()); pr('Kreuz blendet die Leiste aus, ohne neu zu laden', !await da() && await s.selbe());
    await pruefe(); pr('Nächste Prüfung bringt sie nicht wieder', !await da());
    zustand.neu = 2; await pruefe(); pr('Noch neuere Version: Leiste kommt wieder', await da());
    await wisch('#rb-update', 130); await p.waitForTimeout(500); pr('Wegwischen blendet sie aus, kein Seitenwechsel', !await da() && await s.selbe());
    await p.evaluate(() => document.querySelector('#feld').blur()); await p.waitForTimeout(3500); pr('Automatisches Neuladen bei Ruhe bleibt', !await s.selbe());
    await s.ctx.close();
  };

  const startseite = async () => {
    const s = await seite('#mehr'), { p, zustand, wisch } = s, neu = p.locator('#rb-neu-meldung');
    const klick = async () => { await p.click('#m-update'); await neu.waitFor(); }, laden = async () => { await klick(); await p.evaluate(() => { window.SELBE = 1; }); };
    await laden(); await s.bild('neu-geladen'); pr('Neu geladen: Kreuz da', await neu.locator('.rb-zu').isVisible()); await neu.locator('.rb-zu').tap(); pr('Neu geladen: Kreuz schließt', await neu.count() === 0);
    await laden(); await wisch('#rb-neu-meldung', -140); await p.waitForTimeout(400); pr('Neu geladen: Wischen schließt, Seite bleibt', await neu.count() === 0 && await s.selbe());
    await laden(); await p.waitForTimeout(2900); pr('Neu geladen: nach gut 2 s von selbst weg', await neu.count() === 0);
    zustand.neu = 1; await laden(); await p.waitForTimeout(4500); pr('Fehlermeldung oben bleibt länger stehen', await neu.isVisible()); await neu.locator('.rb-zu').tap(); pr('Fehlermeldung oben sofort schließbar', await neu.count() === 0);
    // Kommt die Leiste „Neue Version“ erst nach der Meldung (langsames Netz), darf sie weder Text noch Kreuz verdecken
    zustand.spaet = 700; zustand.abfrage = 2; await laden(); const leiste = p.locator('#rb-update'), vorher = await leiste.count(); await leiste.waitFor(); await s.bild('leiste-spaeter');
    const frei = await p.evaluate(() => { const r = document.querySelector('#rb-neu-meldung').getBoundingClientRect(); return [[20, 20], [r.width / 2, r.height / 2], [r.width - 24, r.height / 2]].every(([x, y]) => document.elementFromPoint(r.left + x, r.top + y)?.closest('#rb-neu-meldung')); });
    pr('Leiste kommt nach der Meldung: Meldung bleibt ganz oben', !vorher && frei, [vorher, frei]); await neu.locator('.rb-zu').tap(); pr('… Kreuz schließt nur die Meldung, die Leiste bleibt', await neu.count() === 0 && await leiste.isVisible());
    zustand.neu = 0;
    // Sprachbefehl „Gespeichert: …“
    const sag = async () => { await p.click('#rb-mikro'); await p.fill('#rb-text', 'Sag Jana, bitte Müll rausbringen'); await p.dispatchEvent('#rb-text', 'input'); await p.locator('#rb-ok').click(); await p.locator('.rb-kurz', { hasText: 'Gespeichert:' }).waitFor(); await p.waitForTimeout(300); };
    const g = p.locator('.rb-kurz', { hasText: 'Gespeichert:' });
    await sag(); await s.bild('sprache'); await g.locator('.rb-zu').tap(); pr('Sprachbefehl: Kreuz schließt', await g.count() === 0);
    await sag(); await p.waitForTimeout(3300); pr('Sprachbefehl: von selbst weg', await g.count() === 0);
    pr('Startseite: keine JS-Fehler', !s.errs.length, s.errs); await s.ctx.close();
  };
  const alle = [() => modul('Kalender', 'kalender/#aufgaben'), () => modul('Familie', 'familie/#listen', true), () => modul('Real Cash', 'realcash/'), () => modul('Büro', 'scan-eingang/#post', true), rueckgaengig, update, startseite];
  await Promise.all([0, 1, 2].map(async () => { for (let f; (f = alle.shift());) await f().catch((e) => pr('Abbruch: ' + e.message.slice(0, 300), false)); }));
  await b.close(); console.log(ok ? '\nMELDUNGEN: BESTANDEN' : '\nMELDUNGEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch', e.message); process.exit(1); });
