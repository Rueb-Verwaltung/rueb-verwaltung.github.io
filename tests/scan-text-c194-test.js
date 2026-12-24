// C194/C195: Scans und Fotos ohne Textebene liest die App beim Öffnen selbst (PP-OCRv6 auf dem Gerät); je Lieferant lernt sie aus bestätigten Werten.
// Start: Testserver auf 8780, dann: node tests/scan-text-c194-test.js  (Dauer gut eine Minute, alle Daten erfunden)
const { chromium, devices } = require('playwright');
const bildPdf = (jpg, w, h) => { const teile = [Buffer.from('%PDF-1.4\n')], off = []; let l = teile[0].length; const raus = (b) => { b = Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1'); teile.push(b); l += b.length; }, obj = (k, st) => { off.push(l); raus(`${off.length} 0 obj\n${k}\n`); if (st) { raus('stream\n'); raus(st); raus('\nendstream\n'); } raus('endobj\n'); };
  const inh = Buffer.from('q 595 0 0 842 0 0 cm /I Do Q'); obj('<< /Type /Catalog /Pages 2 0 R >>'); obj('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'); obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /XObject << /I 5 0 R >> >> >>'); obj(`<< /Length ${inh.length} >>`, inh);
  obj(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg); const x = l; raus(`xref\n0 6\n0000000000 65535 f \n${off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`); return Buffer.concat(teile); };
const rechnung = (nr, tag, netto, ust, brutto) => `<body style="margin:0;width:1000px;height:1414px;background:#fff;font:22px Arial"><div style="padding:70px"><b style="font-size:34px">Müller Bürobedarf GmbH</b><p>Musterweg 5, 12345 Musterstadt<br>USt-IdNr. DE123456788</p><p>Herrn<br>Max Muster<br>Beispielstr. 1<br>12345 Musterstadt</p><h1>Rechnung</h1>
 <table style="width:100%"><tr><td>Rechnungsnummer:<td>${nr}<tr><td>Rechnungsdatum:<td>${tag}</table><p>Lieferung von Büromaterial, Papier und Ordnern</p><table style="width:100%"><tr><td>Nettobetrag<td align=right>${netto} €<tr><td>Umsatzsteuer 19 %<td align=right>${ust} €<tr><td><b>Gesamtbetrag</b><td align=right><b>${brutto} €</b></table><p>Zahlbar bis 30.12.2026 ohne Abzug.</p></div></body>`;
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  const mal = await b.newPage({ viewport: { width: 1000, height: 1414 } }), blatt = async (...a) => { await mal.setContent(rechnung(...a)); return mal.screenshot({ type: 'jpeg', quality: 85 }); };
  const j1 = await blatt('MB-2026-0815', '14.12.2026', '100,00', '19,00', '119,00'), j2 = await blatt('MB-2026-0901', '18.12.2026', '50,00', '9,50', '59,50');
  await mal.setContent('<body style="margin:0;background:#cfd8e6"></body>'); const leer = await mal.screenshot({ type: 'jpeg' }); await mal.close();
  const inhalt = { S1: bildPdf(j1, 1000, 1414), F1: j2, L1: leer };
  let status = { version: 1, testmodus: false, todos: {}, protokoll: [], fremdesFeld: 7 }, etag = 1;
  const datei = (id, name, mimeType, i) => ({ id, name, file: { mimeType }, size: 345678, webUrl: 'https://o.test/' + id, createdDateTime: new Date(Date.now() - (i + 1) * 36e5).toISOString() });
  const scans = [datei('S1', 'scan0001.pdf', 'application/pdf', 0), datei('F1', 'IMG_2.jpg', 'image/jpeg', 1), datei('L1', 'IMG_3.jpg', 'image/jpeg', 2)], calls = [], modell = [];
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  ctx.on('request', (r) => { if (/vendor\/(ppocr|tesseract)/.test(r.url())) modell.push(r.url().split('/').pop()); });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: [] });
    if (m !== 'GET') { if (/status\.json/.test(u) && !/Sicherung/.test(u)) { status = JSON.parse(r.request().postData()); return json({ eTag: 's' + ++etag, id: 'ST' }); } if (!/Rüb Cockpit|Kalender App|Sicherung/.test(u)) calls.push(m + ' ' + u); return json({ id: /items\/(\w+)/.exec(u)?.[1] || 'X', name: 'x' }); }
    if (/\/me\/(messages|mailFolders)/.test(u)) return json({ value: [] });
    if (u.includes('/thumbnails')) return json({ value: [] });
    if (u.includes('status.json?')) return json({ eTag: 's' + etag, '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('vorschlaege.json?')) return json({ eTag: 'v1', '@microsoft.graph.downloadUrl': 'https://dl.test/vorschlaege' });
    const it = /\/items\/([A-Z]\d)\?/.exec(u); if (it) return json({ id: it[1], '@microsoft.graph.downloadUrl': 'https://dl.test/datei/' + it[1] });
    if (/root:\/Scans:\/children/.test(u)) return json({ value: scans });
    if (u.includes('/children')) return json({ value: [] });
    const el = /root:\/([^?:]+)\?/.exec(u); if (el) return json({ id: 'O-' + el[1], name: el[1].split('/').pop(), folder: {} });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => { const u = r.request().url(), kopf = { 'access-control-allow-origin': '*' };
    if (u.endsWith('/status')) return r.fulfill({ headers: kopf, contentType: 'application/json', body: JSON.stringify(status) });
    if (u.endsWith('/vorschlaege')) return r.fulfill({ headers: kopf, contentType: 'application/json', body: JSON.stringify({ version: 1, ordner: ['Haus/Rechnungen', 'Haus/Versorger'], vorschlaege: [] }) });
    const id = u.split('/').pop(); return r.fulfill({ headers: kopf, contentType: id === 'S1' ? 'application/pdf' : 'image/jpeg', body: inhalt[id] || '' }); });
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Max Muster', mail: 'm@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); p.setDefaultTimeout(60000); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (/Texterkennung|aufbereiten/i.test(m.text())) console.log('      Konsole:', m.text().slice(0, 200)); });
  await p.goto('http://localhost:8780/scan-eingang/#post'); const kachel = (id) => `:is([data-pruefen="${id}"],[data-wartet="${id}"])`; await p.waitForSelector(kachel('S1')); await p.waitForTimeout(800);
  pruef('Beim Laden wird noch nichts erkannt und kein Modell geladen', !modell.length, modell);
  const pruefen = async (id) => { await p.click(kachel(id)); await p.waitForSelector('.mit-aktion #az-aktion'); await p.click('#az-aktion'); await p.click('#sa-ablegen, [data-id="sa-ablegen"]'); await p.waitForSelector('#pform'); };

  /* 1. Scan-PDF ohne Textebene */
  let t = Date.now(); await pruefen('S1'); await p.waitForFunction(() => /einmalig geladen|wird gelesen|Text im Bild gelesen/.test(document.querySelector('#p-ocr')?.textContent || '')); pruef('Fortschritt steht im Prüffenster', true);
  await p.fill('#p-ordner', 'Haus/Eigener Ordner');
  await p.waitForFunction(() => /Text im Bild gelesen/.test(document.querySelector('#p-ocr')?.textContent || '')); console.log(`      Dauer Scan-PDF ${Date.now() - t} ms`);
  const info = await p.innerText('#p-info'); pruef('Beleg vollständig gelesen: Lieferant mit Umlaut, Nummer, Datum, Steuer', /Müller Bürobedarf GmbH/.test(info) && /MB-2026-0815/.test(info) && /14\.12\.2026/.test(info) && /100,00 € \+ 19,00 € \(19 %\)/.test(info), info);
  pruef('Dateiname vorgeschlagen, Handeingabe beim Ordner bleibt', /^2026-12-14 R /.test(await p.inputValue('#p-name')) && await p.inputValue('#p-ordner') === 'Haus/Eigener Ordner', await p.inputValue('#p-name'));
  pruef('PP-OCRv6 geladen, Tesseract nicht', modell.some((x) => /latein\.onnx/.test(x)) && !modell.some((x) => /tesseract/.test(x)), modell);
  pruef('Bis hierher nur gelesen', !calls.length, calls);

  /* 2. Berichtigen und ablegen: die App lernt */
  await p.click('#p-korr summary'); await p.fill('#p-k-name', 'Müller Büro'); await p.click('#p-ok'); await p.waitForFunction(() => !document.querySelector('#pform')?.isConnected || !document.querySelector('#dlg').open);
  const w = Object.values(status.belegwissen || {})[0]; pruef('Lieferantenwissen in status.json, fremde Felder bleiben', w?.name === 'Müller Büro' && w.felder.nr.formen[0] === 'AA-9999-9999' && w.felder.nr.anker === 'rechnungsnummer' && w.felder.nr.ort === 'rechts' && w.felder.datum.anker === 'rechnungsdatum' && w.ids.includes('u:DE123456788') && status.fremdesFeld === 7, status.belegwissen);
  pruef('Original nur verschoben, kein neuer Inhalt hochgeladen', calls.some((c) => /^PATCH .*items\/S1/.test(c)) && !calls.some((c) => /content/.test(c)), calls);

  /* 3. Foto desselben Lieferanten: berichtigter Name wird von selbst eingesetzt */
  t = Date.now(); await p.waitForSelector(kachel('F1')); await p.waitForTimeout(500); await pruefen('F1'); await p.waitForFunction(() => /Text im Bild gelesen/.test(document.querySelector('#p-ocr')?.textContent || '')); console.log(`      Dauer Foto ${Date.now() - t} ms`);
  const i2 = await p.innerText('#p-info'); pruef('Foto (JPG) gelesen, Name wie gelernt, Hinweis auf bekannten Lieferanten', /Lieferant\s+Müller Büro\s/.test(i2) && /MB-2026-0901/.test(i2) && /18\.12\.2026/.test(i2) && /Bekannter Lieferant: 1× bestätigt/.test(i2) && /ergänzt: Name/.test(i2), i2);
  await p.click('#dlg [data-zu]'); await p.waitForTimeout(400); await p.goBack().catch(() => {}); await p.waitForTimeout(500);

  /* 4. Bild ohne Text */
  await p.waitForSelector(kachel('L1')); await pruefen('L1'); await p.waitForFunction(() => /kein lesbarer Text/.test(document.querySelector('#p-ocr')?.textContent || '')); pruef('Bild ohne Text: freundlicher Hinweis, Ablegen bleibt möglich', await p.isEnabled('#p-ok'));

  /* 5. Lernregeln ohne Bild */
  const r = await p.evaluate(() => {
    const beleg = (nr, tag, summe, kopf = 'Testkraft AG', ust = 'DE111222333') => ({ art: 'rechnung', nr, datum: tag, betrag: summe, brutto: summe, euro: summe, netto: null, ust: null, satz: null, waehrung: 'EUR', lieferant: kopf, ustid: ust, probe: null, quelle: 'ocr', unsicher: ['satz'], hinweise: [], zahlung: {} }), e = {}, s = {}, alt = S.status;
    const nimm = (b) => { S.status = { ...alt, belegwissen: s.belegwissen }; return BELEGWISSEN.anwenden(b); };
    const zeilen = (vorgang, kunde, tag) => [['Testkraft AG'], ['Kunden-Nr.', kunde], ['Vorgang', vorgang], ['Druck 01.12.2026'], ['ausgestellt am ' + tag], ['Zu zahlen', '80,00 €']];
    // Auslese nimmt immer die Kundennummer und das Druckdatum: einmal berichtigt, danach richtig
    BELEGWISSEN.lernen(s, { ...beleg('4711', '2026-12-01', 80), zeilen: zeilen('AB12-3456', '4711', '05.12.2026') }, { nr: 'AB12-3456', datum: '2026-12-05', betrag: 80, name: 'Testkraft AG', satz: 19 });
    const z = nimm({ ...beleg('4711', '2026-12-01', 80), zeilen: zeilen('AB13-9O81', '4711', '20.12.2026') }); e.stelle = [z.nr, z.datum, z.satz, z.wissen.felder.join()];
    // 0/O und 5/S nach dem gelernten Aufbau
    e.zeichen = nimm({ ...beleg('ABI3-908S', '2026-12-01', 80), zeilen: [['Testkraft AG'], ['Vorgang', 'ABI3-908S']] }).nr;
    // Bestätigt ohne Änderung: Serie wächst, Korrektur setzt zurück
    BELEGWISSEN.lernen(s, z, { nr: 'AB13-9081', datum: '2026-12-20', betrag: 80, name: 'Testkraft AG', satz: 19 }); BELEGWISSEN.lernen(s, z, { nr: 'AB13-9081', datum: '2026-12-20', betrag: 80, name: 'Testkraft AG', satz: 19 }); e.serie = Object.values(s.belegwissen)[0].serie;
    // Ganz andere Nummer: warnen statt raten
    const x = nimm({ ...beleg('99999999999', '2026-12-01', 80), zeilen: [['Testkraft AG']] }); e.warnt = x.nr === '99999999999' && x.unsicher.includes('nr') && x.hinweise.some((h) => /anders aus als sonst/.test(h));
    // Fremder Lieferant bleibt unberührt; gleiche USt-IdNr. bei zwei Namen (z. B. die eigene) zählt nicht mehr
    e.fremd = !nimm({ ...beleg('1', '2026-12-01', 5, 'Andere Firma GmbH', 'DE999888777'), zeilen: [] }).wissen;
    BELEGWISSEN.lernen(s, { ...beleg('7', '2026-12-01', 5, 'Dritte Firma GmbH', 'DE111222333'), zeilen: [] }, { nr: '7', datum: '2026-12-01', betrag: 5, name: 'Dritte Firma GmbH' }); e.gesperrt = !nimm({ ...beleg('8', '2026-12-01', 5, 'Vierte Firma GmbH', 'DE111222333'), zeilen: [] }).wissen && s.belegwissen._gesperrt.ids[0] === 'u:DE111222333';
    e.xml = !nimm({ ...beleg('4711', '2026-12-01', 80), quelle: 'xml', zeilen: [] }).wissen;
    S.status = alt; return e; });
  pruef('Einmal berichtigt: Nummer, Datum und Satz kommen von der gelernten Stelle', JSON.stringify(r.stelle) === '["AB13-9081","2026-12-20",19,"nr,datum"]', r.stelle);
  pruef('Verwechselte Zeichen nach Aufbau der Nummer', r.zeichen === 'AB13-9085', r.zeichen); pruef('Serie ohne Korrektur wird gezählt', r.serie === 2, r.serie);
  pruef('Ungewohnte Nummer wird gemeldet, nicht verändert', r.warnt); pruef('Andere Lieferanten und E-Rechnungen bleiben unberührt', r.fremd && r.xml, r); pruef('USt-IdNr. bei mehreren Lieferanten wird nicht mehr zum Erkennen genutzt', r.gesperrt, r);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nALLE TESTS BESTANDEN' : '\nFEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
