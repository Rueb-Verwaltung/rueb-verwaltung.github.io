// C11 Abfallkalender (automatisch aus dem Ordner): siehe abfall-auto-test.js
// C11 Abfallkalender: .ics importieren, Vorabend 19 Uhr, Erinnerung zur Uhrzeit, Abhaken mit Namen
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
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.export', '"0"');
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(1500);
  const ymd = (n) => plus(n).replace(/-/g, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0',
    'BEGIN:VEVENT', `DTSTART;VALUE=DATE:${ymd(3)}`, 'SUMMARY:Restmüll', 'END:VEVENT',
    'BEGIN:VEVENT', `DTSTART;VALUE=DATE:${ymd(3)}`, 'SUMMARY:Papier', 'END:VEVENT',
    'BEGIN:VEVENT', `DTSTART;VALUE=DATE:${ymd(8)}`, 'SUMMARY:Bioabfall', 'END:VEVENT',
    'BEGIN:VEVENT', `DTSTART;VALUE=DATE:${ymd(12)}`, 'SUMMARY:Gelber ', ' Sack', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20250105', 'SUMMARY:Restmüll', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  await p.goto('http://localhost:8780/kalender/#mehr'); await p.waitForTimeout(1200);
  pruef('Mehr: Eintrag Abfallkalender', await p.isVisible('#m-abfall'));
  await p.setInputFiles('#m-abfall-datei', { name: 'abfall.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics) }); await p.waitForTimeout(800);
  const vs = (await p.innerText('dialog[open]')).replace(/\s+/g, ' ');
  pruef('Vorschau: 3 Erinnerungen, alte übersprungen', /3 Erinnerungen am Vorabend/.test(vs) && /Restmüll \+ Papier rausstellen/.test(vs) && /19 Uhr/.test(vs), vs);
  await p.screenshot({ path: 'c11-vorschau.png' });
  await p.click('#aform [type="submit"]'); await p.waitForTimeout(1500);
  const m = kal.aufgaben.filter((a) => a.quelle === 'abfallkalender');
  const r = m.find((a) => a.abfuhr === plus(3));
  pruef('3 Aufgaben gespeichert', m.length === 3, m);
  pruef('Vorabend 19:00, zur Uhrzeit, Peter & Jana', r && r.faellig === plus(2) && r.zeit === '19:00' && r.erinnern === -1 && r.person === 'Peter & Jana', r);
  pruef('Gelber Sack (gefaltete Zeile)', m.some((a) => a.titel === 'Gelber Sack rausstellen'));
  // zweiter Import: nichts doppelt
  await p.goto('http://localhost:8780/kalender/#mehr'); await p.waitForTimeout(1000);
  await p.setInputFiles('#m-abfall-datei', { name: 'abfall.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics) }); await p.waitForTimeout(800);
  pruef('Zweiter Import: 0 neu', /0 Erinnerungen am Vorabend werden angelegt, 3 sind schon vorhanden/.test((await p.innerText('dialog[open]')).replace(/\s+/g, ' ')));
  await p.click('dialog[open] [data-zu]'); await p.waitForTimeout(300);
  const ck = await p.evaluate((id) => cockpitDaten().eintraege.find((e) => e.id === id), r.id);
  const soll = new Date(`${plus(2)}T19:00:00`).toISOString().slice(0, 19) + 'Z';
  pruef('Push-Zeitpunkt genau 19:00', ck && ck.erinnerung === soll, [ck, soll]);
  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(1200);
  await p.click(`[data-erledigt="${r.id}"]`); await p.waitForTimeout(1500);
  const v = (kal.verlauf || []).find((x) => x.id === r.id);
  pruef('Abgehakt mit Namen im Verlauf', !kal.aufgaben.find((a) => a.id === r.id) && (kal.archiv || []).some((e) => e.grund === 'erledigt' && e.eintrag?.id === r.id && e.wer === 'Peter') && v && v.wer === 'Peter', v);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC11: BESTANDEN' : '\nC11: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
