// C147: gemeinsame Ansicht für Mails und Scans im Eingang – Kategorie Mail/Scan unter dem Symbol, Filter, Suche; aus einem Scan per E-Mail antworten.
// Start: Testserver auf 8780, dann: node tests/buero-gemeinsam-c147-test.js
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
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  let status = { version: 1, testmodus: false, todos: {}, mailOrdner: {}, protokoll: [{ zeit: '2026-11-03T10:00:00Z', id: 'a', von: 'a.pdf', nach: 'a.pdf', ordner: 'Haus/Versicherung', todo: false }] };
  const vorschlaege = { version: 1, ordner: [], vorschlaege: [{ id: 'C1', datei: 'c1.pdf', absender: 'Muster Versicherung', dateiname: '2026-12-18 Lastschriftmandat.pdf', zielordner: 'Haus/Versicherung', todo: { text: 'Mandat zurücksenden', frist: '2027-01-05' }, sicherheit: 'hoch' }] };
  const vor = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const datei = (id, name, h) => ({ id, name, file: { mimeType: 'application/pdf' }, size: 900, webUrl: 'https://x.test/' + id, createdDateTime: vor(h) });
  const eingang = [datei('C1', 'c1.pdf', 3), datei('H1', '2026-12-20 Kamera-Scan 1015.pdf', 50), datei('A1', 'Angebot.pdf', 60), datei('E1', 'Brief.eml', 70)];
  const mail = (id, name, subject, h, extra = {}) => ({ id, subject, from: { emailAddress: { name, address: name.toLowerCase() + '@x.test' } }, receivedDateTime: vor(h), hasAttachments: false, attachments: [], categories: [], isRead: true, bodyPreview: 'Text', body: { content: 'Text' }, ...extra });
  const mails = [mail('M1', 'Neuling', 'Frage zur Wohnung', 1, { isRead: false }), mail('M2', 'Handwerker', 'Unser Angebot', 5, { categories: ['Scan-Eingang'], hasAttachments: true, attachments: [{ name: 'Angebot.pdf', isInline: false }] })];
  const calls = []; let mailFehler = 0, abrufe = 0, anhangKaputt = false; global.kal = [];
  const inhalt = pdf('Muster Versicherung AG\nBitte senden Sie das Mandat an mandate@versicherung.test\nService info@versicherung.test');
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (/\/me\/(messages|mailFolders)/.test(u)) {
      if (m !== 'GET') calls.push({ m, u: u.replace(/^.*?v1\.0\/me/, ''), body: r.request().postData() });
      if (u.includes('mailFolders/inbox/messages')) { if (u.includes('expand')) abrufe++; return mailFehler ? json({ error: { message: 'kaputt' } }, 500) : json({ value: mails }); }
      if (u.includes('mailFolders/sentitems')) return json({ value: u.includes('internetMessageId eq') ? [{ id: 'G1', webLink: 'https://o.test/G1' }] : [mail('X1', 'Gesendet', 'Alte gesendete', 2, { toRecipients: [], sentDateTime: vor(2) })] });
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
    return r.fulfill({ contentType: 'application/pdf', body: u.endsWith('C1') ? inhalt : pdf('Leer') }); });
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter Muster', mail: 'p@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => { if (p.url() !== 'about:blank') errs.push(e.message); });
  const url = 'http://localhost:8780/scan-eingang/';
  const neu = async (h) => { await p.goto('about:blank'); await p.goto(url + h); };
  const ids = () => p.$$eval('#inhalt .post-liste > li[data-art]', (l) => l.filter((x) => !x.hidden).map((x) => { const k = x.querySelector('button').dataset; return k.mail || k.pruefen || k.wartet; }));
  const marke = (sel) => p.$eval(`${sel} .post-marken`, (x) => x.textContent);
  await neu('#eingang'); await p.waitForSelector('[data-mail="M1"]'); await p.waitForTimeout(800);
  pruef('Eine Liste, nach Zeit gemischt', (await ids()).join() === 'M1,C1,M2,H1,A1,E1', await ids());
  const kat = await p.$$eval('#inhalt .post-liste > li[data-art]', (l) => l.map((x) => [x.dataset.art, x.querySelector('.ein-symbol .ein-kat')?.textContent, !!x.querySelector('.scan-symbol')].join(':')));
  pruef('Unter jedem Symbol steht Mail oder Scan, Scans mit Dokumentsymbol', kat.join() === 'mail:Mail:false,scan:Scan:true,mail:Mail:false,scan:Scan:true,scan:Scan:true,scan:Scan:true', kat);
  pruef('Dokument ist schwarz, keine Marken Handy/Mail-Anhang', await p.$eval('.scan-symbol .blatt-f', (x) => getComputedStyle(x).fill) === 'rgb(17, 17, 17)' && !/Handy|Mail-Anhang/.test(await p.innerText('#inhalt')) && /im Scan-Eingang/.test(await marke('[data-mail="M2"]')));
  pruef('Zahlen im Filter', /Alle 6\s*Mails 2\s*Scans 4/.test(await p.innerText('.werkzeug .segment')), await p.innerText('.werkzeug .segment'));
  pruef('Kein Querscrollen auf dem Handy', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'gemeinsam.png'), fullPage: true });
  await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'gemeinsam-dunkel.png') });
  await p.click('[data-ein-filter=mail]'); const nm = await ids(); await p.click('[data-ein-filter=scan]'); const ns = await ids();
  pruef('Filter Mails und Scans', nm.join() === 'M1,M2' && ns.join() === 'C1,H1,A1,E1', [nm, ns]);
  await p.click('[data-ein-filter=mail]'); await p.click('[data-post-filter=ungelesen]'); const nu = await ids(); await p.click('[data-post-filter=anhang]'); const na = await ids(); await p.click('[data-ein-filter=scan]');
  pruef('Unter Mails weiter „Ungelesen“ und „Mit Anhang“', nu.join() === 'M1' && na.join() === 'M2', [nu, na]);
  await neu('#eingang'); await p.waitForSelector('[data-pruefen="C1"]'); await p.waitForTimeout(600);
  pruef('Filter wird gemerkt', (await ids()).join() === 'C1,H1,A1,E1', await ids());
  await p.click('[data-ein-filter=alle]'); await p.fill('#rb-suche', 'angebot');
  pruef('Suche über beide Arten', (await ids()).join() === 'M2,A1', await ids());
  await p.fill('#rb-suche', '');
  // Wechsel des Ordners mischt keine gesendeten Mails in den Eingang
  pruef('Ein Menüpunkt „Post“ statt Eingang und Post', (await p.$$eval('.nav a', (l) => l.map((x) => x.textContent.trim()))).join() === 'Post,Steuer,EÜR,Verträge,Mehr' && await p.innerText('#titel') === 'Post' && p.url().endsWith('#post'), p.url()); await p.click('[data-post-ordner=gesendet]'); await p.waitForSelector('[data-gesendet="X1"]');
  await p.goto(url + '#eingang'); await p.waitForSelector('[data-mail="M1"]');
  pruef('Nach „Gesendet“ zeigt der Eingang wieder den Posteingang', (await ids()).length === 6, await ids());
  await p.click('[data-mail="M1"]'); await p.waitForSelector('#p-aktion'); pruef('Mail lässt sich aus der gemeinsamen Liste öffnen', await p.isVisible('#p-nachricht')); await p.click('.l-zurueck'); await p.waitForTimeout(400);
  // Antworten aus dem Scan
  await p.click('[data-pruefen="C1"]'); await p.click('#az-aktion'); await p.click('#sa-ablegen'); await p.click('#p-mail'); await p.waitForFunction(() => document.querySelector('#s-an')?.value);
  pruef('Empfänger aus dem Dokument, mit Hinweis', await p.inputValue('#s-an') === 'mandate@versicherung.test' && /bitte prüfen/.test(await p.innerText('#s-hinweis')), [await p.inputValue('#s-an'), await p.innerText('#s-hinweis')]);
  pruef('Betreff, Gruß, nur dieses Dokument angehakt', await p.inputValue('#s-betreff') === 'Lastschriftmandat' && /Gruß\nPeter Muster/.test(await p.inputValue('#s-text')) && (await p.$$eval('[data-s-datei]:checked', (l) => l.map((x) => x.dataset.sDatei))).join() === 'C1');
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'antworten.png') });
  await p.fill('#s-an', 'keineadresse'); await p.click('#s-senden'); await p.waitForTimeout(300);
  pruef('Ungültige Adresse wird abgelehnt', !(await p.isVisible('#sf-senden')) && !calls.some((c) => c.u === '/messages'));
  await p.fill('#s-an', 'mandate@versicherung.test'); await p.check('[data-s-datei="H1"]');
  await p.click('#s-senden'); await p.waitForSelector('#sf-senden'); await p.click('#sf-senden'); await p.waitForTimeout(300);
  pruef('Ohne Entscheidung zu Aufgabe und Ablage passiert nichts', await p.isVisible('#sf-senden') && !calls.some((c) => /^\/messages/.test(c.u) && c.m === 'POST'), calls);
  await p.click('[data-aw="7"]'); await p.click('[data-ab=ja]');
  pruef('Ordner wie das Schreiben vorgeschlagen', await p.inputValue('#ab-ordner') === 'Haus/Versicherung');
  await p.check('#ab-name-ok');   // C158: Dateiname bestätigen
  await p.click('#sf-senden'); await p.waitForFunction(() => document.querySelector('#p-ordner') && document.querySelector('#dlg').open); await p.waitForTimeout(500);
  const post = calls.filter((c) => c.m === 'POST'), anh = post.filter((c) => c.u.endsWith('/attachments')).map((c) => JSON.parse(c.body));
  pruef('Reihenfolge: Entwurf, zwei Anhänge, dann senden', post.map((c) => c.u).join() === '/messages,/messages/N1/attachments,/messages/N1/attachments,/messages/N1/send', post.map((c) => c.u));
  pruef('Anhang ist die echte Datei', anh[0]?.name === 'c1.pdf' && Buffer.from(anh[0].contentBytes, 'base64').equals(inhalt) && anh[1]?.name.includes('Kamera-Scan'), anh.map((x) => x.name));
  pruef('Gesendete Mail abgelegt, Aufgabe im Kalender', calls.some((c) => /^Haus\/Versicherung\/.*Lastschriftmandat\.eml$/.test(c.u)) && /Nachhaken: Lastschriftmandat/.test(global.kal[0]?.titel || ''), [calls.map((c) => c.u), global.kal]);
  pruef('Danach ist das Schreiben zum Ablegen offen, nicht verschoben', await p.isVisible('#p-mail') && await p.inputValue('#p-ordner') === 'Haus/Versicherung' && !calls.some((c) => /move|items/.test(c.u)));
  // Anhang schlägt fehl: nie senden, Entwurf benennen
  calls.length = 0; anhangKaputt = true;
  await p.click('#p-mail'); await p.waitForFunction(() => document.querySelector('#s-an')?.value); await p.click('#s-senden'); await p.click('[data-aw=keine]'); await p.click('[data-ab=nein]'); await p.click('#sf-senden'); await p.waitForTimeout(700);
  pruef('Anhang fehlgeschlagen: nicht gesendet, klar gemeldet', !calls.some((c) => c.u.endsWith('/send')) && /Nicht gesendet.*Entwürfe/.test(await p.innerText('#meldung')), await p.innerText('#meldung'));
  // Postfach nicht lesbar: Scans bleiben, keine Endlosschleife
  mailFehler = 1; abrufe = 0; await neu('#eingang'); await p.waitForSelector('#ein-mailfehler'); await p.waitForTimeout(1500);
  pruef('Postfach gestört: Scans da, Hinweis, kein Dauerabruf', (await ids()).join() === 'C1,H1,A1,E1' && abrufe === 1, [await ids(), abrufe]);
  mailFehler = 0; await p.click('#ein-neu'); await p.waitForSelector('[data-mail="M1"]');
  pruef('„Neu laden“ holt die Mails zurück', (await ids()).length === 6);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nGEMEINSAM: BESTANDEN' : '\nGEMEINSAM: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
