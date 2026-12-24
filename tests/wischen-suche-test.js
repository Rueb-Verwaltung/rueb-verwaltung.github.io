// Start: Testseite auf Port 8780 wie bei ordner-test.js, dann: node tests/wischen-suche-test.js
// C18 Wischen zum Abhaken, C19 Suche im Reiter Kalender (iPhone 13, Testseite 8780)
const { chromium, devices } = require('playwright');
const tag = new Date().toLocaleDateString('sv');
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', info); } };
  let kal = { version: 1, verlauf: [], export: null,
    termine: [{ id: 't1', titel: 'Zahnarzt Kontrolle', datum: plus(20), zeit: '10:00', person: 'Jana', bereich: '', notiz: '', rhythmus: null }, { id: 't2', titel: 'Zahnarzt alt', datum: '2026-01-10', zeit: '', person: '', bereich: '', notiz: '', rhythmus: null }],
    aufgaben: [{ id: 'a1', titel: 'Müll rausbringen', faellig: tag, person: 'Jana', von: 'Peter', angelegt: '2026-12-01T10:00:00Z' }, { id: 'a2', titel: 'Zahnbürsten kaufen', faellig: plus(2), person: 'Jana', angelegt: '2026-12-01T10:00:00Z' }] };
  let etag = 0;
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e' + etag, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('kalender-daten.json:/content') && m === 'PUT') { kal = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (m === 'PUT') return json({ id: 'f' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({ id: 'x', folder: {} });
  });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.addInitScript(() => {
    const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
    for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Jana"'); localStorage.setItem('ka.export', '"0"');
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(1500);
  const wisch = (sel, von, bis, dy = 0) => p.evaluate(({ sel, von, bis, dy }) => {
    const el = document.querySelector(sel); const r = el.getBoundingClientRect(); const y = r.top + r.height / 2;
    const t = (x, yy) => new Touch({ identifier: 1, target: el, clientX: x, clientY: yy });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [t(von, y)], bubbles: true }));
    for (let i = 1; i <= 8; i++) el.dispatchEvent(new TouchEvent('touchmove', { touches: [t(von + (bis - von) * i / 8, y + dy * i / 8)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true }));
  }, { sel, von, bis, dy });
  await wisch('li.a-zeile:has([data-erledigt="a1"])', 60, 110); await p.waitForTimeout(1200);
  pruef('Kurzer Wisch (50 px) hakt nicht ab', !kal.aufgaben.find((a) => a.id === 'a1').erledigt);
  await wisch('li.a-zeile:has([data-erledigt="a1"])', 60, 120, 200); await p.waitForTimeout(1200);
  pruef('Senkrechte Bewegung (Scrollen) hakt nicht ab', !kal.aufgaben.find((a) => a.id === 'a1').erledigt);
  pruef('Kein Blatt geöffnet', !(await p.isVisible('#dlg[open]')));
  await wisch('li.a-zeile:has([data-erledigt="a1"])', 40, 220); await p.waitForTimeout(1500);
  pruef('Wisch nach rechts (180 px) hakt ab', !kal.aufgaben.find((a) => a.id === 'a1') && (kal.archiv || []).some((e) => e.grund === 'erledigt' && e.eintrag?.id === 'a1' && e.wer === 'Jana'), kal.archiv);
  pruef('Nach dem Wischen kein Blatt geöffnet', !(await p.isVisible('#dlg[open]')));
  await p.click('[data-aufgabe="a2"]'); await p.waitForTimeout(500);
  pruef('Normales Tippen öffnet weiterhin', await p.isVisible('#dlg[open]'));
  await p.keyboard.press('Escape');
  await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForTimeout(1200);
  await p.fill('#rb-suche', 'zahn'); await p.waitForTimeout(800);
  const txt = (await p.innerText('main')).replace(/\s+/g, ' ');
  pruef('Suche im Kalender: Termine und Aufgaben', /Termine 2/.test(txt) && /Zahnarzt Kontrolle.*Zahnarzt alt/.test(txt) && /Zahnbürsten kaufen/.test(txt), txt.slice(0, 300));
  pruef('Suchfeld behält Fokus', await p.evaluate(() => document.activeElement?.id === 'rb-suche'));
  await p.screenshot({ path: '/tmp/wisch-suche.png' });
  await p.fill('#rb-suche', ''); await p.waitForTimeout(800);
  pruef('Ohne Suchbegriff wieder Monat', await p.isVisible('.kt'));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nWISCHEN/SUCHE: BESTANDEN' : '\nWISCHEN/SUCHE: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
