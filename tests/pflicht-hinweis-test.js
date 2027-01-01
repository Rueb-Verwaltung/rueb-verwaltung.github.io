// Pflichtangaben: Wer nicht weiterkommt, sieht im offenen Blatt über den Knöpfen den Grund, das Feld ist markiert, nach der Eingabe ist der Hinweis weg.
// Kalender, Familie, Real Cash, Büro (Scan ablegen) und Sprachbefehl. Braucht den Testserver auf Port 8780.
const { chromium, devices } = require('playwright'), fs = require('fs');
const AUS = process.env.BILDER;
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
  const tag = new Date().toLocaleDateString('sv');
  const daten = {
    'kalender-daten.json': { version: 1, termine: [], verlauf: [], export: null, aufgaben: [{ id: 'a1', titel: 'Test', faellig: tag, angelegt: '2026-12-01T10:00:00Z', von: 'Peter' }] },
    'familie-daten.json': { version: 1, routinen: [], vertraege: [], darlehen: [], zaehler: [{ id: 'z1', name: 'Strom', einheit: 'kWh', staende: [] }], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [], listen: [{ id: 'l1', name: 'Einkauf', punkte: [] }] },
    'realcash-daten.json': JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8')),
    'status.json': { version: 1, testmodus: false, todos: {}, protokoll: [] },
  };
  const seite = async (url) => {
    const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE' }), puts = [], errs = [];
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (m !== 'GET') { puts.push({ u, body: r.request().postData() }); return json({ id: 'f', eTag: 'x' }); }
      const d = Object.keys(daten).find((k) => u.includes(k + '?')); if (d) return json({ id: d, eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/' + d });
      if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
      if (/\/Sicherung(\?|$)/.test(u)) return json({ id: 'si', folder: {} });   // Ordner der Tagessicherung (C245)
      return json({}, 404);
    });
    await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(daten[r.request().url().split('/').pop()]) }));
    await ctx.addInitScript((tag) => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'fa', 'rc', 'rb', 'se']) { localStorage.setItem(k + '.token', t); localStorage.setItem(k + '.ich', '"Peter"'); } localStorage.setItem('ka.cockpitTag', JSON.stringify(tag)); localStorage.setItem('ka.export', '"0"'); localStorage.setItem('se.konto', JSON.stringify({ name: 'Test', mail: 't@x.test' })); }, tag);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto('http://localhost:8780/' + url); await p.waitForFunction(() => typeof S !== 'undefined' && !!(S.daten || S.status), null, { timeout: 30000 }); await p.waitForTimeout(1000);
    return { p, puts, errs, zu: () => ctx.close() };
  };
  // Hinweis wirklich sichtbar (nicht verdeckt), über den Knöpfen, Text und Feld stimmen
  const hinweis = async (p, name, text, feld) => {
    await p.waitForTimeout(200);
    const h = await p.evaluate(() => { const l = document.querySelectorAll('dialog[open] .rb-pflicht'), e = l[l.length - 1]; if (!e) return null; const r = e.getBoundingClientRect(), k = e.nextElementSibling?.getBoundingClientRect();
      return { n: l.length, text: e.textContent, oben: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e, ueber: !!k && r.bottom <= k.top + 1, feld: document.querySelector('dialog[open] .rb-fehlt')?.id || document.querySelector('dialog[open] .rb-fehlt')?.tagName }; });
    pruef(`${name}: Hinweis sichtbar über den Knöpfen`, !!h && h.n === 1 && h.oben && h.ueber && text.test(h.text), h);
    if (feld) pruef(`${name}: Feld markiert`, h?.feld === feld, h?.feld);
  };
  const absenden = (p) => p.locator('dialog[open] button[type=submit]').last().click();
  // Exporte und Stände schreiben die Module beim Start selbst; in der Datendatei darf aber kein unvollständiger Eintrag ankommen
  const eintraege = (d) => Object.fromEntries(Object.entries(d).filter(([, v]) => Array.isArray(v) && v.length).map(([k, v]) => [k, v.length]));
  const ruhe = async (s, name) => { const neu = s.puts.filter((x) => /-daten\.json:\/content/.test(x.u) && JSON.stringify(eintraege(JSON.parse(x.body))) !== JSON.stringify(eintraege(daten[/([a-z]+-daten\.json)/.exec(x.u)[1]])));
    pruef(`${name}: kein unvollständiger Eintrag gespeichert, keine Skriptfehler`, !neu.length && !s.errs.length, [neu.map((x) => [x.u, eintraege(JSON.parse(x.body))]), s.errs]); await s.zu(); };

  let s = await seite('kalender/#aufgaben'), p = s.p;
  await p.click('.plus'); await p.waitForSelector('#eform'); await absenden(p);
  await hinweis(p, 'Kalender, Art fehlt', /Termin oder Aufgabe/, 'BUTTON');
  await p.click('#e-art [data-w=termin]'); await absenden(p); await hinweis(p, 'Kalender, Titel fehlt', /worum es geht/, 'e-titel'); if (AUS) await p.screenshot({ path: AUS + '/pflicht-kalender.png' });
  await p.waitForTimeout(6500); await hinweis(p, 'Kalender, nach 6 Sekunden', /worum es geht/);
  await p.fill('#e-titel', 'Zahnarzt'); pruef('Kalender: Hinweis nach Eingabe weg', !(await p.$('.rb-pflicht, .rb-fehlt')));
  await p.fill('#e-datum', ''); await absenden(p); await hinweis(p, 'Kalender, Datum fehlt', /Datum/, 'e-datum'); await ruhe(s, 'Kalender');

  s = await seite('familie/#wiki'); p = s.p;
  await p.evaluate(() => F.karte()); await absenden(p); await hinweis(p, 'Familie, Karte ohne Namen', /ausfüllen/, 'f-name');
  await p.evaluate(() => document.querySelector('dialog[open]').close()); await p.waitForTimeout(300);
  await p.evaluate(() => F.wiki()); await absenden(p); await hinweis(p, 'Familie, Wiki-Seite ohne Titel', /ausfüllen/, 'f-titel'); if (AUS) await p.screenshot({ path: AUS + '/pflicht-familie.png' });
  await p.evaluate(() => document.querySelector('dialog[open]').close()); await p.evaluate(() => { location.hash = '#listen'; }); await p.waitForSelector('[data-neu-punkt]', { timeout: 30000 });
  await p.evaluate(() => document.querySelector('[data-neu-punkt]').requestSubmit()); pruef('Familie, Liste leer abgeschickt: Meldung', /auf die Liste/.test(await p.innerText('#meldung.an')));
  await ruhe(s, 'Familie');

  s = await seite('realcash/#plan'); p = s.p;
  await p.click('.fab, [aria-label="Neuen Posten anlegen"]'); await p.waitForSelector('#f-bez'); await absenden(p); await hinweis(p, 'Real Cash, Bezeichnung fehlt', /Bezeichnung/, 'f-bez'); if (AUS) await p.screenshot({ path: AUS + '/pflicht-realcash.png' });
  await p.fill('#f-bez', 'Test'); await p.fill('#f-betrag', 'abc'); await absenden(p); await hinweis(p, 'Real Cash, Betrag ungültig', /Betrag/, 'f-betrag');
  await p.evaluate(() => { document.querySelector('dialog[open]').close(); }); await p.waitForTimeout(300); await p.evaluate(() => { kontostandEintragen(S.daten?.listen?.konten?.[0] || 'Konto'); }); await p.waitForSelector('#eg-wert'); await absenden(p);
  await hinweis(p, 'Real Cash, Kontostand leer', /ausfüllen/, 'eg-wert'); await ruhe(s, 'Real Cash');

  s = await seite('scan-eingang/'); p = s.p;
  await p.evaluate(() => pruefen({ id: 'P1', name: 'Scan.pdf', size: 20e6 })); await p.waitForSelector('#p-ordner'); await p.fill('#p-ordner', ''); await absenden(p);
  await hinweis(p, 'Büro, Scan ohne Ordner', /Ordner/, 'p-ordner'); if (AUS) await p.screenshot({ path: AUS + '/pflicht-buero.png' });
  await p.evaluate(() => { document.querySelector('dialog[open]').close(); }); await p.waitForTimeout(300);
  await p.click('#rb-mikro'); await p.fill('#rb-text', ''); await p.dispatchEvent('#rb-text', 'input'); await p.click('#rb-ok'); await hinweis(p, 'Sprachbefehl leer', /eintippen/, 'rb-text'); await ruhe(s, 'Büro');

  await b.close(); console.log(ok ? 'PFLICHT-HINWEIS BESTANDEN' : 'FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
