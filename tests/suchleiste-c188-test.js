// C188: Suchfeld und Mikrofon unten in allen Modulen gleich wie auf der Startseite.
// Start: Testserver auf 8780, dann: node tests/suchleiste-c188-test.js   (Bilder nach $BILDER, falls gesetzt). Daten sind erfunden.
const { chromium, devices } = require('playwright');
const path = require('path');
const rc = require('./rc-demo.json');
const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('     ', JSON.stringify(i ?? null).slice(0, 500)); } };
  const kal = { version: 1, verlauf: [], export: null, archiv: [], termine: [{ id: 't1', titel: 'Zahnarzt', datum: tag(2), zeit: '10:00', person: 'Peter', bereich: '', notiz: '', rhythmus: null }],
    aufgaben: [...Array(14)].map((_, i) => ({ id: 'a' + i, titel: (i ? 'Aufgabe ' : 'Zaun ') + i, faellig: tag(i), person: 'Peter', bereich: 'Haus', angelegt: '2026-12-01T10:00:00Z' })) };
  const mails = [...Array(9)].map((_, i) => ({ id: 'M' + i, subject: i ? 'Betreff ' + i : 'Stadtwerke Rechnung', from: { emailAddress: { name: 'Absender ' + i, address: `a${i}@x.test` } }, toRecipients: [], receivedDateTime: new Date(Date.now() - i * 36e5).toISOString(), isRead: true, hasAttachments: false, bodyPreview: 'x' }));
  await Promise.all([['iPhone', { ...devices['iPhone 13'] }, 0], ['schmal', { ...devices['Pixel 7'], viewport: { width: 360, height: 640 } }, 1]].map(async ([name, geraet, hell]) => {
    const ctx = await b.newContext({ ...geraet, locale: 'de-DE', serviceWorkers: 'block' });
    await ctx.route(/openholidays|login\.microsoft/, (r) => r.fulfill({ status: 404, body: '' }));
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('kalender-daten.json?')) return json({ eTag: 'e', '@microsoft.graph.downloadUrl': 'https://dl.test/kal' });
      if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e1', lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/rc' });
      if (u.includes('kalender-daten.json:/content')) return json(kal);
      if (u.includes('status.json?')) return json({ eTag: 's', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
      if (/mailFolders\/(inbox|drafts)\/messages/.test(u)) return json({ value: mails });
      if (r.request().method() === 'PUT') return json({ id: 'f', eTag: 'n' });
      if (u.includes('/children') || u.includes('search(') || u.includes('/me/m')) return json({ value: [] });
      return json({}, 404);
    });
    await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(r.request().url().endsWith('kal') ? kal : r.request().url().endsWith('rc') ? rc : { version: 1, testmodus: false, todos: {}, protokoll: [] }) }));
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
    const auf = async (u) => { await p.goto('about:blank'); await p.goto('http://localhost:8780/' + u); await p.waitForTimeout(1500); };
    const bild = async (n) => { if (process.env.BILDER) await p.screenshot({ path: path.join(process.env.BILDER, `${name}-${n}.png`) }); };
    const mass = () => p.evaluate(() => { const r = (e) => { const k = e.getBoundingClientRect(); return [k.x, k.width, k.height].map(Math.round); }, i = document.querySelector('#suche-feld input'), m = document.querySelector('#rb-mikro'), n = document.querySelector('.nav, .reiter'); if (!i || !m) return null; const a = i.getBoundingClientRect(), c = m.getBoundingClientRect(); return { feld: r(i), mikro: r(m), neben: c.x >= a.right && Math.abs(c.y - a.y) < 2, ueber: a.bottom <= n.getBoundingClientRect().top + 1, quer: document.documentElement.scrollWidth <= innerWidth, zahl: [...document.querySelectorAll('.unten input[type=search]')].filter((x) => x.getClientRects().length).length }; });
    await auf(''); const start = await mass(); pr(`${name} · Startseite als Maßstab`, start?.neben, start);
    const seiten = { 'kalender/': ['kalender', 'aufgaben', 'mehr'], 'scan-eingang/': ['post', 'steuer', 'euer', 'vertraege', 'mehr'], 'familie/': ['listen', 'routinen', 'geld', 'haus', 'wiki'], 'gesundheit/vorsorge/': ['vorsorge', 'rauchfrei'], 'realcash/': ['heute', 'plan', 'kalender', 'vermoegen', 'mehr'] };
    for (const [modul, bereiche] of Object.entries(seiten)) for (const x of bereiche) {
      await auf(modul + '#' + x);
      if (!(await p.isVisible('.nav'))) { pr(`${name} · ${modul}${x}: Menü sichtbar`, false); continue; }
      const m = await mass(); await bild(modul.replaceAll('/', '') + '-' + x);
      pr(`${name} · ${modul}${x}: ein Feld, Mikrofon daneben, Maße wie Startseite`, m && m.neben && m.ueber && m.quer && m.zahl === 1 && JSON.stringify([m.feld, m.mikro]) === JSON.stringify([start.feld, start.mikro]), { m, start });
      const ende = await p.evaluate(() => { scrollTo(0, 1e6); const l = [...document.querySelectorAll('#inhalt > *')].filter((e) => e.getClientRects().length).pop(); return !l || l.getBoundingClientRect().bottom <= document.querySelector('.such-leiste').getBoundingClientRect().top; });
      pr(`${name} · ${modul}${x}: Seitenende nicht verdeckt`, ende);
    }
    // Tastatur offen: Feld und Mikrofon bleiben, Menü weg
    await auf('kalender/#aufgaben'); await p.focus('#rb-suche'); await p.evaluate(() => window.TASTATUR(300)); await p.waitForTimeout(100);
    pr(`${name} · Tastatur: Feld und Mikrofon sichtbar, Menü weg`, await p.isVisible('#rb-suche') && await p.isVisible('#rb-mikro') && !(await p.isVisible('.nav')));
    await p.evaluate(() => window.TASTATUR(0));
    await p.fill('#rb-suche', 'Zaun'); await p.waitForTimeout(500);
    pr(`${name} · Aufgaben: filtert die Liste`, /Zaun 0/.test(await p.innerText('#inhalt')) && !/Aufgabe 1/.test(await p.innerText('#inhalt')));
    await bild('aufgaben-gesucht');
    await p.click('.nav [data-b="mehr"]'); await p.waitForTimeout(400);
    pr(`${name} · Bereichswechsel leert das Feld`, await p.inputValue('#rb-suche') === '');
    await auf('realcash/#plan'); const n0 = await p.locator('#inhalt .liste > *').count(), wort = rc.posten[0].bezeichnung;
    await p.focus('#rb-suche'); await p.keyboard.type(wort, { delay: 20 }); await p.waitForTimeout(400); const n1 = await p.locator('#inhalt .liste > *').count();
    pr(`${name} · Plan: filtert beim Tippen, Feld behält Fokus`, n1 > 0 && n1 < n0 && await p.evaluate(() => document.activeElement.id === 'rb-suche'), [n0, n1, wort]);
    await p.click('.nav [data-b="kalender"]'); await p.waitForTimeout(300); await p.click('.nav [data-b="plan"]'); await p.waitForTimeout(300);
    pr(`${name} · Plan: gemerkter Filter steht wieder im Feld`, await p.inputValue('#rb-suche') === wort);
    await p.fill('#rb-suche', '');
    // Ohne eigene Suche: Enter sucht überall
    await auf('familie/#wiki'); await p.fill('#rb-suche', 'Zahn'); await p.press('#rb-suche', 'Enter'); await p.waitForURL('http://localhost:8780/#heute'); await p.waitForTimeout(900);
    pr(`${name} · Familie: Enter sucht überall, Begriff übernommen`, await p.inputValue('#suche') === 'Zahn' && /Zahnarzt/.test(await p.innerText('#treffer')), await p.innerText('#treffer'));
    // Mit eigener Suche: Knopf „überall suchen“
    await auf('scan-eingang/#post'); await p.fill('#rb-suche', 'Zahn & Co'); await p.click('.such-ueberall'); await p.waitForURL('http://localhost:8780/#heute'); await p.waitForTimeout(300);
    pr(`${name} · Post: „überall suchen“ übernimmt den Begriff`, await p.inputValue('#suche') === 'Zahn & Co');
    pr(`${name}: keine JS-Fehler`, !errs.length, errs);
    await ctx.close();
  }));
  await b.close(); console.log(ok ? '\nSUCHLEISTE C188: BESTANDEN' : '\nSUCHLEISTE C188: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch', e.message); process.exit(1); });
