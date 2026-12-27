// Kalender: künftige Wiederholungen einer Aufgabe stehen blass als Vorschau in Tag und Woche, ohne Haken, nicht überfällig
// Start: Testserver auf 8780 (Ordner mit kalender/), dann: node tests/aufgaben-vorschau-test.js
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  // Feste Uhr: Montag, 28.12.2026
  const woche = { einheit: 'woche', intervall: 1 };
  let kal = { version: 1, termine: [], verlauf: [], export: null, bereiche: [], aufgaben: [
    { id: 'A1', titel: 'Mittel auftragen', faellig: '2027-01-03', zeit: '10:00', person: 'Peter', rhythmus: woche },
    { id: 'A2', titel: 'Einmalige Sache', faellig: '2027-01-03', person: 'Peter', rhythmus: null },
    { id: 'A3', titel: 'Lange liegen geblieben', faellig: '2026-12-08', person: 'Peter', rhythmus: woche },
    { id: 'A4', titel: 'Serie mit Ende', faellig: '2027-01-04', person: 'Jana', rhythmus: { ...woche, bis: '2027-01-11' } },
    { id: 'A5', titel: 'Monatsende', faellig: '2027-01-31', person: 'Jana', rhythmus: { einheit: 'monat', intervall: 1 } }] };
  const ctx = await b.newContext({ ...devices['iPhone 13'], timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('kalender-daten.json:/content') && m === 'PUT') { kal = JSON.parse(r.request().postData()); return json({ eTag: 'e2' }); }
    if (m === 'PUT') return json({ id: 'f' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({ id: 'x', folder: {} });
  });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.route('https://openholidaysapi.org/**', (r) => r.fulfill({ contentType: 'application/json', body: '[]' }));
  await ctx.clock.install({ time: new Date('2026-12-28T09:00:00+01:00') });
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 36e5 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('ka.export', '"0"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForSelector('#k-gitter');
  const tag = async (d) => { while (!(await p.$(`[data-tag="${d}"]:not(.fremd)`))) await p.click('#k-vor'); await p.click(`[data-tag="${d}"]`); await p.waitForTimeout(100);
    return { vor: await p.$$eval('.k-aufgaben .vorschau-zeile .zeile-titel', (l) => l.map((x) => x.textContent)), haken: await p.$$eval('.k-aufgaben .haken', (l) => l.map((x) => x.dataset.erledigt)), zahl: await p.innerText('.k-aufgaben .neben'), text: await p.innerText('.k-aufgaben') }; };
  const kopf = await p.innerText('#stand');
  pruef('Überfällig zählt die Vorschau nicht mit', /1 überfällig · 0 heute/.test(kopf), kopf);
  let t = await tag('2026-12-29');
  pruef('Überfällige Serie: Vorschau erst ab dem Tag, auf den das Abhaken springt', t.vor.join() === 'Lange liegen geblieben', t);
  t = await tag('2027-01-03');
  pruef('Aktuelle Fälligkeit mit Haken, keine Vorschau', t.haken.includes('A1') && t.haken.includes('A2') && !t.vor.length, t);
  t = await tag('2027-01-10');
  pruef('Nächster Sonntag: Vorschau ohne Haken, Zähler leer', t.vor.join() === 'Mittel auftragen' && !t.haken.length && !t.zahl && /aktuell fällig So 03\.01\.2027/.test(t.text), t);
  await p.locator('.k-aufgaben').scrollIntoViewIfNeeded();
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'vorschau-tag.png') });
  t = await tag('2027-01-11'); pruef('Letzter Tag der Serie noch dabei', t.vor.join() === 'Serie mit Ende', t);
  t = await tag('2027-01-18'); pruef('Nach dem Ende der Serie keine Vorschau', !t.vor.length, t);
  t = await tag('2027-02-28'); pruef('Monatsende bleibt Monatsende', t.vor.includes('Monatsende'), t);
  t = await tag('2027-03-31'); pruef('Monatsende wieder am 31.', t.vor.includes('Monatsende'), t);
  await tag('2027-04-04');
  await p.click('.vorschau-zeile [data-aufgabe="A1"]'); await p.waitForTimeout(300);
  pruef('Antippen öffnet die Aufgabe mit der aktuellen Fälligkeit', /03\.01\.2027/.test(await p.innerText('dialog[open]')));
  await p.goto('http://localhost:8780/kalender/#kalender'); await p.reload(); await p.waitForSelector('#k-gitter');
  await tag('2027-01-10'); await p.click('[data-ansicht="woche"]'); await p.waitForTimeout(200);
  const so = p.locator('.woche-tag').nth(6);
  pruef('Woche: Vorschau am Sonntag, nicht mitgezählt', (await so.locator('.vorschau-zeile').count()) === 1 && !(await so.locator('.neben').innerText()), await so.innerText());
  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForSelector('[data-erledigt="A1"]');
  pruef('Reiter „Aufgaben“ unverändert, ohne Vorschau', !(await p.$('.vorschau-zeile')) && (await p.locator('[data-aufgabe="A1"]').count()) === 1);
  await p.click('[data-erledigt="A1"]'); await p.waitForTimeout(1500);
  pruef('Abhaken springt auf den Tag der Vorschau', kal.aufgaben.find((x) => x.id === 'A1').faellig === '2027-01-10', kal.aufgaben[0]);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
