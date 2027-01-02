// Büro: Aus Umbenennungen lernen (C260). Betrag neu einsetzen, alte Nummern und Monate weglassen, mehrere Namen je Absender,
// Scans mit Aufgabe lehren mit. Teil 1 prüft die Logik, Teil 2 den Ablauf in der App. Alle Namen, Firmen und Schreiben sind erfunden.
// Start: Testserver auf 8780, dann: node tests/namen-lernen-c260-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const { chromium, devices } = require('playwright');
require('./graph-strom.js');
const WURZEL = process.env.WURZEL || path.join(__dirname, '..');
let ok = true;
const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)?.slice(0, 900)); } };
function logik() {
  const ctx = { window: {}, console, LS: { get: (k, d) => d, set() {} }, URL }; vm.createContext(ctx);
  for (const f of ['beleg.js', 'bestand.js', 'regeln.js']) vm.runInContext(fs.readFileSync(path.join(WURZEL, 'scan-eingang', f), 'utf8') + (f === 'beleg.js' ? '\nglobalThis.BELEG = BELEG;' : ''), ctx);
  const R = ctx.window.REGELN, A = 'Musterwerk GmbH';
  const e = (nach, mehr = {}) => ({ id: 'a', nach, ordner: 'Haus/Strom', absender: A, zeit: '2026-12-02T08:00:00Z', ...mehr });
  const v = (text, ...protokoll) => R.vorschlag({ id: 'x', name: 'scan.pdf', createdDateTime: '2027-01-02T08:00:00Z' }, { text }, R.lernen({ protokoll }, {}), ['Haus/Strom', 'Haus/Schutz']) || {};
  const NEU = `${A}\nRechnung vom 02.01.2027\nGesamtbetrag 99,00 EUR`, name = (nach, text = NEU) => v(text, e(nach)).dateiname;
  const gleich = (was, ist, soll) => pruef(was, ist === soll, [ist, soll]);
  gleich('Thema bleibt, Datum neu', name('2026-12-01 R Strom Werkstatt.pdf'), '2027-01-02 R Strom Werkstatt.pdf');
  gleich('Betrag vorn neu eingesetzt', name('2026-12-01 R 13,34€ Strom.pdf'), '2027-01-02 R 99,00€ Strom.pdf');
  gleich('Betrag hinten mit Leerzeichen', name('2026-12-01 R Strom 1.013,34 €.pdf'), '2027-01-02 R Strom 99,00 €.pdf');
  gleich('Betrag in EUR', name('2026-12-01 R Strom 13,34 EUR.pdf'), '2027-01-02 R Strom 99,00 EUR.pdf');
  gleich('Betrag ohne Cent', name('2026-12-01 R Strom 565 €.pdf'), '2027-01-02 R Strom 99,00 €.pdf');
  gleich('Betrag mit Tausenderpunkt ohne Cent', name('2026-12-01 R Strom 1.013 €.pdf'), '2027-01-02 R Strom 99,00 €.pdf');
  const ohne = v(`${A}\nSchreiben vom 02.01.2027\nWir danken`, e('2026-12-01 S 13,34€ Strom.pdf'));
  pruef('Betrag nicht gelesen: weg statt alt, mit Hinweis', ohne.dateiname === '2027-01-02 S Strom.pdf' && /Betrag nicht sicher gelesen/.test(ohne.empfehlung), ohne);
  gleich('Rechnungsnummer und Monat fallen weg', name('2026-12-01 R Strom RE-4711 Dezember.pdf'), '2027-01-02 R Strom.pdf');
  gleich('„Nr.“ und „vom“ fallen mit weg', name('2026-12-01 R Strom Rechnungsnr. 2026-117 vom 01.12.2026.pdf'), '2027-01-02 R Strom.pdf');
  gleich('Zeitraum fällt weg', name('2026-12-01 R Strom Oktober bis Dezember 2026.pdf'), '2027-01-02 R Strom.pdf');
  gleich('Jahr wandert mit', name('2026-12-01 R Strom 2026.pdf'), '2027-01-02 R Strom 2027.pdf');
  gleich('Hausnummer und „Tele24“ bleiben', name('2026-12-01 R Strom Beispielweg 41 Tele24.pdf'), '2027-01-02 R Strom Beispielweg 41 Tele24.pdf');
  gleich('Vertragsnummer bleibt, wenn sie im Schreiben steht', name('2026-12-01 R Strom 7788990.pdf', NEU + '\nVertrag 7788990'), '2027-01-02 R Strom 7788990.pdf');
  gleich('Monat im Wort („Maibaum“, „Mai-Ausflug“) bleibt', name('2026-12-01 R Maibaum Mai-Ausflug.pdf'), '2027-01-02 R Maibaum Mai-Ausflug.pdf');
  pruef('Nur Nummer im Namen: kein leerer Name', /^2027-01-02 R \S+/.test(name('2026-12-01 R 4711001.pdf')) && !/4711001/.test(name('2026-12-01 R 4711001.pdf')), name('2026-12-01 R 4711001.pdf'));
  // Mehrere Namen
  const haus = e('2026-10-01 R Hausrat.pdf', { ordner: 'Haus/Schutz' }), haft = e('2026-11-01 R Haftpflicht.pdf', { geaendert: { dateiname: ['2026-11-01 R Hausrat.pdf', '2026-11-01 R Haftpflicht.pdf'] }, berichtigt: false });
  let x = v(NEU + '\nIhre Hausratversicherung', haus, haft);
  pruef('Zwei Verträge: der passende Name samt Ordner', x.dateiname === '2027-01-02 R Hausrat.pdf' && x.zielordner === 'Haus/Schutz' && x.sicherheit !== 'niedrig', x);
  gleich('… und der andere', v(NEU + '\nIhre Haftpflicht', haus, haft).dateiname, '2027-01-02 R Haftpflicht.pdf');
  x = v(NEU, haus, haft);
  pruef('Kein Name passt: der letzte, aber als unsicher gezeigt', x.dateiname === '2027-01-02 R Haftpflicht.pdf' && x.sicherheit === 'niedrig' && /mehrere Namen/.test(x.empfehlung), x);
  const alt = e('2026-10-01 R Allgemeinstrom.pdf'), g = { dateiname: ['2026-11-01 R Allgemeinstrom.pdf', '2026-11-01 R Treppenhaus.pdf'] }, TEXT = NEU + '\nAllgemeinstrom';
  gleich('Berichtigung: der alte Name kommt nicht wieder', v(TEXT, alt, e('2026-11-01 R Treppenhaus.pdf', { geaendert: g, berichtigt: true })).dateiname, '2027-01-02 R Treppenhaus.pdf');
  gleich('Einträge vor C260: wie bisher gilt der letzte Name', v(TEXT, alt, e('2026-11-01 R Treppenhaus.pdf', { geaendert: g })).dateiname, '2027-01-02 R Treppenhaus.pdf');
  gleich('Mit Aufgabe abgelegt lehrt auch', v(NEU, e('2026-12-01 R Strom Werkstatt.pdf', { todo: true, kalender: true })).dateiname, '2027-01-02 R Strom Werkstatt.pdf');
  pruef('Alte To-Dos, Testlauf und Mails lehren nichts', !R.lernen({ protokoll: [e('a b.pdf', { todo: true, ordner: 'Scans' }), e('a b.pdf', { test: true }), e('a b.pdf', { mail: true })] }, {}).regeln.size);
  // Funde der Gesamtprüfung
  gleich('Fläche bleibt', name('2026-12-01 R Wohnung 65,50 qm.pdf'), '2027-01-02 R Wohnung 65,50 qm.pdf');
  gleich('Prozentsatz bleibt', name('2026-12-01 R Darlehen 3,25 Prozent.pdf'), '2027-01-02 R Darlehen 3,25 Prozent.pdf');
  gleich('Währung vor dem Betrag', name('2026-12-01 R Strom EUR 13,34.pdf'), '2027-01-02 R Strom EUR 99,00.pdf');
  gleich('Fremde Währung: gelesener Betrag', name('2026-12-01 R 20,00$ Hosting.pdf', `${A}\nInvoice number: 4711\nInvoice date: 02.01.2027\nTotal 25.00 USD`), '2027-01-02 R 25,00$ Hosting.pdf');
  const P = ' - Rüb, Peter.pdf', PT = NEU + '\nHerrn Peter Rüb';
  x = v(PT + '\nHaftpflicht', e('2026-10-01 R Hausrat' + P));
  pruef('Vorname in der Anschrift belegt das Thema nicht', x.namePasst === false, x);
  x = v(NEU + '\nHausrat', e('2026-10-01 R Hausrat RE-12345.pdf'), e('2026-11-01 R Gebäudeschutz.pdf', { geaendert: { dateiname: ['2026-11-01 R Hausrat.pdf', '2026-11-01 R Gebäudeschutz.pdf'] }, berichtigt: true }));
  gleich('Berichtigung greift auch, wenn der alte Name eine Nummer hatte', x.dateiname, '2027-01-02 R Gebäudeschutz.pdf');
  const viele = R.lernen({ protokoll: [1, 2, 3].map((i) => e(`2026-10-0${i} R Hausrat RE-1234${i}.pdf`)) }, {});
  pruef('Nur die Nummer verschieden: ein Name', [...viele.regeln.values()][0].formen.length === 1);
  const J = ['Haus/Schutz/2026', 'Haus/Schutz/2027'], jahr = R.vorschlag({ id: 'x', name: 's.pdf' }, { text: NEU + '\nHausrat' }, R.lernen({ protokoll: [e('2026-10-01 R Hausrat.pdf', { ordner: J[0] }), e('2027-01-01 R Haftpflicht.pdf', { ordner: J[1], berichtigt: false })] }, {}), J);
  pruef('Älterer Name: Jahresordner wandert mit', jahr.zielordner === J[1] && /Hausrat/.test(jahr.dateiname), jahr);
  // Archiv: derselbe Fehler steckte auch dort
  const B = ctx.window.BESTAND, themen = B.lernen([{ name: '2026-12-07 R 13,34€ Wolkendienst.pdf', ordner: 'Haus/IT' }], ['Haus/IT']);
  const w = R.vorschlag({ id: 'x', name: 'scan.pdf', createdDateTime: '2027-01-02T08:00:00Z' }, { text: 'Wolkendienst\nRechnung vom 02.01.2027\nGesamtbetrag 99,00 EUR' }, { ...R.lernen({ protokoll: [] }, {}), bestand: themen }, ['Haus/IT']);
  gleich('Archiv-Vorbild: Betrag neu', w?.dateiname, '2027-01-02 R 99,00€ Wolkendienst.pdf');
}
function pdf(text) {
  const strom = 'BT /F1 12 Tf 50 780 Td ' + text.split('\n').map((z) => '(' + z + ') Tj 0 -16 Td').join(' ') + ' ET';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let s = '%PDF-1.4\n'; const off = []; objs.forEach((o, i) => { off.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; }); const x = s.length;
  return Buffer.from(s + `xref\n0 6\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`, 'latin1');
}
async function app(b) {
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  let status = { version: 1, testmodus: false, todos: {}, mailOrdner: {}, protokoll: [{ zeit: '2026-10-02T08:00:00Z', id: 'alt', von: 's.pdf', nach: '2026-10-01 R 20,00€ Hausrat.pdf', ordner: 'Haus/Schutz', absender: 'Musterwerk GmbH', todo: false }] };
  const beleg = (wort, tag, betrag) => pdf(`Musterwerk GmbH\n${wort}\nRechnungsnummer: 4711-${betrag.slice(0, 2)}\nRechnungsdatum: ${tag}.12.2026\nGesamtbetrag ${betrag} EUR`);
  const inhalt = { H1: beleg('Haftpflicht', '03', '50,00'), H2: beleg('Haftpflicht', '04', '60,00'), H3: beleg('Hausratschutz', '05', '70,00'), 'A1.pdf': beleg('Haftpflicht', '06', '80,00'), 'A2.pdf': beleg('Hausratschutz', '07', '90,00'), 'A3.pdf': beleg('Haftpflicht', '08', '95,00') };
  let scans = ['H1', 'H2', 'H3'], mails = ['A1', 'A2', 'A3'].map((id, i) => ({ id: 'M' + (i + 1), subject: 'Ihre Rechnung', from: { emailAddress: { name: 'Musterwerk GmbH', address: 'rechnung@musterwerk.test' } }, receivedDateTime: '2026-12-13T08:12:00Z', hasAttachments: true, anh: [id + '.pdf'], categories: [], isRead: true, bodyPreview: 'Hallo', body: { contentType: 'text', content: 'Hallo' } }));
  await ctx.route('**/*.workers.dev/**', (r) => r.abort());
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages') || u.includes('/me/mail')) {
      if (u.includes('mailFolders/inbox/messages')) return json({ value: mails });
      const at = /attachments\/([^/?]+)/.exec(u); if (at) return r.fulfill({ status: 200, contentType: 'application/pdf', body: inhalt[at[1]] });
      const mm = mails.find((x) => u.includes(`/messages/${x.id}`));
      if (mm && u.includes('/attachments?')) return json({ value: mm.anh.map((n) => ({ '@odata.type': '#microsoft.graph.fileAttachment', id: n, name: n, contentType: 'application/pdf', isInline: false, size: 2000 })) });
      if (mm && u.endsWith('/move')) { mails = mails.filter((x) => x !== mm); return json({ id: 'neu' }); }
      if (mm && m === 'GET') return json(mm);
      return json({ value: [] });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    const it = /\/items\/(H\d)(?:\?|$)/.exec(u);
    if (it && m === 'PATCH') { scans = scans.filter((x) => x !== it[1]); return json({ id: it[1] }); }
    if (it) return json({ id: it[1], '@microsoft.graph.downloadUrl': 'https://dl.test/datei/' + it[1] });
    if (/root:\/(?:[^:]*\/)?Scans:\/children/.test(u)) return json({ value: scans.map((id) => ({ id, name: id + '.pdf', file: {}, size: 900, webUrl: 'https://x.test/' + id, createdDateTime: '2026-12-14T08:00:00Z' })) });
    if (u.includes('/children') || u.includes('/search(')) return json({ value: [] });
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u); if (put && m === 'PUT') return json({ id: 'f', name: put[2] });
    const el = /root:\/(Haus[^?:]*)\?/.exec(u); if (el && m === 'GET') return json({ id: 'O-' + el[1], name: el[1].split('/').pop(), folder: {} });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => { const u = r.request().url(); return r.fulfill(u.endsWith('/status') ? { contentType: 'application/json', body: JSON.stringify(status) } : { contentType: 'application/pdf', body: inhalt[u.split('/').pop()] || '' }); });
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Test', mail: 't@x.test' })); });
  const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(15000); p.on('pageerror', (e) => /about:blank/.test(p.url()) || errs.push(e.message));
  const fertig = () => p.waitForFunction(() => !S.regelLaeuft && S.eingang.length && S.eingang.every((d) => S.regel[d.id]));
  const auf = async (id) => { await p.click(`[data-pruefen="${id}"]`); await p.click('#az-aktion'); await p.click('#sa-ablegen'); await p.waitForSelector('#p-name'); return p.inputValue('#p-name'); };
  const zu = async () => { while (await p.locator('dialog[open]').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(450); } };
  await p.goto('http://localhost:8780/scan-eingang/#eingang'); await p.waitForSelector('[data-pruefen="H1"]'); await fertig();
  let n = await auf('H1'); pruef('App: gelernter Name mit neuem Betrag', n === '2026-12-03 R 50,00€ Hausrat.pdf', n);
  await p.fill('#p-name', '2026-12-03 R 50,00€ Haftpflicht.pdf'); if (!(await p.isChecked('#p-hat'))) await p.check('#p-hat'); await p.fill('#p-text', 'Bezahlen');
  await p.click('#p-ok'); await p.waitForFunction(() => !S.eingang.some((d) => d.id === 'H1')); await p.waitForFunction(() => !document.querySelector('dialog[open]')); await fertig();
  const ein = status.protokoll.find((x) => x.id === 'H1');
  pruef('App: mit Aufgabe abgelegt, als anderes Thema vermerkt', ein?.todo === true && ein.berichtigt === false && ein.nach === '2026-12-03 R 50,00€ Haftpflicht.pdf', ein);
  n = await auf('H2'); pruef('App: nächster Scan hat den neuen Namen sofort', n === '2026-12-04 R 60,00€ Haftpflicht.pdf', n); await zu();
  n = await auf('H3'); pruef('App: das andere Thema behält seinen Namen und Ordner', n === '2026-12-05 R 70,00€ Hausrat.pdf' && await p.inputValue('#p-ordner') === 'Haus/Schutz', n);
  if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/namen-c260.png' });
  await zu();
  // E-Mail: zwei Namen desselben Anbieters
  const mail = async (id) => { await p.click(`[data-mail="${id}"]`); await p.click('#p-aktion'); await p.click('#p-ablage'); await p.waitForSelector('#a-ok'); await p.waitForFunction(() => /Erkannt:/.test(document.querySelector('#a-empf')?.innerText || '')); await p.check('[data-nicht="0"]'); await p.check('[data-teil="1"]'); return p.inputValue('[data-tn="1"]'); };
  const ablegen = async (id, name) => { await mail(id); await p.fill('[data-tn="1"]', name); await p.fill('[data-tf="1"]', 'Haus/Schutz'); await p.waitForTimeout(700); if (await p.isChecked('#a-auf')) await p.uncheck('#a-auf'); await p.click('#a-ok'); await p.waitForFunction((i) => !S.post.some((m) => m.id === i), id); await p.waitForFunction(() => !document.querySelector('dialog[open]')); };
  await ablegen('M1', '2026-12-06 R 80,00€ Haftpflicht Dezember.pdf'); await ablegen('M2', '2026-12-07 R 90,00€ Hausrat.pdf');
  const g = status.gewohnheiten?.['musterwerk|beleg'];
  pruef('Mail: beide Namen gemerkt, „vorlage“ bleibt der letzte', g?.vorlagen?.map((x) => x.rest).join('|') === 'Haftpflicht Dezember|Hausrat' && g.vorlage.rest === 'Hausrat' && !g.letzte.some((x) => 'ersetzt' in x), g);
  n = await mail('M3'); pruef('Mail: passender Name mit neuem Betrag, ohne alten Monat', n === '2026-12-08 R 95,00€ Haftpflicht.pdf', n);
  n = await p.evaluate(() => { const m = { subject: 'Rechnung' }, f = (rest) => LERNEN.belegNamen(m, [{ id: 'a', name: 'a.pdf' }], { a: 'Rechnungsdatum: 02.01.2027\nGesamtbetrag 25,00 €' }, { vorlage: { betrag: false, rest, tag: '2026-12-07' } }, { name: 'X' }).a; return [f('Hausrat 13,34€'), f('13,34 EUR Hausrat')].join('|'); });
  pruef('Mail: Betrag an anderer Stelle wird ebenfalls neu eingesetzt', n === '2027-01-02 R Hausrat 25,00€.pdf|2027-01-02 R 25,00 EUR Hausrat.pdf', n);
  // Ablegen, während die Auswertung noch läuft: danach gilt trotzdem das neu Gelernte
  await p.keyboard.press('Escape'); await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#eingang'); await p.waitForSelector('[data-pruefen="H2"]'); await fertig();
  n = await p.evaluate(async () => { const warte = REGELN.anwenden; let los; const halt = new Promise((r) => { los = r; }); const alt = S.regel; S.regel = {};
    REGELN.anwenden = async (...a) => { REGELN.anwenden = warte; await halt; a[4](alt); return alt; };
    const lauf = regelnAnwenden(); S.regelAlt = new Set(['Musterwerk GmbH']); for (const r of Object.values(alt)) r.dateiname = 'veraltet.pdf'; await regelnAnwenden(); los(); await lauf; return Object.values(S.regel).map((r) => r.dateiname).join('|'); });
  pruef('App: laufende Auswertung schreibt nichts Veraltetes zurück', n && !/veraltet/.test(n), n);
  pruef('App: keine Skriptfehler', !errs.length, errs); await ctx.close();
}
(async () => {
  logik(); const b = await chromium.launch();
  try { await app(b); } catch (e) { pruef('App-Ablauf läuft durch', false, e.message); }
  await b.close(); console.log(ok ? '\nNAMEN LERNEN: BESTANDEN' : '\nNAMEN LERNEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
