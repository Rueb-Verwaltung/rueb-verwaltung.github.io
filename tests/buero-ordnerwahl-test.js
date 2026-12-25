// C146 (früher C84): Ordnerbaum aus OneDrive ist sofort offen, Antippen wählt; verschobene und umbenannte Ordner werden über ihre Kennung wiedergefunden
// (Mocks aus dem Regeln-Test) Büro: Regeln ohne Claude – bekannte Absender (PDF-Text, E-Mail) bekommen sofort Ordner, Name und Handlungsempfehlung;
// nichts wird bewegt, bevor bestätigt ist; Claudes Vorschlag geht vor; Protokoll merkt den Absender
const { chromium, devices } = require('playwright');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
function pdf(text) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const strom = 'BT /F1 12 Tf 50 780 Td ' + text.split('\n').map((z) => '(' + z + ') Tj 0 -16 Td').join(' ') + ' ET';
  objs[3] = `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`;
  let s = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  s += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(s, 'latin1');
}
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let status = { version: 1, testmodus: false, todos: {}, mailOrdner: { '@stadtwerke.test': 'Haus/Stadtwerke' },
    protokoll: [{ zeit: '2026-11-03T10:00:00Z', id: 'alt1', von: 'scan1.pdf', nach: '2026-11-02 R Abfallgebuehr - Rüb, Peter.pdf', ordner: 'Haus/Gebuehren', todo: false, absender: 'Abfallwirtschaft Beispielkreis' }] };
  const vorschlaege = { version: 1, ordner: [], vorschlaege: [{ id: 'C1', datei: 'c1.pdf', dateiname: '2026-12-01 Steuerbescheid.pdf', zielordner: 'Steuer/2025', todo: { text: 'Bescheid prüfen', frist: '2027-01-05' }, sicherheit: 'hoch' }] };
  const datei = (id, name) => ({ id, name, file: {}, size: 900, webUrl: 'https://x.test/' + id, createdDateTime: '2026-12-14T08:00:00Z' });
  const eingang = [datei('P1', 'scan_001.pdf'), datei('E1', 'mail.eml'), datei('U1', 'scan_002.pdf'), datei('C1', 'c1.pdf')];
  const inhalte = {
    P1: pdf('Abfallwirtschaft Beispielkreis\nGebuehrenbescheid vom 05.12.2026\nBetrag 120,00 EUR'),
    U1: pdf('Unbekannte Firma GmbH\nAngebot vom 01.12.2026'),
    E1: Buffer.from('From: Stadtwerke <rechnung@stadtwerke.test>\r\nSubject: Abschlag 2027\r\nDate: Wed, 09 Dec 2026 10:00:00 +0100\r\n\r\nIhr neuer Abschlag.'),
  };
  const aenderungen = [];
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (m !== 'GET' && !u.includes('status.json') && !u.includes('Cockpit') && !u.includes('Startseite')) aenderungen.push(m + ' ' + u.replace(/^.*\/drive/, ''));
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    if (u.includes('vorschlaege.json?')) return json({ eTag: 'v1', '@microsoft.graph.downloadUrl': 'https://dl.test/vorschlaege' });
    const it = /\/items\/([A-Z]\d)\?select/.exec(u);
    if (it) return json({ id: it[1], '@microsoft.graph.downloadUrl': 'https://dl.test/datei/' + it[1] });
    if (/root:\/Scans:\/children/.test(u)) return json({ value: eingang });
    const ord = (namen) => json({ value: namen.map((n) => ({ id: 'F-' + n, name: n, folder: {} })).concat([{ id: 'D1', name: 'datei.pdf', file: {} }]) });
    if (/\/root\/children/.test(u)) return json({ value: [{ id: 'S0', name: '0 Sicherung vor KI 2026-12-15', folder: {} }, { id: 'R1', name: 'Rüb, Jana & Peter', folder: {} }, { id: 'R2', name: 'Rüb, Peter', folder: {} }] });
    if (/root:\/Rüb, Jana & Peter:\/children/.test(u)) return ord(['Finanzen', 'Haus']);
    if (/root:\/Rüb, Jana & Peter\/Haus:\/children/.test(u)) return ord(['Gebühren', 'Versicherung']);
    if (/root:\/Rüb, Jana & Peter\/Haus\/Gebühren:\/children/.test(u)) return json({ value: u.includes('size') ? [{ id: 'V1', name: '2024-02-01 R Abfall - Rüb, Peter.pdf', file: {}, createdDateTime: '2026-12-01T08:00:00Z' }, { id: 'V2', name: '2025-02-01 R Abfall Bescheid - Rüb, Peter.pdf', file: {}, createdDateTime: '2025-02-02T08:00:00Z' }] : [] });
    if (u.includes('/children')) return json({ value: [] });
    const el = /root:\/([^?:]+)\?/.exec(u);
    if (el && m === 'GET') return json({ id: 'O-' + el[1], name: el[1], folder: {} });
    if (m === 'PATCH') return json({ id: 'x' });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => {
    const u = r.request().url();
    if (u.endsWith('/status')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) });
    if (u.endsWith('/vorschlaege')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(vorschlaege) });
    const id = u.split('/').pop();
    return r.fulfill({ contentType: id === 'E1' ? 'message/rfc822' : 'application/pdf', body: inhalte[id] || '' });
  });
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); localStorage.setItem('se.design', JSON.stringify(window.__hell ? 'hell' : 'dunkel')); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#eingang'); await p.waitForTimeout(4500);
  const namen = () => p.$$eval('#dlg .ob >> nth=0 >> .ob-name', (l) => l.map((x) => x.innerText.trim()));
  const klapp = async (pfad) => { await p.click(`#dlg .ob >> nth=0 >> [data-ob-klapp="${pfad}"]`); await p.waitForTimeout(250); };
  const J = 'Rüb, Jana & Peter';
  await p.click('[data-pruefen="P1"]'); await p.click('#az-aktion'); await p.click('#sa-ablegen'); await p.waitForTimeout(900); await p.fill('#p-ordner', ''); await p.waitForTimeout(800);
  pruef('Baum sofort offen, zweiter Ordner hinter Knopf', await p.isVisible('#dlg .ob >> nth=0') && (await p.locator('#dlg .ob-auf').count()) === 1 && await p.isHidden('#dlg .ob >> nth=1'));
  let l = await p.$$eval('#dlg .ordner-wahl:first-of-type .ob-name, #dlg .ob:not([hidden]) .ob-name', (x) => x.map((y) => y.innerText.trim()));
  pruef('Oberste Ebene ohne Sicherungsordner und ohne Dateien', l.includes(J) && l.includes('Rüb, Peter') && !l.some((x) => /Sicherung|datei/.test(x)), l);
  await klapp(J); await klapp(J + '/Haus');
  pruef('Pfeil klappt nur auf, wählt nicht', (await p.inputValue('#p-ordner')) === '' && await p.isVisible(`[data-ob="${J}/Haus/Gebühren"]`));
  if (process.env.SHOT_DIR) { await p.$eval('#dlg .ob', (e) => e.scrollIntoView({ block: 'center' })); await p.screenshot({ path: process.env.SHOT_DIR + '/c146.png' }); }
  await p.click(`#dlg [data-ob="${J}/Haus/Gebühren"]`); await p.waitForTimeout(400);
  pruef('Antippen wählt: Feld gefüllt, Ordner markiert', (await p.inputValue('#p-ordner')) === J + '/Haus/Gebühren' && (await p.innerText('#dlg .ob-zeile.gewaehlt')).includes('Gebühren'));
  pruef('Leerer Ordner: Hinweis', /Keine Unterordner/.test(await p.innerText('#dlg .ob >> nth=0')));
  pruef('Vorschau nennt den Ordner', /verschoben nach „Rüb, Jana & Peter\/Haus\/Gebühren“/.test(await p.innerText('#p-vorschau')), await p.innerText('#p-vorschau'));
  // C160: vorhandene Dateien als Namensvorlage
  const da = await p.$$eval('#dlg .ob-datei', (x) => x.map((y) => y.innerText.trim()));
  pruef('Vorhandene Dateien des Ordners, neueste zuerst', da.length === 2 && da[0].startsWith('2025-02-01') && /Gebühren/.test(await p.innerText('#dlg .ob-dateien-kopf')), da);
  await p.fill('#p-name', '2026-12-05 scan.pdf'); await p.click('#dlg .ob-datei >> nth=0'); await p.waitForTimeout(200);
  pruef('Antippen übernimmt Namen, eigenes Datum bleibt', (await p.inputValue('#p-name')) === '2026-12-05 R Abfall Bescheid - Rüb, Peter.pdf' && /Abfall Bescheid/.test(await p.innerText('#p-vorschau')), await p.inputValue('#p-name'));
  if (process.env.SHOT_DIR) { await p.$eval('#dlg .ob-dateien', (e) => e.scrollIntoView({ block: 'center' })); await p.screenshot({ path: process.env.SHOT_DIR + '/c160.png' }); }
  const hoehe = await p.$$eval('#dlg .ob:not([hidden]) button', (x) => Math.min(...x.map((y) => y.getBoundingClientRect().height)));
  pruef('Zeilen gut antippbar (44 px)', hoehe >= 44, hoehe);
  await p.fill('#p-name', '2026-12-01 Angebot Test.pdf');
  pruef('Name im selben Blatt änderbar', /2026-12-01 Angebot Test\.pdf/.test(await p.innerText('#p-vorschau')));
  await p.fill('#p-ordner', J + '/Haus/Fehlt'); await p.waitForTimeout(900);
  pruef('Eingetippter unbekannter Ordner: klare Meldung', /„Fehlt“ gibt es in „Haus“ nicht/.test(await p.innerText('#dlg .ob-info >> nth=0')) && await p.isHidden('#dlg .ob-dateien >> nth=0'));
  await p.fill('#p-ordner', J + '/Haus/Gebühren'); await p.waitForTimeout(900);
  pruef('Baum folgt dem Feld', (await p.innerText('#dlg .ob-zeile.gewaehlt')).includes('Gebühren'));
  pruef('Nichts bewegt vor Bestätigung', aenderungen.length === 0, aenderungen);
  await p.click('#p-ok'); await p.waitForTimeout(1800);
  pruef('Nach Bestätigung verschoben mit neuem Namen', aenderungen.some((x) => /PATCH \/items\/P1/.test(x)), aenderungen);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nORDNERWAHL: BESTANDEN' : '\nORDNERWAHL: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
