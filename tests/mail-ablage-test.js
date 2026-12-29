// Post (C121): ein Ablauf für Ablegen / Aufgabe / Archivieren – je Teil „Ablegen“ oder „Nicht ablegen“ mit eigenem Ordner (C241), Aufgabe mit .eml und Bereich; Löschen mit Rückfrage
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let status = { version: 1, testmodus: false, todos: {}, protokoll: [{ zeit: '2026-12-01T10:00:00Z', id: 'x', von: 'a.pdf', nach: 'a.pdf', ordner: 'Belege', todo: false }], mailOrdner: { '@stadtwerke.test': 'Haus/Stadtwerke' } };
  const ordner = new Set(['Haus/Stadtwerke', 'Belege']), dateien = [], mailCalls = [];
  const mails = [
    { id: 'M1', subject: 'Rechnung Strom', from: { emailAddress: { name: 'Stadtwerke', address: 'rechnung@stadtwerke.test' } }, receivedDateTime: '2026-12-13T08:12:00Z', hasAttachments: true, attachments: [{ name: 'Rechnung.pdf', contentType: 'application/pdf', isInline: false }, { name: 'Lageplan.jpg', contentType: 'image/jpeg', isInline: false }], categories: [], isRead: false, body: { content: 'Anbei\n\nVon Outlook für Android gesendet<https://aka.ms/AAb9ysg>' } },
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
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForTimeout(2500);
  // Namensabgleich: Ordner „Belege/Strom“ passt zu Betreff „Rechnung Strom“ (nur wenn kein Absender gemerkt)
  const nv = await p.evaluate(() => [mailOrdnerVorschlag('neu@anbieter.test', 'Anbieter', 'Abrechnung Belege 2026'), mailOrdnerVorschlag('x@y.test', 'Y', 'Hallo')]);
  pruef('Vorschlag über Ordnernamen im Betreff', nv[0].pfad === 'Belege' && nv[1].pfad === '', nv);
  // 1. Ansicht: Liste wie Outlook (Avatar), im Detail Anhänge mit Bildchen über dem Text
  pruef('Liste: Avatar vorne, kein Format-Kästchen', (await p.locator('.post-format').count()) === 0 && (await p.locator('[data-mail="M1"] .post-klammer').count()) === 1);
  await p.click('[data-mail="M1"]'); await p.waitForTimeout(1200);
  const reihen = await p.evaluate(() => { const a = document.querySelector('#p-anh'), t = document.querySelector('.post-text'); return a && t ? !!(a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) : null; });
  pruef('Anhänge mit Bildchen stehen unter dem Text', reihen === false && (await p.innerText('#p-anh .anh-bild b')) === 'PDF', reihen);
  pruef('Unten: Papierkorb und Aktion (C163); kein „Nur archivieren“, kein Outlook-Link', await p.isVisible('#p-aktion') && (await p.locator('#p-archiv').count()) === 0 && !/In Outlook öffnen/.test(await p.innerText('#dlg')) && await p.isVisible('#p-loeschen'));
  pruef('„Von Outlook für Android gesendet“ ausgeblendet', !/Outlook für Android/.test(await p.innerText('.post-text')), await p.innerText('.post-text'));
  const vorAntwort = await p.evaluate(() => { const a = document.querySelector('#p-anh'), t = document.querySelector('#p-text'); return !!(a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING); });
  pruef('Antwortfeld steht über Nachricht und Anhängen (C163)', !vorAntwort);
  // 2. Ablegen: E-Mail nicht, Anhang in einen anderen (neuen) Ordner
  await p.click('#p-aktion'); await p.click('#p-ablage'); await p.waitForTimeout(1000);
  pruef('Teile: E-Mail und Anhang, nichts vorgewählt; Archivieren an', (await p.locator('[data-teil]').count()) === 2 && !(await p.locator('[name^="a-tu-"]:checked').count()) && await p.isChecked('#a-archiv') && !(await p.isChecked('#a-auf')));
  await p.check('[data-teil="1"]'); await p.check('[data-teil="0"]'); await p.waitForTimeout(600);
  pruef('Ordner vorgeschlagen (Domain)', await p.inputValue('[data-tf="1"]') === 'Haus/Stadtwerke' && /Vorschlag zuletzt für stadtwerke\.test/.test(await p.innerText('[data-pruef="1"]')), await p.innerText('[data-pruef="1"]'));
  pruef('Knopf nennt alles', /2 Teile ablegen \+ archivieren/i.test(await p.innerText('#a-ok')), await p.innerText('#a-ok'));
  // Ordner per Sprache
  await p.evaluate(() => { window.__sag = 'Belege bitte'; }); await p.click('[data-mikro="1"]'); await p.waitForTimeout(250);
  pruef('Diktat zeigt deutlich „Ich höre zu“', /Ich höre zu/.test(await p.innerText('#rb-diktatfenster .rb-ohr')) && (await p.getAttribute('#rb-diktatfenster .rb-ohr', 'data-z')) === 'an');
  await p.waitForTimeout(1200);
  pruef('Gesagter Ordner wird zum bekannten Ordner', await p.inputValue('[data-tf="1"]') === 'Belege' && await p.inputValue('[data-tf="0"]') === 'Haus/Stadtwerke', await p.inputValue('[data-tf="1"]'));
  await p.check('[data-nicht="0"]');
  await p.fill('[data-tf="1"]', 'Versicherungen/Hausrat');
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'mailablage-dialog.png') });
  pruef('Noch nichts abgelegt vor Bestätigung', dateien.length === 0, dateien);
  await p.evaluate(() => document.activeElement?.blur()); await p.waitForTimeout(200);
  await p.click('#a-ok'); await p.waitForTimeout(700);
  pruef('Rückfrage „Ordner anlegen?“', /Ordner anlegen\?/.test(await p.innerText('#dlg2')) && /Versicherungen\/Hausrat/.test(await p.innerText('#dlg2')));
  await p.click('#frform [type="submit"]'); await p.waitForTimeout(2000);
  pruef('Nur der Anhang abgelegt, im eigenen Ordner', ordner.has('Versicherungen/Hausrat') && JSON.stringify(dateien) === '["Versicherungen/Hausrat/2026-12-13 Rechnung.pdf"]', dateien);
  pruef('Danach archiviert', mailCalls.some((c) => /messages\/M1\/move .*archive/.test(c)), mailCalls.filter((c) => c.includes('move')));
  pruef('Protokoll mit Teilen', status.protokoll.some((x) => x.mail && x.teile && x.teile[0].ordner === 'Versicherungen/Hausrat'), status.protokoll.slice(-1));
  // 3. „Nur archivieren“ – auch hier lässt sich eine Aufgabe machen; die E-Mail hängt als .eml an
  await p.click('[data-mail="M3"]'); await p.waitForTimeout(1000);
  await p.click('#p-aktion'); await p.click('#p-ablage'); await p.waitForTimeout(900);
  await p.check('[data-nicht="0"]'); await p.waitForTimeout(100);
  pruef('„Nicht ablegen“ = nur archivieren, Aufgabe wählbar', /^Archivieren$/i.test(await p.innerText('#a-ok')) && await p.isVisible('#a-auf'), await p.innerText('#a-ok'));
  await p.check('#a-auf'); await p.waitForTimeout(200);
  pruef('Bereich aus Kalender, geraten: Versicherungen', await p.inputValue('#a-bereich') === 'Versicherungen' && (await p.locator('#a-bereich option').count()) === 4, await p.inputValue('#a-bereich'));
  await p.fill('#a-frist', '2027-01-15');
  await p.click('#a-ok'); await p.waitForTimeout(2000);
  const eml = dateien.find((x) => x.startsWith('Kalender App/Anhänge/')) || '';
  pruef('E-Mail als .eml im Kalender-Ordner', /2026-12-11 Vertrag neu\.eml$/.test(eml), dateien);
  const vsCall = dateien.find((x) => x.startsWith('Kalender App/Eingang/'));
  let vs = {}; try { vs = JSON.parse(global.__vs); } catch (e) {}
  const e0 = (vs.eintraege || [])[0] || {};
  pruef('Aufgabe an den Kalender: sofort, Frist, Bereich, E-Mail hängt an', !!vsCall && vs.sofort === true && e0.datum === '2027-01-15' && e0.bereich === 'Versicherungen' && e0.bezug?.art === 'mail' && e0.bezug?.id === 'f' && /\.eml$/.test(e0.bezug?.name), vs);
  pruef('Auch hier archiviert', mailCalls.some((c) => /messages\/M3\/move .*archive/.test(c)));
    // 4. Löschen mit Rückfrage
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
