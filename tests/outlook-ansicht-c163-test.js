// C163: Mails und Scans im Vollbild wie in Outlook – Betreff oben, eine Scrollfläche, HTML mit Links und Bildern, Papierkorb und Aktion unten.
// Start: Testserver auf 8780, dann: node tests/outlook-ansicht-c163-test.js
const { chromium, devices } = require('playwright');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const path = require('path'), bild = (n) => path.join(process.env.BILD || require('os').tmpdir(), n + '.png');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const HTML = `<html><head><style>.k{background:#0067b8;color:#fff!important;padding:12px 20px;display:inline-block;text-decoration:none}</style><script>window.top.BOESE=1</script></head><body onload="top.BOESE=2">
<table width="640" cellpadding="0"><tr><td><img src="https://bilder.test/logo.png" width="160" height="40" alt="Logo"><img src="https://zaehler.test/p.gif" width="1" height="1">
<h1>Ihre Rechnung ist bereit</h1><p>Bitte <a id="l1" href="https://anbieter.test/rechnung">Rechnung einsehen</a> oder <a href="javascript:top.BOESE=3" id="l2">hier</a>.</p>
<a class="k" id="l3" href="http://anbieter.test/konto" onclick="top.BOESE=4">Konto öffnen</a><p><img id="c1" src="cid:foto1@x" width="300" height="120"></p>${'<p>Langer Absatz mit Text zum Scrollen. '.repeat(1)}${'<p>Zeile im Text der Nachricht</p>'.repeat(40)}<p id="ende">Ende der Nachricht</p><p>Von Outlook für Android gesendet</p>
<p class="hinw" style="background:#f3f3f3;color:#333">Hinweis</p><form action="https://boese.test"><input name="passwort"></form><iframe src="https://boese.test"></iframe></td></tr></table></body></html>`;
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  const vor = (h) => new Date(Date.now() - h * 36e5).toISOString();
  let status = { version: 1, testmodus: false, todos: {}, protokoll: [], gewohnheiten: { 'anbieter|beleg': { name: 'Anbieter', letzte: [{ tu: 'ablage', ordner: 'Firma/Belege', teile: 'mail', archiv: true, zeit: vor(99), m: 'x' }] } } };
  const mail = (id, adr, subject, text, h, extra = {}) => ({ id, subject, from: { emailAddress: { name: 'Anbieter', address: adr } }, toRecipients: [{ emailAddress: { name: 'Peter', address: 'p@x.test' } }], ccRecipients: [], receivedDateTime: vor(h), sentDateTime: vor(h), hasAttachments: false, categories: [], isRead: true, bodyPreview: text.slice(0, 80), body: { contentType: 'text', content: text }, ...extra });
  const mails = [mail('M1', 'info@anbieter.test', 'Ihre Rechnung G1 ist bereit und wartet auf Sie', 'Rechnung einsehen', 1, { ccRecipients: [{ emailAddress: { name: 'Jana', address: 'j@x.test' } }], hasAttachments: true }),
    mail('M2', 'nur@text.test', 'Nur Text', 'Siehe https://seite.test/a?b=1&c=2. Oder info@seite.test <b>kein Fett</b>\n' + 'Zeile\n'.repeat(80), 2)];
  let scans = ['C1', 'C2'].map((id, i) => ({ id, name: i ? 'Zweiter.txt' : '2026-12-20 Kamera-Scan 1015.txt', file: { mimeType: 'text/plain' }, size: 9, webUrl: 'https://o.test/' + id, createdDateTime: vor(3 + i) }));
  const calls = []; let htmlKaputt = false;
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://bilder.test/**', (r) => { calls.push('BILD ' + (r.request().headers().referer || 'ohne')); r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40"><rect width="160" height="40" fill="#f25022"/></svg>' }); });
  for (const h of ['zaehler', 'boese']) await ctx.route(`https://${h}.test/**`, (r) => { calls.push('FREMD ' + h); r.fulfill({ body: '' }); });
  await ctx.route('https://anbieter.test/**', (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: [] });
    if (/\/me\/(messages|mailFolders)/.test(u)) {
      if (m !== 'GET') calls.push(`${m} ${u.replace(/^.*?v1\.0\/me/, '')} ${r.request().postData() || ''}`);
      if (/mailFolders\/(inbox|sentitems)\/messages/.test(u)) return json({ value: mails });
      if (/attachments\/B1$/.test(u)) return json({ id: 'B1', contentId: 'foto1@x', contentType: 'image/png', contentBytes: PNG });
      if (/attachments\?/.test(u)) return json({ value: [{ '@odata.type': '#microsoft.graph.fileAttachment', id: 'B1', name: 'foto.png', contentType: 'image/png', size: 90, isInline: true }, { '@odata.type': '#microsoft.graph.fileAttachment', id: 'B2', name: 'Rechnung.pdf', contentType: 'application/pdf', size: 900, isInline: false }] });
      const mm = mails.find((x) => u.includes('/messages/' + x.id));
      if (mm && m === 'GET') { if (!/html/.test(r.request().headers().prefer || '')) return json(mm); return htmlKaputt ? json({}, 500) : json({ id: mm.id, body: mm.id === 'M1' ? { contentType: 'html', content: HTML } : mm.body }); }
      return json({ id: 'N1' });
    }
    if (m === 'DELETE') { const id = u.split('/').pop(); calls.push('OD-DELETE ' + id); scans = scans.filter((x) => x.id !== id); return r.fulfill({ status: 204, body: '' }); }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    if (u.includes('vorschlaege.json?')) return json({ eTag: 'v1', '@microsoft.graph.downloadUrl': 'https://dl.test/vorschlaege' });
    const it = /\/items\/([A-Z]\d)\?select/.exec(u); if (it) return json({ id: it[1], '@microsoft.graph.downloadUrl': 'https://dl.test/datei' });
    if (/root:\/Scans:\/children/.test(u)) return json({ value: scans });
    if (/root:\/Scans\/Original:\/children/.test(u)) return json({ value: [{ id: 'F1', name: '2026-12-20 Kamera-Scan 1015.jpg', file: {} }, { id: 'F9', name: 'Anderes.jpg', file: {} }] });
    if (u.includes('/children')) return json({ value: [] });
    const el = /root:\/([^?:]+)\?/.exec(u); if (el && m === 'GET') return json({ id: 'O-' + el[1], name: el[1], folder: {} });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => r.fulfill(r.request().url().endsWith('/vorschlaege') ? { contentType: 'application/json', body: '{"version":1,"ordner":[],"vorschlaege":[]}' } : r.request().url().endsWith('/status') ? { contentType: 'application/json', body: JSON.stringify(status) } : { contentType: 'text/plain', body: 'Inhalt des Scans\n'.repeat(90) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter Muster', mail: 'p@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', (e) => { if (p.url() !== 'about:blank') errs.push(e.message); });
  const auf = async (sel) => { await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForSelector(sel); await p.waitForTimeout(700); await p.click(sel); await p.waitForTimeout(900); };
  const scroll = () => p.evaluate(() => { const i = document.querySelector('#dlg .blatt-inhalt'); return { weit: i.scrollHeight - i.clientHeight, inh: i.clientHeight }; });

  // 1. HTML-Mail
  await auf('[data-mail="M1"]'); const f = p.frameLocator('iframe.nachricht');
  await p.screenshot({ path: bild('c163-mail') });
  pruef('Vollbild, Betreff oben sichtbar', await p.evaluate(() => { const d = document.querySelector('#dlg').getBoundingClientRect(), h = document.querySelector('#dlg-titel').getBoundingClientRect(); return d.top === 0 && d.height === innerHeight && h.top < 40; }) && /Ihre Rechnung G1/.test(await p.innerText('#dlg-titel')));
  const r1 = await p.evaluate(() => { const r = document.querySelector('iframe.nachricht'), d = r.contentDocument; return { h: r.clientHeight, inh: d.body.getBoundingClientRect().height, w: d.documentElement.scrollWidth, b: r.clientWidth, zoom: d.body.style.zoom, sand: r.getAttribute('sandbox') }; });
  pruef('Eine Scrollfläche: Rahmen so hoch wie die Mail, nichts abgeschnitten', r1.h >= r1.inh - 1 && r1.h < r1.inh + 60 && (await scroll()).weit > 300, r1);
  pruef('Breite Mail (640 px) passt aufs Handy', r1.w <= r1.b + 2, r1);
  pruef('Schrift bleibt dabei lesbar (nicht verkleinert)', !r1.zoom, r1);
  await p.evaluate(() => { const i = document.querySelector('#dlg .blatt-inhalt'); i.scrollTop = 1e6; });
  pruef('Beim Scrollen bleiben Betreff und Tasten stehen', await p.isVisible('#dlg-titel') && await p.evaluate(() => document.querySelector('#p-aktion').getBoundingClientRect().bottom <= innerHeight));
  await p.evaluate(() => { document.querySelector('#dlg .blatt-inhalt').scrollTop = 0; });
  pruef('Link blau, Knopf der Mail behält seine Farbe', await f.locator('#l1').evaluate((x) => getComputedStyle(x).color) === 'rgb(10, 95, 208)' && await f.locator('#l3').evaluate((x) => getComputedStyle(x).color) === 'rgb(255, 255, 255)');
  const [neu] = await Promise.all([ctx.waitForEvent('page'), f.locator('#l1').click()]); await neu.waitForLoadState();
  pruef('Link öffnet ein neues Fenster ohne Zugriff auf die App', neu.url() === 'https://anbieter.test/rechnung' && await neu.evaluate(() => window.opener === null)); await neu.close();
  pruef('Bild aus dem Netz geladen, ohne Herkunftsangabe', calls.includes('BILD ohne'), calls);
  pruef('Eingebettetes Bild (cid) gezeigt', await f.locator('#c1').evaluate((x) => x.src.startsWith('data:image/png') && x.naturalWidth > 0));
  pruef('Kein Skript, kein javascript-Link, kein Formular, kein Zählpixel', !(await p.evaluate(() => window.BOESE)) && !(await f.locator('#l2').getAttribute('href')) && await f.locator('form input, iframe, script').count() === 0 && !calls.some((c) => /^FREMD/.test(c)) && !/allow-scripts|allow-forms|allow-top/.test(r1.sand), calls);
  pruef('Werbezeile der Mail-App ausgeblendet', !/Outlook für Android/.test(await f.locator('body').innerText()));
  await p.click('#p-zu-anh'); await p.waitForTimeout(700);
  pruef('Sprung zu den Anhängen, nur echter Anhang', await p.locator('#p-anh .anh-kachel').count() === 1 && await p.evaluate(() => { const a = document.querySelector('#p-anh').getBoundingClientRect(); return a.top > 0 && a.bottom < innerHeight; }));

  // 2. Tasten
  pruef('Unten nur roter Papierkorb und Aktion', (await p.$$eval('#dlg .blatt-leiste button', (l) => l.filter((x) => x.offsetParent).map((x) => x.id))).join() === 'p-loeschen,p-aktion' && await p.$eval('#p-loeschen', (x) => getComputedStyle(x).backgroundColor) === 'rgb(198, 47, 42)');
  await p.click('#p-aktion'); await p.waitForSelector('#p-ablage'); await p.screenshot({ path: bild('c163-aktion') });
  pruef('Auswahl mit gelerntem Vorschlag oben', (await p.$$eval('.akt', (l) => l.map((x) => x.id))).join() === 'p-vorschlag,p-antworten,p-antworten-alle,p-weiter,p-ablage,p-aufgabe' && /Ablegen in „.*Belege/.test(await p.innerText('#p-vorschlag')), await p.innerText('.akt-liste'));
  await p.goBack(); await p.waitForTimeout(400);
  pruef('Zurück-Geste schließt nur die Auswahl', !(await p.isVisible('#p-ablage')) && await p.isVisible('#p-aktion'));
  await p.click('#p-aktion'); await p.click('#p-antworten-alle'); await p.waitForTimeout(500); await p.screenshot({ path: bild('c163-antwort') });
  pruef('Allen antworten: Feld offen, Haken gesetzt, Senden unten', await p.isVisible('#p-text') && await p.isChecked('#p-alle') && await p.isVisible('#pform button[type=submit]') && !(await p.isVisible('#p-aktion')));
  await p.fill('#p-text', 'Angefangen'); await p.goBack(); await p.waitForTimeout(400); await p.click('[data-mail="M1"]'); await p.waitForTimeout(700); await p.click('#p-aktion'); await p.click('#p-antworten');
  pruef('Angefangene Antwort bleibt erhalten', await p.inputValue('#p-text') === 'Angefangen' && !(await p.isChecked('#p-alle')));
  await p.click('#p-lesen'); await p.click('#p-aktion'); await p.click('#p-vorschlag'); await p.waitForSelector('#a-ok'); await p.check('[data-teil="0"]'); await p.waitForTimeout(900);
  pruef('Vorschlag öffnet das Ablagefenster mit Ordner', /Belege/.test(await p.inputValue('[data-tf="0"]')), await p.inputValue('[data-tf="0"]'));
  await p.goBack(); await p.waitForTimeout(400); pruef('Zurück führt zur Mail', await p.isVisible('#p-aktion'));
  await p.click('#p-aktion'); await p.click('#p-weiter'); await p.waitForSelector('#e-an'); await p.waitForTimeout(500);
  pruef('Weiterleiten öffnet den Entwurf und bleibt offen', await p.isVisible('#e-an'));

  // 3. Nur Text, HTML-Abruf gestört
  await auf('[data-mail="M2"]');
  const tl = await p.$$eval('#p-nachricht a', (l) => l.map((x) => x.href + '|' + x.target));
  pruef('Textmail: Adressen klickbar, Rest maskiert, kein kleines Textfenster', tl.join() === 'https://seite.test/a?b=1&c=2|_blank,mailto:info@seite.test|_blank' && await p.locator('#p-nachricht b').count() === 0 && await p.$eval('.post-text', (x) => x.scrollHeight <= x.clientHeight + 1), tl);
  await p.screenshot({ path: bild('c163-text') });
  htmlKaputt = true; await auf('[data-mail="M1"]'); pruef('HTML nicht ladbar: Text erscheint trotzdem', /Rechnung einsehen/.test(await p.innerText('#p-nachricht'))); htmlKaputt = false;

  // 4. Scan
  await auf('[data-wartet="C1"]'); await p.screenshot({ path: bild('c163-scan') });
  pruef('Scan im Vollbild mit denselben Tasten', await p.isVisible('.anzeige #az-aktion') && await p.isVisible('#az-loeschen') && /Inhalt des Scans/.test(await p.innerText('.az-flaeche')) && /Kamera-Scan 1015/.test(await p.innerText('.az-kopf')));
  await p.click('#az-aktion'); await p.waitForSelector('#sa-ablegen'); await p.click('#sa-ablegen'); await p.waitForSelector('#p-ordner'); await p.waitForTimeout(500);
  pruef('Ablegen öffnet das bekannte Fenster', await p.isVisible('#p-name'));
  await p.goBack(); await p.waitForTimeout(400); pruef('Zurück führt zum Dokument', !(await p.isVisible('#p-name')) && await p.isVisible('#az-aktion'));
  await p.click('#az-aktion'); await p.click('#sa-aufgabe'); await p.waitForTimeout(600); pruef('Als Aufgabe: Haken gesetzt', await p.isChecked('#p-hat')); await p.goBack(); await p.waitForTimeout(400);
  await p.click('#az-aktion'); await p.click('#sa-antworten'); await p.waitForSelector('#s-an'); await p.waitForTimeout(400); await p.click('#s-zurueck'); await p.waitForTimeout(400);
  pruef('Antworten und zurück zum Dokument', await p.isVisible('#az-aktion') && !(await p.isVisible('#s-an')));
  await p.click('#az-loeschen'); await p.waitForTimeout(300); await p.locator('#dlg2 button', { hasText: 'Abbrechen' }).click(); await p.waitForTimeout(400);
  pruef('Löschen fragt nach, Abbrechen löscht nichts', !calls.some((c) => /^OD-DELETE/.test(c)));
  await p.click('#az-loeschen'); await p.waitForTimeout(300); await p.locator('#dlg2 button[type=submit]').click(); await p.waitForTimeout(1200);
  pruef('Gelöscht: Scan samt eigenem Originalfoto, sonst nichts', calls.filter((c) => /^OD-DELETE/.test(c)).join() === 'OD-DELETE C1,OD-DELETE F1' && await p.locator('[data-wartet="C1"]').count() === 0 && await p.locator('dialog[open]').count() === 0, calls);
  status.testmodus = true; calls.length = 0; await auf('[data-wartet="C2"]'); await p.click('#az-loeschen'); await p.waitForTimeout(500);
  pruef('Testmodus: nichts gelöscht', !calls.some((c) => /DELETE/.test(c))); status.testmodus = false;

  // Dunkles Design wie Outlook
  await p.evaluate(() => localStorage.setItem('rb.design', '"dunkel"')); await auf('[data-mail="M1"]'); await p.screenshot({ path: bild('c163-mail-dunkel') });
  const du = await p.evaluate(() => { const d = document.querySelector('iframe.nachricht').contentDocument, g = (s, k) => d.defaultView.getComputedStyle(d.querySelector(s))[k]; return [g('html', 'backgroundColor'), g('h1', 'color'), g('#l1', 'color'), g('#l3', 'backgroundColor'), g('#l3', 'color'), g('.hinw', 'backgroundColor'), g('.hinw', 'color')]; });
  const L = (c) => c.match(/\d+/g).slice(0, 3).reduce((x, y) => x + +y, 0) / 3, bl = du[2].match(/\d+/g).map(Number);
  pruef('Dunkel: Fläche dunkel, Schrift hell, Link blau, Knopf unverändert', L(du[0]) < 30 && L(du[1]) > 200 && bl[2] > bl[0] + 60 && du[3] === 'rgb(0, 103, 184)' && L(du[4]) > 200 && L(du[5]) < 80 && L(du[6]) > 150, du);

  // 5. Mail löschen, Gesendet, Hell
  await p.evaluate(() => localStorage.setItem('rb.design', '"hell"'));
  await auf('[data-mail="M1"]'); await p.screenshot({ path: bild('c163-mail-hell') });

  await p.click('#p-loeschen'); await p.waitForTimeout(300); await p.locator('#dlg2 button[type=submit]').click(); await p.waitForTimeout(900);
  pruef('Mail löschen verschiebt nach Gelöschte Elemente', calls.some((c) => /M1\/move.*deleteditems/.test(c)) && await p.locator('dialog[open]').count() === 0, calls);
  pruef('Keine Skriptfehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? '\nALLE TESTS BESTANDEN' : '\nFEHLER'); process.exit(ok ? 0 : 1);
})();
