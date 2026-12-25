// C148: Scan mit Vorschau der ersten Seite, Vollbild in der App; Mail-Anhänge als Symbole, ebenfalls im Vollbild.
// Start: Testserver auf 8780, dann: node tests/buero-anzeige-c148-test.js (PDF_DATEI=… zeigt nur eine echte Datei)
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
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  let status = { version: 1, testmodus: false, todos: {}, mailOrdner: {}, protokoll: [{ zeit: '2026-11-03T10:00:00Z', id: 'a', von: 'a.pdf', nach: 'a.pdf', ordner: 'Haus/Versicherung', todo: false }] };
  const vorschlaege = { version: 1, ordner: [], vorschlaege: [{ id: 'C1', datei: 'c1.pdf', absender: 'Muster Versicherung', dateiname: '2026-12-18 Lastschriftmandat.pdf', zielordner: 'Haus/Versicherung', todo: { text: 'Mandat zurücksenden', frist: '2027-01-05' }, sicherheit: 'hoch' }] };
  const vor = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const datei = (id, name, h) => ({ id, name, file: { mimeType: 'application/pdf' }, size: 900, webUrl: 'https://x.test/' + id, createdDateTime: vor(h) });
  const eingang = [datei('C1', 'c1.pdf', 3), datei('H1', '2026-12-20 Kamera-Scan 1015.pdf', 50), datei('A1', 'Angebot.pdf', 60), datei('E1', 'Brief.eml', 70)];
  const mail = (id, name, subject, h, extra = {}) => ({ id, subject, from: { emailAddress: { name, address: name.toLowerCase() + '@x.test' } }, receivedDateTime: vor(h), hasAttachments: false, attachments: [], categories: [], isRead: true, bodyPreview: 'Text', body: { content: 'Text' }, ...extra });
  const mails = [mail('M1', 'Neuling', 'Frage zur Wohnung', 1, { isRead: false }), mail('M2', 'Handwerker', 'Unser Angebot', 5, { categories: ['Scan-Eingang'], hasAttachments: true, attachments: [{ name: 'Angebot.pdf', isInline: false }] })];
  const calls = []; let mailFehler = 0, abrufe = 0, anhangKaputt = false; global.kal = [];
  const lang = process.env.PDF_DATEI ? require('fs').readFileSync(process.env.PDF_DATEI) : pdfSeiten(12); const abrufeDatei = {}; const inhalt = pdf('Muster Versicherung AG\nBitte senden Sie das Mandat an mandate@versicherung.test\nService info@versicherung.test');
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (/\/me\/(messages|mailFolders)/.test(u)) {
      if (m !== 'GET') calls.push({ m, u: u.replace(/^.*?v1\.0\/me/, ''), body: r.request().postData() });
      if (u.includes('mailFolders/inbox/messages')) { if (u.includes('expand')) abrufe++; return mailFehler ? json({ error: { message: 'kaputt' } }, 500) : json({ value: mails }); }
      if (u.includes('mailFolders/sentitems')) return json({ value: u.includes('internetMessageId eq') ? [{ id: 'G1', webLink: 'https://o.test/G1' }] : [mail('X1', 'Gesendet', 'Alte gesendete', 2, { toRecipients: [], sentDateTime: vor(2) })] });
      if (u.includes('/M2/attachments?')) return json({ value: [['P', 'Angebot.pdf', 'application/octet-stream'], ['B', 'Foto.png', 'image/png'], ['W', 'Brief.docx', 'application/msword']].map(([id, name, contentType]) => ({ '@odata.type': '#microsoft.graph.fileAttachment', id, name, contentType, isInline: false, size: 2000 })) });
      if (u.includes('/attachments/P/')) return r.fulfill({ status: 200, contentType: 'application/octet-stream', body: pdfSeiten(2) });
      if (u.includes('/attachments/B/')) return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      if (u.endsWith('/$value')) return r.fulfill({ status: 200, body: 'DATA' });
      if (m === 'POST' && u.endsWith('/me/messages')) return json({ id: 'N1', subject: JSON.parse(r.request().postData()).subject, internetMessageId: '<n1>' }, 201);
      if (m === 'POST' && u.endsWith('/attachments')) return json({}, anhangKaputt ? 500 : 201);
      if (m === 'POST' && u.endsWith('/send')) return r.fulfill({ status: 202, body: '' });
      const mm = /messages\/(M\d)/.exec(u); if (mm && m === 'GET') return json(mails.find((x) => x.id === mm[1]));
      return json({});
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    if (u.includes('vorschlaege.json?')) return json({ eTag: 'v1', '@microsoft.graph.downloadUrl': 'https://dl.test/vorschlaege' });
    const it = /\/items\/([A-Z]\d)\?select/.exec(u); if (it) return json({ id: it[1], '@microsoft.graph.downloadUrl': 'https://dl.test/datei/' + it[1] });
    if (/root:\/Scans:\/children/.test(u)) return json({ value: eingang });
    if (u.includes('/children')) return json({ value: [] });
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u);
    if (put && m === 'PUT') { if (put[1].endsWith('Kalender App/Eingang')) global.kal.push(JSON.parse(r.request().postData())); else if (!/Cockpit|Sicherung|Startseite/.test(u)) calls.push({ m, u: put[1] + '/' + put[2] }); return json({ id: 'f', name: put[2] }); }
    const el = /root:\/([^?:]+)\?/.exec(u); if (el && m === 'GET') return json({ id: 'O-' + el[1], name: el[1], folder: {} });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => { const u = r.request().url();
    if (u.endsWith('/status')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) });
    if (u.endsWith('/vorschlaege')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(vorschlaege) });
    return r.fulfill({ contentType: 'application/pdf', body: (abrufeDatei[u.slice(-2)] = (abrufeDatei[u.slice(-2)] || 0) + 1, u.endsWith('C1') ? lang : u.endsWith('E1') ? 'From: A <a@b.test>\r\nSubject: Hallo\r\n\r\nBrieftext' : u.endsWith('H1') ? 'kaputt' : inhalt) }); });
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter Muster', mail: 'p@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => { if (p.url() !== 'about:blank') errs.push(e.message); });
  const url = 'http://localhost:8780/scan-eingang/';
  const neu = async (h) => { await p.goto('about:blank'); await p.goto(url + h); };
  const ids = () => p.$$eval('#inhalt .post-liste > li[data-art]', (l) => l.filter((x) => !x.hidden).map((x) => { const k = x.querySelector('button').dataset; return k.mail || k.pruefen || k.wartet; }));
  const marke = (sel) => p.$eval(`${sel} .post-marken`, (x) => x.textContent);
  const bild = (n) => p.screenshot({ path: require('path').join(require('os').tmpdir(), n) });
  const farbe = (sel) => p.$eval(sel, (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let rot = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 80) rot++; return rot; });
  await neu('#eingang'); await p.waitForSelector('[data-pruefen="C1"]'); await p.waitForTimeout(700); abrufeDatei.C1 = 0;
  // Scan: Vorschau statt „PDF ansehen“, Antippen = Vollbild
  await p.click('[data-pruefen="C1"]'); await p.click('#az-aktion'); await p.click('#sa-ablegen'); await p.waitForSelector('#p-vorschaubild canvas');
  if (process.env.PDF_DATEI) { await bild('real-vorschau.png'); await p.click('#p-vorschaubild'); await p.waitForSelector('.anzeige:not(.mit-aktion) .az-blatt canvas'); await p.waitForTimeout(1500); await bild('real-voll.png'); console.log(await p.innerText('.anzeige:not(.mit-aktion) .az-seite')); await b.close(); return; }
  await bild('c148-vorschau.png');
  pruef('Vorschau zeigt die erste Seite und die Seitenzahl', await farbe('#p-vorschaubild canvas') > 100 && /12 Seiten/.test(await p.innerText('#p-vorschaubild')), await p.innerText('#p-vorschaubild'));
  pruef('„PDF ansehen“ ist entfallen', !/PDF ansehen/.test(await p.innerText('#dlg')) && !(await p.$('#dlg a[target=_blank]')));
  await p.click('#p-vorschaubild'); await p.waitForSelector('dialog.anzeige:not(.mit-aktion) .az-blatt canvas');
  const gr = await p.$eval('dialog.anzeige:not(.mit-aktion)', (d) => { const r = d.getBoundingClientRect(); return [r.width === innerWidth, Math.abs(r.height - innerHeight) < 2]; });
  pruef('Vollbild füllt den Bildschirm, Seite 1 von 12', gr.every(Boolean) && await p.innerText('.anzeige:not(.mit-aktion) .az-seite') === 'Seite 1 von 12', [gr, await p.innerText('.anzeige:not(.mit-aktion) .az-seite')]);
  pruef('Datei nur einmal geladen', abrufeDatei.C1 === 1, abrufeDatei);
  await p.waitForTimeout(400); const breit = () => p.$eval('.anzeige:not(.mit-aktion) .az-blatt', (x) => x.getBoundingClientRect().width); const w1 = await breit(); await bild('c148-vollbild.png');
  await p.click('.anzeige:not(.mit-aktion) [data-az=groesser]'); await p.click('.anzeige:not(.mit-aktion) [data-az=groesser]'); await p.waitForTimeout(600);
  pruef('Vergrößern: doppelte Breite, scharf neu gezeichnet', Math.abs(await breit() / w1 - 2) < .05 && await p.$eval('.anzeige:not(.mit-aktion) .az-blatt canvas', (c) => c.width) >= w1 * 3, [w1, await breit()]);
  await p.click('.anzeige:not(.mit-aktion) [data-az=kleiner]'); await p.click('.anzeige:not(.mit-aktion) [data-az=kleiner]');
  await p.$eval('.anzeige:not(.mit-aktion) .az-flaeche', (f) => { f.scrollTop = f.scrollHeight; }); await p.waitForSelector('.anzeige:not(.mit-aktion) .az-blatt[data-n="12"] canvas'); await p.waitForTimeout(300);
  pruef('Letzte Seite da, ferne Seiten wieder freigegeben', await p.innerText('.anzeige:not(.mit-aktion) .az-seite') === 'Seite 12 von 12' && !(await p.$('.anzeige:not(.mit-aktion) .az-blatt[data-n="1"] canvas')) && (await p.$$('.anzeige:not(.mit-aktion) .az-blatt canvas')).length <= 6, [await p.innerText('.anzeige:not(.mit-aktion) .az-seite'), (await p.$$('.anzeige:not(.mit-aktion) .az-blatt canvas')).length]);
  await p.goBack(); await p.waitForTimeout(400);
  pruef('Zurück schließt nur das Vollbild', !(await p.$('dialog.anzeige:not(.mit-aktion)')) && await p.isVisible('#p-ordner'));
  await p.click('#p-vorschaubild'); await p.waitForSelector('dialog.anzeige:not(.mit-aktion)'); await p.click('.anzeige:not(.mit-aktion) [data-az=zu]'); await p.waitForTimeout(400);
  pruef('„Schließen“ führt zurück zum Scan', !(await p.$('dialog.anzeige:not(.mit-aktion)')) && await p.isVisible('#p-ordner') && await p.inputValue('#p-ordner') === 'Haus/Versicherung');
  // Defekte Datei und E-Mail-Datei
  const oeffne = async (id) => { for (let i = 0; i < 2; i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); } await p.click(`:is([data-pruefen="${id}"],[data-wartet="${id}"])`); await p.click('#az-aktion'); await p.click('#sa-ablegen'); await p.waitForSelector('#dlg[open] #p-vorschaubild'); await p.waitForFunction(() => !/geladen …/.test(document.querySelector('#p-vorschaubild .dv-text')?.textContent || 'geladen …')); };
  await oeffne('H1'); const def = await p.innerText('#p-vorschaubild'); await p.click('#p-vorschaubild'); await p.waitForSelector('.anzeige:not(.mit-aktion) .az-flaeche a');
  pruef('Defektes PDF: Hinweis und Ausweg zu OneDrive', /nicht möglich/.test(def) && await p.getAttribute('.anzeige:not(.mit-aktion) .az-flaeche a', 'href') === 'https://x.test/H1', def);
  await p.click('.anzeige:not(.mit-aktion) [data-az=zu]'); await p.waitForTimeout(400);
  await oeffne('E1'); pruef('E-Mail-Datei als Textvorschau', /Brieftext/.test(await p.innerText('#p-vorschaubild')));
  // Mail: Anhänge als Symbole, Antippen = Vollbild
  await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.keyboard.press('Escape'); await p.waitForTimeout(400); let fenster = 0; ctx.on('page', () => fenster++);
  await p.click('[data-mail="M2"]'); await p.waitForSelector('[data-anh="0"]'); await p.waitForTimeout(400); await bild('c148-mail.png');
  pruef('Anhänge der Mail als Symbole', await p.isVisible('[data-anh="0"] .anh-pdf') && (await p.$$('[data-anh]')).length === 3);
  await p.click('[data-anh="0"]'); await p.waitForSelector('.anzeige:not(.mit-aktion) .az-blatt canvas'); pruef('PDF-Anhang im Vollbild (auch bei falschem Dateityp)', await p.innerText('.anzeige:not(.mit-aktion) .az-seite') === 'Seite 1 von 2'); await p.click('.anzeige:not(.mit-aktion) [data-az=zu]'); await p.waitForTimeout(400);
  await p.click('[data-anh="1"]'); await p.waitForSelector('.med-gross img'); pruef('Bild-Anhang im Medien-Player (C118)', true); await p.click('.med-gross [data-zu]'); await p.waitForTimeout(400);
  await p.click('[data-anh="2"]'); await p.waitForSelector('.anzeige:not(.mit-aktion) .az-flaeche a[download="Brief.docx"]'); pruef('Word-Anhang: Download angeboten', true); await p.click('.anzeige:not(.mit-aktion) [data-az=zu]'); await p.waitForTimeout(400);
  pruef('Mail bleibt offen, kein neues Fenster', await p.isVisible('#p-aktion') && !fenster);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nANZEIGE: BESTANDEN' : '\nANZEIGE: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
