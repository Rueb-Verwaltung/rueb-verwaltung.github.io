// C155: Aus der Bearbeitung von E-Mails lernen (ohne KI): Vorschlag je Absender und Art als Knopf in der Liste, Belege nach Vorbild im OneDrive.
// Start: Testserver auf 8780, dann: node tests/lernen-c155-test.js
const { chromium, devices } = require('playwright');
function pdf(text) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const strom = 'BT /F1 12 Tf 50 780 Td ' + text.split('\n').map((z) => '(' + z + ') Tj 0 -16 Td').join(' ') + ' ET';
  objs[3] = `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`;
  let s = '%PDF-1.4\n'; const off = []; objs.forEach((o, i) => { off.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = s.length; s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(s + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`, 'latin1');
}
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 700)); } };
  let status = { version: 1, testmodus: false, todos: {}, protokoll: [], mailOrdner: {} };
  const ordner = new Set(['Firma', 'Firma/Belege', 'Privat', 'Privat/Kueche']), dateien = [], calls = [], suchen = [];
  const mail = (id, name, adr, subject, anh = [], text = 'Hallo') => ({ id, subject, from: { emailAddress: { name, address: adr } }, receivedDateTime: '2026-12-13T08:12:00Z', hasAttachments: !!anh.length, anh, categories: [], isRead: true, bodyPreview: text, body: { contentType: 'text', content: text } });
  let bremse = 0;   // Anhang langsam laden, damit die Auswertung nach der Eingabe kommt
  let mails = [
    mail('M1', 'Microsoft', 'billing@microsoft.com', 'Ihre Microsoft-Rechnung', ['Rechnung.pdf']),
    mail('M2', 'Anthropic, PBC', 'invoice@mail.anthropic.com', 'Your receipt from Anthropic, PBC #1', ['Invoice-1.pdf', 'Receipt-1.pdf']),
    mail('M3', 'Werbung', 'news@shop.test', 'Nur heute'), mail('M4', 'Werbung', 'news@shop.test', 'Letzte Chance'), mail('M5', 'Werbung', 'news@shop.test', 'Noch ein Angebot'),
    mail('M6', 'Kollege', 'k@gmail.com', 'Bild'), mail('M7', 'Microsoft', 'news@microsoft.com', 'Neuigkeiten zu Windows')];
  const inhalt = { 'Rechnung.pdf': 'Microsoft Ireland\nRechnungsdatum: 07.01.2027\nZwischensumme 11,21 EUR\nGesamtbetrag \\(inkl. MwSt.\\) 13,34 EUR', 'Invoice-1.pdf': 'Anthropic, PBC\nInvoice\nDate of issue December 11, 2026\nSubtotal EUR 100.00\nTotal EUR 119.00\nAmount due EUR 1,119.00', 'Receipt-1.pdf': 'Receipt\nDate paid December 11, 2026\nAmount paid EUR 1,119.00' };
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages') || u.includes('/me/mail')) {
      if (m !== 'GET') calls.push([m, u.replace(/^.*?\/me\//, ''), r.request().postData() || '']);
      if (u.includes('mailFolders/inbox/messages')) return json({ value: mails });
      if (u.includes('sentitems')) return json({ value: [{ id: 'G1', webLink: 'https://outlook.test/g' }] });
      if (u.endsWith('/createForward')) return json({ id: 'W1' }, 201);
      if (/messages\/W1/.test(u) && u.includes('/attachments')) return json({ value: [] });
      if (/messages\/W1\?/.test(u) && m === 'GET') return json({ id: 'W1', subject: 'WG: Bild', toRecipients: [], ccRecipients: [], bccRecipients: [], hasAttachments: false, internetMessageId: '<w1>', body: { contentType: 'text', content: '' } });
      const mm = mails.find((x) => u.includes(`/messages/${x.id}`));
      const at = /attachments\/([^/?]+)/.exec(u); if (at && bremse) await new Promise((ok) => setTimeout(ok, bremse)); if (at) return r.fulfill({ status: 200, contentType: 'application/pdf', body: pdf(inhalt[at[1]] || 'x') });
      if (mm && u.includes('/attachments?')) return json({ value: mm.anh.map((n) => ({ '@odata.type': '#microsoft.graph.fileAttachment', id: n, name: n, contentType: 'application/pdf', isInline: false, size: 2000 })) });
      if (u.endsWith('/$value')) return r.fulfill({ status: 200, body: 'EML' });
      if (mm && u.endsWith('/move')) { mails = mails.filter((x) => x !== mm); return json({ id: 'neu' }); }
      if (mm && m === 'GET') return json(mm);
      return json({ value: [] }, m === 'POST' ? 202 : 200);
    }
    const q = /search\(q='([^']+)'\)/.exec(u);
    if (q) { suchen.push(q[1]); return json({ value: q[1] === 'microsoft' ? [
      { id: 'd0', name: '2026-12-08 R 1,00€ Microsoft.pdf', file: {}, parentReference: { id: 'SICH' } }, { id: 'd1', name: '2026-12-07 R 13,34€ Microsoft.pdf', file: {}, parentReference: { id: 'BEL' } },
      { id: 'd2', name: '2026-09-06 R 23,25€ Microsoft.pdf', file: {}, parentReference: { id: 'ALT' } }, { id: 'd3', name: 'Microsoft Anleitung.pdf', file: {}, parentReference: { id: 'ALT' } }] : [] }); }
    if (u.includes('/items/BEL?')) return json({ id: 'BEL', name: 'Belege', folder: {}, parentReference: { path: '/drive/root:/Firma' } });
    if (u.includes('/items/SICH?')) return json({ id: 'SICH', name: 'Belege', folder: {}, parentReference: { path: '/drive/root:/0 Sicherung vor KI' } });
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u);
    if (put && m === 'PUT') { if (!/Sicherung|Cockpit/.test(u)) dateien.push(put[1] + '/' + put[2]); return json({ id: 'f', name: put[2] }); }
    const el = /root:\/([^?:]+)\?/.exec(u);
    if (el && m === 'GET') return ordner.has(el[1]) ? json({ id: 'O', name: el[1], folder: {} }) : json({}, 404);
    if (m === 'GET' && u.includes('/root/children')) return json({ value: [{ id: 'F1', name: 'Firma', folder: { childCount: 1 } }] });
    if (m === 'GET' && u.includes('root:/Firma:/children')) return json({ value: [{ id: 'BEL', name: 'Belege', folder: { childCount: 0 } }] });
    if (m === 'GET' && u.includes('root:/Firma/Belege:/children')) return json({ value: [{ id: 'd1', name: '2026-12-07 R 13,34€ Microsoft Lizenz.pdf', file: {}, createdDateTime: '2026-12-07T08:00:00Z' }] });
    if (u.includes('/children')) return json(m === 'POST' ? { id: 'O', folder: {} } : { value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); });
  const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message));
  const laden = async () => { await p.goto('http://localhost:8780/scan-eingang/?' + Math.random() + '#post'); await p.waitForSelector('[data-mail]'); await p.waitForTimeout(900); };
  const chip = async (id) => { const k = p.locator(`[data-lern="${id}"]`); return (await k.count()) ? k.innerText() : ''; };
  const namen = () => p.$$eval('#dlg2 [data-tn]', (l) => l.sort((x, y) => x.dataset.tn - y.dataset.tn).map((x) => x.value));
  const haken = () => p.$$eval('#dlg2 [data-teil]', (l) => l.sort((x, y) => x.dataset.teil - y.dataset.teil).map((x) => x.checked));
  await laden();
  pruef('Microsoft-Beleg: sofort Vorschlag nach Vorbild im OneDrive, Sicherung ignoriert', /Ablegen in „Firma › Belege“/.test(await chip('M1')) && /wie der Microsoft-Beleg vom/.test(await chip('M1')), await chip('M1'));
  pruef('Unbekannter Anbieter, Werbung und Microsoft-News: kein Vorschlag', !(await chip('M2')) && !(await chip('M3')) && !(await chip('M7')));
  pruef('Gesucht nur für Belege', suchen.sort().join() === 'anthropic,microsoft', suchen);
  await p.screenshot({ path: (process.env.BILD || '/tmp') + '/lern-liste.png' });
  await p.click('[data-lern="M1"]'); await p.waitForSelector('#a-ok'); await p.waitForTimeout(1500);
  pruef('Nichts vorgewählt, Vorschlag steht als Hinweis dabei (C241)', (await haken()).join() === 'false,false' && /Vorschlag: nicht ablegen/.test(await p.innerText('[data-teil-karte="0"]')) && /Vorschlag: ablegen/.test(await p.innerText('[data-teil-karte="1"]')), await p.innerText('.ablage-teile'));
  await p.check('[data-nicht="0"]'); await p.check('[data-teil="1"]');
  pruef('Ordner, Name nach Vorbild (Datum, Betrag)', await p.inputValue('[data-tf="1"]') === 'Firma/Belege' && (await namen())[1] === '2027-01-07 R 13,34€ Microsoft.pdf' && (await haken()).join() === 'false,true', [await p.inputValue('[data-tf="1"]'), await namen(), await haken()]);
  pruef('Vor dem Bestätigen passiert nichts', !dateien.length && !calls.some((c) => /move/.test(c[1])));
  await p.screenshot({ path: (process.env.BILD || '/tmp') + '/lern-blatt.png' });
  pruef('Keine Frist im Beleg: keine Aufgabe vorgewählt', !(await p.isChecked('#a-auf')));
  await p.click('#a-ok'); await p.waitForTimeout(1200);
  pruef('Abgelegt und gemerkt', dateien.join() === 'Firma/Belege/2027-01-07 R 13,34€ Microsoft.pdf' && status.gewohnheiten?.['microsoft|beleg']?.vorlage?.rest === 'Microsoft' && status.gewohnheiten['microsoft|beleg'].letzte[0].teile === 'anhang', [dateien, status.gewohnheiten]);
  // Anthropic: einmal selbst ablegen, danach Vorschlag
  await p.click('[data-mail="M2"]'); await p.click('#p-aktion'); await p.click('#p-ablage'); await p.waitForSelector('#a-ok'); await p.waitForTimeout(1500);
  pruef('Neuer Anbieter: gewohntes Namensformat, englischer Betrag und Datum, Zahlungsbeleg getrennt', (await namen()).slice(1).join('|') === '2026-12-11 R 1.119,00€ Anthropic.pdf|2026-12-11 R 1.119,00€ Anthropic Zahlungsbeleg.pdf', await namen());
  await p.check('[data-nicht="0"]'); await p.check('[data-teil="1"]'); await p.fill('[data-tf="1"]', 'Firma/Belege'); await p.waitForTimeout(1200); await p.check('[data-teil="2"]'); await p.fill('[data-tn="1"]', '2026-12-11 R 1.119,00€ Anthropic Team.pdf'); await p.waitForTimeout(700);
  if (await p.isChecked('#a-auf')) await p.uncheck('#a-auf');
  await p.click('#a-ok'); await p.waitForTimeout(1200);
  mails.unshift(mail('N2', 'Anthropic, PBC', 'invoice@mail.anthropic.com', 'Your receipt from Anthropic, PBC #2', ['Invoice-1.pdf']), mail('N1', 'Microsoft', 'x@microsoft.com', 'Ihre Rechnung', ['Rechnung.pdf']));
  await laden();
  pruef('Nächster Anthropic-Beleg: Vorschlag „wie zuletzt“', /Firma › Belege/.test(await chip('N2')) && /wie zuletzt/.test(await chip('N2')), await chip('N2'));
  await p.click('[data-lern="N2"]'); await p.waitForSelector('#a-ok'); await p.waitForTimeout(1500);
  pruef('Gelernter Inhalt „Anthropic Team“ im Namen, keine Aufgabe vorgewählt', (await namen())[1] === '2026-12-11 R 1.119,00€ Anthropic Team.pdf' && !(await p.isChecked('#a-auf')), await namen());
  await p.click('#dlg2 [data-zu]'); await p.waitForTimeout(400);
  // C160: Name aus einer vorhandenen Datei gewählt, während der Anhang noch gelesen wird – die Auswahl bleibt
  bremse = 2500; await p.click('[data-lern="N2"]'); await p.check('[data-teil="1"]'); await p.waitForSelector('#dlg2 [data-ob-datei]'); await p.click('#dlg2 [data-ob-datei]');
  const gewaehlt = (await namen())[1]; await p.waitForFunction(() => !/lesen|ausgewertet/i.test(document.querySelector('#a-empf')?.innerText || ''), null, { timeout: 8000 }); await p.waitForTimeout(3500); bremse = 0;
  pruef('Gewählte Namensvorlage (C160) wird vom gelernten Namen nicht überschrieben', gewaehlt === '2026-12-13 R 13,34€ Microsoft Lizenz.pdf' && (await namen())[1] === gewaehlt, [gewaehlt, await namen()]);
  await p.click('#dlg2 [data-zu]'); await p.waitForTimeout(400);
  // Löschen: erst nach zweimal, und nur mit Rückfrage
  const loeschen = async (id) => { await p.click(`[data-mail="${id}"]`); await p.click('#p-loeschen'); await p.waitForTimeout(300); await p.locator('dialog[open] button', { hasText: /^Löschen$/ }).last().click(); await p.waitForTimeout(900); };
  await loeschen('M3'); pruef('Einmal gelöscht: noch kein Vorschlag', !(await chip('M5')), await chip('M5'));
  await loeschen('M4'); pruef('Zweimal gelöscht: Vorschlag „Löschen“', /Löschen/.test(await chip('M5')), [await chip('M5'), status.gewohnheiten]);
  const vor = calls.length; await p.click('[data-lern="M5"]'); await p.waitForTimeout(400);
  pruef('Löschen fragt vorher', calls.length === vor && await p.locator('dialog[open]', { hasText: 'E-Mail löschen?' }).count() > 0);
  await p.locator('dialog[open] button', { hasText: /^Löschen$/ }).last().click(); await p.waitForTimeout(700);
  pruef('Danach gelöscht', calls.some((c) => /M5\/move/.test(c[1]) && /deleteditems/.test(c[2])));
  // Weiterleiten
  await p.click('[data-mail="M6"]'); await p.click('#p-aktion'); await p.click('#p-weiter'); await p.waitForSelector('#e-an'); await p.waitForTimeout(400);
  pruef('Weiterleiten öffnet einen Entwurf, sendet nichts', calls.some((c) => c[1].endsWith('M6/createForward')) && !calls.some((c) => /W1\/send$/.test(c[1])));
  await p.fill('#e-an', 'jana@x.test'); await p.click('#e-senden'); await p.waitForTimeout(500);
  await p.click('[data-aw="keine"]'); await p.click('[data-ab="nein"]'); await p.locator('dialog[open] button[type=submit]').last().click(); await p.waitForTimeout(4500);
  pruef('Empfänger gelernt', status.gewohnheiten['k@gmail.com|sonst']?.letzte[0].an === 'jana@x.test' && calls.some((c) => /W1\/send$/.test(c[1])), status.gewohnheiten['k@gmail.com|sonst']);
  await laden(); pruef('Vorschlag „Weiterleiten an …“', /Weiterleiten an jana@x.test/.test(await chip('M6')), await chip('M6'));
  // Abschalten
  await p.goto('http://localhost:8780/scan-eingang/?m#mehr'); await p.waitForTimeout(900);
  await p.locator('summary', { hasText: 'gelernt hat' }).click(); await p.click('[data-lern-aus="microsoft|beleg"]'); await p.waitForTimeout(600);
  await laden(); pruef('Unter Mehr abgeschaltet: kein Vorschlag mehr', status.gewohnheiten['microsoft|beleg'].aus === true && !(await chip('N1')), await chip('N1'));
  const w = await p.evaluate(() => [LERNEN.anbieter({ name: 'Eleven Labs Inc.', address: 'invoice+acct@stripe.com' }).id, LERNEN.anbieter({ name: 'Microsoft', address: 'x@microsoft.boese.test' }).id, LERNEN.artVon({ subject: 'Berechnung der Miete' }), LERNEN.betragAus('Subtotal $20.00 Total $22.00'), LERNEN.betragAus('Total excluding tax €75.63 Total €90.00'), LERNEN.vorlageAus('2026-09-09 R 1,00€ IONOS Domain.pdf').rest]);
  pruef('Einzelfälle: Stripe, falsche Domain, „Berechnung“, Dollar, Total', w.join() === 'elevenlabs,boese,sonst,22,00$,90,00€,IONOS Domain', w);
  pruef('Kein seitliches Überlaufen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'LERNEN: BESTANDEN' : 'LERNEN: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
