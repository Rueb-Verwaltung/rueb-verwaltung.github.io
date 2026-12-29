// Büro: aus dem Archiv lernen (C224). Teil 1 prüft die Logik, Teil 2 die App. Alle Namen, Firmen und Schreiben sind erfunden.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { chromium, devices } = require('playwright');
require('./graph-strom.js');
const WURZEL = process.env.WURZEL || path.join(__dirname, '..');
let ok = true;
const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)?.slice(0, 900)); } };
const ORDNER = ['Muster, Anna/Gesundheit', 'Muster, Bernd/Gesundheit', 'Muster/Belege', 'Muster/Belege/2025', 'Muster/Belege/2026', 'Muster/Garten', 'Muster/Hund', 'Muster/Konto', 'Muster/Energie', 'Muster/Vertraege/Schutz', 'Muster/Vertraege/Tele24', 'Scans'];
const ARCHIV = [
  ['2024-01-04 R Hundesteuer.pdf', 'Muster/Hund'], ['2025-01-03 R Hundesteuer.pdf', 'Muster/Hund'],
  ['2025-01-31 R Abrechnung Waldwerke 2024.pdf', 'Muster/Energie'], ['2025-03-02 R Zahnreinigung Bernd.pdf', 'Muster, Bernd/Gesundheit'], ['2025-03-09 R Zahnreinigung Anna.pdf', 'Muster, Anna/Gesundheit'],
  ['2024-10-01 R Autoschutz Kombi.pdf', 'Muster/Belege'], ['2025-10-01 G Schlussrechnung Autoschutz Kombi.pdf', 'Muster/Belege'],
  ['2025-05-01 R Heckenschere.pdf', 'Muster/Garten'], ['2025-06-01 R Heckenschere.pdf', 'Muster/Belege/2025'], ['2025-07-01 R Ferienhaus Passwort 1234567.pdf', 'Muster/Belege'],
  ['2023 Virenwacht.pdf', 'Muster/Vertraege/Schutz'], ['2024-03-23 Vertrag.pdf', 'Muster/Vertraege/Tele24'],
  ['2025-11 Kontoauszug Talbank.pdf', 'Muster/Konto'], ['2025-02-02 R Rechnung.pdf', 'Muster/Belege'], ['2025-02-02 R Leiter.pdf', 'Muster/Belege'], ['Notiz ohne Datum.pdf', 'Muster/Garten'], ['2025-08-08 R Geheimthema.pdf', 'Scans'],
].map(([name, ordner]) => ({ name, ordner }));
function logik() {
  const ctx = { window: {}, console, LS: { get: (k, d) => d, set() {} } }; vm.createContext(ctx);
  ctx.URL = URL; vm.runInContext(fs.readFileSync(path.join(WURZEL, 'scan-eingang/beleg.js'), 'utf8') + '\nglobalThis.BELEG = BELEG;', ctx);
  vm.runInContext(fs.readFileSync(path.join(WURZEL, 'scan-eingang/bestand.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(WURZEL, 'scan-eingang/regeln.js'), 'utf8'), ctx);
  const B = ctx.window.BESTAND, R = ctx.window.REGELN, themen = B.lernen(ARCHIV, ORDNER);
  pruef('Füllwörter, Namen ohne Datum und „Scans“ lehren nichts', !themen.some((t) => /^Rechnung$|Notiz|Geheim/.test(t.name)), themen);
  const v = (text, gelernt = {}) => R.vorschlag({ id: 'x', name: 'scan.pdf', createdDateTime: '2026-12-28T08:00:00Z' }, { text }, { ...R.lernen({ protokoll: [] }, {}), bestand: themen, ...gelernt }, ORDNER);
  let x = v('Gemeinde Beispieltal\nHundesteuer 2027\nBescheid vom 04.12.2026, Betrag 96,00 EUR');
  pruef('Gleiches Thema: Ordner, Name und Grund aus dem Archiv', x?.zielordner === 'Muster/Hund' && x.dateiname === '2026-12-04 R Hundesteuer.pdf' && /wie bei „2025-01-03 R Hundesteuer“ \(2× dort\)/.test(x.empfehlung), x);
  x = v('Waldwerke GmbH\nIhre Abrechnung 2025 vom 30.01.2026\nRechnungsbetrag 512,00 EUR');
  pruef('Jahreszahl im Namen wandert mit', x?.dateiname === '2026-01-30 R Abrechnung Waldwerke 2025.pdf', x?.dateiname);
  x = v('Praxis am Markt\nRechnung vom 02.03.2026\nPatientin Anna Muster\nZahnreinigung 90,00 EUR');
  pruef('Person im Text entscheidet den Ordner', x?.zielordner === 'Muster, Anna/Gesundheit' && /Zahnreinigung Anna/.test(x.dateiname), x);
  x = v('Praxis am Markt\nRechnung vom 02.03.2026\nZahnreinigung 90,00 EUR');
  pruef('Ohne Person: unsicher, kein fremder Vorname im Namen', x?.sicherheit === 'niedrig' && !/Anna|Bernd/.test(x.dateiname) && /Ähnliches liegt auch in/.test(x.empfehlung), x);
  x = v('Gartenmarkt\nRechnung vom 02.05.2026\nHeckenschere 90,00 EUR');
  pruef('Zwei Ordner gleich gut: als unsicher gezeigt', x?.sicherheit === 'niedrig', x);
  x = v('Reisebüro Nord\nFerienhaus\nRechnung vom 02.07.2026');
  pruef('Kennwort und Nummer werden nie übernommen', x && !/1234567|Passwort/.test(x.dateiname), x?.dateiname);
  x = v('Talbank\nKontoauszug November 2026 vom 30.11.2026\n' + 'Umsatz 1,00\n'.repeat(60) + 'Gemeinde Hundesteuer 96,00');
  pruef('Kontoauszug: Zahlungsempfänger im Rumpf zählt nicht', x?.zielordner === 'Muster/Konto' && /^2026-11 /.test(x.dateiname), x);
  x = v('Virenwacht AG\nIhre Verlängerung vom 04.05.2026\nBetrag 39,00 EUR');
  pruef('Name nur mit Jahr lehrt auch', x?.zielordner === 'Muster/Vertraege/Schutz', x);
  x = v('Tele24 GmbH\nVertragsänderung vom 04.05.2026');
  pruef('Allgemeiner Name: der Ordner ist das Thema', x?.zielordner === 'Muster/Vertraege/Tele24', x);
  x = v('Beispiel Versicherung AG\nAutoschutz Kombi, Beitragsrechnung vom 01.10.2026\nBetrag 300,00 EUR');
  pruef('Sonderfall im alten Namen ist kein Muster, Kürzel wie im Archiv', x?.dateiname === '2026-10-01 R Autoschutz Kombi.pdf', x?.dateiname);
  x = v('Firma Nirgendwo\nHerzliche Grüße, wir melden uns demnächst mit einer Einladung.');
  pruef('Unbekanntes bleibt ohne Vorschlag', !x, x);
  x = v('Sehr geehrte Damen und Herren, ' + 'wir schreiben Ihnen heute. '.repeat(30) + 'Der Projekt-Leiter grüßt.');
  pruef('Ein kurzes Wort irgendwo im Text reicht nicht', !x || !/Archiv/.test(x.hinweis), x);
  x = v('Gemeinde Beispieltal\nHundesteuer 2027 vom 04.12.2026', R.lernen({ protokoll: [{ zeit: '2026-10-01', nach: '2026-10-01 S Gemeindepost.pdf', ordner: 'Muster/Belege', absender: 'Gemeinde Beispieltal' }] }, {}));
  pruef('Gelernter Absender geht vor Archiv', x?.zielordner === 'Muster/Belege' && x.gelernt, x);
}
function pdf(text) {
  const strom = 'BT /F1 12 Tf 50 780 Td ' + text.split('\n').map((z) => '(' + z + ') Tj 0 -16 Td').join(' ') + ' ET';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let s = '%PDF-1.4\n'; const off = []; objs.forEach((o, i) => { off.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; }); const x = s.length;
  return Buffer.from(s + `xref\n0 6\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`, 'latin1');
}
async function app(b, stoerung) {
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' }), schreib = [], gelesen = [];
  const vor = { version: 1, ordner: ORDNER, vorschlaege: [] }, status = { version: 1, testmodus: false, todos: {}, protokoll: [] };
  await ctx.route('**/*.workers.dev/**', (r) => r.abort());
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (m !== 'GET') schreib.push(m + ' ' + u.replace(/^.*\/drive/, ''));
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('vorschlaege.json?')) return json({ eTag: 'v1', '@microsoft.graph.downloadUrl': 'https://dl.test/vorschlaege' });
    if (/\/items\/H1\?/.test(u)) return json({ id: 'H1', '@microsoft.graph.downloadUrl': 'https://dl.test/datei/H1' });
    if (/root:\/(?:[^:]*\/)?Scans:\/children/.test(u)) return json({ value: [{ id: 'H1', name: 'scan_001.pdf', file: {}, size: 900, webUrl: 'https://x.test/1', createdDateTime: '2026-12-14T08:00:00Z' }] });
    const o = /root:\/([^:]+):\/children\?\$select=name,file/.exec(u);
    if (o) { gelesen.push(o[1]); if (stoerung) return json({}, 400); return json({ value: ARCHIV.filter((a) => o[1].endsWith(a.ordner)).map((a) => ({ name: a.name, file: {} })) }); }
    if (u.includes('/children')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => { const u = r.request().url(); return r.fulfill(u.endsWith('/status') ? { contentType: 'application/json', body: JSON.stringify(status) } : u.endsWith('/vorschlaege') ? { contentType: 'application/json', body: JSON.stringify(vor) } : { contentType: 'application/pdf', body: pdf('Gemeinde Beispieltal\nHundesteuer 2027\nBescheid vom 04.12.2026\nBetrag 96,00 EUR') }); });
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Test', mail: 't@x.test' })); });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => /about:blank/.test(p.url()) || errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#eingang');
  return { ctx, p, errs, schreib, gelesen };
}
(async () => {
  logik();
  const b = await chromium.launch();
  let a = await app(b);
  const blatt = async (p) => {   // Prüfen-Blatt öffnen und Empfehlung, Ordner, Name lesen
    await p.waitForSelector('[data-pruefen="H1"]', { timeout: 20000 }); await p.waitForFunction(() => Object.values(S.regel || {}).some((v) => /wie bei/.test(v.empfehlung)), null, { timeout: 15000 }).catch(() => {});
    await p.click('[data-pruefen="H1"]'); await p.click('#az-aktion'); await p.click('#sa-ablegen'); await p.waitForTimeout(800);
    return [await p.innerText('.empfehlung'), await p.inputValue('#p-ordner'), await p.inputValue('#p-name')];
  };
  let x = await blatt(a.p); const passt = (x) => /Hund“ – wie bei „2025-01-03 R Hundesteuer“/.test(x[0]) && x[1] === 'Muster/Hund' && x[2] === '2026-12-04 R Hundesteuer.pdf';
  pruef('App: Prüfen-Blatt nennt „wie bei …“, Ordner und Name vorbelegt', passt(x), x);
  if (process.env.BILDER) await a.p.screenshot({ path: process.env.BILDER + '/bestand.png' });
  pruef('App: jeder Ordner einmal gelesen, „Scans“ nicht', a.gelesen.length === ORDNER.length - 1, a.gelesen);
  pruef('App: nichts verschoben, umbenannt oder in Ordnern geschrieben', !a.schreib.some((x) => /^(PATCH|DELETE|POST)/.test(x) || /Muster/.test(x)), a.schreib);
  const vorher = a.gelesen.length; await a.p.goto('about:blank'); await a.p.goto('http://localhost:8780/scan-eingang/#eingang'); x = await blatt(a.p);
  pruef('App: am selben Tag nicht noch einmal gelesen, Vorschlag bleibt', a.gelesen.length === vorher && passt(x), [a.gelesen.length, x]);
  pruef('App: keine Skriptfehler', !a.errs.length, a.errs); await a.ctx.close();
  a = await app(b, true); await a.p.waitForTimeout(5000);
  pruef('Störung beim Lesen: App läuft weiter, kein halbes Wissen gespeichert', !a.errs.length && /scan|Hundesteuer|Gemeinde/i.test(await a.p.innerText('#inhalt')) && !(await a.p.evaluate(() => localStorage.getItem('se.bestand'))), a.errs);
  await b.close(); console.log(ok ? '\nBESTAND: BESTANDEN' : '\nBESTAND: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
