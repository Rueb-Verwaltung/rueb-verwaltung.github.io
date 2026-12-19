// Büro: Ordner durchklicken statt eintippen (Durchklick-Menü in Prüfen-Blatt)
// (Mocks aus dem Regeln-Test) Büro: Regeln ohne Claude – bekannte Absender (PDF-Text, E-Mail) bekommen sofort Ordner, Name und Handlungsempfehlung;
// nichts wird bewegt, bevor bestätigt ist; Claudes Vorschlag geht vor; Protokoll merkt den Absender
const { chromium, devices } = require('playwright');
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
    if (/root:\/Rüb, Jana & Peter\/Haus\/Gebühren:\/children/.test(u)) return json({ value: [] });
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
  await p.click('[data-pruefen="P1"]'); await p.waitForTimeout(800); await p.fill('#p-ordner', '');
  pruef('Knopf „Ordner durchklicken“ unter Ordner und Kopie', (await p.$$('#dlg .ow-auf')).length === 2);
  await p.click('#dlg .ow-auf >> nth=0'); await p.waitForTimeout(800);
  const oben = await p.$$eval('#dlg [data-ow-in]', (l) => l.map((x) => x.dataset.owIn));
  pruef('Oberste Ebene ohne Sicherungsordner', JSON.stringify(oben) === JSON.stringify(['Rüb, Jana & Peter', 'Rüb, Peter']), oben);
  await p.click('#dlg [data-ow-in="Rüb, Jana & Peter"]'); await p.waitForTimeout(600);
  await p.click('#dlg [data-ow-in="Haus"]'); await p.waitForTimeout(600);
  if (process.env.BILD) { await p.$eval('#dlg .ow-panel', (e) => e.scrollIntoView()); await p.screenshot({ path: process.env.BILD }); }
  const krume = await p.innerText('#dlg .ow-krume');
  pruef('Pfadleiste Dokumente › Rüb, Jana & Peter › Haus', /Dokumente\s*›\s*Rüb, Jana & Peter\s*›\s*Haus/.test(krume), krume);
  const ebene = await p.$$eval('#dlg [data-ow-in]', (l) => l.map((x) => x.dataset.owIn));
  pruef('Unterordner nur Ordner, keine Dateien', JSON.stringify(ebene) === JSON.stringify(['Gebühren', 'Versicherung']), ebene);
  await p.click('#dlg [data-ow-in="Gebühren"]'); await p.waitForTimeout(600);
  pruef('Leerer Ordner: Hinweis', /Keine Unterordner/.test(await p.innerText('#dlg .ow-panel')));
  await p.click('#dlg [data-ow-ok]'); await p.waitForTimeout(300);
  pruef('Gewählt: Feld gefüllt, Menü zu', (await p.inputValue('#p-ordner')) === 'Rüb, Jana & Peter/Haus/Gebühren' && await p.isHidden('#dlg .ow-panel >> nth=0'), await p.inputValue('#p-ordner'));
  pruef('Vorschau nennt den Ordner', /verschoben nach „Rüb, Jana & Peter\/Haus\/Gebühren“/.test(await p.innerText('#p-vorschau')), await p.innerText('#p-vorschau'));
  await p.fill('#p-name', '2026-12-01 Angebot Test.pdf');
  pruef('Name im selben Blatt änderbar', /2026-12-01 Angebot Test\.pdf/.test(await p.innerText('#p-vorschau')));
  // Wieder öffnen: startet im gewählten Ordner
  await p.click('#dlg .ow-auf >> nth=0'); await p.waitForTimeout(600);
  pruef('Erneut öffnen startet im gewählten Ordner', /Gebühren/.test(await p.innerText('#dlg .ow-krume')));
  pruef('Nichts bewegt vor Bestätigung', aenderungen.length === 0, aenderungen);
  await p.click('#p-ok'); await p.waitForTimeout(1800);
  pruef('Nach Bestätigung verschoben mit neuem Namen', aenderungen.some((x) => /PATCH \/items\/P1/.test(x)), aenderungen);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nORDNERWAHL: BESTANDEN' : '\nORDNERWAHL: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
