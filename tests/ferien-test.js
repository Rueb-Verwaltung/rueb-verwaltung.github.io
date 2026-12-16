// C11 Schulferien BW: Anzeige im Monat und am Tag, Startseite, Auffrischen aus OpenHolidays (gemockt): siehe abfall-auto-test.js
// C11 Abfallkalender: .ics importieren, Vorabend 19 Uhr, Erinnerung zur Uhrzeit, Abhaken mit Namen
const { chromium, devices } = require('playwright');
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
  let ferienAbrufe = 0;
  await ctx.route('https://openholidaysapi.org/**', (r) => { ferienAbrufe++; r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([
    ['2026-12-23', '2027-01-09', 'Weihnachtsferien'], ['2027-03-30', '2027-04-03', 'Osterferien'], ['2027-05-18', '2027-05-29', 'Pfingstferien'], ['2027-07-29', '2027-09-11', 'Sommerferien'], ['2029-01-02', '2029-01-05', 'Testferien']]
    .map(([a, b, n]) => ({ startDate: a, endDate: b, name: [{ language: 'DE', text: n }] }))) }); });
  await ctx.route('https://dl.test/ics', (r) => r.fulfill({ contentType: 'text/calendar', body: ICS }));
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.addInitScript(() => {
    const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
    for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.export', '"0"');
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => localStorage.setItem('ka.abfallSpaeter', JSON.stringify('2099-01-01')));
  await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForTimeout(3000);
  const fl = await p.evaluate(() => ({ n: FERIEN_LISTE.length, test: FERIEN_LISTE.some((x) => x[2] === 'Testferien'), cache: JSON.parse(localStorage.getItem('ka.schulferien') || 'null') }));
  pruef('Ferien einmal aufgefrischt und im Gerät gemerkt', ferienAbrufe === 1 && fl.test && fl.cache && fl.cache.monat === tag.slice(0, 7), fl);
  // Dezember 2026 ansehen
  await p.evaluate(() => { A.monat = '2026-12'; A.tag = '2026-12-28'; render(); }); await p.waitForTimeout(400);
  const zellen = await p.$$eval('.kt.ferien', (l) => l.map((b) => b.dataset.tag));
  pruef('Monat: 23.–31.12. (plus Folgewoche) markiert, 22.12. nicht', zellen.includes('2026-12-23') && zellen.includes('2026-12-31') && !zellen.includes('2026-12-22'), zellen);
  const tagText = await p.textContent('main');
  pruef('Tag 28.12.: Weihnachtsferien mit Zeitraum', /Weihnachtsferien/.test(tagText) && /23\.12\.2026 bis .*09\.01\.2027/.test(tagText), tagText.slice(0, 600));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c11-ferien.png' });
  const cock = await p.evaluate(() => cockpitDaten().eintraege.filter((e) => e.bereich === 'Schulferien').map((e) => [e.datum, e.titel, e.bis]));
  const imFenster = '2026-12-23' <= new Date(Date.now() + 14 * 864e5).toLocaleDateString('sv') && '2026-12-23' >= tag;
  pruef('Startseite: Ferienbeginn als Hinweis (wenn in den nächsten 14 Tagen)', !imFenster || cock.some((x) => x[0] === '2026-12-23' && /Weihnachtsferien beginnen/.test(x[1]) && x[2] === '2027-01-09'), cock);
  // Jahresdaten (C78)
  const jd = await p.evaluate(() => ({ jetzt: jahresdaten(), spaeter: jahresdaten(S.daten, '2028-06-01'), cock: cockpitDaten().eintraege.filter((e) => e.bereich === 'Jahresdaten').map((e) => e.titel) }));
  pruef('Jahresdaten: Abfall ohne Import fällig, Ferien aktuell', jd.jetzt[0].faellig && !jd.jetzt[1].faellig, jd.jetzt);
  pruef('Jahresdaten: Ferien werden 2028 fällig', jd.spaeter[1].faellig, jd.spaeter[1]);
  pruef('Startseite: Hinweis „Jahresdaten erneuern: Abfallkalender“', jd.cock.some((t) => /Jahresdaten erneuern: Abfallkalender/.test(t)) && !jd.cock.some((t) => /Schulferien/.test(t)), jd.cock);
  await p.goto('http://localhost:8780/kalender/#mehr'); await p.waitForTimeout(2000);
  const mt = await p.textContent('main');
  pruef('Mehr: Gruppe Jahresdaten mit Stand und Knöpfen', /Jahresdaten/.test(mt) && /noch nicht eingespielt/.test(mt) && /bekannt bis .*05\.01\.2029/.test(mt) && await p.isVisible('#jd-ferien-laden') && await p.isVisible('#jd-abfall-import'), mt.slice(0, 900));
  const vor = ferienAbrufe; await p.click('#jd-ferien-laden'); await p.waitForTimeout(1200);
  pruef('„Jetzt neu laden“ holt die Ferien erneut', ferienAbrufe === vor + 1);
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c78-mehr.png', fullPage: true });
  pruef('Zweiter Start im selben Monat: kein neuer Abruf', await (async () => { await p.reload(); await p.waitForTimeout(2500); return ferienAbrufe === 2; })());
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC11 Ferien: BESTANDEN' : '\nC11 Ferien: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
