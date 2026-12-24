// C189 Kalender übernehmen: .ics/.zip/.vcf je Person, Geburtstage eigener Kalender, je Kind einer. Alle Namen und Daten sind erfunden.
const { chromium, devices } = require('playwright');
const path = require('path');
const JSZip = require(path.join(process.env.KALENDER || path.join(__dirname, '../../kalender'), 'lib/jszip.min.js'));
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const y = (iso) => iso.replace(/-/g, '');
const ics = (name, ev) => ['BEGIN:VCALENDAR', 'VERSION:2.0', `X-WR-CALNAME:${name}`, 'BEGIN:VTIMEZONE', 'TZID:Europe/Berlin', 'BEGIN:STANDARD', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE', ...ev.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const wtag = (wt, ab) => { let i = ab; while (new Date(plus(i) + 'T12:00').getDay() !== wt) i++; return plus(i); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)?.slice(0, 900)); } };
  let kal = { version: 1, verlauf: [], export: { monat: plus(0).slice(0, 7) }, extra: 'bleibt', aufgaben: [],
    termine: [{ id: 'alt1', titel: 'Vorhandener Termin', datum: plus(5), zeit: '10:00', person: 'Peter', rhythmus: null, ort: '', notiz: '', bereich: '' }] };
  let etag = 0; const puts = {};
  const ctx = await b.newContext({ ...devices['iPhone 13'], timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e' + etag, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('kalender-daten.json:/content') && m === 'PUT') { kal = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (m === 'PUT') { puts[u] = r.request().postDataBuffer(); return json({ id: 'f', eTag: 'x' }); }
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({ id: 'x', folder: {} });
  });
  await ctx.route(/workers\.dev|openholidaysapi/, (r) => r.abort());   // Test erreicht nie den echten Push-Dienst
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/kalender/#mehr'); await p.waitForTimeout(2000);

  // 1. Kind anlegen
  await p.click('#m-kinder'); await p.click('#kk-neu'); await p.fill('[data-kn="0"]', 'Testkind'); await p.click('#kkform [type="submit"]'); await p.waitForTimeout(900);
  pruef('Kind gespeichert, Zusatzfeld bleibt', kal.kinder?.[0]?.name === 'Testkind' && kal.extra === 'bleibt', kal);

  // 2. Google-ZIP, iCloud-ICS, Outlook-ICS, Kontakte
  const mo = wtag(1, -30), di = wtag(2, 3);
  const peter = ics('Peter privat', [
    ['UID:p1', `DTSTART:${y(plus(10))}T080000Z`, `DTEND:${y(plus(10))}T093000Z`, 'SUMMARY:Werkstatt\\, Reifen', 'LOCATION:Musterstr. 1\\, Stadt', 'DESCRIPTION:Zeile 1\\nZeile 2 mit lan', ' gem Text', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Alarmtext', 'TRIGGER:-PT1H', 'END:VALARM'],
    ['UID:p2', `DTSTART;VALUE=DATE:${y(plus(20))}`, `DTEND;VALUE=DATE:${y(plus(23))}`, 'SUMMARY:Kurzurlaub'],
    ['UID:p3', `DTSTART;TZID=Europe/Berlin:${y(mo)}T190000`, `DTEND;TZID=Europe/Berlin:${y(mo)}T200000`, 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', `EXDATE;TZID=Europe/Berlin:${y(wtag(1, 7))}T190000`, 'SUMMARY:Training'],
    ['UID:p4', `DTSTART;TZID=Europe/Berlin:${y(plus(-60))}T100000`, 'SUMMARY:Alter Termin'],
    ['UID:p5', `DTSTART;TZID=Europe/Berlin:${y(plus(12))}T120000`, 'STATUS:CANCELLED', 'SUMMARY:Abgesagt'],
    ['UID:g1', `DTSTART;TZID=Europe/Berlin:${y(plus(14))}T180000`, `DTEND;TZID=Europe/Berlin:${y(plus(14))}T200000`, 'SUMMARY:Elternabend'],
    ['UID:p6', `DTSTART;VALUE=DATE:19500315`, 'RRULE:FREQ=YEARLY', 'SUMMARY:Oma Muster hat Geburtstag'],
    ['UID:p7', `DTSTART;TZID=Europe/Berlin:${y(plus(5))}T100000`, 'SUMMARY:Vorhandener Termin'],
    ['UID:p8', `DTSTART;TZID=Europe/Berlin:${y(di)}T200000`, 'RRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=5', 'SUMMARY:Stammtisch'],
    ['UID:p9', `DTSTART;TZID=Europe/Berlin:${y(plus(2))}T070000`, 'RRULE:FREQ=DAILY;COUNT=4', 'SUMMARY:Tabletten'],
    ['UID:p10', `DTSTART;TZID=Europe/Berlin:${y(plus(30))}T150000`, 'SUMMARY:Geburtstagsfeier Tom'] ]);
  const zip = new JSZip(); zip.file('peter_x@group.calendar.google.com.ics', peter); zip.file('Feiertage.ics', ics('Feiertage in Deutschland', [['UID:f', `DTSTART;VALUE=DATE:${y(plus(3))}`, 'SUMMARY:Tag X']]));
  const jana = ics('Jana', [['UID:g1', `DTSTART;TZID=Europe/Berlin:${y(plus(14))}T180000`, `DTEND;TZID=Europe/Berlin:${y(plus(14))}T200000`, 'SUMMARY:Elternabend'],
    ['UID:j1', `DTSTART;TZID=Europe/Berlin:${y(plus(4))}T093000`, 'SUMMARY:Friseur'],
    ['UID:j2', `DTSTART;TZID=Europe/Berlin:${y(plus(1))}T080000`, 'RRULE:FREQ=WEEKLY', 'SUMMARY:Kurs'],
    ['UID:j2', `RECURRENCE-ID;TZID=Europe/Berlin:${y(plus(8))}T080000`, `DTSTART;TZID=Europe/Berlin:${y(plus(9))}T110000`, 'SUMMARY:Kurs (verschoben)']]);
  const kind = ics('Schulsachen', [['UID:k1', `DTSTART;TZID="W. Europe Standard Time":${y(plus(6))}T160000`, 'SUMMARY:Schwimmen']]);
  const vcf = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:Oma Muster', 'BDAY:1950-03-15', 'END:VCARD', 'BEGIN:VCARD', 'VERSION:3.0', 'FN:Onkel Test', 'BDAY;X-APPLE-OMIT-YEAR=1604:1604-07-09', 'END:VCARD', 'BEGIN:VCARD', 'VERSION:3.0', 'FN:Firma Nord', 'BDAY:19800101', 'END:VCARD', 'BEGIN:VCARD', 'FN:Ohne Datum', 'END:VCARD'].join('\r\n');
  const dateien = [{ name: 'google.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) }, { name: 'jana.ics', mimeType: 'text/calendar', buffer: Buffer.from(jana) }, { name: 'kind.ics', mimeType: 'text/calendar', buffer: Buffer.from(kind) }, { name: 'kontakte.vcf', mimeType: 'text/vcard', buffer: Buffer.from(vcf) }];
  const einlesen = async () => { await p.goto('http://localhost:8780/kalender/#mehr'); await p.waitForTimeout(900); await p.setInputFiles('#m-ics-datei', dateien); await p.waitForTimeout(1200); };
  await einlesen();
  const wahl = await p.$$eval('[data-ziel]', (l) => l.map((s) => s.value));
  pruef('Vorschlag: Peter, Feiertage nicht, Jana, bitte wählen, Geburtstage', JSON.stringify(wahl) === JSON.stringify(['Peter', '', 'Jana', '?', '*geb']), wahl);
  const vorher = etag; await p.click('#k-los'); await p.waitForTimeout(400);
  pruef('Ohne Zuordnung wird nichts gespeichert', etag === vorher && await p.isVisible('#kform'));
  await p.selectOption('#k-ziel-3', 'Testkind');
  await p.click('#kform summary'); await p.click('text=Firma Nord'); await p.waitForTimeout(300);
  if (process.env.BILD) await p.screenshot({ path: process.env.BILD });
  await p.click('#k-los'); await p.waitForTimeout(1500);
  const f = (t) => kal.termine.filter((x) => x.titel === t), e1 = (t) => f(t)[0] || {};
  pruef('Uhrzeit aus UTC, Ort, Notiz, Erinnerung', e1('Werkstatt, Reifen').zeit === new Date(plus(10) + 'T08:00Z').toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }) && e1('Werkstatt, Reifen').ort === 'Musterstr. 1, Stadt' && e1('Werkstatt, Reifen').notiz === 'Zeile 1\nZeile 2 mit langem Text' && e1('Werkstatt, Reifen').erinnern === 60, e1('Werkstatt, Reifen'));
  pruef('Mehrtägig: letzter Tag stimmt', e1('Kurzurlaub').datum === plus(20) && e1('Kurzurlaub').ende === plus(22), e1('Kurzurlaub'));
  pruef('Montag und Mittwoch: zwei Serien ab heute', f('Training').length === 2 && f('Training').every((t) => t.rhythmus.einheit === 'woche' && t.datum >= plus(0)), f('Training'));
  pruef('Ausgefallener Tag fehlt im Kalender', await p.evaluate((d) => S.daten.termine.filter((t) => t.titel === 'Training').every((t) => !vorkommen(t, d, d).length), wtag(1, 7)));
  pruef('Vergangenes und Abgesagtes nicht übernommen', !f('Alter Termin').length && !f('Abgesagt').length && !f('Tag X').length);
  pruef('Gleicher Termin bei beiden → Peter & Jana, einmal', f('Elternabend').length === 1 && e1('Elternabend').person === 'Peter & Jana', f('Elternabend'));
  pruef('Vorhandener Termin nicht doppelt', f('Vorhandener Termin').length === 1);
  pruef('Oma nur einmal (Kalender und Kontakte), jährlich', kal.termine.filter((t) => /Oma/.test(t.titel)).length === 1 && kal.termine.find((t) => /Oma/.test(t.titel)).rhythmus.einheit === 'jahr', kal.termine.filter((t) => /Oma/.test(t.titel)));
  pruef('Geburtstag ohne Jahr, abgewählter Kontakt fehlt', e1('Geburtstag Onkel Test').datum?.endsWith('-07-09') && e1('Geburtstag Onkel Test').datum > '2000' && !f('Geburtstag Firma Nord').length);
  pruef('Feier bleibt im Kalender der Person', e1('Geburtstagsfeier Tom').person === 'Peter' && !e1('Geburtstagsfeier Tom').rhythmus && await p.evaluate(() => kalenderVon(S.daten.termine.find((t) => t.titel === 'Geburtstagsfeier Tom'))) === 'peter');
  pruef('Jeden 2. Dienstag, 5-mal: Einzeltermine', f('Stammtisch').length === 5 && f('Stammtisch').every((t) => !t.rhythmus && new Date(t.datum + 'T12:00').getDay() === 2 && +t.datum.slice(8) > 7 && +t.datum.slice(8) < 15), f('Stammtisch').map((t) => t.datum));
  pruef('Täglich, 4-mal: Serie endet', e1('Tabletten').rhythmus?.bis === plus(5) && await p.evaluate(() => vorkommen(S.daten.termine.find((t) => t.titel === 'Tabletten'), heute(), plusTage(heute(), 60)).length) === 4, e1('Tabletten'));
  pruef('Verschobener Serientermin ersetzt den alten Tag', e1('Kurs').rhythmus?.ohne?.[0] === plus(8) && e1('Kurs (verschoben)').datum === plus(9), [f('Kurs'), f('Kurs (verschoben)')]);
  pruef('Kind: eigener Kalender', e1('Schwimmen').person === 'Testkind' && e1('Schwimmen').zeit === '16:00');
  await p.waitForTimeout(6000);
  const kindDatei = Object.entries(puts).find(([u]) => u.includes('Einzelne Kalender/Rueb Testkind.ics'));
  pruef('Export: eigene Datei je Kind', kindDatei && kindDatei[1].toString().includes('Schwimmen'), Object.keys(puts));
  const gesamt = Object.entries(puts).find(([u]) => u.includes('Kalender aktuell.ics'))?.[1].toString() || '';
  pruef('Export: Ende und Ausfall der Serie', /UNTIL=/.test(gesamt) && /EXDATE;TZID=Europe\/Berlin:/.test(gesamt));
  const ck = await p.evaluate(() => cockpitDaten().eintraege.find((e) => /Schwimmen/.test(e.titel)));
  pruef('Startseite: Kind mit Namen unter „Kinder“', ck.titel === 'Testkind: Schwimmen' && ck.person === 'Kinder', ck);
  pruef('Excel-Abgleich sieht den Import nicht als Änderung', await p.evaluate(async () => { const x = await excelLesenAbgleich(await xlsxErzeugen(excelBlaetterMitAbdruck(S.daten))); return x.gespeichert === x.aktuell; }));

  // 3. Bearbeiten erhält Ende und Ausfälle
  await p.evaluate(() => terminBlatt(S.daten.termine.find((t) => t.titel === 'Kurs'))); await p.waitForTimeout(400);
  await p.fill('#e-titel', 'Kurs neu'); await p.click('#eform [type="submit"]'); await p.waitForTimeout(900);
  pruef('Bearbeiten: Ausfall bleibt', e1('Kurs neu').rhythmus?.ohne?.length === 1, e1('Kurs neu'));

  // 4. Zweiter Import: nichts doppelt
  const n = kal.termine.length; await einlesen(); await p.selectOption('#k-ziel-3', 'Testkind'); await p.click('#kform summary'); await p.click('text=Firma Nord'); await p.waitForTimeout(300);
  pruef('Zweiter Import: 0 neu, Knopf gesperrt', /0 Termine neu/.test(await p.innerText('#k-ergebnis')) && await p.isDisabled('#k-los'), await p.innerText('#k-ergebnis'));
  await p.click('dialog[open] [data-zu]');

  // 5. Zurücknehmen
  await p.click('#m-ics-zurueck'); await p.waitForTimeout(300); await p.click('#fform [type="submit"]'); await p.waitForTimeout(1200);
  pruef('Zurücknehmen: nur der vorhandene Termin bleibt', n > 10 && kal.termine.length === 1 && kal.termine[0].id === 'alt1', kal.termine.length);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC189: BESTANDEN' : '\nC189: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
