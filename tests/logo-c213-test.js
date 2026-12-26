// Start: Testseite auf Port 8780 wie bei ordner-test.js, dann: node tests/logo-c213-test.js
// C213 ←-Taste in den Modulen und Logo auf der Startseite führen ins Hauptmenü, auch nach dem Scrollen, am Computer und am Handy. Daten erfunden.
const { chromium, devices } = require('playwright');
const B = process.env.ADRESSE || 'http://localhost:8780/', BILD = process.env.BILDER;
const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('     ', JSON.stringify(i ?? null).slice(0, 400)); } };
  const kal = { version: 1, verlauf: [], export: null, archiv: [], termine: [], aufgaben: Array.from({ length: 40 }, (_, i) => ({ id: 'a' + i, titel: 'Aufgabe ' + i, faellig: tag(i % 9), person: 'Peter', bereich: '', angelegt: '2026-12-01T10:00:00Z' })) };
  const lauf = async (art, opt) => {
    const ctx = await b.newContext({ ...opt, locale: 'de-DE' });
    // OneDrive-Antworten direkt in der Seite statt über ctx.route: Die Umleitung blieb auf einem ausgelasteten Rechner hängen
    await ctx.addInitScript((kal) => {
      const echt = window.fetch, json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
      window.fetch = async (q, o = {}) => {
        const u = decodeURIComponent(typeof q === 'string' ? q : q.url || String(q)), m = o.method || q.method || 'GET';
        if (new URL(u, location.href).origin === location.origin) return echt(q, o);
        if (u.startsWith('https://dl.test/')) return json(kal);
        if (!u.startsWith('https://graph.microsoft.com/')) return json({}, 404);
        if (u.endsWith('/$batch')) return json({ responses: JSON.parse(o.body).requests.map((x) => ({ id: x.id, status: 404, body: {} })) });
        if (/kalender-daten\.json\?/.test(u)) return json({ id: 'k', eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/kal' });
        if (m === 'PUT') return json({ id: 'f', eTag: 'e2' });
        if (u.includes('/children') || u.includes('search(') || u.includes('/me/m')) return json({ value: [] });
        return json({}, 404);
      };
    }, kal);
    await ctx.addInitScript((h) => {
      if (location.protocol === 'about:') return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
      for (const k of ['ka', 'rb', 'se', 'fa', 'rc']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.export', '"0"'); localStorage.setItem('ka.cockpitTag', JSON.stringify(h)); localStorage.setItem('rb.starthilfeFertig', 'true');
    }, tag(0));
    const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(20000); p.on('pageerror', (e) => errs.push(e.message));
    const auf = async (u) => { await p.goto('about:blank'); await p.goto(B + u); await p.waitForSelector('.kopf .logo-link'); await p.waitForTimeout(900); };
    const wo = () => { const u = new URL(p.url()); return u.pathname + u.hash; };
    // Inhalt im main künstlich verlängern, damit jede Seite scrollt (dahinter angehängt würde die Kopfzeile mit dem main wegscrollen)
    const lang = () => p.evaluate(() => { const d = document.createElement('div'); d.id = 'lang'; d.style.height = '3000px'; document.querySelector('main').append(d); scrollTo(0, 1500); });
    const klick = async () => { const k = await p.locator('.kopf .logo-link').boundingBox(); await p.mouse.click(k.x + k.width / 2, k.y + k.height / 2); await p.waitForTimeout(700); return k; };
    for (const m of ['kalender/#aufgaben', 'scan-eingang/#post', 'realcash/', 'familie/', 'passwoerter/']) {
      await auf(m);
      const breit = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (BILD) await p.screenshot({ path: `${BILD}/${art}-${m.split('/')[0]}.png` });
      await lang(); await p.waitForTimeout(150);
      const s = await p.evaluate(() => { const l = document.querySelector('.kopf .logo-link').getBoundingClientRect(), t = document.elementFromPoint(l.left + l.width / 2, l.top + l.height / 2); return { y: scrollY, oben: l.top, trifft: !!t?.closest('.logo-link'), grund: getComputedStyle(document.querySelector('.kopf')).backgroundColor }; });
      if (BILD && m.startsWith('kal')) await p.screenshot({ path: `${BILD}/${art}-kalender-gescrollt.png` });
      const k = await klick();
      pr(`${art} ${m}: ←-Taste steht nach dem Scrollen oben und führt ins Hauptmenü`, s.y > 1000 && s.oben >= 0 && s.oben < 60 && s.trifft && s.grund !== 'rgba(0, 0, 0, 0)' && k.width >= 44 && k.height >= 44 && wo().split('#')[0] === '/', { s, k, wo: wo() });
      pr(`${art} ${m}: nichts ragt seitlich heraus`, breit <= 0, breit);
    }
    await auf(''); if (BILD) await p.screenshot({ path: `${BILD}/${art}-start.png` });
    for (const h of ['ki', 'mehr']) {
      await auf('#' + h); const laenge = await p.evaluate(() => history.length); await lang(); await klick();
      const z = await p.evaluate(() => ({ y: scrollY, klasse: document.body.className, laenge: history.length }));
      pr(`${art} Startseite: aus „${h}“ zurück auf „Heute“, nach oben, ohne neuen Verlaufseintrag`, wo() === '/#heute' && z.y === 0 && !/ansicht-/.test(z.klasse) && z.laenge === laenge, { z, wo: wo(), laenge });
      await p.evaluate(() => document.getElementById('lang').remove());
    }
    await p.fill('#suche', 'Aufgabe'); await p.waitForTimeout(600); const sucht = await p.evaluate(() => document.body.classList.contains('sucht')); await klick();
    pr(`${art} Startseite: Logo beendet die Suche`, sucht && await p.evaluate(() => !document.body.classList.contains('sucht') && !document.getElementById('suche').value));
    pr(`${art}: keine JS-Fehler`, !errs.length, errs); await ctx.close();
  };
  const nur = process.env.NUR; // einzelne Ansicht: NUR=Handy
  if (!nur || nur === 'Computer') await lauf('Computer', { viewport: { width: 1440, height: 900 } }); if (!nur || nur === 'Handy') await lauf('Handy', { ...devices['iPhone 13'] }); if (!nur || nur === 'Schmal') await lauf('Schmal', { viewport: { width: 320, height: 640 } });
  await b.close(); console.log(ok ? 'ALLES OK' : 'FEHLER'); process.exit(ok ? 0 : 1);
})();
