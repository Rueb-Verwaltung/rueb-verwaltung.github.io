// Büro C241 (ersetzt C161): Im Ablagefenster verlangt jeder Teil (E-Mail, jeder Anhang) „Ablegen“ oder „Nicht ablegen“; bei „Ablegen“ öffnen sich dort Name und Ordnerstruktur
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
      if (mm && u.includes('/attachments?')) return json({ value: [{ '@odata.type': '#microsoft.graph.fileAttachment', id: 'A1', name: 'Rechnung.pdf', contentType: 'application/pdf', isInline: false, size: 2000 }, { '@odata.type': '#microsoft.graph.fileAttachment', id: 'A2', name: 'Lageplan.jpg', contentType: 'image/jpeg', isInline: false, size: 2000 }] });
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
    if (u.includes('/children')) { const k = (/root:\/(.+):\/children/.exec(u) || [])[1] || ''; return json({ value: k === '' ? ['Belege', 'Haus'].map((n) => ({ id: n, name: n, folder: { childCount: 1 } })) : k === 'Haus' ? [{ id: 'S', name: 'Stadtwerke', folder: { childCount: 0 } }] : [] }); }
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
  const eingang = []; ctx.on('request', (r) => { if (r.method() === 'PUT' && /Kalender App\/Eingang\//.test(decodeURIComponent(r.url()))) eingang.push(JSON.parse(r.postData())); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForTimeout(2500);
  const oeffnen = async (id, knopf = '#p-ablage') => { await p.goto('http://localhost:8780/scan-eingang/?' + id + Math.random() + '#post'); await p.waitForSelector(`[data-mail="${id}"]`); await p.click(`[data-mail="${id}"]`); await p.click('#p-aktion'); await p.click(knopf); await p.waitForSelector('#a-ok'); await p.waitForTimeout(900); };
  const karte = (i) => `[data-teil-karte="${i}"]`, ordnerfeld = (i) => p.inputValue(`[data-tf="${i}"]`);
  // 1. Eine E-Mail ohne Anhang: ohne Angabe passiert nichts
  await oeffnen('M3');
  pruef('Gemeinsamer Ordner, „Anderer Ordner“ und untere Leiste sind weg', !(await p.locator('#a-ziel, #a-haupt, #a-ordner, [data-anders]').count()) && !/In welchen Ordner|Anderer Ordner|Wird gespeichert/.test(await p.innerText('#aform')));
  pruef('Nichts vorgewählt, Ordner noch verborgen, Knopf nennt die fehlende Angabe', !(await p.locator('[name^="a-tu-"]:checked').count()) && !(await p.isVisible(karte(0) + ' .teil-ordner')) && /Noch 1 Angabe nötig/i.test(await p.innerText('#a-ok')), await p.innerText('#a-ok'));
  await p.click('#a-ok'); await p.waitForTimeout(500);
  pruef('Ohne Angabe: Hinweis, nichts abgelegt oder archiviert', await p.isVisible('#a-ok') && /Nicht ablegen/.test(await p.innerText('#meldung')) && await p.locator(karte(0) + '.fehlt').count() === 1 && !dateien.length && !mailCalls.some((c) => /move/.test(c)), dateien);
  await p.click(karte(0) + ' .teil-wahl label:first-child'); await p.waitForTimeout(700);
  pruef('„Ablegen“ öffnet Name und Ordnerstruktur beim Teil', await p.isVisible('[data-tn="0"]') && await p.isVisible(karte(0) + ' [data-ob="Belege"]') && !(await p.locator(karte(0) + '.fehlt').count()));
  await p.click('#a-ok'); await p.waitForTimeout(500);
  pruef('Ohne Ordner: Hinweis, nichts abgelegt', /Ordner wählen für/.test(await p.innerText('#meldung')) && !dateien.length, dateien);
  await p.fill('[data-tn="0"]', 'Versicherung 2026-12-11 <b>Vertrag</b>: neu.eml'); await p.click(karte(0) + ' [data-ob="Belege"]'); await p.waitForTimeout(700);
  pruef('Antippen in der Struktur wählt den Ordner', await ordnerfeld(0) === 'Belege' && /Ordner vorhanden/.test(await p.innerText('[data-pruef="0"]')), await ordnerfeld(0));
  await p.click('#a-ok'); await p.waitForTimeout(1500);
  pruef('Gespeichert im gewählten Ordner', dateien.length === 1 && /^Belege\/Versicherung 2026-12-11 .*\.eml$/.test(dateien[0]), dateien);
  // 2. E-Mail mit zwei Anhängen: jeder Teil einzeln
  dateien.length = 0; await oeffnen('M1');
  pruef('Drei Teile, drei Angaben', /Noch 3 Angaben nötig/i.test(await p.innerText('#a-ok')), await p.innerText('#a-ok'));
  if (process.env.BILD) await p.screenshot({ path: process.env.BILD + '/c241-offen.png' });
  await p.check('[data-teil="1"]'); await p.waitForTimeout(600);
  pruef('Vorschlag für den Absender steht im Feld und ist in der Struktur gewählt', await ordnerfeld(1) === 'Haus/Stadtwerke' && /Stadtwerke/.test(await p.innerText(karte(1) + ' .ob-zeile.gewaehlt')), await ordnerfeld(1));
  await p.check('[data-nicht="2"]');
  pruef('„Nicht ablegen“ zeigt keine Ordner', !(await p.isVisible(karte(2) + ' .teil-ordner')) && /Noch 1 Angabe/i.test(await p.innerText('#a-ok')));
  await p.fill('[data-tf="1"]', 'Belege'); await p.waitForTimeout(600);
  await p.check('[data-teil="0"]'); await p.waitForTimeout(600);
  pruef('Nächster Teil übernimmt den zuletzt gewählten Ordner', await ordnerfeld(0) === 'Belege', await ordnerfeld(0));
  await p.fill('[data-tf="0"]', 'Haus/Stadtwerke'); await p.waitForTimeout(700);
  pruef('Danach ändert jeder nur seinen eigenen', await ordnerfeld(1) === 'Belege' && await ordnerfeld(0) === 'Haus/Stadtwerke');
  if (process.env.BILD) { await p.locator(karte(1)).scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.BILD + '/c241-gewaehlt.png' }); await p.setViewportSize({ width: 1000, height: 660 }); await p.screenshot({ path: process.env.BILD + '/c241-laptop.png' }); await p.setViewportSize({ width: 390, height: 664 }); }
  // Unter „Aufgabe daraus machen“ steht, was an der Aufgabe hängen wird, und folgt den Namen sofort
  const haengt = () => p.innerText('#a-haengt');
  await p.uncheck('#a-auf'); const ohneAufgabe = await p.isVisible('#a-haengt'); await p.check('#a-auf');
  pruef('Hängt an: nur mit Aufgabe, E-Mail und abgelegter Anhang', !ohneAufgabe && /^Hängt an: 2026-12-13 Rechnung Strom\.eml, .*\.pdf$/.test(await haengt()), await haengt());
  await p.click('[data-tn="0"]'); await p.keyboard.press('Home'); await p.keyboard.type('Neu ');
  pruef('Hängt an: folgt dem geänderten Namen sofort', /^Hängt an: Neu 2026-12-13 Rechnung Strom\.eml, /.test(await haengt()), await haengt());
  await p.uncheck('#a-auf'); await p.click('#a-ok'); await p.waitForTimeout(1500);
  pruef('Jeder Teil in seinem Ordner, der abgewählte gar nicht', dateien.length === 2 && dateien.some((x) => /^Haus\/Stadtwerke\/Neu .*\.eml$/.test(x)) && dateien.some((x) => /^Belege\/.*\.pdf$/.test(x)), dateien);
  pruef('Gemerkt wird der Ordner des Anhangs', status.mailOrdner['rechnung@stadtwerke.test'] === 'Belege', status.mailOrdner);
  // 3. Als Aufgabe: „Nicht ablegen“ steht schon fest
  await oeffnen('M1', '#p-aufgabe');
  pruef('Als Aufgabe: keine Rückfrage zur Ablage nötig', (await p.locator('[data-nicht]:checked').count()) === 3 && /^Aufgabe \+ archivieren$/i.test(await p.innerText('#a-ok')), await p.innerText('#a-ok'));
  pruef('Hängt an: ohne Ablage die eigene Kopie der E-Mail', (await haengt()) === 'Hängt an: 2026-12-13 Rechnung Strom.eml', await haengt());
  // Aufgabe mit Name und eigener Notiz: eigener Text oben, Herkunft der E-Mail darunter
  await p.check('#a-auf'); await p.fill('#a-titel', 'Strom prüfen'); await p.fill('#a-notiz', 'Zählerstand vergleichen\nZweite Zeile');
  if (process.env.BILD) { await p.locator('#a-notiz').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.BILD + '/c241-notiz.png' }); }
  pruef('Kein seitliches Überlaufen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click('#a-ok'); await p.waitForTimeout(1500);
  const auf = eingang.at(-1)?.eintraege?.[0];
  pruef('Name und Notiz kommen getrennt in der Aufgabe an, die E-Mail hängt an', auf?.titel === 'Strom prüfen' && /^Zählerstand vergleichen\nZweite Zeile\n\nE-Mail von Stadtwerke vom /.test(auf.notiz) && auf.bezug?.art === 'mail', auf);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'C241: BESTANDEN' : 'C241: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
