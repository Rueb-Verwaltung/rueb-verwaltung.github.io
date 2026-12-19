// Post: E-Mail im OneDrive ablegen (Vorschlag, Bestätigung, Ordner anlegen), danach archivieren; Löschen mit Rückfrage
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let status = { version: 1, testmodus: false, todos: {}, protokoll: [{ zeit: '2026-12-01T10:00:00Z', id: 'x', von: 'a.pdf', nach: 'a.pdf', ordner: 'Belege', todo: false }], mailOrdner: { '@stadtwerke.test': 'Haus/Stadtwerke' } };
  const ordner = new Set(['Haus/Stadtwerke', 'Belege']), dateien = [], mailCalls = [];
  const mails = [
    { id: 'M1', subject: 'Rechnung Strom', from: { emailAddress: { name: 'Stadtwerke', address: 'rechnung@stadtwerke.test' } }, receivedDateTime: '2026-12-13T08:12:00Z', hasAttachments: true, attachments: [{ name: 'Rechnung.pdf', contentType: 'application/pdf', isInline: false }, { name: 'Lageplan.jpg', contentType: 'image/jpeg', isInline: false }], categories: [], isRead: false, body: { content: 'Anbei' } },
    { id: 'M2', subject: 'Newsletter', from: { emailAddress: { name: 'Shop', address: 'news@shop.test' } }, receivedDateTime: '2026-12-12T15:00:00Z', hasAttachments: false, categories: [], isRead: true, body: { content: 'Angebote' } },
    { id: 'M3', subject: 'Vertrag neu', from: { emailAddress: { name: 'Versicherung', address: 'info@vers.test' } }, receivedDateTime: '2026-12-11T15:00:00Z', hasAttachments: false, categories: [], isRead: true, body: { content: 'Text' } }];
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages') || u.includes('/me/mail')) {
      mailCalls.push(m + ' ' + u.replace(/^.*?\/me\//, '/') + (m !== 'GET' ? ' ' + (r.request().postData() || '') : ''));
      if (u.includes('mailFolders/inbox/messages')) return json({ value: mails });
      const mm = /\/messages\/(M\d)/.exec(u);
      if (mm && u.includes('/attachments?')) return json({ value: [{ '@odata.type': '#microsoft.graph.fileAttachment', id: 'A1', name: 'Rechnung.pdf', contentType: 'application/pdf', isInline: false, size: 2000 }] });
      if (u.endsWith('/$value')) return r.fulfill({ status: 200, contentType: 'application/octet-stream', body: 'DATA' });
      if (mm && u.endsWith('/move')) return json({ id: 'neu' });
      if (mm && m === 'GET') return json(mails.find((x) => x.id === mm[1]));
      if (m === 'PATCH') return json({});
      return json({ value: [] });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    if (u.includes('vorschlaege.json?')) return json({}, 404);
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u);
    if (put && m === 'PUT' && !u.includes('Cockpit') && !u.includes('Sicherung')) { dateien.push(put[1] + '/' + put[2]); return json({ id: 'f', name: put[2] }); }
    if (m === 'PUT') return json({ id: 'f' });
    const el = /root:\/([^?:]+)\?/.exec(u);
    if (el && m === 'GET') { return ordner.has(el[1]) ? json({ id: 'O-' + el[1], name: el[1], folder: {} }) : json({ error: { code: 'itemNotFound' } }, 404); }
    if (m === 'POST' && u.includes('/children')) { const body = JSON.parse(r.request().postData()); const basis = /root:\/(.+):\/children/.exec(u); const pfad = (basis ? basis[1] + '/' : '') + body.name; ordner.add(pfad); return json({ id: 'O-' + pfad, folder: {} }, 201); }
    if (u.includes('/children')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); localStorage.setItem('rb.person', '"Peter"');
    // Spracherkennung nachgestellt: sagt nach dem Start den Text aus window.__sag
    const SRmock = class { start() { setTimeout(() => { this.onstart && this.onstart(); this.onaudiostart && this.onaudiostart(); }, 50);
        setTimeout(() => { const r = [[{ transcript: window.__sag || '' }]]; r[0].isFinal = true; this.onresult && this.onresult({ results: r }); this.onend && this.onend(); }, 600); }
      abort() {} stop() {} };
    for (const n of ['webkitSpeechRecognition', 'SpeechRecognition']) Object.defineProperty(window, n, { configurable: true, writable: true, value: SRmock }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForTimeout(2500);
  // Namensabgleich: Ordner „Belege/Strom“ passt zu Betreff „Rechnung Strom“ (nur wenn kein Absender gemerkt)
  const nv = await p.evaluate(() => [mailOrdnerVorschlag('neu@anbieter.test', 'Anbieter', 'Abrechnung Belege 2026'), mailOrdnerVorschlag('x@y.test', 'Y', 'Hallo')]);
  pruef('Vorschlag über Ordnernamen im Betreff', nv[0].pfad === 'Belege' && nv[1].pfad === '', nv);
  // 1. Ablage mit Vorschlag nach Domain, bestätigt, danach archiviert
  await p.click('[data-mail="M1"]'); await p.waitForTimeout(900);
  pruef('Liste: Dateiformat vorne links', (await p.innerText('[data-mail="M1"] .post-format').catch(() => '')) === 'PDF +1' && (await p.locator('[data-mail="M2"] .post-format').count()) === 0);
  pruef('Nur zwei Hauptknöpfe: Ablegen + archivieren, Als Aufgabe', (await p.locator('.post-kachel').count()) === 2 && /Ablegen \+ archivieren/.test(await p.innerText('#p-ablage')) && await p.isVisible('#p-aufgabe'));
  pruef('„Zu den Scans“ entfällt, „Nur archivieren“ klein daneben', (await p.locator('#p-scan').count()) === 0 && await p.isVisible('#p-archiv') && await p.isVisible('#p-loeschen'));
  await p.click('#p-ablage'); await p.waitForTimeout(900);
  pruef('Ordner vorgeschlagen (Domain)', await p.inputValue('#a-ordner') === 'Haus/Stadtwerke' && /Vorschlag zuletzt für stadtwerke\.test/.test(await p.innerText('#a-pruef')), await p.innerText('#a-pruef'));
  pruef('Bestätigungsknopf nennt Ordner', /In „Haus › Stadtwerke“ ablegen \+ archivieren/.test(await p.innerText('#a-ok')), await p.innerText('#a-ok'));
  pruef('Keine Archiv-Option mehr (immer archivieren)', (await p.locator('#a-archiv').count()) === 0);
  // Ordner per Sprache
  await p.evaluate(() => { window.__sag = 'Belege bitte'; }); await p.click('#a-mikro'); await p.waitForTimeout(250);
  pruef('Diktat zeigt deutlich „Ich höre zu“', /Ich höre zu/.test(await p.innerText('#rb-diktatfenster .rb-ohr')) && (await p.getAttribute('#rb-diktatfenster .rb-ohr', 'data-z')) === 'an');
  await p.waitForTimeout(1200);
  pruef('Gesagter Ordner wird zum bekannten Ordner', await p.inputValue('#a-ordner') === 'Belege' && (await p.locator('#rb-diktatfenster').count()) === 0, await p.inputValue('#a-ordner'));
  await p.fill('#a-ordner', 'Haus/Stadtwerke'); await p.dispatchEvent('#a-ordner', 'change'); await p.waitForTimeout(800);
  await p.screenshot({ path: 'mailablage-dialog.png' });
  pruef('Noch nichts abgelegt vor Bestätigung', dateien.length === 0, dateien);
  await p.evaluate(() => document.activeElement?.blur()); await p.waitForTimeout(200);   // Auswahlliste (datalist) schließen
  await p.click('#a-ok'); await p.waitForTimeout(2000);
  pruef('Anhang und .eml im Ordner', dateien.includes('Haus/Stadtwerke/2026-12-13 Rechnung.pdf') && dateien.some((x) => /^Haus\/Stadtwerke\/2026-12-13 Rechnung Strom\.eml$/.test(x)), dateien);
  pruef('Danach archiviert', mailCalls.some((c) => /messages\/M1\/move .*archive/.test(c)), mailCalls.filter((c) => c.includes('move')));
  pruef('Absender gemerkt + Protokoll', status.mailOrdner['rechnung@stadtwerke.test'] === 'Haus/Stadtwerke' && status.protokoll.some((x) => x.mail && x.ordner === 'Haus/Stadtwerke'), status);
  // 2. Neuer Ordner: Rückfrage vor dem Anlegen, danach ebenfalls archiviert
  await p.click('[data-mail="M3"]'); await p.waitForTimeout(900);
  await p.click('#p-ablage'); await p.waitForTimeout(600);
  pruef('Kein Vorschlag bei neuem Absender', await p.inputValue('#a-ordner') === '' && await p.isDisabled('#a-ok'), await p.inputValue('#a-ordner'));
  await p.fill('#a-ordner', 'Versicherungen/Hausrat'); await p.dispatchEvent('#a-ordner', 'change'); await p.waitForTimeout(900);
  pruef('Hinweis „Ordner fehlt“', /Ordner fehlt/.test(await p.innerText('#a-pruef')), await p.innerText('#a-pruef'));
  const vorher = dateien.length;
  await p.evaluate(() => document.activeElement?.blur()); await p.waitForTimeout(200);
  await p.click('#a-ok'); await p.waitForTimeout(700);
  pruef('Rückfrage „Ordner anlegen?“', /Ordner anlegen\?/.test(await p.innerText('#dlg2')));
  await p.click('#frform [type="submit"]'); await p.waitForTimeout(1800);
  pruef('Ordner angelegt und .eml abgelegt', ordner.has('Versicherungen/Hausrat') && dateien.slice(vorher).some((x) => x.startsWith('Versicherungen/Hausrat/')), [...ordner, ...dateien.slice(vorher)]);
  pruef('Auch hier archiviert', mailCalls.some((c) => /messages\/M3\/move .*archive/.test(c)));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // 3. Löschen mit Rückfrage
  await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForTimeout(2000);
  await p.click('[data-mail="M2"]'); await p.waitForTimeout(800);
  await p.click('#p-loeschen'); await p.waitForTimeout(500);
  pruef('Rückfrage vor dem Löschen', /Gelöschte Elemente/.test(await p.innerText('#dlg2')));
  pruef('Noch nicht gelöscht', !mailCalls.some((c) => /M2\/move/.test(c)));
  await p.click('#frform [type="submit"]'); await p.waitForTimeout(1200);
  pruef('In Gelöschte Elemente verschoben', mailCalls.some((c) => /messages\/M2\/move .*deleteditems/.test(c)), mailCalls.filter((c) => c.includes('M2')));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nMAILABLAGE: BESTANDEN' : '\nMAILABLAGE: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
