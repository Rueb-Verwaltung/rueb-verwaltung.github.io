// Monatsansicht: Tage mit Geburtstag tragen oben links eine Torte, Feiertage weiter oben rechts den Stern.
// Start: Testserver auf 8780, dann: node tests/geburtstag-torte-test.js
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  // Torte ragt höchstens mit ihrer runden Ecke an den Kreis der gewählten Tageszahl
  const frei = (t, n) => Math.hypot((n.left + n.right) / 2 - t.right, (n.top + n.bottom) / 2 - t.bottom) >= n.width / 2 - 1;
  const jahr = { einheit: 'jahr', intervall: 1 };
  const kal = { version: 1, verlauf: [], export: null, bereiche: [],
    termine: [{ id: 'G1', titel: 'Geburtstag Mia Muster', datum: '1990-01-06', rhythmus: jahr }, { id: 'G2', titel: 'Geburtstag Max Muster', datum: '1985-01-20', rhythmus: jahr },
      { id: 'T1', titel: 'Geburtstagsfeier Mia', datum: '2027-01-09', person: 'Jana' }, { id: 'T2', titel: 'Zahnarzt', datum: '2027-01-12', zeit: '09:00', person: 'Peter' }],
    aufgaben: [{ id: 'A1', titel: 'Geschenk zum Geburtstag Max', faellig: '2027-01-14', person: 'Peter', erledigt: null }] };
  for (const farbe of ['dark', 'light']) {
    const ctx = await b.newContext({ ...devices['iPhone 13'], viewport: { width: 375, height: 812 }, colorScheme: farbe });
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method();
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('kalender-daten.json?')) return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
      if (m === 'PUT') return json({ id: 'f', eTag: 'e2' });
      if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
      return json({ id: 'x', folder: {} });
    });
    await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
    await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.UTC(2030, 0, 1) }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('ka.export', '"0"'); });
    const p = await ctx.newPage(); p.setDefaultTimeout(10000); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date('2027-01-04T10:00:00'));
    await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForSelector('[data-tag="2027-01-20"]');
    await p.waitForSelector('[data-tag="2027-01-20"] .kc');
    const torten = await p.$$eval('.kt:has(.torte)', (z) => z.map((x) => x.dataset.tag));
    pruef(`${farbe}: Torte genau an den Geburtstagen, nicht bei Feier oder Geschenk-Aufgabe`, torten.join() === '2027-01-06,2027-01-20', torten);
    const lage = await p.$eval('[data-tag="2027-01-06"]', (z) => { const r = (s) => z.querySelector(s)?.getBoundingClientRect().toJSON(); return { z: z.getBoundingClientRect().toJSON(), t: r('.torte'), s: r('.stern'), n: r('.kt-zahl') }; });
    pruef(`${farbe}: Feiertag und Geburtstag am selben Tag, Torte links, Stern rechts, beide neben der Zahl`, lage.s && lage.t.left >= lage.z.left && frei(lage.t, lage.n) && lage.s.left >= lage.n.right - 1, lage);
    pruef(`${farbe}: Vorlesetext nennt den Geburtstag`, /Geburtstag/.test(await p.getAttribute('[data-tag="2027-01-20"]', 'aria-label')) && !/Geburtstag/.test(await p.getAttribute('[data-tag="2027-01-12"]', 'aria-label')));
    pruef(`${farbe}: Keine JS-Fehler`, !errs.length, errs);
    if (process.env.BILD) { await p.click('[data-tag="2027-01-06"]'); await p.locator('#k-gitter').screenshot({ path: `${process.env.BILD}-${farbe}.png` }); }
    await ctx.close();
  }
  await b.close(); process.exit(ok ? 0 : 1);
})();
