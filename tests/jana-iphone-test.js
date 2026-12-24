// Start: Testseite auf Port 8780 wie bei ordner-test.js, dann: node tests/jana-iphone-test.js
// Jana-Paket: iPhone 13, Person „Jana“ auf der Startseite gewählt, Kalender und Familie ohne eigene Wahl
const { chromium, devices } = require('playwright');
const tag = new Date().toLocaleDateString('sv');
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let kal = { version: 1, termine: [{ id: 't1', titel: 'Elternabend', datum: plus(1), zeit: '19:30', person: 'Jana', bereich: 'Schule', notiz: '', rhythmus: null }], verlauf: [], export: null,
    aufgaben: [
      { id: 'a1', titel: 'Steuerunterlagen sortieren', faellig: plus(3), person: 'Peter', von: 'Peter', angelegt: '2026-12-01T10:00:00Z' },
      { id: 'a2', titel: 'Geschenk für Oma besorgen', faellig: plus(2), person: 'Jana', von: 'Peter', angelegt: '2026-12-02T10:00:00Z' },
      { id: 'a3', titel: 'Weihnachtskarten schreiben', faellig: tag, person: 'Peter & Jana', von: 'Jana', angelegt: '2026-12-03T10:00:00Z' },
      { id: 'a4', titel: 'Batterien Rauchmelder', faellig: '', person: '', von: 'Peter', angelegt: '2026-12-04T10:00:00Z' },
    ] };
  let fam = { version: 1, listen: [{ id: 'l1', name: 'Einkauf', punkte: [{ id: 'p1', text: 'Milch', erledigt: false }, { id: 'p2', text: 'Brot', erledigt: false }] }], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [] };
  const meldungen = []; let etag = 0;
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e' + etag, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('familie-daten.json?')) return json({ eTag: 'e' + etag, '@microsoft.graph.downloadUrl': 'https://dl.test/f' });
    if (u.includes('kalender-daten.json:/content') && m === 'PUT') { kal = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (u.includes('familie-daten.json:/content') && m === 'PUT') { fam = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (u.includes('Meldungen/') && m === 'PUT') { meldungen.push(JSON.parse(r.request().postData())); return json({ id: 'm' }); }
    if (m === 'PUT') return json({ id: 'f' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({ id: 'x', folder: {} });
  });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.route('https://dl.test/f', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(fam) }));
  await p.addInitScript(() => {
    const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
    for (const k of ['ka', 'fa', 'rb']) localStorage.setItem(k + '.token', t);
    if (!localStorage.getItem('rb.person')) localStorage.setItem('rb.person', '"Jana"');
    localStorage.setItem('ka.export', '"0"'); localStorage.setItem('ka.cockpitTag', JSON.stringify(new Date().toLocaleDateString('sv')));
  });

  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(1800);
  console.log('1 Frage „Wer nutzt…“ offen:', await p.isVisible('#dlg2[open] [data-ich]'));
  const titel = async () => (await p.locator('.liste .zeile-titel').allInnerTexts()).join(' | ');
  console.log('2 Meine:', await titel());
  await p.screenshot({ path: '/tmp/jana2-1-meine.png' });
  await p.click('[data-wen="alle"]'); await p.waitForTimeout(300);
  console.log('3 Alle:', await titel());
  await p.click('[data-wen="meine"]'); await p.waitForTimeout(300);
  await p.click('#zuruf-neu'); await p.waitForTimeout(300);
  await p.screenshot({ path: '/tmp/jana2-2-zuruf.png' });
  await p.click('#zform .primaer'); await p.waitForTimeout(200);
  console.log('4 Leer abgelehnt:', await p.innerText('dialog[open] .rb-pflicht'));
  await p.fill('#z-text', 'Bitte Müll rausbringen'); await p.click('#zform .primaer'); await p.waitForTimeout(1500);
  const z = kal.aufgaben.find((a) => a.zuruf);
  console.log('5 Zuruf gespeichert:', JSON.stringify({ titel: z?.titel, person: z?.person, von: z?.von }), '| Meldung:', meldungen.map((m) => `${m.an} ← ${m.von}: ${m.text}`));
  console.log('6 Meine Zurufe:', (await p.innerText('.karte:has(h2:text("Meine Zurufe"))').catch(() => '-')).replace(/\s+/g, ' '));
  await p.screenshot({ path: '/tmp/jana2-3-zurufe.png', fullPage: true });
  // Peter plant und erledigt (anderes Gerät = Daten direkt ändern)
  z.faellig = plus(1); await p.reload(); await p.waitForTimeout(1500);
  console.log('7 nach Planung:', await p.innerText('.zuruf-stand'));
  z.erledigt = tag; await p.reload(); await p.waitForTimeout(1500);
  console.log('8 nach Erledigt:', await p.innerText('.zuruf-stand'));

  // Weitere Ansichten im iPhone-Format
  for (const [h, n] of [['#heute', 'heute'], ['#monat', 'monat'], ['#mehr', 'mehr']]) { await p.goto('http://localhost:8780/kalender/' + h); await p.waitForTimeout(1200); await p.screenshot({ path: `jana2-k-${n}.png` }); }
  await p.goto('http://localhost:8780/familie/'); await p.waitForTimeout(1800); await p.screenshot({ path: '/tmp/jana2-f-start.png' });
  await p.goto('http://localhost:8780/familie/#listen'); await p.waitForTimeout(1500); await p.screenshot({ path: '/tmp/jana2-f-listen.png' });
  await p.click('[data-punkt="l1|p1"]'); await p.waitForTimeout(1200);
  console.log('9 Familie abgehakt von:', JSON.stringify(fam.listen[0].punkte[0]));
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(1800); await p.screenshot({ path: '/tmp/jana2-hub.png' });
  console.log('Fehler:', errs); await b.close();
})();
