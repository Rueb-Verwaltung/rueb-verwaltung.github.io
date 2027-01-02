// Büro C263: Anhänge aus dem Posteingang beim Ablegen zusätzlich als Kopie in einen zweiten Ordner; die E-Mail selbst nur einmal. Daten erfunden
// Start: Testserver auf 8780, dann: node tests/zusatzkopie-c263-test.js   (BILD=Ordner speichert Bilder)
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let status = { version: 1, testmodus: false, todos: {}, protokoll: [], mailOrdner: { '@stadtwerke.test': 'Haus/Stadtwerke' } }, sperre = '';
  const ordner = new Set(['Haus', 'Haus/Stadtwerke', 'Belege', 'Steuer', 'Business']), dateien = [], inhalte = {}, verschoben = [], eingang = [];
  const mail = (id, subject) => ({ id, subject, from: { emailAddress: { name: 'Stadtwerke', address: 'rechnung@stadtwerke.test' } }, receivedDateTime: '2026-12-13T08:12:00Z', hasAttachments: true, categories: [], isRead: false, body: { content: 'Anbei' } });
  const mails = [mail('M1', 'Rechnung Strom'), mail('M2', 'Rechnung Gas'), mail('M3', 'Rechnung Wasser')];
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages') || u.includes('/me/mail')) {
      if (u.includes('mailFolders/inbox/messages')) return json({ value: mails });
      const mm = /\/messages\/(M\d)/.exec(u);
      if (mm && u.includes('/attachments?')) return json({ value: ['Rechnung.pdf', 'Lageplan.jpg'].map((name, i) => ({ '@odata.type': '#microsoft.graph.fileAttachment', id: 'A' + (i + 1), name, contentType: i ? 'image/jpeg' : 'application/pdf', isInline: false, size: 2000 })) });
      if (u.endsWith('/$value')) return r.fulfill({ status: 200, contentType: 'application/octet-stream', body: 'DATA-' + u.split('/').slice(-2)[0] });
      if (mm && u.endsWith('/move')) { verschoben.push(mm[1]); return json({ id: 'neu' }); }
      if (mm && m === 'GET') return json(mails.find((x) => x.id === mm[1]));
      return json(m === 'PATCH' ? {} : { value: [] });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'k1', '@microsoft.graph.downloadUrl': 'https://dl.test/kal' });
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u);
    if (put && m === 'PUT' && /Kalender App\/Eingang$/.test(put[1])) { eingang.push(JSON.parse(r.request().postData())); return json({ id: 'e', name: put[2] }); }
    if (put && m === 'PUT' && !/Cockpit|Sicherung/.test(u)) {
      if (sperre && put[1] === sperre) return json({ error: { code: 'accessDenied' } }, 403);
      dateien.push(put[1] + '/' + put[2]); inhalte[put[1] + '/' + put[2]] = r.request().postData(); return json({ id: 'f' + dateien.length, name: put[2] });
    }
    if (m === 'PUT') return json({ id: 'f' });
    const el = /root:\/([^?:]+)\?/.exec(u);
    if (el && m === 'GET') return ordner.has(el[1]) ? json({ id: 'O-' + el[1], name: el[1], folder: {} }) : json({ error: { code: 'itemNotFound' } }, 404);
    if (m === 'POST' && u.includes('/children')) { const k = JSON.parse(r.request().postData()), basis = /root:\/(.+):\/children/.exec(u), pfad = (basis ? basis[1] + '/' : '') + k.name; ordner.add(pfad); return json({ id: 'O-' + pfad, folder: {} }, 201); }
    if (u.includes('/children')) { const k = (/root:\/(.+):\/children/.exec(u) || [])[1] || ''; return json({ value: [...ordner].filter((p) => p.split('/').slice(0, -1).join('/') === k).map((p) => ({ id: p, name: p.split('/').pop(), folder: { childCount: [...ordner].some((x) => x.startsWith(p + '/')) ? 1 : 0 } })) }); }
    return json({}, 404);
  });
  await ctx.route('https://dl.test/kal', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, aufgaben: [], termine: [], bereiche: [{ name: 'Privat', farbe: '#5b9cf5' }] }) }));
  await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const oeffnen = async (id) => { await p.goto('http://localhost:8780/scan-eingang/?' + id + Math.random() + '#post'); await p.waitForSelector(`[data-mail="${id}"]`); await p.click(`[data-mail="${id}"]`); await p.click('#p-aktion'); await p.click('#p-ablage'); await p.waitForSelector('#a-ok'); await p.waitForFunction(() => !/werden gelesen/.test(document.querySelector('#a-empf')?.textContent || '')); };
  const karte = (i) => `[data-teil-karte="${i}"]`, knopf = () => p.innerText('#a-ok'), meldung = (t) => p.waitForFunction((x) => document.querySelector('#meldung').textContent.includes(x), t, { timeout: 8000 }).then(() => true, () => false);
  const hinweis = (t) => p.waitForFunction((x) => document.querySelector('[data-pruef-k="1"]').textContent.includes(x), t, { timeout: 5000 }).then(() => true, () => false);

  // 1. Kopie je Anhang, die E-Mail selbst hat kein Kopiefeld
  await oeffnen('M1');
  pruef('Kopiefeld nur bei den Anhängen, nicht bei der E-Mail', await p.locator('[data-tk]').count() === 2 && !(await p.locator(karte(0) + ' [data-tk]').count()));
  pruef('Vor „Ablegen“ ist das Kopiefeld verborgen', !(await p.isVisible('[data-tk="1"]')));
  await p.check('[data-nicht="0"]'); await p.check('[data-nicht="2"]'); await p.check('[data-teil="1"]');
  pruef('Nach „Ablegen“ sichtbar, leer, ohne Kopie im Knopf', await p.isVisible('[data-tk="1"]') && await p.inputValue('[data-tk="1"]') === '' && !/Kopie/i.test(await knopf()), await knopf());
  await p.fill('[data-tk="1"]', 'haus/stadtwerke/');
  pruef('Derselbe Ordner wird gemeldet', await hinweis('derselbe Ordner'));
  await p.click('#a-ok');
  pruef('Derselbe Ordner: nichts abgelegt', await meldung('ist derselbe wie der erste') && await p.isVisible('#a-ok') && !dateien.length, dateien);
  await p.fill('[data-tk="1"]', '');
  await p.click(karte(1) + ' .ob-auf'); await p.click(karte(1) + ' .ordner-wahl:has(.ob-auf) [data-ob="Steuer"]');
  pruef('Ordner für die Kopie durch Antippen gewählt, erster Ordner bleibt', await p.inputValue('[data-tk="1"]') === 'Steuer' && await p.inputValue('[data-tf="1"]') === 'Haus/Stadtwerke' && await hinweis('Ordner vorhanden'), await p.inputValue('[data-tk="1"]'));
  pruef('Knopf nennt die Kopie', /1 Teil ablegen \+ 1 Kopie/i.test(await knopf()), await knopf());
  pruef('Kein seitliches Überlaufen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.BILD) { await p.locator('[data-tk="1"]').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.BILD + '/c263.png' }); }
  await p.check('#a-auf'); await p.fill('#a-titel', 'Strom prüfen'); await p.click('#a-ok');
  pruef('Meldung nennt die Kopie', await meldung('1 Teil abgelegt, 1 Kopie'), await p.innerText('#meldung'));
  const echte = dateien.filter((x) => !/Kalender/.test(x));
  pruef('Anhang liegt in beiden Ordnern, gleicher Name und Inhalt', echte.length === 2 && /^Haus\/Stadtwerke\/.*\.pdf$/.test(echte[0]) && echte[1] === echte[0].replace('Haus/Stadtwerke', 'Steuer') && inhalte[echte[0]] === inhalte[echte[1]] && !!inhalte[echte[0]], dateien);
  const e1 = status.protokoll.at(-1);
  pruef('Protokoll kennt die Kopie, gemerkt wird der erste Ordner', e1?.teile?.[0]?.zweitordner === 'Steuer' && e1.ordner === 'Haus/Stadtwerke' && status.mailOrdner['rechnung@stadtwerke.test'] === 'Haus/Stadtwerke', e1);
  const auf = eingang.at(-1)?.eintraege?.[0];
  pruef('Aufgabe: Verweis auf die erste Ablage, Kopie in der Notiz', /\(Kopie: Steuer\)/.test(auf?.notiz || '') && auf?.anlagen?.[0]?.ordner === 'Haus/Stadtwerke', auf);

  // 2. Kopie scheitert: Ablage und Archivieren laufen weiter, der Fehler wird genannt
  dateien.length = 0; verschoben.length = 0; sperre = 'Belege'; await oeffnen('M2');
  await p.check('[data-nicht="0"]'); await p.check('[data-nicht="2"]'); await p.check('[data-teil="1"]'); await p.fill('[data-tk="1"]', 'Belege');
  await p.uncheck('#a-auf'); await p.click('#a-ok');
  pruef('Kopie gescheitert: wird mit Datei und Ordner gemeldet', await meldung('die Kopie fehlt') && /in „Belege“/.test(await p.innerText('#meldung')), await p.innerText('#meldung'));
  pruef('Erste Ablage und Archivieren trotzdem erledigt', dateien.length === 1 && /^Haus\/Stadtwerke\//.test(dateien[0]) && verschoben.includes('M2'), { dateien, verschoben });
  pruef('Protokoll behauptet keine Kopie', status.protokoll.at(-1)?.teile?.length === 1 && !status.protokoll.at(-1).teile[0].zweitordner, status.protokoll.at(-1));

  // 3. Fehlender Ordner wird nach Rückfrage angelegt; Kopie im Business-Ordner öffnet die EÜR; „Nicht ablegen“ verwirft die Kopie
  dateien.length = 0; sperre = ''; await oeffnen('M3');
  await p.check('[data-nicht="0"]'); await p.check('[data-teil="1"]'); await p.check('[data-teil="2"]');
  pruef('EÜR erst verborgen', !(await p.isVisible('[data-eu-block]')));
  await p.fill('[data-tk="2"]', 'Business');
  pruef('Kopie im Business-Ordner zeigt die EÜR', await p.waitForSelector('[data-eu-block]:not([hidden])', { timeout: 4000 }).then(() => true, () => false));
  await p.check('[data-nicht="2"]');
  pruef('„Nicht ablegen“: Kopie zählt nicht mehr', !/Kopie/i.test(await knopf()) && !(await p.isVisible('[data-eu-block]')), await knopf());
  await p.fill('[data-tk="1"]', 'Steuer/2026'); await p.uncheck('#a-auf');
  pruef('Fehlender Ordner wird angekündigt', await hinweis('Ordner fehlt'));
  await p.click('#a-ok'); await p.click('dialog[open] button:has-text("Anlegen")');
  pruef('Ordner angelegt und Kopie abgelegt', await meldung('1 Kopie') && ordner.has('Steuer/2026') && dateien.length === 2 && dateien[1].startsWith('Steuer/2026/'), dateien);
  // 4. Beleg der EÜR ist die Kopie im Business-Ordner; kam sie nicht an, die erste Ablage. Excel nachgestellt
  const buchen = async (gesperrt) => {
    dateien.length = 0; sperre = gesperrt ? 'Business' : ''; await oeffnen('M3');
    await p.evaluate(() => { const t = (...z) => ({ zeilen: z.map((werte) => ({ werte })) }); window.__buchung = null;
      Object.assign(EUER, { jahre: async () => [2026], laden: async () => ({ ein: t(), aus: t(), kst: t({ Kostenstelle: 'Test' }), art: t({ Kostenart: 'Büro' }) }), belegt: (x) => x.zeilen, buchen: async (x) => { window.__buchung = x; return { jahr: 2026 }; } }); });
    await p.check('[data-nicht="0"]'); await p.check('[data-nicht="2"]'); await p.check('[data-teil="1"]'); await p.fill('[data-tf="1"]', 'Haus/Stadtwerke'); await p.fill('[data-tk="1"]', 'Business'); await p.uncheck('#a-auf');
    await p.check('[data-eu-an]'); await p.waitForSelector('#ae-kst option:has-text("Test")', { state: 'attached' });
    await p.fill('#ae-betrag', '12,50'); await p.fill('#ae-datum', '2026-12-13'); await p.fill('#ae-name', 'Stadtwerke'); await p.fill('#ae-text', 'Wasser'); await p.selectOption('#ae-kst', 'Test'); await p.selectOption('#ae-art', 'Büro');
    await p.click('#a-ok'); await p.waitForFunction(() => window.__buchung, null, { timeout: 8000 }).catch(() => {});
    return p.evaluate(() => window.__buchung?.beleg || '');
  };
  let beleg = await buchen(false);
  pruef('EÜR: Beleg ist die Kopie im Business-Ordner', /^Business\/.*\.pdf$/.test(beleg) && dateien.includes(beleg), beleg);
  beleg = await buchen(true);
  pruef('EÜR: ohne Kopie wird trotzdem gebucht, Beleg ist die erste Ablage, Fehler wird genannt', /^Haus\/Stadtwerke\/.*\.pdf$/.test(beleg) && dateien.includes(beleg) && await meldung('die Kopie fehlt'), beleg);
  await p.goto('http://localhost:8780/scan-eingang/?' + Math.random() + '#mehr');
  pruef('Protokoll unter „Mehr“ nennt die Kopien', await p.waitForFunction(() => /Kopie in .*Steuer/.test(document.body.innerText), null, { timeout: 6000 }).then(() => true, () => false));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'C263: BESTANDEN' : 'C263: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
