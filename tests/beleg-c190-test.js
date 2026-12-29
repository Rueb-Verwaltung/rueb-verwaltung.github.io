// C190: Belegauslese für die EÜR (beleg.js) und Ablagefenster: Rechnung bleibt Rechnung, Dokument ansehen, Ordner für Ordner.
// Alle Belege sind erfunden. Start: Testserver auf 8780, dann: node tests/beleg-c190-test.js
const { chromium, devices } = require('playwright');
function pdf(text) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  const strom = 'BT /F1 12 Tf 50 780 Td ' + text.split('\n').map((z) => '(' + z.replace(/€/g, '\x80').replace(/[()]/g, '\\$&') + ') Tj 0 -16 Td').join(' ') + ' ET';
  objs[3] = `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`;
  let s = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(s + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`, 'latin1');
}
const WOLKE = `Rechnung
Wolkendienst Muster GmbH
Rechnungsnummer: WM-2026-0815
Rechnungsdatum: 02.12.2026
Leistungszeitraum: 01.11.2026 - 30.11.2026
Nettobetrag 100,00 €
Umsatzsteuer 19 % 19,00 €
Gesamtbetrag 119,00 €
Die hinterlegte Karte wird belastet.
Cloud-Gutschrift 0,00 €
Ohne Mahnung in Verzug nach 30 Tagen.`;
const GUT = WOLKE.replace('Rechnung\n', 'Gutschrift\n').replace('Rechnungsnummer: WM-2026-0815', 'Gutschriftsnummer: GU-2026-0007').replace('Cloud-Gutschrift 0,00 €\n', '').replace('100,00', '-100,00').replace('19,00 €', '-19,00 €').replace('119,00', '-119,00').replace('--', '-');
const XML = `<?xml version="1.0" encoding="UTF-8"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"><cbc:ID>XR-77</cbc:ID><cbc:IssueDate>2026-12-03</cbc:IssueDate><cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode><cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode><cac:AccountingSupplierParty><cac:Party><cac:PartyLegalEntity><cbc:RegistrationName>Papier Beispiel AG</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty><cac:TaxTotal><cbc:TaxAmount currencyID="EUR">7.00</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">100.00</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">7.00</cbc:TaxAmount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>7</cbc:Percent></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal><cac:LegalMonetaryTotal><cbc:TaxExclusiveAmount currencyID="EUR">100.00</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="EUR">107.00</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="EUR">107.00</cbc:PayableAmount></cac:LegalMonetaryTotal></Invoice>`;
const USD = `Invoice
Invoice number AB12-0001
Date of issue December 5, 2026
Sample Voices Inc.
Subtotal $20.00
Total $20.00
Amount due $20.00 USD`;
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let status = { version: 1, testmodus: false, todos: {}, protokoll: [], mailOrdner: {} };
  const baum = { '': ['Firma', 'Haus'], Firma: ['Belege', 'Verträge'], 'Firma/Belege': ['2025', '2026'], Haus: ['Strom'] }, dateien = [];
  const mail = (id, subject, text) => ({ id, subject, from: { emailAddress: { name: 'Max Muster', address: 'max@hotmail.de' } }, receivedDateTime: '2026-12-13T08:12:00Z', hasAttachments: true, categories: [], isRead: true, body: { content: text } });
  const mails = [mail('M1', 'Rg', 'Gesendet von unterwegs'), mail('M2', 'Rg', ''), mail('M3', 'Rechnung', ''), mail('M4', 'Rg', 'Amount paid $20.00\nCharged €18.50 using 1 USD = 0.925 EUR')];
  const anh = { M1: [['A1', 'scan_96efc4a714514299bd43478df56832cc.pdf', pdf(WOLKE)]], M2: [['A2', 'gut.pdf', pdf(GUT)]], M3: [['A3', 'papier.xml', Buffer.from(XML)]], M4: [['A4', 'Invoice.pdf', pdf(USD)]] };
  let geholt = 0;
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages') || u.includes('/me/mail')) {
      if (u.includes('inbox/messages')) return json({ value: mails });
      const id = (/\/messages\/(M\d)/.exec(u) || [])[1];
      if (id && u.includes('/attachments?')) return json({ value: anh[id].map(([i, name, d]) => ({ '@odata.type': '#microsoft.graph.fileAttachment', id: i, name, contentType: /pdf$/.test(name) ? 'application/pdf' : 'text/xml', isInline: false, size: d.length })) });
      const a = /\/attachments\/(A\d)/.exec(u);
      if (a) { geholt++; const [, n, d] = Object.values(anh).flat().find((x) => x[0] === a[1]); return r.fulfill({ contentType: /pdf$/.test(n) ? 'application/pdf' : 'text/xml', body: d }); }
      if (u.endsWith('/$value')) return r.fulfill({ contentType: 'message/rfc822', body: 'From: Max <max@hotmail.de>\r\nSubject: Rg\r\n\r\nHallo' });
      if (id && u.endsWith('/move')) return json({ id: 'neu' });
      if (id && m === 'GET') return json(mails.find((x) => x.id === id));
      return json(m === 'PATCH' ? {} : { value: [] });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'k1', '@microsoft.graph.downloadUrl': 'https://dl.test/kal' });
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u);
    if (m === 'PUT') { if (put && !/Cockpit|Sicherung/.test(u)) dateien.push(put[1] + '/' + put[2]); return json({ id: 'f' }); }
    if (u.includes('/children')) { const k = (/root:\/(.+):\/children/.exec(u) || [])[1] || ''; return json({ value: [...(baum[k] || []).map((n) => ({ id: k + n, name: n, folder: { childCount: 1 } })), ...(k === 'Firma/Belege/2026' ? [1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: 'd' + n, name: `2026-0${n}-01 R ${n},00€ Probe.pdf`, file: {}, createdDateTime: `2026-0${n}-01` })) : [])] }); }
    const el = /root:\/([^?:]+)\?/.exec(u);
    if (el && !/json/.test(el[1])) { const t = el[1].split('/'), n = t.pop(); return (baum[t.join('/')] || []).includes(n) ? json({ id: el[1], name: n, folder: {} }) : json({ error: { code: 'itemNotFound' } }, 404); }
    return json({}, 404);
  });
  await ctx.route('https://dl.test/kal', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, aufgaben: [], termine: [], bereiche: [{ name: 'Privat', farbe: '#5b9cf5' }] }) }));
  await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Max', mail: 'p@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const auf = async (id) => { await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#post'); await p.click(`[data-mail="${id}"]`); await p.click('#p-aktion'); await p.click('#p-ablage'); await p.waitForFunction(() => { const e = document.querySelector('#a-empf p'); return e && !/gelesen/.test(e.textContent); }); await p.waitForTimeout(500); };
  const erk = () => p.innerText('#a-empf'), name = () => p.inputValue('[data-tn="1"]');

  // 1. Rechnung mit dem Wort „Gutschrift“ und „Mahnung“ im Kleingedruckten
  await auf('M1'); let e = await erk();
  pruef('„Gutschrift 0“ im Text macht aus der Rechnung keine Gutschrift', /Erkannt: Rechnung, 119,00 €/.test(e) && !/Gutschrift|Mahnung/.test(e), e);
  pruef('Lieferant, Nummer, Datum, Zeitraum, Steuer ausgelesen', ['Wolkendienst Muster GmbH', 'WM-2026-0815', '02.12.2026', '01.11.2026 bis 30.11.2026', '100,00 € + 19,00 € (19 %)'].every((x) => e.includes(x)), e);
  pruef('Karte hinterlegt: keine Aufgabe „bezahlen“', /automatisch abgebucht/.test(e) && !(await p.isChecked('#a-auf')), e);
  pruef('Dateiname aus dem Beleg, nicht aus der weitergeleiteten Mail', (await name()) === '2026-12-02 R 119,00€ Wolkendienst Muster.pdf', await name());
  // 2. Dokument ansehen
  await p.waitForSelector('[data-ansehen="1"] canvas');
  pruef('Vorschau der ersten Seite im Ablageschritt', await p.isVisible('[data-ansehen="1"] canvas'));
  await p.check('[data-teil="1"]'); await p.waitForTimeout(600);
  await p.fill('[data-tn="1"]', '2026-12-02 Mein Name.pdf'); await p.click('[data-ansehen="1"]'); await p.waitForTimeout(900);
  const voll = await p.evaluate(() => [...document.querySelectorAll('dialog[open]')].pop().innerText);
  pruef('Vollbild zeigt den Namen, unter dem gespeichert wird', /Mein Name/.test(voll), voll);
  pruef('Anhang nur einmal geladen', geholt === 1, geholt);
  await p.evaluate(() => { const d = [...document.querySelectorAll('dialog[open]')]; if (d.length > 1) d.pop().close(); });
  pruef('Danach steht das Ablagefenster noch', await p.isVisible('#a-ok') && (await name()) === '2026-12-02 Mein Name.pdf');
  // 3. Ordner für Ordner, direkt beim Teil (C241)
  const reihe = () => p.$$eval('[data-teil-karte="1"] .ob-baum ul .ob-name', (l) => l.map((x) => x.innerText.trim()));
  pruef('Oberste Ebene des OneDrive', (await reihe()).join() === 'Firma,Haus', await reihe());
  await p.click('[data-teil-karte="1"] [data-ob="Firma"]'); await p.waitForTimeout(400); await p.click('[data-teil-karte="1"] [data-ob="Firma/Belege"]'); await p.waitForTimeout(400); await p.click('[data-teil-karte="1"] [data-ob="Firma/Belege/2026"]'); await p.waitForTimeout(500);
  pruef('Hineingehen wählt den Ordner', (await p.inputValue('[data-tf="1"]')) === 'Firma/Belege/2026' && /2026/.test(await p.innerText('[data-teil-karte="1"] .ob-zeile.gewaehlt')));
  pruef('Fünf neueste Dateien, Rest auf Knopfdruck', (await p.locator('[data-teil-karte="1"] .ob-datei, [data-teil-karte="1"] [data-ob-datei]').count()) >= 5 && /Alle 7 Dateien/.test(await p.innerText('[data-teil-karte="1"]')));
  await p.click('[data-teil-karte="1"] [data-ob-alle]'); await p.waitForTimeout(400); pruef('Alle Dateien', (await p.innerText('[data-teil-karte="1"]')).includes('2026-01-01 R 1,00€'));
  await p.click('[data-teil-karte="1"] .ob-weg [data-ob="Firma"]'); await p.waitForTimeout(400);
  pruef('Weg nach oben', (await reihe()).join() === 'Belege,Verträge' && (await p.inputValue('[data-tf="1"]')) === 'Firma', await reihe());
  pruef('Kein Rollfenster im Rollfenster, kein Überlaufen', await p.evaluate(() => { const o = document.querySelector('[data-teil-karte="1"] .ob-baum'); return o.scrollHeight <= o.clientHeight + 1 && document.documentElement.scrollWidth <= innerWidth && document.querySelector('#aform .blatt-inhalt').scrollWidth <= innerWidth; }));
  if (process.env.SHOT_DIR) await p.screenshot({ path: process.env.SHOT_DIR + '/c190.png' });
  await p.check('[data-nicht="0"]'); if (await p.isVisible('#dlg2 [data-eu-an]')) await p.uncheck('#dlg2 [data-eu-an]').catch(() => {});
  await p.fill('[data-tf="1"]', 'Haus/Strom'); await p.waitForTimeout(600); await p.click('#a-ok'); await p.waitForTimeout(1500);
  pruef('Gespeichert unter dem angezeigten Namen', dateien.join() === 'Haus/Strom/2026-12-02 Mein Name.pdf', dateien);
  // 4. Echte Gutschrift, E-Rechnung, Dollar
  await auf('M2'); e = await erk();
  pruef('Echte Gutschrift bleibt Gutschrift', /Erkannt: Gutschrift/.test(e) && / G 119,00€ /.test(await name()), [e, await name()]);
  await auf('M3'); e = await erk();
  pruef('E-Rechnung (XML) ohne PDF wird gelesen', /107,00 €/.test(e) && /Papier Beispiel AG/.test(e) && /XR-77/.test(e) && /E-Rechnung \(XML\)/.test(e), e);
  await auf('M4'); e = await erk();
  pruef('Dollar-Rechnung: abgebuchter Euro-Betrag aus der Mail', /18,50 €/.test(e), e);
  // 5. Auslese allein
  const w = await p.evaluate((t) => {
    const a = BELEG.ausText(t), c = BELEG.ausText(t.replace('Gesamtbetrag 119,00', 'Gesamtbetrag 125,00'));
    return [a.probe, BELEG.schluessel(a), a.betrag, c && c.probe, BELEG.ausText('Hallo, bis morgen um 10,00 Uhr.')];
  }, WOLKE);
  pruef('Rechenprobe: stimmig bestätigt, unstimmig nicht', w[0] === true && w[1] === 'V19' && w[2] === 119 && w[3] !== true && w[4] === null, w);
  const bon = await p.evaluate(() => BELEG.ausText('Elektro Muster GmbH\nSpiel 59,50 b\nTotal EUR 59,50\nKundenbeleg\nDatum: 07.11.2026\nBeleg-Nr. 0831\nDebit Mastercard\nAutorisierung erfolgt\nincl. 19,00% MwSt (b) 9,50\nNetto-Warenwert (b) 50,00'));
  pruef('Kassenbon: Betrag, Steuer, schon bezahlt', bon && bon.betrag === 59.5 && bon.satz === 19 && bon.zahlung.bezahlt, bon);
  pruef('Keine Skriptfehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'ALLES OK' : 'FEHLER'); process.exit(ok ? 0 : 1);
})();
