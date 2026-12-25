// C11 Abfallkalender (automatisch aus dem Ordner): siehe abfall-auto-test.js
// C11 Abfallkalender: .ics importieren, Vorabend 19 Uhr, Erinnerung zur Uhrzeit, Abhaken mit Namen
const { chromium, devices } = require('playwright');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const tag = new Date().toLocaleDateString('sv');
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const ymd0 = (n) => plus(n).replace(/-/g, '');
const ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', `DTSTART;VALUE=DATE:${ymd0(3)}`, 'SUMMARY:Restmüll', 'END:VEVENT',
  'BEGIN:VEVENT', `DTSTART;VALUE=DATE:${ymd0(9)}`, 'SUMMARY:Bioabfall', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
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
    if (u.includes('Abfallkalender 2027 Test.ics?')) return json({ id: 'ics', '@microsoft.graph.downloadUrl': 'https://dl.test/ics' });
    if (u.includes('/children') && /Kalender/.test(u)) return json({ value: [{ name: 'Abfallkalender 2027 Test.ics', file: {} }, { name: 'kalender-daten.json', file: {} }] });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({ id: 'x', folder: {} });
  });
  await ctx.route('https://dl.test/ics', (r) => r.fulfill({ contentType: 'text/calendar', body: ICS }));
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.addInitScript(() => {
    const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
    for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.export', '"0"');
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(3500);
  const t = (await p.isVisible('#aform')) ? await p.textContent('#dlg') : '';
  pruef('Abfallkalender im Ordner gefunden und angeboten', /Abfallkalender 2027 Test\.ics/.test(t) && /2 Erinnerungen/.test(t), t.slice(0, 300));
  await p.click('#aform [type=submit]'); await p.waitForTimeout(1500);
  pruef('Übernommen: 2 Müll-Aufgaben am Vorabend', kal.aufgaben.filter((x) => x.quelle === 'abfallkalender').length === 2 && kal.aufgaben.some((x) => x.id === 'abfall-' + plus(3) && x.faellig === plus(2)), kal.aufgaben.map((x) => x.id));
  await p.reload(); await p.waitForTimeout(3500);
  pruef('Danach kein erneutes Angebot', !(await p.isVisible('#aform')));
  // „Später“: eine Woche Ruhe
  kal.aufgaben = kal.aufgaben.filter((x) => x.quelle !== 'abfallkalender'); etag++;
  await p.reload(); await p.waitForTimeout(3500);
  await p.click('#abfall-spaeter'); await p.waitForTimeout(300);
  await p.reload(); await p.waitForTimeout(3500);
  pruef('„Später“: eine Woche nicht mehr fragen', !(await p.isVisible('#aform')) && await p.evaluate(() => JSON.parse(localStorage.getItem('ka.abfallSpaeter')) > new Date().toLocaleDateString('sv')));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC11 auto: BESTANDEN' : '\nC11 auto: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
