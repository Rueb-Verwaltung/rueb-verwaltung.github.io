// C109 Excel → App: Arbeit in „Aufgaben aktuell.xlsx“ wird erkannt, nicht überschrieben und nach Bestätigung übernommen.
// Die Excel wird mit openpyxl bearbeitet (wie Excel: gemeinsame Texte, Uhrzeit als Zahl, Zeile gelöscht/angefügt).
const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const TMP = process.env.TMPDIR_TEST || '/tmp/claude-0/s/545963958942/scratchpad';
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 800)); } };
  const kal = { version: 1, termine: [
      { id: 't1', titel: 'Zahnarzt', datum: '2027-01-10', zeit: '09:00', zeitEnde: '09:30', person: 'Peter' },
      { id: 't2', titel: 'Yoga', datum: '2027-01-11', person: 'Jana' },
      { id: 't3', titel: 'Geburtstag Oma', datum: '2027-03-03', person: 'Jana', rhythmus: { einheit: 'jahr', intervall: 1 } } ],
    aufgaben: [{ id: 'a1', titel: 'Gelbe Tonne', faellig: '2027-01-09', person: 'Peter & Jana', bereich: 'Müll' },
      { id: 'a2', titel: 'Steuer', faellig: '2027-05-31', person: 'Peter', rhythmus: { einheit: 'jahr', intervall: 1 } },
      { id: 'a3', titel: 'Altes', faellig: '2026-01-01', erledigt: '2026-01-02T10:00:00.000Z' }], verlauf: [],
    export: { monat: new Date().toISOString().slice(0, 7), zeit: new Date().toISOString() } };
  const ctx = await b.newContext({ timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); });
  const puts = []; let excel = null;
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (m === 'PUT') { puts.push(u); if (u.includes('kalender-daten.json')) kal.neu = JSON.parse(r.request().postData()); return json({ id: 'f', eTag: 'neu' + puts.length }); }
    if (u.includes('Aufgaben aktuell.xlsx')) return excel ? json({ id: 'xl', eTag: 'von-hand', file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/xl' }) : json({}, 404);
    if (u.includes('/children')) return json({ value: [] });
    return json({ id: 'x', folder: {} }); });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.route('https://dl.test/xl', (r) => r.fulfill({ body: excel }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/kalender/#mehr'); await p.waitForTimeout(2500);
  // 1. App-Excel erzeugen, Rundlauf ohne Änderung = gleicher Fingerabdruck
  const b64 = await p.evaluate(async () => { const x = await xlsxErzeugen(excelBlaetterMitAbdruck(S.daten)); let s = ''; x.forEach((c) => s += String.fromCharCode(c)); return btoa(s); });
  fs.writeFileSync(TMP + '/xl-app.xlsx', Buffer.from(b64, 'base64'));
  const rund = await p.evaluate(async (b) => { const by = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); return excelLesenAbgleich(by.buffer); }, b64);
  pruef('Unverändert: Fingerabdruck gleich', rund.aktuell === rund.gespeichert && !!rund.gespeichert, rund);
  // 2. Mit openpyxl „von Hand“ bearbeiten
  execFileSync('python3', ['-I', '-c', `
import openpyxl, datetime, sys
wb = openpyxl.load_workbook(sys.argv[1])
t = wb['Termine']
for row in t.iter_rows(min_row=2):
    if row[0].value == 'Zahnarzt': row[0].value = 'Zahnarzt Dr. Neu'; row[2].value = datetime.time(10, 30)
for i, row in enumerate(t.iter_rows(min_row=2), start=2):
    if row[0].value == 'Yoga': t.delete_rows(i); break
a = wb['Aufgaben']
a.append(['Reifen wechseln', datetime.datetime(2027, 2, 1), 'Peter'])
wb.save(sys.argv[2])`, TMP + '/xl-app.xlsx', TMP + '/xl-hand.xlsx']);
  excel = fs.readFileSync(TMP + '/xl-hand.xlsx');
  const liste = await p.evaluate(async () => { const x = await excelPruefen(); return x && x.liste.map((c) => [c.art, c.typ, c.titel, (c.felder || []).map((f) => f.f + ':' + f.neu).join(',')]); });
  pruef('Erkannt: Zahnarzt geändert (Titel, Uhrzeit)', liste && liste.some((c) => c[1] === 'geaendert' && c[3] === 'titel:Zahnarzt Dr. Neu,zeit:10:30'), liste);
  pruef('Erkannt: neue Zeile ohne ID', liste && liste.some((c) => c[1] === 'neu' && c[2] === 'Reifen wechseln'), liste);
  pruef('Erkannt: Yoga in Excel gelöscht', liste && liste.some((c) => c[1] === 'fehlt' && c[2] === 'Yoga'), liste);
  pruef('Nichts sonst (Wiederholung, Erledigt, Datum stabil)', liste && liste.length === 3, liste);
  // 3. Export darf die Excel jetzt NICHT überschreiben
  const vorher = puts.length;
  await p.evaluate(() => exportSchreiben(false));
  pruef('Excel nicht überschrieben', !puts.slice(vorher).some((u) => u.includes('Aufgaben aktuell.xlsx')), puts.slice(vorher));
  // 4. Über die Oberfläche übernehmen (Löschen bleibt aus)
  await p.evaluate(() => render()); await p.click('#m-excel'); await p.waitForTimeout(500);
  await p.screenshot({ path: TMP + '/excel-blatt.png' });
  const haken = await p.$$eval('#dlg [data-xl]', (l) => l.map((x) => x.checked));
  pruef('Löschen nicht vorausgewählt', haken.filter(Boolean).length === 2, haken);
  await p.click('#dlg button[type=submit]'); await p.waitForTimeout(2000);
  const d = kal.neu;
  pruef('Übernommen: Zahnarzt neu', d && d.termine.find((t) => t.id === 't1')?.titel === 'Zahnarzt Dr. Neu' && d.termine.find((t) => t.id === 't1').zeit === '10:30');
  pruef('Übernommen: Reifen wechseln mit Datum', d && d.aufgaben.some((a) => a.titel === 'Reifen wechseln' && a.faellig === '2027-02-01' && a.id));
  pruef('Yoga bleibt (nicht angehakt)', d && d.termine.some((t) => t.id === 't2'));
  pruef('Wiederholung Steuer erhalten', d && d.aufgaben.find((a) => a.id === 'a2')?.rhythmus?.einheit === 'jahr');
  pruef('Danach Excel neu geschrieben', puts.some((u) => u.includes('Aufgaben aktuell.xlsx')));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nEXCEL-RÜCKWEG: BESTANDEN' : '\nEXCEL-RÜCKWEG: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
