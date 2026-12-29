// C145: E-Mails laufen durch dieselben Regeln wie Scans – Art, Betrag, Frist, Aufgabe, Ordner und Dateiname aus Mailtext und PDF-Anhang; nichts vor der Bestätigung.
// Start: Testserver auf 8780, dann: node tests/mail-regeln-c145-test.js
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
  let status = { version: 1, testmodus: false, todos: {}, protokoll: [{ zeit: '2026-12-01T10:00:00Z', id: 'x', von: 'a.pdf', nach: 'a.pdf', ordner: 'Haus/Rechnungen', todo: false }], mailOrdner: { '@stadtwerke.test': 'Haus/Stadtwerke', '@outlook.de': 'Falsch', 'eigen@outlook.de': 'Falsch' } };
  const ordner = new Set(['Haus/Stadtwerke', 'Haus/Rechnungen']), dateien = [], mailCalls = [];
  const mail = (id, name, adr, subject, text, anh = false) => ({ id, subject, from: { emailAddress: { name, address: adr } }, receivedDateTime: '2026-12-13T08:12:00Z', hasAttachments: anh, attachments: [], categories: [], isRead: true, body: { content: text } });
  const mails = [
    mail('M1', 'Beispiel Energie', 'post@energie.test', 'Ihre Unterlagen', 'Guten Tag,\nanbei erhalten Sie unser Schreiben.', true),
    mail('M2', 'Shop', 'news@shop.test', 'Nur heute', 'Unser Angebot ist gültig bis 24.12.2026. Jetzt zugreifen!'),
    mail('M3', 'Handwerker', 'info@handwerk.test', 'Rechnung 4711', 'Bitte überweisen Sie den Rechnungsbetrag 250,00 € bis zum 08.01.2027.'),
    mail('M4', 'Bekannter', 'b@privat.test', 'Hallo', 'Bis morgen!\n\nIBAN DE00 0000'),
    mail('M5', 'Bekannter', 'b@privat.test', 'AW: Treffen', 'Danke, das passt mir gut am Montag.\n\nAm 01.12.2026 schrieb Peter:\n> Mahnung: Rechnungsbetrag 99,00 € zahlbar bis 05.12.2026'),
    mail('M6', 'Peter', 'eigen@outlook.de', 'WG: Unterlagen', 'Bitte ablegen und danach bezahlen.\n\nVon: Handwerker Muster <info@handwerk.test>\nGesendet: Freitag, 11. Dezember 2026\nBetreff: Unterlagen\n\nBitte überweisen Sie den Rechnungsbetrag 77,00 € bis zum 11.01.2027.'),
    mail('M7', 'Peter', 'eigen@outlook.de', 'Küche', 'Maße prüfen')];
  const beleg = pdf('Beispiel Energie GmbH\nRechnung vom 10.12.2026\nRechnungsbetrag 1.234,56 EUR\nzahlbar bis 15.01.2027');
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages') || u.includes('/me/mail')) {
      mailCalls.push(m + ' ' + u.replace(/^.*?\/me\//, '/') + (m !== 'GET' ? ' ' + (r.request().postData() || '') : ''));
      if (u.includes('mailFolders/inbox/messages')) return json({ value: mails });
      const mm = /\/messages\/(M\d)/.exec(u);
      if (mm && u.includes('/attachments?')) return json({ value: [{ '@odata.type': '#microsoft.graph.fileAttachment', id: 'A2', name: 'AGB.pdf', contentType: 'application/pdf', isInline: false, size: 2000 }, { '@odata.type': '#microsoft.graph.fileAttachment', id: 'A3', name: 'Bild.pdf', contentType: 'application/pdf', isInline: false, size: 2000 }, { '@odata.type': '#microsoft.graph.fileAttachment', id: 'A1', name: 'Rechnung.pdf', contentType: 'application/pdf', isInline: false, size: 2000 }] });
      if (u.includes('/attachments/A2')) global.__agb = true;
      if (u.includes('/attachments/A1') || u.includes('/attachments/A2')) return r.fulfill({ status: 200, contentType: 'application/pdf', body: beleg });
      if (u.endsWith('/$value')) return r.fulfill({ status: 200, contentType: 'application/octet-stream', body: 'DATA' });
      if (mm && u.endsWith('/move')) return json({ id: 'neu' });
      if (mm && m === 'GET') return json(mails.find((x) => x.id === mm[1]));
      if (m === 'PATCH') return json({});
      return json({ value: [] });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    if (u.includes('vorschlaege.json?')) return json({}, 404);
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'k1', '@microsoft.graph.downloadUrl': 'https://dl.test/kal' });
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u);
    if (put && m === 'PUT' && !u.includes('Cockpit') && !u.includes('Sicherung')) { dateien.push(put[1] + '/' + put[2]); if (put[1].endsWith('Eingang')) global.__vs = r.request().postData(); return json({ id: 'f', name: put[2] }); }
    if (m === 'PUT') return json({ id: 'f' });
    const el = /root:\/([^?:]+)\?/.exec(u);
    if (el && m === 'GET') { return ordner.has(el[1]) ? json({ id: 'O-' + el[1], name: el[1], folder: {} }) : json({ error: { code: 'itemNotFound' } }, 404); }
    if (m === 'POST' && u.includes('/children')) { const body = JSON.parse(r.request().postData()); const basis = /root:\/(.+):\/children/.exec(u); const pfad = (basis ? basis[1] + '/' : '') + body.name; ordner.add(pfad); return json({ id: 'O-' + pfad, folder: {} }, 201); }
    if (u.includes('/children')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/kal', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, aufgaben: [], termine: [], bereiche: [{ name: 'Haus Muster', farbe: '#4cc38a' }, { name: 'Versicherungen', farbe: '#a78bfa' }, { name: 'Privat', farbe: '#5b9cf5' }] }) }));
  await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); localStorage.setItem('rb.person', '"Peter"');
    // Spracherkennung nachgestellt: sagt nach dem Start den Text aus window.__sag
    const SRmock = class { start() { setTimeout(() => { this.onstart && this.onstart(); this.onaudiostart && this.onaudiostart(); }, 50);
        setTimeout(() => { const r = [[{ transcript: window.__sag || '' }]]; r[0].isFinal = true; this.onresult && this.onresult({ results: r }); this.onend && this.onend(); }, 600); }
      abort() {} stop() {} };
    for (const n of ['webkitSpeechRecognition', 'SpeechRecognition']) Object.defineProperty(window, n, { configurable: true, writable: true, value: SRmock }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => { if (p.url() !== 'about:blank' && !/localStorage/.test(e.message)) errs.push(e.message); });
  const auf = async (id, knopf = '#p-ablage') => { await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#post'); await p.click(`[data-mail="${id}"]`); await p.click('#p-aktion'); await p.click(knopf); await p.waitForFunction(() => { const e = document.querySelector('#a-empf p'); return e && !/werden gelesen/.test(e.textContent); }); await p.waitForTimeout(700); };
  // 1. Rechnung nur im PDF-Anhang
  await auf('M1');
  const e1 = await p.innerText('#a-empf');
  pruef('PDF gelesen: Rechnung, Betrag, Frist', /Rechnung, 1\.234,56 €/.test(e1) && /15\.01\.2027/.test(e1) && /Rechnung\.pdf/.test(e1), e1);
  pruef('Bild-PDF wird ehrlich gemeldet, AGB nicht gelesen', /1 PDF-Anhang nicht auswertbar/.test(e1) && !global.__agb, e1);
  pruef('Aufgabe vorgewählt mit Titel und Frist', await p.isChecked('#a-auf') && await p.inputValue('#a-titel') === 'Rechnung bezahlen (1.234,56 €) – Beispiel Energie' && await p.inputValue('#a-frist') === '2027-01-15', [await p.inputValue('#a-titel'), await p.inputValue('#a-frist')]);
  const alleAblegen = async () => { for (const e of await p.$$('#aform [data-teil]')) await e.check(); await p.waitForTimeout(600); };
  await alleAblegen();
  pruef('Ordner nach Stichwort', await p.inputValue('[data-tf="0"]') === 'Haus/Rechnungen' && /nach Stichwort/.test(await p.innerText('[data-pruef="0"]')), await p.innerText('[data-pruef="0"]'));
  const namen = await p.$$eval('[data-tn]', (l) => l.map((x) => x.value));
  pruef('Dateiname wie beim Scan (Belegdatum, Art)', namen.some((n) => /^2026-12-10 R Rechnung .*\.pdf$/.test(n)) && namen.includes('2026-12-13 AGB.pdf'), namen);
  pruef('Vor der Bestätigung nichts gespeichert', !dateien.length && !mailCalls.some((c) => /move/.test(c)), dateien);
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'mail-regeln.png') });
  const nr = namen.findIndex((n) => / R /.test(n));
  await p.fill(`[data-tn="${nr}"]`, 'Eigener: Name');
  await p.click('#a-ok'); await p.waitForTimeout(1800);
  pruef('Geänderter Name wird benutzt, Endung bleibt', dateien.includes('Haus/Rechnungen/Eigener Name.pdf'), dateien);
  let vs = {}; try { vs = JSON.parse(global.__vs); } catch {}
  pruef('Aufgabe im Kalender mit Frist', vs.eintraege?.[0]?.datum === '2027-01-15' && vs.eintraege[0].bezug?.art === 'mail', vs);
  // 2. Fehlalarme
  await auf('M2'); pruef('Werbung „Angebot gültig bis“: keine Aufgabe vorgewählt', !(await p.isChecked('#a-auf')), await p.innerText('#a-empf'));
  await auf('M4'); pruef('IBAN in der Signatur ist keine Rechnung', /Nichts Bekanntes/.test(await p.innerText('#a-empf')) && !(await p.isChecked('#a-auf')), await p.innerText('#a-empf'));
  await auf('M5'); pruef('Zitierter Verlauf zählt nicht', !/Mahnung/.test(await p.innerText('#a-empf')) && !(await p.isChecked('#a-auf')), await p.innerText('#a-empf'));
  // 3. Rechnung im Mailtext, über „Als Aufgabe“
  await auf('M3', '#p-aufgabe');
  pruef('Mailtext: Betrag und „bis zum“', await p.inputValue('#a-frist') === '2027-01-08' && /250,00 €/.test(await p.inputValue('#a-titel')), [await p.inputValue('#a-frist'), await p.inputValue('#a-titel')]);
  // Selbst weitergeleitet: ursprünglicher Absender und Inhalt zählen, eigene Adresse wird nicht gelernt
  await auf('M6');
  pruef('WG an sich selbst: Betrag, Frist, echter Absender, kein falscher Ordner', await p.inputValue('#a-frist') === '2027-01-11' && /77,00 €.*Handwerker Muster/.test(await p.inputValue('#a-titel')) && await p.inputValue('[data-tf="0"]') === 'Haus/Rechnungen', [await p.inputValue('#a-titel'), await p.inputValue('[data-tf="0"]')]);
  await alleAblegen(); await p.click('#a-ok'); await p.waitForTimeout(1500);
  pruef('Gelernt wird der echte Absender', status.mailOrdner['info@handwerk.test'] === 'Haus/Rechnungen' && status.mailOrdner['eigen@outlook.de'] === 'Falsch', status.mailOrdner);
  await auf('M7'); pruef('Notiz an sich selbst: kein gelernter Ordner', await p.inputValue('[data-tf="0"]') === '', await p.inputValue('[data-tf="0"]'));
  // 4. Handeingaben gewinnen gegen die spätere Auswertung
  await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForSelector('[data-mail="M1"]');
  await p.evaluate(() => { const alt = OUTLOOK.anhang.bind(OUTLOOK); OUTLOOK.anhang = async (...a) => { await new Promise((r) => setTimeout(r, 1500)); return alt(...a); }; });
  await p.click('[data-mail="M1"]'); await p.click('#p-aktion'); await p.click('#p-ablage'); await p.waitForSelector('#a-ok'); await p.check('[data-teil="0"]');
  await p.fill('[data-tf="0"]', 'Haus/Stadtwerke'); await p.check('#a-auf'); await p.fill('#a-titel', 'Mein Titel');
  await p.waitForFunction(() => /Erkannt/.test(document.querySelector('#a-empf').textContent)); await p.waitForTimeout(300);
  pruef('Handeingaben bleiben, Leeres wird ergänzt', await p.inputValue('[data-tf="0"]') === 'Haus/Stadtwerke' && await p.inputValue('#a-titel') === 'Mein Titel' && await p.inputValue('#a-frist') === '2027-01-15');
  // 5. Gespeicherte .eml im Scan-Ordner: verschlüsselter Text wird lesbar
  const eml = await p.evaluate(() => {
    const satz = 'Bitte überweisen Sie den Rechnungsbetrag 80,00 € bis zum 09.01.2027.';
    const b = new TextEncoder().encode(satz), qp = [...b].map((x) => x > 126 || x === 61 ? '=' + x.toString(16).toUpperCase().padStart(2, '0') : String.fromCharCode(x)).join('').replace('Rechnungsbetrag', 'Rechnungs=\r\nbetrag');
    const b64 = btoa(String.fromCharCode(...b)), k = 'From: A <a@b.test>\r\nSubject: Test\r\nMIME-Version: 1.0\r\n';
    const mp = k + 'Content-Type: multipart/alternative; boundary="xy"\r\n\r\n--xy\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>falsch</p>\r\n--xy\r\nContent-Type: text/plain; charset="utf-8"\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n' + qp + '\r\n--xy--\r\n';
    const bs = k + 'Content-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + b64;
    const klar = k + '\r\nEinfacher Text';
    return [mp, bs, klar].map((x) => REGELN.emlText(x)).map((x) => ({ text: x.text, todo: REGELN.erkennen(x, '2026-12-13')?.todo }));
  });
  pruef('.eml Quoted-Printable und Base64', eml[0].todo?.frist === '2027-01-09' && eml[1].todo?.frist === '2027-01-09' && /überweisen/.test(eml[0].text) && !/falsch/.test(eml[0].text) && /Einfacher Text/.test(eml[2].text), eml);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nMAIL-REGELN: BESTANDEN' : '\nMAIL-REGELN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
