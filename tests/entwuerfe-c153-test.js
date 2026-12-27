// C153: Entwürfe wie in Outlook – Suche, Filter, Anhänge ansehen, anfügen, entfernen, Felder ändern, speichern, löschen, senden
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 900)); } };
  const datei = (id, name, extra = {}) => ({ '@odata.type': '#microsoft.graph.fileAttachment', id, name, contentType: 'text/plain', size: 2000, isInline: false, ...extra });
  const zitat = '<div id="appendonsend"></div><hr tabindex="-1"><div id="divRplyFwdMsg"><b>Von:</b> Amt</div><table><tbody><tr><td>Altes <b>Original</b></td></tr></tbody></table>';
  const anh = { D1: [datei('A1', 'Schreiben.txt'), datei('A2', 'Mandat.txt'), datei('A3', 'logo.png', { isInline: true }), { '@odata.type': '#microsoft.graph.referenceAttachment', id: 'A4', name: 'Link in OneDrive', size: 1, isInline: false }], D2: [], D3: [] };
  const D = {
    D1: { id: 'D1', subject: 'Mandat', toRecipients: [{ emailAddress: { name: 'Amt', address: 'amt@x.test' } }], ccRecipients: [], bccRecipients: [], lastModifiedDateTime: '2026-12-22T09:16:00Z', hasAttachments: true, bodyPreview: 'Guten Tag', internetMessageId: '<d1>', webLink: 'https://outlook.test/D1',
      body: { contentType: 'html', content: `<html><head><style>p{margin:0}</style></head><body><div>Guten Tag,</div><div><br></div><div>anbei das Mandat.</div>${zitat}</body></html>` } },
    D2: { id: 'D2', subject: 'Mit Signatur', toRecipients: [], ccRecipients: [], bccRecipients: [], lastModifiedDateTime: '2026-12-21T09:16:00Z', hasAttachments: false, bodyPreview: 'x', webLink: 'https://outlook.test/D2', body: { contentType: 'html', content: '<html><body><p>Text</p><p><b>Firma</b><img src="https://boese.test/x.png" onerror="window.__xss=1"></p><script>window.__xss=1</script></body></html>' } },
    D3: { id: 'D3', subject: 'Einfach', toRecipients: [{ emailAddress: { address: 'b@x.test' } }], ccRecipients: [], bccRecipients: [], lastModifiedDateTime: '2026-12-20T09:16:00Z', hasAttachments: false, bodyPreview: 'y', body: { contentType: 'text', content: '\r\nZeile 1\r\nZeile 2' } },
  };
  const calls = []; let sperre = false;
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://boese.test/**', (r) => { calls.push('FREMDBILD'); r.abort(); });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), leib = r.request().postData();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(leib).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages') || u.includes('/me/mailFolders')) {
      const kurz = u.replace(/^.*?\/me/, '').replace(/\?.*$/, ''), mm = /\/messages\/(D\d)/.exec(u);
      if (m !== 'GET') { calls.push(`${m} ${kurz} ${leib || ''}`); if (sperre) return json({ error: { message: 'gestört' } }, 500); }
      if (u.includes('drafts/messages')) return json({ value: Object.values(D).map(({ body, ...x }) => ({ ...x, attachments: anh[x.id].map(({ name, contentType, isInline }) => ({ name, contentType, isInline })) })) });
      if (mm && u.includes('/attachments')) {
        if (m === 'DELETE') { const id = kurz.split('/').pop(); anh[mm[1]] = anh[mm[1]].filter((x) => x.id !== id); return r.fulfill({ status: 204 }); }
        if (m === 'POST') { const n = JSON.parse(leib); anh[mm[1]].push(datei('N' + anh[mm[1]].length, n.name)); return json({ id: 'n' }, 201); }
        if (u.includes('/$value')) return r.fulfill({ status: 200, contentType: 'text/plain', body: 'INHALT DES ANHANGS' });
        return json({ value: anh[mm[1]] });
      }
      if (mm && m === 'PATCH') { const f = JSON.parse(leib); Object.assign(D[mm[1]], f); return json(D[mm[1]]); }
      if (mm && kurz.endsWith('/send')) return r.fulfill({ status: 202, body: '' });
      if (mm && kurz.endsWith('/move')) { delete D[mm[1]]; return json({ id: 'w' }, 201); }
      if (mm) return D[mm[1]] ? json(D[mm[1]]) : json({}, 404);
      return json({ value: [] });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (/items\/P1/.test(u)) return json({ id: 'P1', '@microsoft.graph.downloadUrl': 'https://dl.test/scan' });
    if (/root:\/Scans:\/children/.test(u)) return json({ value: [{ id: 'P1', name: 'scan_001.pdf', file: { mimeType: 'application/pdf' }, size: 900, createdDateTime: '2026-12-14T08:00:00Z' }] });
    if (u.includes('/children')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => r.request().url().endsWith('scan') ? r.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4 x' }) : r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, testmodus: false, todos: {}, protokoll: [] }) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); localStorage.setItem('se.postOrdner', '"entwuerfe"'); });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForSelector('[data-entwurf]'); await p.waitForTimeout(500);
  const auf = async (id) => { await p.click(`[data-entwurf="${id}"]`); await p.waitForSelector('#e-text', { state: 'attached' }); await p.waitForTimeout(500); };   // formatierte Entwürfe zeigen zuerst das Original (C228)
  const sichtbar = () => p.$$eval('[data-entwurf]', (l) => l.filter((x) => x.offsetParent).map((x) => x.dataset.entwurf).join());
  const patches = () => calls.filter((c) => c.startsWith('PATCH'));
  pruef('Liste nennt die Anhänge, ohne eingebettete Bilder', /Schreiben\.txt/.test(await p.innerText('[data-entwurf="D1"]')) && !/logo/.test(await p.innerText('[data-entwurf="D1"]')));
  await p.click('[data-post-filter="anhang"]'); const mitAnhang = await sichtbar(); await p.click('[data-post-filter="alle"]'); await p.fill('#rb-suche', 'mandat.txt'); const gesucht = await sichtbar(); await p.fill('#rb-suche', '');
  pruef('Filter „Mit Anhang“ und Suche nach Dateiname', mitAnhang === 'D1' && gesucht === 'D1', [mitAnhang, gesucht]);
  await auf('D1');
  pruef('Felder gefüllt, Verlauf getrennt', await p.inputValue('#e-an') === 'Amt <amt@x.test>' && await p.inputValue('#e-text') === 'Guten Tag,\n\nanbei das Mandat.' && /Bisheriger Verlauf/.test(await p.innerText('#dlg')), [await p.inputValue('#e-an'), await p.inputValue('#e-text')]);
  pruef('Drei Anhänge sichtbar', (await p.locator('#p-anh .anh-kachel').count()) === 3);
  if (process.env.SHOT_DIR) await p.screenshot({ path: process.env.SHOT_DIR + '/c153.png' });
  await p.click('#p-anh [data-anh="0"]'); await p.waitForSelector('dialog.anzeige .az-text');
  pruef('Antippen zeigt den Anhang im Vollbild', /INHALT DES ANHANGS/.test(await p.innerText('dialog.anzeige')));
  await p.click('dialog.anzeige [data-az="zu"]'); await p.waitForTimeout(400);
  pruef('Entwurf danach noch offen, nichts gespeichert', await p.isVisible('#e-text') && !patches().length, calls);
  await p.click('[data-anh-weg="1"]'); await p.click('#dlg2 button[type=submit]'); await p.waitForTimeout(700);
  pruef('Anhang nach Rückfrage entfernt', !anh.D1.some((x) => x.id === 'A2') && (await p.locator('#p-anh .anh-kachel').count()) === 2);
  await p.setInputFiles('#e-dateien', { name: 'neu.txt', mimeType: 'text/plain', buffer: Buffer.from('neu') }); await p.waitForTimeout(700);
  await p.click('#e-scan'); await p.check('[data-e-scan="0"]'); await p.click('#e-scan-ok'); await p.waitForTimeout(800);
  pruef('Datei und Scan angehängt', anh.D1.some((x) => x.name === 'neu.txt') && anh.D1.some((x) => x.name === 'scan_001.pdf') && /scan_001\.pdf/.test(await p.innerText('#p-anh')), anh.D1);
  await p.fill('#e-text', 'Guten Tag,\n\nneuer <b>Text</b>.'); await p.click('#e-speichern'); await p.waitForTimeout(600);
  const k = D.D1.body.content;
  pruef('Nur der Text gespeichert, Verlauf unverändert, Zeichen sicher', patches().length === 1 && !/subject|Recipients/.test(patches()[0]) && k.includes(zitat) && k.includes('neuer &lt;b&gt;Text&lt;/b&gt;.') && !k.includes('anbei das Mandat'), [patches(), k]);
  pruef('Knopf meldet „Gespeichert“', await p.innerText('#e-speichern') === 'Gespeichert' && await p.isDisabled('#e-speichern'));
  await p.click('#dlg [data-zu]'); await p.waitForTimeout(500);
  pruef('Schließen ohne Änderung speichert nicht', patches().length === 1);
  await auf('D1'); pruef('Wieder geöffnet: gleicher Text', await p.inputValue('#e-text') === 'Guten Tag,\n\nneuer <b>Text</b>.', await p.inputValue('#e-text'));
  await p.fill('#e-betreff', 'Neuer Betreff'); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
  pruef('Schließen speichert Änderungen, Liste aktuell', D.D1.subject === 'Neuer Betreff' && /Neuer Betreff/.test(await p.innerText('[data-entwurf="D1"]')));
  // Störung beim Speichern: Eingaben bleiben
  await auf('D3'); const n3 = patches().length;
  pruef('Einfacher Text unverändert erkannt', await p.isDisabled('#e-speichern'));
  sperre = true; await p.fill('#e-text', 'Nicht verlieren'); await p.keyboard.press('Escape'); await p.waitForTimeout(700); sperre = false;
  await auf('D3'); pruef('Speichern gestört: Eingabe beim nächsten Öffnen da', await p.inputValue('#e-text') === 'Nicht verlieren' && patches().length === n3 + 1);
  await p.click('#e-verwerfen'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  pruef('Verwerfen: nichts gespeichert', patches().length === n3 + 1 && !/verlieren/.test(D.D3.body.content));
  // Formatierter Entwurf: geschützt, nichts Fremdes geladen
  await auf('D2'); pruef('Formatierter Text erst nach Bestätigung änderbar', await p.evaluate(() => document.querySelector('#e-text').readOnly) && /Formatierungen/.test(await p.innerText('#e-format')));
  await p.click('#e-trotzdem'); pruef('Danach änderbar', !(await p.evaluate(() => document.querySelector('#e-text').readOnly)));
  pruef('Kein fremder Code, kein Nachladen', !(await p.evaluate(() => window.__xss)) && !calls.includes('FREMDBILD'));
  await p.click('#e-senden'); await p.waitForTimeout(300); pruef('Ohne Empfänger kein Senden', !(await p.isVisible('#dlg2')) && /Empfänger/.test(await p.innerText('#meldung')));
  await p.fill('#e-an', 'keine-adresse'); await p.click('#e-senden'); await p.waitForTimeout(300); pruef('Ungültige Adresse gemeldet', /keine gültige/.test(await p.innerText('#meldung')));
  await p.fill('#e-an', 'Müller, Eva <eva@x.test>; c@x.test'.replace('Müller, Eva', 'Eva Müller')); await p.click('#e-senden'); await p.waitForSelector('#sf-senden');
  await p.click('#dlg2 [data-aw="keine"]'); await p.click('#dlg2 [data-ab="nein"]'); await p.click('#sf-senden'); await p.waitForTimeout(4200);
  const iP = calls.findIndex((c) => /PATCH \/messages\/D2 .*eva@x\.test.*c@x\.test/.test(c)), iS = calls.findIndex((c) => /POST \/messages\/D2\/send/.test(c));
  pruef('Erst gespeichert, dann gesendet', iP >= 0 && iS > iP && !(await p.isVisible('#dlg')) && (await p.locator('[data-entwurf="D2"]').count()) === 0, calls.slice(-4));
  await auf('D3'); await p.click('#e-loeschen'); await p.click('#dlg2 button[type=submit]'); await p.waitForTimeout(700);
  pruef('Löschen nach Rückfrage in „Gelöschte Elemente“', calls.some((c) => /POST \/messages\/D3\/move .*deleteditems/.test(c)) && (await p.locator('[data-entwurf]').count()) === 1);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'ENTWÜRFE: BESTANDEN' : 'ENTWÜRFE: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
