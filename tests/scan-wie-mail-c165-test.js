// C165: Alles aus dem Scan-Ordner öffnet sich wie eine Mail – Name, Absender, Datum, darunter das ganze Dokument zum Durchscrollen; Office und HEIC über OneDrive.
// Start: Testserver auf 8780, dann: node tests/scan-wie-mail-c165-test.js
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
// Mehrseitiges PDF
function pdfSeiten(n) {
  const kids = Array.from({ length: n }, (_, i) => `${4 + i * 2} 0 R`).join(' ');
  const o = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (let i = 0; i < n; i++) { const s = `0.8 0.1 0.1 rg 50 600 200 100 re f BT 0 g /F1 40 Tf 50 740 Td (Seite ${i + 1}) Tj ET`; o.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`); }
  let s = '%PDF-1.4\n'; const off = []; o.forEach((x, i) => { off.push(s.length); s += `${i + 1} 0 obj\n${x}\nendobj\n`; }); const x = s.length;
  s += `xref\n0 ${o.length + 1}\n0000000000 65535 f \n` + off.map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${o.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(s, 'latin1');
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const b = await chromium.launch(); let ok = true; const path = require('path'), foto = (n) => p.screenshot({ path: path.join(process.env.BILD || require('os').tmpdir(), n + '.png') });
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  const status = { version: 1, testmodus: false, todos: {}, protokoll: [] }, BILD = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="3600"><rect width="1200" height="3600" fill="#dfe8f5"/><rect x="80" y="3300" width="900" height="120" fill="#c62f2a"/></svg>';
  const vorschlaege = { version: 1, ordner: [], vorschlaege: [{ id: 'C1', datei: 'scan0001.pdf', absender: 'Stadtwerke Muster', dateiname: '2026-12-18 R Abschlag 2027 Stadtwerke Muster.pdf', zielordner: 'Haus/Versorger', sicherheit: 'hoch' }] };
  const datei = (id, name, mimeType, i) => ({ id, name, file: { mimeType }, size: 345678, webUrl: 'https://o.test/' + id, createdDateTime: new Date(Date.now() - (i + 1) * 36e5).toISOString() });
  const scans = [datei('C1', 'scan0001.pdf', 'application/pdf', 0), datei('B1', 'Zaehlerstand', 'image/svg+xml', 1), datei('H1', 'IMG_1.heic', 'image/heic', 2), datei('W1', 'Kuendigung.docx', 'application/msword', 3), datei('W2', 'Tabelle.xlsx', 'application/vnd.ms-excel', 4), datei('Z1', 'Paket.zip', 'application/zip', 5), datei('T1', 'Notiz.txt', 'text/plain', 6)];
  const calls = [], ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: [] });
    if (m !== 'GET' && !/status\.json|Cockpit/.test(u)) calls.push(m + ' ' + u);
    if (/\/me\/(messages|mailFolders)/.test(u)) return json({ value: [] });
    if (/W1\/content\?format=pdf/.test(u)) return r.fulfill({ contentType: 'application/pdf', body: pdfSeiten(4) });
    if (/content\?format=pdf/.test(u)) return json({}, 406);
    if (/(H1|W2)\/thumbnails/.test(u)) return json({ value: [{ c1600x2264: { url: 'https://dl.test/klein' } }] });
    if (u.includes('/thumbnails')) return json({ value: [] });
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('vorschlaege.json?')) return json({ eTag: 'v1', '@microsoft.graph.downloadUrl': 'https://dl.test/vorschlaege' });
    const it = /\/items\/([A-Z]\d)\?select/.exec(u); if (it) return json({ id: it[1], '@microsoft.graph.downloadUrl': 'https://dl.test/datei/' + it[1] });
    if (/root:\/Scans:\/children/.test(u)) return json({ value: scans });
    if (u.includes('/children')) return json({ value: [] });
    const el = /root:\/([^?:]+)\?/.exec(u); if (el && m === 'GET') return json({ id: 'O-' + el[1], name: el[1], folder: {} });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => { const u = r.request().url();
    if (u.endsWith('/status')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) });
    if (u.endsWith('/vorschlaege')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(vorschlaege) });
    if (u.endsWith('/klein') || u.endsWith('B1')) return r.fulfill({ contentType: 'image/svg+xml', body: BILD });
    if (u.endsWith('T1')) return r.fulfill({ contentType: 'text/plain', body: 'Siehe https://seite.test/x <b>roh</b>' });
    return r.fulfill({ contentType: 'application/octet-stream', body: u.endsWith('C1') ? pdfSeiten(5) : 'kaputt' }); });
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter Muster', mail: 'p@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForSelector('[data-pruefen="C1"]'); await p.waitForTimeout(600);
  const auf = async (id, sel) => { await p.click(`:is([data-pruefen="${id}"],[data-wartet="${id}"])`); await p.waitForSelector('.mit-aktion ' + sel); await p.waitForTimeout(400); }, zu = async () => { await p.goBack(); await p.waitForTimeout(400); };
  const mass = () => p.$eval('.mit-aktion .az-flaeche', (f) => ({ weit: f.scrollHeight - f.clientHeight, quer: f.scrollWidth - f.clientWidth, blatt: f.querySelector('.az-blatt')?.getBoundingClientRect().width, b: innerWidth }));

  await auf('C1', '.az-blatt canvas'); await foto('c165-pdf');
  pruef('Kopf wie bei einer Mail: Name, Absender, Originalname, Datum', /^2026-12-18 R Abschlag/.test(await p.innerText('.az-kopf b')) && /Stadtwerke Muster\n+scan0001\.pdf · 338 KB/.test(await p.innerText('.az-vorspann')) && /\d\d\.\d\d\. \d\d:\d\d/.test(await p.innerText('.az-vorspann .post-zeit')), await p.innerText('.az-vorspann'));
  const m1 = await mass(); pruef('Fünf Seiten in voller Breite untereinander, kein Querscrollen', m1.weit > 1500 && m1.blatt === m1.b && m1.quer <= 0 && await p.locator('.az-blatt').count() === 5, m1);
  await p.$eval('.mit-aktion .az-flaeche', (f) => { f.scrollTop = f.scrollHeight; }); await p.waitForSelector('.az-blatt[data-n="5"] canvas'); await p.waitForTimeout(300); await foto('c165-pdf-ende');
  pruef('Bis zur letzten Seite, Name und Tasten bleiben stehen', await p.innerText('.az-seite') === 'Seite 5 von 5' && await p.isVisible('.az-kopf b') && await p.isVisible('#az-aktion') && await p.evaluate(() => document.querySelector('.az-vorspann').getBoundingClientRect().bottom < 0));
  await p.click('[data-az=groesser]'); await p.waitForTimeout(400); const m2 = await mass(); pruef('Vergrößern: breiter und seitlich verschiebbar', m2.blatt > m1.blatt * 1.4 && m2.quer > 100, m2); await zu();
  await auf('B1', 'img.az-blatt'); await foto('c165-bild'); const m3 = await mass(); pruef('Hohes Bild in voller Breite, scrollbar', m3.weit > 400 && m3.blatt === m3.b, m3); await zu();
  await auf('H1', 'img.az-blatt'); pruef('Bildformat ohne Browser-Unterstützung (HEIC): Bild von OneDrive', await p.$eval('.mit-aktion img.az-blatt', (i) => /^blob:/.test(i.src) && i.naturalWidth > 0)); await zu();
  await auf('W1', '.az-blatt canvas'); pruef('Word: als PDF mit allen Seiten', await p.locator('.az-blatt').count() === 4); await zu();
  await auf('W2', 'img.az-blatt'); pruef('Umwandlung scheitert: erste Seite als Bild und Hinweis', /Nur die erste Seite/.test(await p.innerText('.az-flaeche')) && await p.getAttribute('.az-info a', 'href') === 'https://o.test/W2'); await zu();
  await auf('Z1', '.az-inhalt > a.knopf'); pruef('Nicht darstellbar: Ausweg OneDrive', /nicht anzeigen/.test(await p.innerText('.az-flaeche')) && await p.isVisible('.az-vorspann')); await zu();
  await auf('T1', '.az-text a'); pruef('Text mit klickbaren Links, HTML maskiert', await p.locator('.az-text b').count() === 0 && await p.getAttribute('.az-text a', 'target') === '_blank'); await zu();
  pruef('Nur gelesen, nichts geändert', !calls.length, calls); pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nALLE TESTS BESTANDEN' : '\nFEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
