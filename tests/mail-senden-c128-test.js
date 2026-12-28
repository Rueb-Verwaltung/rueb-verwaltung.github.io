// Post (C128/C129): Entwürfe prüfen und senden; vor jedem Senden Pflichtwahl „Aufgabe ablegen?“ und „In OneDrive ablegen?“ (nichts vorgewählt)
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  const status = { version: 1, testmodus: false, todos: {}, protokoll: [], mailOrdner: { '@versorger.test': 'Haus/Versorger' } };
  const dateien = [];
  const calls = [], kalender = [];
  const inbox = [{ id: 'M1', subject: 'Frage Wasser', from: { emailAddress: { name: 'Versorger', address: 'info@versorger.test' } }, receivedDateTime: '2026-12-13T08:12:00Z', hasAttachments: false, categories: [], isRead: true, body: { content: 'Bitte melden' } }];
  const drafts = [{ id: 'D1', subject: 'Falscher Zähler', toRecipients: [{ emailAddress: { name: 'info@versorger.test', address: 'info@versorger.test' } }], ccRecipients: [], lastModifiedDateTime: '2026-12-20T09:16:00Z', hasAttachments: true, bodyPreview: 'Sehr geehrte', webLink: 'https://outlook.test/D1', internetMessageId: '<d1@test>', body: { content: 'Sehr geehrte Damen und Herren,\n\nText.\n\nGruß' } },
    { id: 'D2', subject: 'Zweiter', toRecipients: [{ emailAddress: { address: 'a@b.test' } }], lastModifiedDateTime: '2026-12-19T09:16:00Z', hasAttachments: false, bodyPreview: 'x', body: { content: 'x' } }];
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages') || u.includes('/me/mail')) {
      if (m !== 'GET') calls.push(m + ' ' + u.replace(/^.*?\/me\//, '/').replace(/\?.*$/, '') + ' ' + (r.request().postData() || ''));
      if (u.includes('mailFolders/inbox/messages')) return json({ value: inbox });
      if (u.includes('mailFolders/drafts/messages')) return json({ value: drafts });
      if (u.includes('sentitems/messages?$filter')) return json({ value: [{ id: 'S1', webLink: 'https://outlook.test/S1' }] });
      if (u.includes('mailFolders/sentitems/messages')) return json({ value: [] });
      const mm = /\/messages\/([MD]\d)/.exec(u);
      if (mm && u.includes('/attachments')) return json({ value: [{ '@odata.type': '#microsoft.graph.fileAttachment', id: 'A1', name: 'Zaehler.pdf', contentType: 'application/pdf', isInline: false, size: 2000 }] });
      if (/\/createReply(All)?$/.test(u)) return json({ id: 'D9', subject: 'AW: x', body: { contentType: 'html', content: '<html><body><div id="divRplyFwdMsg">Von: x</div></body></html>' } }, 201);
      if (mm && /\/(send|reply|replyAll)$/.test(u.replace(/\?.*$/, ''))) return r.fulfill({ status: 202, body: '' });
      if (u.includes('sentitems/messages?$filter')) return json({ value: [{ id: 'S1', webLink: 'https://outlook.test/S1' }] });
      if (/\/messages\/(S1|D1|D2)\/\$value$/.test(u)) return r.fulfill({ status: 200, contentType: 'message/rfc822', body: u.includes('S1') ? 'GESENDET' : 'ENTWURF' });
      if (mm && m === 'GET') return json([...inbox, ...drafts].find((x) => x.id === mm[1]));
      if (m === 'PATCH') return json({});
      return json({ value: [] });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') return json({ eTag: 's2' });
    if (u.includes('vorschlaege.json?')) return json({}, 404);
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'k1', '@microsoft.graph.downloadUrl': 'https://dl.test/kal' });
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u);
    if (put && m === 'PUT') { if (put[1].endsWith('Eingang')) kalender.push(JSON.parse(r.request().postData())); else if (!/status|Cockpit|Sicherung/.test(u)) dateien.push(put[1] + '/' + put[2] + '=' + r.request().postData()); return json({ id: 'f', name: put[2] }); }
    const el = /root:\/([^?:]+)\?/.exec(u);
    if (el && m === 'GET') return el[1] === 'Haus/Versorger' ? json({ id: 'O', name: el[1], folder: {} }) : json({ error: { code: 'itemNotFound' } }, 404);
    if (m === 'POST' && u.includes('/children')) return json({ id: 'O', folder: {} }, 201);
    if (/children/.test(u) && u.includes('size') && u.includes('Haus/Versorger')) return json({ value: [{ id: 'V', name: '2025-01-05 Zählerstand gemeldet.pdf', file: {}, createdDateTime: '2025-01-05T08:00:00Z' }] });
    if (/\/root\/children/.test(u)) return json({ value: [{ name: 'Haus', folder: {} }] });
    if (/root:\/Haus:\/children/.test(u)) return json({ value: [{ name: 'Versorger', folder: {} }] });
    if (u.includes('/children')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/kal', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, aufgaben: [], termine: [], bereiche: [] }) }));
  await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForTimeout(2500);

  // C159: Liste zeigt immer Wochentag und Datum, heute mit Uhrzeit
  const daten = await p.evaluate(() => { const t = (n) => { const d = new Date(); d.setHours(0, 5, 0, 0); d.setDate(d.getDate() - n); return kurzDatum(d.toISOString()); }; return [0, 1, 3, 10, 400].map(t); });
  pruef('Datum: Wochentag und Datum in jedem Alter', /^(Mo|Di|Mi|Do|Fr|Sa|So) \d\d\.\d\d\. 00:05$/.test(daten[0]) && daten.slice(1, 4).every((x) => /^(Mo|Di|Mi|Do|Fr|Sa|So) \d\d\.\d\d\.$/.test(x)) && /^\S\S \d\d\.\d\d\.\d\d$/.test(daten[4]), daten);

  // 1. Antwort: Wahl erst beim Senden als Popup – ohne Entscheidung kein Senden (C130)
  await p.click('[data-mail="M1"]'); await p.waitForTimeout(800);
  pruef('Antwort: keine Wahl im Blatt, altes Häkchen weg', (await p.locator('#dlg [data-aw]').count()) === 0 && (await p.locator('#p-nach').count()) === 0);
  await p.click('#p-aktion'); await p.click('#p-antworten'); await p.waitForTimeout(400); await p.fill('#p-text', 'Danke'); await p.click('#pform button[type=submit]'); await p.waitForTimeout(500);
  pruef('Senden öffnet Popup mit beiden Fragen, nichts vorgewählt', await p.isVisible('#dlg2') && (await p.locator('#dlg2 [data-aw]').count()) === 5 && (await p.locator('#dlg2 [data-ab]').count()) === 2 && (await p.locator('#dlg2 [aria-pressed=true]').count()) === 0);
  await p.click('#sf-senden'); await p.waitForTimeout(300);
  pruef('Ohne Wahl: nicht gesendet, Aufgabe markiert', !calls.some((c) => /reply|\/send/i.test(c)) && await p.locator('#dlg2 #aw.fehlt').count() === 1, calls);
  await p.click('#dlg2 [data-aw="keine"]'); await p.click('#sf-senden'); await p.waitForTimeout(300);
  pruef('Ohne Ablage-Wahl: nicht gesendet, Ablage markiert', !calls.some((c) => /reply|\/send/i.test(c)) && await p.locator('#dlg2 #ab.fehlt').count() === 1);
  await p.click('#dlg2 [data-zu]'); await p.waitForTimeout(400);
  pruef('Abbrechen: nicht gesendet, Antwort bleibt', !calls.some((c) => /reply|\/send/i.test(c)) && await p.inputValue('#p-text') === 'Danke');
  await p.click('#pform button[type=submit]'); await p.waitForTimeout(400);
  await p.click('#dlg2 [data-aw="keine"]'); await p.click('#dlg2 [data-ab="nein"]'); await p.click('#sf-senden'); await p.waitForTimeout(900);
  pruef('Antwort mit „Keine“/„Nicht ablegen“: gesendet, keine Aufgabe, keine Datei', calls.some((c) => /\/messages\/M1\/createReply /.test(c)) && calls.filter((c) => /\/messages\/D9\/send/.test(c)).length === 1 && kalender.length === 0 && dateien.length === 0, { calls, kalender, dateien });

  // 2. Entwürfe
  await p.click('[data-post-ordner="entwuerfe"]'); await p.waitForTimeout(1500);
  pruef('Ordner „Entwürfe“ mit 2 Einträgen', (await p.locator('[data-entwurf]').count()) === 2 && /Falscher Zähler/.test(await p.innerText('main')));
  await p.click('[data-entwurf="D1"]'); await p.waitForTimeout(1000);
  pruef('Entwurf: Empfänger, Text, Anhang sichtbar', /info@versorger\.test/.test(await p.inputValue('#e-an')) && /Text\./.test(await p.inputValue('#e-text')) && /Zaehler\.pdf/.test(await p.innerText('#p-anh')));
  pruef('Daumenzone: Senden in der Fußleiste', await p.evaluate(() => !!document.querySelector('#dlg .blatt-leiste #e-senden')));
  await p.click('#e-senden'); await p.waitForTimeout(400);
  pruef('Popup „Vor dem Senden“ nennt Betreff und Empfänger', await p.isVisible('#dlg2') && /Vor dem Senden/.test(await p.innerText('#dlg2')) && /info@versorger\.test/.test(await p.innerText('#dlg2')));
  await p.click('#dlg2 [data-aw="datum"]'); await p.fill('#aw-datum', '2027-01-04');
  await p.click('#dlg2 [data-ab="ja"]');
  pruef('Ordner vorgeschlagen (Domain des Empfängers)', await p.inputValue('#ab-ordner') === 'Haus/Versorger', await p.inputValue('#ab-ordner'));
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'c130-popup.png') });
  // C158: Dateiname ist Pflicht
  pruef('Dateiname vorgeschlagen, nicht bestätigt', /^\d{4}-\d\d-\d\d Falscher Zähler\.eml$/.test(await p.inputValue('#ab-name')) && !(await p.isChecked('#ab-name-ok')), await p.inputValue('#ab-name'));
  await p.click('#sf-senden'); await p.waitForTimeout(400);
  pruef('Ohne bestätigten Dateinamen: nicht gesendet, Hinweis', !calls.some((c) => /D1\/send/.test(c)) && await p.locator('#dlg2 #ab.fehlt').count() === 1 && /Dateinamen/.test(await p.innerText('#meldung')));
  // C160: Vorlage aus dem Ordner bestätigt nicht von selbst
  await p.check('#ab-name-ok'); await p.click('#dlg2 .ob-datei'); await p.waitForTimeout(200);
  pruef('Vorlage übernommen: eigenes Datum, .eml, Haken wieder offen', /^\d{4}-\d\d-\d\d Zählerstand gemeldet\.eml$/.test(await p.inputValue('#ab-name')) && !(await p.inputValue('#ab-name')).startsWith('2025') && !(await p.isChecked('#ab-name-ok')), await p.inputValue('#ab-name'));
  await p.fill('#ab-name', '  '); await p.click('#sf-senden'); await p.waitForTimeout(400);
  pruef('Leerer Dateiname: nicht gesendet', !calls.some((c) => /D1\/send/.test(c)) && await p.isVisible('#dlg2'));
  await p.fill('#ab-name', '2026-12-20 Falscher Zähler.eml'); await p.locator('#ab-name').blur();
  await p.uncheck('#ab-name-ok'); await p.check('#ab-name-ok');
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'c158-popup.png') });
  await p.click('#sf-senden'); await p.waitForTimeout(2200);
  const flag = calls.findIndex((c) => /PATCH \/messages\/D1 .*2027-01-04/.test(c)), send = calls.findIndex((c) => /POST \/messages\/D1\/send/.test(c));
  pruef('Kennzeichnung vor dem Senden, dann gesendet', flag >= 0 && send > flag, calls);
  pruef('Gesendete Fassung als .eml im Ordner abgelegt', dateien.length === 1 && /^Haus\/Versorger\/\d{4}-\d\d-\d\d Falscher Zähler\.eml=GESENDET$/.test(dateien[0]), dateien);
  pruef('Aufgabe im Kalender mit Datum, Bezug = abgelegte .eml', kalender.length === 1 && kalender[0].eintraege[0].datum === '2027-01-04' && /Nachhaken: Falscher Zähler/.test(kalender[0].eintraege[0].titel) && kalender[0].eintraege[0].bezug?.ordner === 'Haus/Versorger', kalender);
  pruef('Entwurf aus der Liste entfernt', (await p.locator('[data-entwurf]').count()) === 1);
  // Neuer Ordner: erst Hinweis, zweites Tippen sendet
  await p.click('[data-entwurf="D2"]'); await p.waitForTimeout(800);
  await p.click('#e-senden'); await p.waitForTimeout(400);
  await p.click('#dlg2 [data-aw="keine"]'); await p.click('#dlg2 [data-ab="ja"]'); await p.fill('#ab-ordner', 'Neu/Ordner'); await p.fill('#ab-name', 'Mein Name: Nr.12');
  await p.click('#sf-senden'); await p.waitForTimeout(500);
  pruef('Fehlender Ordner: Hinweis statt Senden', !calls.some((c) => /D2\/send/.test(c)) && /wird beim Senden angelegt/.test(await p.innerText('#dlg2')));
  await p.click('#sf-senden'); await p.waitForTimeout(1500);
  pruef('Zweites Tippen: gesendet und im neuen Ordner abgelegt', calls.some((c) => /D2\/send/.test(c)) && dateien.some((d) => d.startsWith('Neu/Ordner/Mein Name Nr.12.eml=')), { calls, dateien });
  pruef('Keine JS-Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'ALLES OK' : 'FEHLER'); process.exit(ok ? 0 : 1);
})();
