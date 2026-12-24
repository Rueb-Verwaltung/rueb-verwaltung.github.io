// C122: Suche und Filter liegen unten in Daumennähe (Startseite, Büro, Kalender) und rücken über die Tastatur.
// Start: Testserver auf 8780, dann: node tests/daumenzone-c122-test.js   (Bilder nach $BILDER, falls gesetzt)
// Die Tastatur ist nachgestellt (visualViewport), Daten sind erfunden.
const { chromium, devices } = require('playwright');
const path = require('path');
const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('     ', JSON.stringify(i ?? null).slice(0, 600)); } };
  const kal = { version: 1, verlauf: [], export: null, termine: [{ id: 't1', titel: 'Zahnarzt', datum: tag(2), zeit: '10:00', person: 'Peter', bereich: '', notiz: '', rhythmus: null }],
    aufgaben: [...Array(14)].map((_, i) => ({ id: 'a' + i, titel: (i ? 'Aufgabe ' : 'Zaun ') + i, faellig: tag(i), person: 'Peter', bereich: i % 2 ? 'Haus' : 'Büro', angelegt: '2026-12-01T10:00:00Z' })),
    archiv: [{ id: 'r1', art: 'aufgabe', ref: 'z', grund: 'erledigt', am: '2026-12-01T10:00:00Z', wer: 'Peter', eintrag: { id: 'z', titel: 'Alter Eintrag' } }, { id: 'r2', art: 'aufgabe', ref: 'y', grund: 'erledigt', am: '2026-12-02T10:00:00Z', wer: 'Peter', eintrag: { id: 'y', titel: 'Fenster' } }] };
  const mails = [...Array(9)].map((_, i) => ({ id: 'M' + i, subject: i ? 'Betreff ' + i : 'Stadtwerke Rechnung', from: { emailAddress: { name: 'Absender ' + i, address: `a${i}@x.test` } }, toRecipients: [], receivedDateTime: new Date(Date.now() - i * 36e5).toISOString(), lastModifiedDateTime: new Date().toISOString(), hasAttachments: false, attachments: [], categories: [], isRead: i > 2, bodyPreview: 'Text' }));
  for (const [name, geraet, hell] of [['iPhone', { ...devices['iPhone 13'] }, 0], ['schmal', { ...devices['Pixel 7'], viewport: { width: 360, height: 640 } }, 1]]) {
    const ctx = await b.newContext({ ...geraet, locale: 'de-DE', serviceWorkers: 'block' });
    await ctx.route(/openholidays|login\.microsoft/, (r) => r.fulfill({ status: 404, body: '' }));
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('kalender-daten.json?')) return json({ eTag: 'e', '@microsoft.graph.downloadUrl': 'https://dl.test/kal' });
      if (u.includes('status.json?')) return json({ eTag: 's', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
      if (/mailFolders\/(inbox|drafts)\/messages/.test(u)) return json({ value: mails });
      if (m === 'PUT') return json({ id: 'f', eTag: 'n' });
      if (u.includes('/children') || u.includes('search(') || u.includes('/me/m')) return json({ value: [] });
      return json({}, 404);
    });
    await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(r.request().url().endsWith('kal') ? kal : { version: 1, testmodus: false, todos: {}, protokoll: [] }) }));
    await ctx.addInitScript((h) => {
      if (location.protocol === 'about:') return;
      const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
      for (const k of ['ka', 'rb', 'se', 'fa', 'rc']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('se.konto', JSON.stringify({ name: 'Test', mail: 't@x.test' }));
      localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.export', '"0"'); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('rb.design', h ? '"hell"' : '"dunkel"');
      const vv = new EventTarget(); let tast = 0;
      Object.defineProperty(vv, 'height', { get: () => innerHeight - tast }); Object.assign(vv, { offsetTop: 0, offsetLeft: 0, scale: 1, pageTop: 0 }); Object.defineProperty(vv, 'width', { get: () => innerWidth });
      Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
      window.TASTATUR = (px) => { tast = px; vv.dispatchEvent(new Event('resize')); };
    }, hell);
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    const H = p.viewportSize().height;
    const kasten = (s) => p.locator(s).first().boundingBox();
    const bild = async (n) => { if (process.env.BILDER) await p.screenshot({ path: path.join(process.env.BILDER, `${name}-${n}.png`) }); };
    const auf = async (u) => { await p.goto('about:blank'); await p.goto('http://localhost:8780/' + u); await p.waitForTimeout(1500); };
    // Feld liegt direkt über dem Menü, Mikrofon verdeckt es nicht, letzter Inhalt bleibt erreichbar
    const unten = async (n, sel, menue = '.nav') => {
      const f = await kasten(sel), m = await kasten(menue), mik = await kasten('#rb-mikro');
      pr(`${name} · ${n}: Suche unten über dem Menü`, f && f.y > H * 0.6 && f.y + f.height <= m.y + 1, { f, m, H });
      pr(`${name} · ${n}: Mikrofon verdeckt nichts`, !mik || mik.y + mik.height <= f.y || mik.x >= f.x + f.width, { mik, f });
      pr(`${name} · ${n}: kein Querscrollen`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    };
    const tippen = async (n, sel) => {   // Tastatur auf, Leiste sitzt darüber, Tastatur zu
      await p.focus(sel); await p.evaluate(() => window.TASTATUR(290)); await p.waitForTimeout(80);
      const f = await kasten(sel); await bild(n + '-tastatur');
      pr(`${name} · ${n}: Feld bleibt über der Tastatur sichtbar`, f.y + f.height <= H - 290 && f.y > H - 290 - 130, { f, H });
      pr(`${name} · ${n}: Menü beim Tippen ausgeblendet`, !(await p.isVisible('.nav, .reiter')));
      await p.evaluate(() => { window.TASTATUR(0); document.activeElement.blur(); }); await p.waitForTimeout(80);
      pr(`${name} · ${n}: danach wieder am unteren Rand`, await p.isVisible('.nav, .reiter') && !(await p.evaluate(() => document.documentElement.classList.contains('rb-tastatur'))));
    };

    // 1. Startseite: Suche im Menü
    await auf(''); await bild('start');
    pr(`${name} · Start: Suchfeld immer da, kein Knopf „Suche“ oder „Fertig“ (C183)`, await p.isVisible('#suche') && !(await p.locator('#suche-auf, #suche-zu').count()));
    
    await unten('Start', '#suche', '.reiter'); await tippen('Start', '#suche');
    await p.fill('#suche', 'Zahn'); await p.waitForTimeout(500); pr(`${name} · Start: Treffer statt Kacheln`, await p.isVisible('#treffer') && !(await p.isVisible('.module'))); await bild('start-treffer');
    await p.press('#suche', 'Enter'); await p.waitForTimeout(200);
    pr(`${name} · Start: Enter schließt die Tastatur, Treffer bleiben`, await p.isVisible('#treffer') && await p.evaluate(() => document.activeElement.id !== 'suche'));
    await p.fill('#suche', ''); await p.waitForTimeout(400);
    pr(`${name} · Start: Leeres Feld beendet die Suche`, await p.isVisible('.module') && !(await p.isVisible('#treffer')) && await p.inputValue('#suche') === '');
    await p.click('.reiter [data-ansicht="ki"]'); await p.fill('#suche', 'Zahn'); await p.waitForTimeout(500);
    pr(`${name} · Start: Suche auch aus KI, nur Treffer sichtbar`, await p.isVisible('#treffer') && !(await p.isVisible('#ki')));
    await p.click('.reiter [data-ansicht="heute"]'); await p.waitForTimeout(400); pr(`${name} · Start: Heute beendet die Suche`, !(await p.isVisible('#treffer')) && await p.isVisible('.module'));

    // 2. Kalender
    await auf('kalender/#kalender'); await unten('Monat', '#f-suche'); await bild('kal-monat');
    await p.click('[data-ansicht="woche"]'); await p.waitForTimeout(300); await unten('Woche', '#f-suche'); await bild('kal-woche');
    const kw = () => p.innerText('.kal-kopf h2'), k0 = await kw(), vor = await kasten('#w-vor');
    pr(`${name} · Woche: Pfeile unten`, vor.y > H * 0.6, vor);
    await p.click('#w-vor'); await p.waitForTimeout(200); const k1 = await kw(); pr(`${name} · Woche: blättert vor`, k1 !== k0, [k0, k1]);
    await p.click('#k-heute'); await p.waitForTimeout(200); pr(`${name} · Woche: Heute springt zurück`, await kw() === k0);
    await p.evaluate(() => { document.querySelector('#f-suche').focus(); document.querySelector('#f-suche').dataset.probe = '1'; });
    await p.keyboard.type('zahn', { delay: 40 }); await p.waitForTimeout(500);
    pr(`${name} · Kalender: Feld bleibt beim Tippen dasselbe, Tastatur bleibt offen`, await p.evaluate(() => document.activeElement.id === 'f-suche' && document.activeElement.dataset.probe === '1') && /Zahnarzt/.test(await p.innerText('#inhalt')));
    await p.fill('#f-suche', ''); await p.waitForTimeout(400);
    await auf('kalender/#aufgaben'); await unten('Aufgaben', '#f-suche'); await tippen('Aufgaben', '#f-suche'); await bild('kal-aufgaben');
    await p.selectOption('#f-bereich', 'Haus'); await p.waitForTimeout(300); pr(`${name} · Aufgaben: Bereich filtert`, !/Zaun 0/.test(await p.innerText('#inhalt')) && /Aufgabe 1/.test(await p.innerText('#inhalt')) && await p.inputValue('#f-bereich') === 'Haus');
    await p.selectOption('#f-bereich', ''); await p.waitForTimeout(300);
    await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForTimeout(200);
    const l = await p.locator('#inhalt > *').last().boundingBox(), plus = await kasten('.plus'); pr(`${name} · Aufgaben: Ende der Liste über Plus erreichbar`, l.y + l.height <= plus.y + 4, { l, plus });
    await p.click('.klapp summary'); await p.click('#a-archiv'); await p.waitForTimeout(400); await bild('kal-archiv');
    const ar = await kasten('#ar-suche'); pr(`${name} · Archiv: Suche unten`, ar.y > H * 0.6, ar);
    await p.fill('#ar-suche', 'Fenster'); pr(`${name} · Archiv: Suche wirkt`, (await p.locator('#ar-liste [data-archiv]').count()) === 1);
    await p.click('#dlg [data-zu]'); await p.waitForTimeout(400);
    await p.click('.nav [data-b="mehr"]'); await p.waitForTimeout(400); pr(`${name} · Kalender › Mehr: keine leere Leiste`, !(await p.isVisible('#werkzeug')));

    // 3. Büro
    await auf('scan-eingang/#post'); await unten('Post', '#post-suche'); await tippen('Post', '#post-suche'); await bild('buero-post');
    await p.fill('#post-suche', 'stadtwerke'); await p.waitForTimeout(200);
    const sicht = () => p.locator('.post-liste > li[data-mail-id]:visible, .post-liste [data-mail]:visible').count();
    pr(`${name} · Post: Suche filtert`, await sicht() === 1, await sicht());
    await p.click('[data-ein-filter="mail"]'); await p.waitForTimeout(400); pr(`${name} · Post: Suchbegriff bleibt beim Filterwechsel`, await p.inputValue('#post-suche') === 'stadtwerke' && await sicht() === 1);
    await p.fill('#post-suche', ''); await p.click('[data-post-filter="ungelesen"]'); pr(`${name} · Post: Ungelesen filtert`, await sicht() === 3, await sicht());
    await p.click('.nav [data-b="steuer"]'); await p.waitForTimeout(400); pr(`${name} · Steuer: keine leere Leiste`, !(await p.isVisible('#werkzeug')));
    pr(`${name}: keine JS-Fehler`, !errs.length, errs);
    await ctx.close();
  }
  await b.close(); console.log(ok ? '\nDAUMENZONE C122: BESTANDEN' : '\nDAUMENZONE C122: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch', e.message); process.exit(1); });
