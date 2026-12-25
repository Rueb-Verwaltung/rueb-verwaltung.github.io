// C207: Unterlagen einer Aufgabe im Vollbild in der App – E-Mail mit Anlagen, PDF, Text, Office, Fehlerfall. Kein Download, kein neues Fenster.
// Start: Testserver auf 8780 (siehe datenerhalt-test.js), dann: node tests/unterlagen-c207-test.js
// Bilder: SHOT=/pfad/bild.png. Graph nachgestellt, alle Namen, Mails und Adressen erfunden.
const { chromium } = require('playwright');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const zlib = require('zlib');
const b64 = (b) => Buffer.from(b).toString('base64').replace(/.{76}/g, '$&\r\n');
const q = (s, z = 'utf8') => [...Buffer.from(s, z)].map((c) => (c > 126 || c === 61 ? '=' + c.toString(16).toUpperCase().padStart(2, '0') : String.fromCharCode(c))).join('');
// Kleines PDF mit mehreren Seiten, Schrift nicht eingebettet
const pdf = (seiten, wort) => { const o = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${seiten}/Kids[${Array.from({ length: seiten }, (_, i) => `${4 + 2 * i} 0 R`).join(' ')}]>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  for (let i = 0; i < seiten; i++) { const s = `BT /F1 40 Tf 60 700 Td (${wort} Seite ${i + 1}) Tj ET`; o.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + 2 * i} 0 R>>`, `<</Length ${s.length}>>stream\n${s}\nendstream`); }
  let t = '%PDF-1.4\n'; const p = o.map((x, i) => { const a = t.length; t += `${i + 1} 0 obj${x}endobj\n`; return a; }); const x = t.length;
  t += `xref\n0 ${o.length + 1}\n0000000000 65535 f \n${p.map((a) => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${o.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`; return Buffer.from(t, 'latin1'); };
// PNG 40×30 einfarbig
const png = (() => { const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; }, st = (n, d) => { const a = Buffer.alloc(4), z = Buffer.alloc(4), k = Buffer.concat([Buffer.from(n), d]); a.writeUInt32BE(d.length); z.writeUInt32BE(crc(k)); return Buffer.concat([a, k, z]); };
  const h = Buffer.alloc(13); h.writeUInt32BE(40, 0); h.writeUInt32BE(30, 4); h[8] = 8; h[9] = 2; const zeile = Buffer.concat([Buffer.from([0]), Buffer.alloc(120, 90)]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), st('IHDR', h), st('IDAT', zlib.deflateSync(Buffer.concat(Array(30).fill(zeile)))), st('IEND', Buffer.alloc(0))]); })();
const html = `<html><head><style>p{color:#234}</style><script>parent.__boese=1;document.title="boese"</script><link rel="stylesheet" href="https://netz.test/a.css"><meta http-equiv="refresh" content="0;url=https://netz.test/weg"></head>
<body onload="parent.__boese=2" style="margin:9px"><p id="t">Grüße aus Köln, Maße 3,5 × 2 m für 100 €.</p><img id="cid" src="cid:logo%40muster.test" onerror="parent.__boese=3"><img id="netz" src="https://netz.test/zaehler.gif"><div style="background:url(https://netz.test/bg.png)">x</div>
<a id="gut" href="https://beispiel.test/plan" target="_self">Plan</a> <a id="boese" href="javascript:parent.__boese=4">Klick</a> <a id="mail" href="mailto:a@muster.test">Mail</a><iframe src="https://netz.test/f"></iframe><form action="https://netz.test/s"><input name="a"></form><svg><script>parent.__boese=5</script></svg>
<table width="1400"><tr><td width="900" nowrap>${'Breite Tabelle mit viel Text '.repeat(8)}</td><td>zwei</td></tr></table><p>${'W'.repeat(300)}</p></body></html>`;
const innen = `From: Innen <innen@muster.test>\r\nSubject: Weitergeleitet\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nText der inneren Mail`;
const eml = Buffer.from([
  'From: =?utf-8?B?' + Buffer.from('Jürgen Müßtermann').toString('base64') + '?= <info@muster.test>', 'To: "Empfang" <post@muster.test>', 'Cc: zwei@muster.test',
  // Umlaut über zwei Wörter getrennt (ü = C3 BC)
  'Subject: =?utf-8?Q?Angebot_f=C3?=', ' =?utf-8?Q?=BCr_die_T=C3=BCren?=', 'Date: Tue, 01 Dec 2026 09:30:00 +0100', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="aussen"', '', 'Vorspann',
  '--aussen', 'Content-Type: multipart/related; boundary=mitte', '', '--mitte', 'Content-Type: multipart/alternative; boundary="innen+1"', '',
  '--innen+1', 'Content-Type: text/plain; charset=iso-8859-1', 'Content-Transfer-Encoding: quoted-printable', '', q('Nur Text für Köln', 'latin1'), '--innen+1', 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64(html), '--innen+1--',
  '--mitte', 'Content-Type: image/png; name="logo.png"', 'Content-ID: <logo@muster.test>', 'Content-Disposition: inline; filename="logo.png"', 'Content-Transfer-Encoding: base64', '', b64(png), '--mitte--',
  '--aussen', 'Content-Type: application/pdf', 'Content-Transfer-Encoding: base64', "Content-Disposition: attachment; filename*0*=utf-8''Lageplan%20S%C3%BC; filename*1*=dseite.pdf", '', b64(pdf(2, 'Lageplan')),
  '--aussen', 'Content-Type: image/png; name="=?iso-8859-1?Q?T=FCr.png?="', 'Content-Transfer-Encoding: base64', 'Content-Disposition: attachment', '', b64(png),
  '--aussen', 'Content-Type: text/plain; charset=windows-1252; name=notiz.txt', 'Content-Disposition: attachment; filename=notiz.txt', 'Content-Transfer-Encoding: 8bit', '', 'Preis 5 \x80 \x96 g\xfcnstig',
  '--aussen', 'Content-Type: message/rfc822', '', innen,
  '--aussen', 'Content-Type: application/octet-stream; name=plan.dwg', 'Content-Disposition: attachment; filename=plan.dwg', '', 'AC10',
  '--aussen', 'Content-Type: application/octet-stream; name=liste.docx', 'Content-Disposition: attachment; filename=liste.docx', '', 'PK', '--aussen--', ''].join('\r\n'), 'latin1');
const nurText = Buffer.from('From: a@muster.test\nSubject: Einfach\nContent-Type: text/plain; charset=windows-1252\nContent-Transfer-Encoding: quoted-printable\n\nZeile 1 =80\n<b>kein HTML</b>\nlange Zeile =\nweiter', 'latin1');
const DATEIEN = { E1: ['Anfrage.eml', eml], E2: ['Einfach.eml', nurText], P1: ['Angebot.pdf', pdf(12, 'Angebot')], T1: ['Liste.csv', Buffer.from('Name;Preis\nTür;5 €')], O1: ['Kalkulation.xlsx', Buffer.from('PK')], X1: ['Plan.dwg', Buffer.from('AC')], K1: ['Kaputt.pdf', Buffer.from('kein pdf')], O2: ['Defekt.docx', Buffer.from('PK')], G1: ['Riesig.pdf', Buffer.from(''), 90e6], B1: ['Foto.png', png] };
const bezuege = [...Object.entries(DATEIEN).map(([id, [name]]) => ({ art: /eml$/.test(name) ? 'mail' : 'datei', id, name })), { art: 'datei', id: 'W1', name: 'Verschwunden.pdf' }, { art: 'mail', url: 'https://outlook.test/m/1', titel: 'Alte Mail' }];
const nr = (id) => bezuege.findIndex((x) => x.id === id);

(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  const errs = [], netz = [], schreib = [], umgewandelt = [];
  const kal = { version: 1, termine: [], verlauf: [], export: null, bereiche: [], archiv: [{ id: 'R1', ref: 'alt', art: 'aufgabe', grund: 'erledigt', am: '2026-12-01T10:00:00Z', wer: 'Peter', eintrag: { id: 'alt', titel: 'Altes', bezug: { art: 'datei', id: 'P1', name: 'Angebot.pdf' } } }],
    aufgaben: [{ id: 'A1', titel: 'Unterlagen prüfen', faellig: '', person: 'Peter', bereich: '', notiz: '', rhythmus: null, erledigt: null, bezug: bezuege[0], anlagen: bezuege.slice(1) }] };
  const seite = async (hell) => {
    const ctx = await b.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    ctx.on('request', (r) => { if (/netz\.test|beispiel\.test/.test(r.url())) netz.push(r.url()); });
    await ctx.route(/netz\.test|outlook\.test|od\.test|beispiel\.test/, (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((x) => ({ id: x.id, status: 404, body: {} })) });
      if (m !== 'GET') { if (!/\/Export\/|Cockpit/.test(u)) schreib.push(m + ' ' + u); return json({ id: 'f', eTag: 'e2' }); }
      if (u.includes('kalender-daten.json')) return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
      const f = /\/items\/(\w+)\/content\?format=pdf$/.exec(u); if (f) { umgewandelt.push(f[1]); return f[1] === 'O1' ? r.fulfill({ contentType: 'application/pdf', body: pdf(1, 'Kalkulation') }) : json({ error: { message: 'x' } }, 406); }
      if (u.includes('/thumbnails/')) return json({ url: 'https://dl.test/B1' });
      const i = /\/items\/(\w+)(\?|$)/.exec(u); if (i) { const d = DATEIEN[i[1]]; return d ? json({ id: i[1], name: d[0], size: d[2] || d[1].length, webUrl: 'https://od.test/' + i[1], '@microsoft.graph.downloadUrl': 'https://dl.test/' + i[1] }) : json({}, 404); }
      if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
      return json({ id: 'x', folder: {} });
    });
    await ctx.route('https://dl.test/**', (r) => { const n = r.request().url().split('/').pop(); if (n === 'k') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }); r.fulfill({ contentType: n === 'B1' ? 'image/png' : 'application/octet-stream', headers: { 'content-disposition': 'attachment', 'access-control-allow-origin': '*' }, body: DATEIEN[n][1] }); });
    await ctx.addInitScript((hell) => { if (!location.origin.includes('localhost')) return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('ka.export', '"0"'); localStorage.setItem('rb.design', hell ? '"hell"' : '"dunkel"');
      const o = window.open; window.__open = 0; window.open = function () { window.__open++; return o.apply(this, arguments); }; }, hell);
    const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', (e) => errs.push(e.message)); p.__down = 0; p.on('download', () => p.__down++);
    await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.click('[data-aufgabe="A1"]'); await p.waitForSelector('#laform'); await p.waitForTimeout(1200); return p;
  };
  const auf = async (p, id) => { await p.click(`#laform [data-bezug="${nr(id)}"]`); await p.waitForSelector('dialog.anz'); };
  const bild = async (p, n) => { if (process.env.SHOT) { await p.waitForTimeout(300); await p.screenshot({ path: process.env.SHOT.replace('.png', `-${n}.png`) }); } };
  const zurueck = async (p) => { const n = await p.locator('dialog.anz').count(); await p.goBack(); await p.waitForFunction((n) => document.querySelectorAll('dialog.anz').length === n - 1, n); await p.waitForTimeout(250); };
  const breit = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('dialog.anz *')].every((e) => e.closest('.anz-pdf') || e.getBoundingClientRect().right <= innerWidth + 1));
  const gemalt = (p, n) => p.waitForFunction((n) => { const c = document.querySelectorAll('dialog.anz:last-of-type .anz-seite')[n]?.querySelector('canvas'); if (!c || !c.width) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, Math.floor(c.height / 4)).data; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) return true; return false; }, n).then(() => true, () => false);

  let p = await seite(false); const vorher = schreib.length;
  // 1. E-Mail
  await auf(p, 'E1'); await p.waitForSelector('.anz-rahmen'); await p.waitForTimeout(700); await bild(p, 'mail-dunkel');
  const kopf = await p.innerText('.anz-kopf');
  pruef('Mail: Betreff, Von, An, Cc, Datum mit Umlauten', /Angebot für die Türen/.test(kopf) && /Jürgen Müßtermann <info@muster\.test>/.test(kopf) && /post@muster/.test(kopf) && /zwei@muster/.test(kopf) && /01\.12\.2026/.test(kopf), kopf);
  const sb = await p.getAttribute('.anz-rahmen', 'sandbox');
  pruef('Rahmen abgeschottet: ohne Skripte, ohne eigene Herkunft', !/allow-scripts|allow-same-origin|allow-forms|allow-top/.test(sb) && /default-src 'none'/.test(await p.getAttribute('.anz-rahmen', 'srcdoc')), sb);
  const fr = p.frames().find((f) => f.parentFrame());
  const m = await fr.evaluate(() => ({ t: document.querySelector('#t').textContent, w: document.querySelector('#cid').naturalWidth, netz: document.querySelector('#netz').getAttribute('src'), gut: [document.querySelector('#gut').href, document.querySelector('#gut').target, document.querySelector('#gut').rel], boese: document.querySelector('#boese').getAttribute('href'), mail: document.querySelector('#mail').getAttribute('href'), tab: document.querySelectorAll('script,iframe,svg,input,link').length, on: !!document.querySelector('[onerror],[onload]'), quer: document.documentElement.scrollWidth - innerWidth }));
  pruef('HTML-Text mit Umlauten statt Nur-Text', m.t === 'Grüße aus Köln, Maße 3,5 × 2 m für 100 €.', m.t);
  pruef('Eingebettetes Bild wird gezeigt', m.w === 40, m.w);
  pruef('Links: https/mailto in neuem Fenster mit noopener, javascript entfernt', m.gut[0] === 'https://beispiel.test/plan' && m.gut[1] === '_blank' && /noopener/.test(m.gut[2]) && m.boese === null && m.mail === 'mailto:a@muster.test', m);
  pruef('Skripte, Rahmen, Formulare entfernt, nichts ausgeführt', !m.tab && !m.on && !(await p.evaluate(() => window.__boese)), m);
  pruef('Nichts aus dem Netz geladen, Hinweis dazu', !netz.length && !m.netz && /1 Bild aus dem Internet nicht geladen/.test(await p.innerText('.anz-netz')), netz);
  pruef('Handybreite 375: kein Querscrollen (App und Mail)', await breit(p) && m.quer <= 0, m.quer);
  const namen = await p.locator('.anz-anlagen button span').allInnerTexts();
  pruef('Anlagen mit richtigen Namen, eingebettetes Bild nicht doppelt', namen.join('|') === 'Lageplan Südseite.pdf|Tür.png|notiz.txt|Weitergeleitet.eml|plan.dwg|liste.docx', namen);
  // 2. Anlagen in der Mail, Zurück führt zur Mail
  await p.click('[data-anlage="0"]'); pruef('PDF-Anlage: in der App gezeichnet, 2 Seiten', await gemalt(p, 0) && await p.locator('.anz-seite').count() === 2); await zurueck(p);
  pruef('Zurück-Geste führt zur Mail', await p.isVisible('.anz-kopf'));
  await p.click('[data-anlage="1"]'); pruef('Bild-Anlage in der App', await p.waitForSelector('.med-gross img').then(() => true, () => false)); await p.click('.med-gross [data-zu]'); await p.waitForTimeout(500);
  await p.click('[data-anlage="2"]'); await p.waitForSelector('.anz-text'); pruef('Text-Anlage mit windows-1252', (await p.innerText('.anz-text')) === 'Preis 5 € – günstig', await p.innerText('.anz-text')); await zurueck(p);
  await p.click('[data-anlage="3"]'); await p.waitForFunction(() => document.querySelectorAll('.anz-kopf').length === 2); pruef('Mail in der Mail', /Weitergeleitet/.test(await p.locator('.anz-kopf').last().innerText())); await zurueck(p);
  for (const [i, n] of [[4, 'Unbekannte Anlage'], [5, 'Office-Anlage']]) { await p.click(`[data-anlage="${i}"]`); await p.waitForSelector('[data-ausweg]'); pruef(`${n}: Hinweis mit Ausweg`, /nicht (anzeigen|umwandeln)/.test(await p.innerText('.anz-info'))); await zurueck(p); }
  await p.click('.anz-zu'); await p.waitForTimeout(400); pruef('Knopf „Zurück“ führt zur Aufgabe', await p.locator('dialog.anz').count() === 0 && await p.isVisible('#laform'));
  // 3. Nur-Text-Mail
  await auf(p, 'E2'); await p.waitForSelector('.anz-rahmen'); await p.waitForTimeout(400);
  const nt = await p.frames().find((f) => f.parentFrame()).evaluate(() => document.querySelector('.nur-text').textContent);
  pruef('Nur-Text-Mail: Umbrüche, Zeichen, kein HTML', nt === 'Zeile 1 €\n<b>kein HTML</b>\nlange Zeile weiter', nt); await zurueck(p);
  // 4. PDF
  await auf(p, 'P1'); pruef('PDF: erste Seite gezeichnet, alle 12 Seiten da', await gemalt(p, 0) && await p.locator('.anz-seite').count() === 12); await bild(p, 'pdf-dunkel');
  pruef('PDF passt in die Breite', await p.$eval('.anz-pdf', (e) => e.scrollWidth <= e.clientWidth));
  const w0 = await p.$eval('.anz-seite', (e) => e.offsetWidth); await p.click('[data-z="1"]'); await p.click('[data-z="1"]'); await p.waitForTimeout(500);
  const w1 = await p.$eval('.anz-seite', (e) => e.offsetWidth); pruef('Zoom vergrößert und zeichnet scharf nach', w1 > w0 * 2 && await gemalt(p, 0) && await p.$eval('.anz-seite canvas', (c) => c.width) > w0 * 3, [w0, w1]); await bild(p, 'pdf-zoom');
  await p.click('[data-z="-1"]'); await p.click('[data-z="-1"]'); await p.$eval('.anz-pdf', (e) => { e.scrollTop = e.scrollHeight; });
  pruef('Letzte Seite wird beim Scrollen gezeichnet, ferne Seiten geben Speicher frei', await gemalt(p, 11) && await p.locator('.anz-seite canvas').count() < 8, await p.locator('.anz-seite canvas').count()); await zurueck(p);
  // 5. Text, Office, Foto
  await auf(p, 'T1'); await p.waitForSelector('.anz-text'); pruef('CSV als Text', (await p.innerText('.anz-text')) === 'Name;Preis\nTür;5 €'); await zurueck(p);
  await auf(p, 'O1'); pruef('Excel über die Umwandlung von OneDrive', await gemalt(p, 0) && umgewandelt.join() === 'O1'); await zurueck(p);
  await p.click(`#laform [data-bezug="${nr('B1')}"]`); pruef('Foto weiter im Medien-Betrachter', await p.waitForSelector('.med-gross img').then(() => true, () => false)); await p.click('.med-gross [data-zu]'); await p.waitForTimeout(500);
  // 6. Fehlerfälle
  for (const [id, re] of [['X1', /Dateityp lässt sich in der App nicht anzeigen/], ['K1', /beschädigt oder nicht lesbar/], ['O2', /konnte die Datei nicht umwandeln/], ['G1', /zu groß/], ['W1', /nicht gefunden/]]) {
    await auf(p, id); await p.waitForSelector('[data-ausweg]'); const t = await p.innerText('.anz-info'); pruef(`Hinweis und Ausweg: ${id}`, re.test(t), t); if (id === 'K1') await bild(p, 'fehler'); await zurueck(p);
  }
  pruef('Bis hier kein Download, kein neues Fenster, nichts gespeichert', !p.__down && await p.evaluate(() => window.__open) === 0 && p.context().pages().length === 1 && schreib.length === vorher && !netz.length, schreib.slice(vorher));
  // 7. Ausweg und alter Eintrag
  await auf(p, 'X1'); let [f] = await Promise.all([p.context().waitForEvent('page'), p.click('[data-ausweg]')]); await f.waitForURL('https://od.test/X1').catch(() => {}); pruef('„In OneDrive öffnen“ öffnet OneDrive', f.url() === 'https://od.test/X1', f.url()); await f.close(); await zurueck(p);
  [f] = await Promise.all([p.context().waitForEvent('page'), p.click(`#laform [data-bezug="${bezuege.length - 1}"]`)]); await f.waitForURL('https://outlook.test/**').catch(() => {}); pruef('Alter Eintrag nur mit Link: weiter Outlook', f.url() === 'https://outlook.test/m/1', f.url()); await f.close();
  // 8. Formular und Archiv
  await p.click('#la-bearbeiten'); await p.click(`#e-unterlagen [data-bezug="${nr('P1')}"]`); pruef('Formular: PDF in der App', await gemalt(p, 0)); await zurueck(p); pruef('Formular bleibt offen', await p.isVisible('#eform')); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.click('details.klapp summary'); await p.click('[data-archiv="R1"]'); await p.click('#ardform [data-bezug="0"]'); pruef('Archiv: PDF in der App', await gemalt(p, 0)); await p.context().close();
  // 9. Hell, Tippflächen
  p = await seite(true); await auf(p, 'E1'); await p.waitForSelector('.anz-anlagen'); await p.waitForTimeout(500); await bild(p, 'mail-hell');
  const klein = await p.evaluate(() => [...document.querySelectorAll('dialog.anz button')].filter((e) => e.offsetParent && (e.offsetHeight < 44 || e.offsetWidth < 44)).map((e) => e.textContent)); pruef('Tippflächen ab 44 px', !klein.length, klein); await p.context().close();
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nUNTERLAGEN: BESTANDEN' : '\nUNTERLAGEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch: ' + e.message.split('\n').slice(0, 4).join(' ')); process.exit(1); });
