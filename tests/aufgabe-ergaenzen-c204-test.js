// C204: Bestehende Aufgabe ergänzen statt neu anlegen – aus Mail, Scan, Nachhaken, Antworten, Entwurf, Scan-Antwort und im Kalender selbst.
// Büro und Kalender laufen gegen dasselbe nachgestellte OneDrive (mit ETag-Prüfung). Daten erfunden.
// Start: Testserver auf 8780, dann: node tests/aufgabe-ergaenzen-c204-test.js   (BILD=Ordner speichert Bilder, hell und dunkel)
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const KAL = path.join(__dirname, '../../kalender'), BUERO = path.join(__dirname, '../../scan-eingang'), ALT = '174fc48';   // ALT: letzter Kalender ohne C204
let ok = true;
const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
const kopie = (x) => JSON.parse(JSON.stringify(x)), warte = (ms) => new Promise((f) => setTimeout(f, ms));
const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); }, de = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

const aufgabe = (id, titel, extra = {}) => ({ id, angelegt: '2026-12-01T08:00:00Z', von: 'Jana', titel, faellig: tag(10), zeit: '', zeitEnde: '', ort: '', person: 'Jana', bereich: 'Haus Muster', notiz: '', rhythmus: null, erinnern: null, erledigt: null, ...extra });
const grundstand = () => ({ version: 1, verlauf: [], archiv: [], export: null, zusatzfeld: { bleibt: true }, bereiche: [{ name: 'Haus Muster', farbe: '#4cc38a' }, { name: 'Steuer', farbe: '#a78bfa' }],
  aufgaben: [
    aufgabe('A1', 'Stromvertrag Stadtwerke klären', { notiz: 'Zähler im Keller', zeit: '10:00', erinnern: 30, kommentare: [{ von: 'Jana', am: '2026-12-02T08:00:00Z', text: 'Bitte bald' }], bezug: { art: 'datei', id: 'ALT1', name: 'Vertrag.pdf', ordner: 'Haus' }, eigenes: 'x' }),
    aufgabe('A2', 'Steuerbescheid prüfen', { bereich: 'Steuer', person: 'Peter', faellig: '' }),
    aufgabe('A3', 'Heizung warten lassen', { rhythmus: { einheit: 'jahr', intervall: 1 }, faellig: tag(5) }),
    aufgabe('A4', 'Garage streichen', { faellig: tag(-3) }),
    ...Array.from({ length: 34 }, (_, i) => aufgabe('V' + i, `Vorgang Nummer ${i + 1}`, { faellig: tag(40 + i), notiz: i === 33 ? 'Sonderwort Zitrone' : '' }))],
  termine: [{ id: 'T1', titel: 'Ablesung Stadtwerke', datum: tag(0), zeit: '09:00', zeitEnde: '10:00', ende: '', ort: 'Keller', person: 'Peter', bereich: '', notiz: '', rhythmus: null, erinnern: null, bezug: { art: 'datei', id: 'TD1', name: 'Ankuendigung.pdf', ordner: 'Haus' }, anlagen: [{ art: 'datei', id: 'ALT1', name: 'Vertrag.pdf', ordner: 'Haus' }] }] });

// Nachgestelltes OneDrive samt Outlook für alle Seiten
const W = { kal: grundstand(), etag: 1, eingang: {}, puts: 0, xlsx: null, cockpit: null, status: null, dateien: [], calls: [], kalWeg: false, loeschenGeht: true, nr: 0 };
const neuerStand = (aendern) => { W.kal = grundstand(); W.eingang = {}; W.etag++; W.loeschenGeht = true; aendern && aendern(W.kal); };
const mails = [{ id: 'M1', subject: 'Ihr Stromvertrag', from: { emailAddress: { name: 'Stadtwerke Muster', address: 'info@stadtwerke.test' } }, toRecipients: [{ emailAddress: { address: 'p@x.test' } }], receivedDateTime: '2026-12-13T08:12:00Z', hasAttachments: true, attachments: [{ name: 'Tarif.pdf', contentType: 'application/pdf', isInline: false }], categories: [], isRead: true, bodyPreview: 'Tarif', body: { contentType: 'text', content: 'Anbei der neue Tarif.' }, webLink: 'https://outlook.test/M1' }];
const entwuerfe = [{ id: 'D1', subject: 'Heizung Angebot', toRecipients: [{ emailAddress: { name: 'Heizungsbau', address: 'info@heizung.test' } }], ccRecipients: [], bccRecipients: [], lastModifiedDateTime: '2026-12-13T09:00:00Z', hasAttachments: false, body: { contentType: 'text', content: 'Bitte Angebot.' }, bodyPreview: 'Bitte', internetMessageId: '<d1@x>', webLink: 'https://outlook.test/D1' }];
const gesendete = [{ id: 'G1', subject: 'Garage Farbe', toRecipients: [{ emailAddress: { name: 'Maler Muster', address: 'maler@muster.test' } }], sentDateTime: '2026-12-12T09:00:00Z', bodyPreview: 'Farbe', body: { contentType: 'text', content: 'Farbe' }, flag: {}, webLink: 'https://outlook.test/G1' }];
const scan = { id: 'C1', name: 'scan0001.pdf', file: { mimeType: 'application/pdf' }, size: 3456, webUrl: 'https://o.test/C1', createdDateTime: new Date().toISOString() };
const vorschlaege = { version: 1, ordner: ['Steuer/Bescheide'], vorschlaege: [{ id: 'C1', datei: 'scan0001.pdf', absender: 'Finanzamt Muster', dateiname: '2026-12-18 Steuerbescheid.pdf', zielordner: 'Steuer/Bescheide', zusammenfassung: 'Bescheid über 100 Euro', sicherheit: 'hoch', todo: { text: 'Bescheid prüfen', frist: tag(20) } }] };

async function drive(ctx) {
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const q = r.request(), u = decodeURIComponent(q.url()), m = q.method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(q.postData()).requests.map((x) => ({ id: x.id, status: 404, body: {} })) });
    if (/\/me\/(messages|mailFolders)/.test(u)) {
      if (m !== 'GET') W.calls.push(m + ' ' + u.replace(/^.*?\/me/, '') + ' ' + (q.postData() || ''));
      if (u.includes('sentitems/messages?$filter')) return json({ value: [{ id: 'S1', webLink: 'https://outlook.test/S1' }] });
      if (u.includes('inbox/messages')) return json({ value: mails }); if (u.includes('drafts/messages')) return json({ value: entwuerfe }); if (u.includes('sentitems/messages')) return json({ value: gesendete });
      const id = (/\/messages\/([A-Z]\d)/.exec(u) || [])[1];
      if (u.includes('/attachments')) return m === 'GET' ? json({ value: id === 'M1' ? [{ '@odata.type': '#microsoft.graph.fileAttachment', id: 'AN1', name: 'Tarif.pdf', contentType: 'application/pdf', isInline: false, size: 2000 }] : [] }) : json({ id: 'x' }, 201);
      if (u.endsWith('/$value')) return r.fulfill({ contentType: 'application/octet-stream', body: 'DATEN' });
      if (/\/createReply(All)?$/.test(u)) return json({ id: 'E8', subject: 'AW: x', body: { contentType: 'text', content: 'Von: x' } }, 201);
      if (/\/(send|reply|replyAll)$/.test(u.replace(/\?.*$/, ''))) return r.fulfill({ status: 202, body: '' });
      if (m === 'POST' && /\/messages$/.test(u)) return json({ id: 'E9', subject: JSON.parse(q.postData()).subject, internetMessageId: '<e9@x>' }, 201);
      if (id && m === 'GET') return json([...mails, ...entwuerfe, ...gesendete].find((x) => x.id === id) || {});
      return json({ id: 'neu', value: [] });
    }
    if (u.includes('kalender-daten.json?')) return W.kalWeg ? json({ error: { message: 'gesperrt' } }, 503) : json({ id: 'K', eTag: 'e' + W.etag, '@microsoft.graph.downloadUrl': `https://dl.test/kal?${W.etag}` });
    if (u.includes('kalender-daten.json:/content') && m === 'PUT') {
      if (q.headers()['if-match'] !== 'e' + W.etag) return json({}, 412);
      W.kal = JSON.parse(q.postData()); W.etag++; W.puts++; return json({ id: 'K', eTag: 'e' + W.etag });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { W.status = JSON.parse(q.postData()); return json({ eTag: 's1' }); }
    if (u.includes('vorschlaege.json?')) return json({ eTag: 'v1', '@microsoft.graph.downloadUrl': 'https://dl.test/vorschlaege' });
    const ein = /Kalender App\/Eingang\/([^:?]+)/.exec(u);
    if (ein && m === 'DELETE') { if (!W.loeschenGeht) return json({ error: { message: 'gesperrt' } }, 423); delete W.eingang[ein[1]]; return r.fulfill({ status: 204 }); }
    if (ein && m === 'PUT') { W.eingang[ein[1]] = { zeit: new Date().toISOString(), text: q.postData() }; return json({ id: 'EIN' }); }
    if (/Kalender App\/Eingang:\/children/.test(u)) return json({ value: Object.entries(W.eingang).map(([name, x]) => ({ id: 'E-' + name, name, file: {}, lastModifiedDateTime: x.zeit, '@microsoft.graph.downloadUrl': 'https://dl.test/ein/' + encodeURIComponent(name) })) });
    if (/Aufgaben aktuell\.xlsx:\/content/.test(u) && m === 'PUT') { W.xlsx = q.postDataBuffer(); return json({ id: 'X', eTag: 'x' + ++W.nr }); }
    if (/Aufgaben aktuell\.xlsx/.test(u)) return W.xlsx ? json({ id: 'X', name: 'Aufgaben aktuell.xlsx', file: {}, eTag: 'x' + W.nr, '@microsoft.graph.downloadUrl': 'https://dl.test/xlsx' }) : json({}, 404);
    if (/Rüb Cockpit\/kalender\.json:\/content/.test(u) && m === 'PUT') { W.cockpit = JSON.parse(q.postData()); return json({ id: 'c' }); }
    if (/root:\/Scans:\/children/.test(u)) return json({ value: [scan] });
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u);
    if (put && m === 'PUT') { const id = 'F' + ++W.nr; if (!/Cockpit|Sicherung|Export/.test(put[1])) W.dateien.push({ id, pfad: put[1] + '/' + put[2] }); return json({ id, name: put[2] }); }
    if (/\/items\/C1/.test(u)) return json({ id: 'C1', name: 'scan0001.pdf', '@microsoft.graph.downloadUrl': 'https://dl.test/scan' });
    if (u.includes('/thumbnails') || u.includes('/children') || u.includes('search(')) return m === 'POST' ? json({ id: 'O', folder: {} }, 201) : json({ value: [] });
    if (m === 'GET' && /root:\/(Steuer|Haus|Kalender App|Rüb Cockpit|Scans)[^.]*\?/.test(u)) return json({ id: 'O', name: 'Ordner', folder: {} });
    return json({}, m === 'GET' ? 404 : 200);
  });
  await ctx.route('https://dl.test/**', (r) => { const u = decodeURIComponent(r.request().url()), j = (o) => r.fulfill({ contentType: 'application/json', body: typeof o === 'string' ? o : JSON.stringify(o) });
    if (u.includes('/kal')) return j(W.kal); if (u.includes('/status')) return j(W.status || { version: 1, testmodus: false, todos: {}, protokoll: [] }); if (u.includes('/vorschlaege')) return j(vorschlaege);
    if (u.includes('/ein/')) return j(W.eingang[u.split('/ein/')[1]]?.text || '{}'); if (u.includes('/xlsx')) return r.fulfill({ contentType: 'application/octet-stream', body: W.xlsx });
    return r.fulfill({ contentType: 'application/octet-stream', body: 'x' }); });
  await ctx.route(/openholidaysapi|workers\.dev|outlook\.test|o\.test/, (r) => r.fulfill({ contentType: 'application/json', body: '[]' }));
}
const errs = [];
async function handy(b, { person = 'Peter', thema = 'dunkel', alt = false } = {}) {
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  await drive(ctx);
  if (alt) await ctx.route(/localhost:8780\/kalender\/([a-z-]+\.(?:js|css))?(\?.*)?(#.*)?$/, (r) => {
    const n = (/kalender\/([a-z-]+\.(?:js|css))/.exec(r.request().url()) || [, 'index.html'])[1];
    r.fulfill({ contentType: n.endsWith('.js') ? 'text/javascript' : n.endsWith('.css') ? 'text/css' : 'text/html', body: execFileSync('git', ['-C', KAL, 'show', `${ALT}:${n}`]) });
  });
  await ctx.addInitScript(([person, thema]) => { if (location.protocol === 'about:') return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'se', 'rb']) { localStorage.setItem(k + '.token', t); localStorage.setItem(k + '.design', JSON.stringify(thema)); }
    localStorage.setItem('se.konto', JSON.stringify({ name: person, mail: 'p@x.test' })); localStorage.setItem('rb.person', JSON.stringify(person)); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('ka.wen', '"alle"'); }, [person, thema]);
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => errs.push(e.message)); p._ctx = ctx; return p;
}
const kalender = async (p, hash = 'aufgaben') => { await p.goto('about:blank'); await p.goto(`http://localhost:8780/kalender/#${hash}`); await p.waitForTimeout(2600); };
const buero = async (p, ordner = 'eingang') => { await p.goto('about:blank'); await p._ctx.addInitScript((o) => { if (location.protocol !== 'about:') localStorage.setItem('se.postOrdner', JSON.stringify(o)); }, ordner); await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForTimeout(2200); };
const A = (id) => W.kal.aufgaben.find((x) => x.id === id), dateien = () => Object.values(W.eingang).map((x) => JSON.parse(x.text)), bild = (p, n) => (process.env.BILD ? p.screenshot({ path: path.join(process.env.BILD, `c204-${n}.png`) }) : null);
const lege = (name, e, extra = {}) => { W.eingang[name] = { zeit: new Date().toISOString(), text: JSON.stringify({ format: 'rueb-ergaenzung', version: 1, von: 'Post', eintraege: [{ kennung: 'k-' + name, id: 'A1', titel: 'Stromvertrag Stadtwerke klären', bisher: tag(10), am: tag(0), text: 'Neue Nachricht', unterlagen: [], ...e }], ...extra }) }; };
const waehle = async (p, feld, id) => { await p.click(`${feld} [data-eg=da]`); await p.waitForSelector(`${feld} .eg-liste [data-eg-id]`); if (id) await p.click(`${feld} [data-eg-id="${id}"]`); };

(async () => {
  pruef('ergaenzen.js in Kalender und Büro identisch', fs.readFileSync(path.join(KAL, 'ergaenzen.js'), 'utf8') === fs.readFileSync(path.join(BUERO, 'ergaenzen.js'), 'utf8'));
  const b = await chromium.launch();
  const p = await handy(b);

  console.log('--- Büro: E-Mail an bestehende Aufgabe');
  await buero(p);
  await p.click('[data-mail="M1"]'); await p.waitForTimeout(700); await p.click('#p-aktion'); await p.click('#p-aufgabe'); await p.waitForTimeout(900);
  pruef('Vorgabe „Neue Aufgabe“, Felder wie bisher sichtbar, keine Liste', await p.getAttribute('#a-auf-felder [data-eg=neu]', 'aria-pressed') === 'true' && await p.isVisible('#a-titel') && await p.isVisible('#a-frist') && !(await p.isVisible('#a-auf-felder .eg')));
  await waehle(p, '#a-auf-felder');
  const erste = await p.$$eval('.eg-liste > li', (l) => l.slice(0, 3).map((x) => x.innerText));
  pruef('Passende Aufgabe steht oben als Vorschlag, nichts ist gewählt', /Passt vielleicht/.test(erste[0]) && /Stromvertrag/.test(erste[1]) && !(await p.locator('.eg-wahl').count()), erste);
  pruef('Zeile zeigt Titel, Fälligkeit und Bereich', new RegExp(de(tag(10))).test(erste[1]) && /Haus Muster/.test(erste[1]), erste[1]);
  await p.locator('.eg-schalter:visible').scrollIntoViewIfNeeded(); await bild(p, 'mail-liste-dunkel');
  await p.click('#a-ok'); await p.waitForTimeout(300);
  pruef('Ohne Wahl wird nichts geschrieben, Hinweis erscheint', !dateien().length && /welche Aufgabe/.test(await p.innerText('#meldung')) && await p.isVisible('#a-ok'));
  for (const [q, id] of [['zitrone', 'V33'], ['steuer peter', 'A2'], ['heizung', 'A3']]) { await p.fill('.eg-suche', q); const l = await p.$$eval('.eg-liste [data-eg-id]', (x) => x.map((y) => y.dataset.egId)); pruef(`Suche „${q}“ findet ${id}`, l.length === 1 && l[0] === id, l); }
  await p.fill('.eg-suche', ''); await p.click('[data-eg-id="A1"]');
  pruef('Bisheriges Datum ist eingetragen', await p.inputValue('.eg-datum') === tag(10) && /Datum bleibt/.test(await p.innerText('.eg-stand')), await p.innerText('.eg-stand'));
  await p.fill('.eg-datum', tag(14));
  pruef('Geändert: „bisher … → neu …“, keine Serienwarnung', (await p.innerText('.eg-stand')).includes(de(tag(10))) && (await p.innerText('.eg-stand')).includes('neu') && (await p.innerText('.eg-stand')).includes(de(tag(14))) && !(await p.isVisible('.eg-serie')), await p.innerText('.eg-stand'));
  await p.locator('.eg-wahl').scrollIntoViewIfNeeded(); await bild(p, 'mail-gewaehlt-dunkel');
  await p.click('#a-ok'); await p.waitForTimeout(1500);
  let e = dateien()[0]?.eintraege[0];
  pruef('Übergabedatei: eigenes Format, id, neues Datum, E-Mail als Unterlage', dateien().length === 1 && dateien()[0].format === 'rueb-ergaenzung' && e.id === 'A1' && e.datum === tag(14) && !!e.kennung && e.unterlagen[0]?.art === 'mail' && !!e.unterlagen[0]?.id, dateien());
  pruef('Das Büro schreibt nie in die Kalender-Datei', W.puts === 0);
  pruef('Protokoll und Lernen wie bei neuer Aufgabe', W.status?.protokoll?.at(-1)?.kalender === true && W.status.protokoll.at(-1).ergaenzt === true && Object.values(W.status.gewohnheiten || {}).some((g) => g.letzte?.some((x) => x.aufgabe)), W.status);

  console.log('--- Alter Kalender-Stand');
  let altDa = true; try { execFileSync('git', ['-C', KAL, 'cat-file', '-e', ALT]); } catch { altDa = false; }
  pruef(`Alter Kalender (${ALT}) für den Vergleich vorhanden`, altDa);
  if (altDa) {
    const a = await handy(b, { alt: true }); await kalender(a);
    pruef('Alte Fassung lädt wirklich ohne C204', await a.evaluate(() => typeof ERGAENZEN === 'undefined' && !!S.daten));
    pruef('Alte Fassung lässt die Datei liegen, keine neue Aufgabe, keine Karte', dateien().length === 1 && W.kal.aufgaben.length === 38 && !(await a.locator('.vorschlag').count()), W.kal.aufgaben.length);
    await a._ctx.close();
  }

  console.log('--- Kalender wendet an');
  const vorher = grundstand().aufgaben[0];
  await kalender(p);
  let a1 = A('A1');
  pruef('Ergänzt statt neu angelegt, Datei aufgeräumt', W.kal.aufgaben.length === 38 && !dateien().length && a1.faellig === tag(14), [W.kal.aufgaben.length, a1]);
  pruef('Notiz unten angehängt mit Tagesdatum, alter Text bleibt', a1.notiz.startsWith('Zähler im Keller\n' + de(tag(0)) + ': E-Mail von Stadtwerke Muster'), a1.notiz);
  pruef('Titel, Person, Bereich, Uhrzeit, Kommentare und fremde Felder unverändert', ['titel', 'person', 'bereich', 'zeit', 'erinnern', 'rhythmus', 'kommentare', 'eigenes', 'von', 'angelegt'].every((k) => JSON.stringify(a1[k]) === JSON.stringify(vorher[k])) && W.kal.zusatzfeld?.bleibt, a1);
  pruef('Erste Unterlage bleibt, E-Mail kommt dazu', a1.bezug.id === 'ALT1' && a1.anlagen?.length === 1 && a1.anlagen[0].art === 'mail', a1);
  await p.waitForTimeout(4500);
  const ck = W.cockpit?.eintraege.find((x) => x.id === 'A1');
  pruef('Übergabe an Startseite und Erinnerung mit neuem Datum', ck?.datum === tag(14) && ck.erinnerung === new Date(`${tag(14)}T09:30:00`).toISOString().slice(0, 19) + 'Z', ck);
  pruef('Excel stimmt mit der App überein (kein Änderungsvorschlag)', await p.evaluate(async () => { LS.del('excelEtag'); await exportSchreiben(false); LS.del('excelEtag'); const x = await excelPruefen(); const y = await excelLesenAbgleich(await (await fetch('https://dl.test/xlsx')).arrayBuffer()); return x === null && y.aufg.some((z) => z.id === 'A1' && z.notiz.includes('E-Mail von Stadtwerke') && z.faellig === S.daten.aufgaben.find((q) => q.id === 'A1').faellig); }));

  console.log('--- Genau einmal, ohne Doppel');
  neuerStand(); lege('d1.json', { datum: tag(12), unterlagen: [{ art: 'datei', id: 'ALT1', name: 'Vertrag.pdf' }, { art: 'mail', url: 'https://outlook.test/1', titel: 'Mail' }, { art: 'mail', url: 'https://outlook.test/1', titel: 'Mail' }] }); W.loeschenGeht = false;
  await kalender(p); await kalender(p);
  a1 = A('A1');
  pruef('Löschen scheitert, zweimal geöffnet: Notiz und Unterlage nur einmal', dateien().length === 1 && a1.notiz.split('Neue Nachricht').length === 2 && a1.anlagen?.length === 1 && a1.ergaenzt?.length === 1, a1);
  pruef('Bereits übernommene Datei zeigt keine Karte', !(await p.locator('.vorschlag').count()));
  await p.evaluate(() => erledigen('A1')); await p.waitForTimeout(400); W.loeschenGeht = true; await kalender(p);
  pruef('Danach abgehakt: Rest-Datei wird nur aufgeräumt, Unterlagen stehen im Archiv', !dateien().length && !A('A1') && !(await p.locator('.vorschlag').count()) && W.kal.archiv.at(-1).eintrag.anlagen?.length === 1, W.kal.archiv);
  neuerStand(); lege('d2.json', {}); const p2 = await handy(b, { person: 'Jana' });
  await Promise.all([kalender(p), kalender(p2)]); await p.waitForTimeout(800);
  pruef('Zwei Handys gleichzeitig: nur einmal ergänzt', A('A1').notiz.split('Neue Nachricht').length === 2 && A('A1').ergaenzt.length === 1 && !dateien().length, A('A1'));
  neuerStand((k) => { k.aufgaben[0].faellig = tag(33); }); lege('d3.json', {}); await kalender(p);
  pruef('Datum inzwischen anderswo geändert, im Büro keins gewählt: aktuelles bleibt', A('A1').faellig === tag(33) && /Neue Nachricht/.test(A('A1').notiz), A('A1'));
  neuerStand(); lege('d4.json', { id: 'A2', titel: 'Steuerbescheid prüfen', bisher: '', unterlagen: [{ art: 'datei', id: 'N1', name: 'Neu.pdf' }] }); await kalender(p);
  pruef('Ohne bisherige Unterlage und Notiz: neue wird erste, Datum bleibt leer', A('A2').bezug?.id === 'N1' && !A('A2').anlagen && A('A2').faellig === '' && A('A2').notiz === `${de(tag(0))}: Neue Nachricht`, A('A2'));
  neuerStand(); lege('d5.json', {}, { version: 2 }); await kalender(p);
  pruef('Neuere Formatfassung bleibt unberührt liegen', dateien().length === 1 && !/Neue Nachricht/.test(A('A1').notiz));

  console.log('--- Aufgabe inzwischen erledigt oder weg');
  neuerStand((k) => { const x = k.aufgaben.shift(); k.archiv.push({ id: 'AR1', ref: 'A1', art: 'aufgabe', grund: 'erledigt', am: new Date().toISOString(), wer: 'Jana', eintrag: { ...x, erledigt: tag(0) } }); });
  lege('w1.json', { datum: tag(9), unterlagen: [{ art: 'mail', id: 'N2', name: 'Mail.eml' }] }); await kalender(p);
  const karte = await p.innerText('.vorschlag').catch(() => '');
  pruef('Karte nennt Aufgabe, Grund und Inhalt; Datei bleibt liegen', /Stromvertrag/.test(karte) && /inzwischen erledigt/.test(karte) && /Jana/.test(karte) && /Neue Nachricht/.test(karte) && /Mail\.eml/.test(karte) && dateien().length === 1, karte);
  await bild(p, 'karte-dunkel');
  await p.click('[data-eg-neu]'); await p.waitForTimeout(900);
  const nn = W.kal.aufgaben.at(-1);
  pruef('„Als neue Aufgabe“: mit Text, Datum, Unterlage, Person und Bereich', nn.titel === 'Stromvertrag Stadtwerke klären' && nn.id !== 'A1' && nn.faellig === tag(9) && nn.notiz === 'Neue Nachricht' && nn.bezug?.id === 'N2' && nn.person === 'Jana' && nn.bereich === 'Haus Muster' && !dateien().length && !(await p.locator('.vorschlag').count()), nn);
  neuerStand((k) => { k.aufgaben.shift(); }); lege('w2.json', {}); await kalender(p);
  pruef('Aufgabe gibt es nicht mehr: Karte statt stillem Verwerfen', /gibt es nicht mehr/.test(await p.innerText('.vorschlag')) && dateien().length === 1);
  await p.click('.vorschlag [data-vs-weg]'); await p.waitForTimeout(700);
  pruef('„Verwerfen“ löscht nur die Übergabe', !dateien().length && W.kal.aufgaben.length === 37 && !(await p.locator('.vorschlag').count()));
  neuerStand((k) => { k.aufgaben[2].faellig = tag(370); }); lege('w3.json', { id: 'A3', titel: 'Heizung warten lassen', bisher: tag(5), datum: tag(8) }); await kalender(p);
  pruef('Serie inzwischen weitergelaufen: nachfragen statt zurückwerfen', A('A3').faellig === tag(370) && /wiederholt sich/.test(await p.innerText('.vorschlag')));
  await p.click('[data-eg-trotzdem]'); await p.waitForTimeout(700);
  pruef('„Trotzdem ergänzen“ verschiebt die Serie, Wiederholung bleibt', A('A3').faellig === tag(8) && A('A3').rhythmus?.einheit === 'jahr' && !dateien().length, A('A3'));

  console.log('--- Bearbeiten-Fenster offen, während eine Ergänzung ankommt');
  neuerStand(); await kalender(p); await p.click('[data-aufgabe="A1"]'); await p.click('#la-bearbeiten'); await p.waitForTimeout(400);
  { const h = kopie(W.kal), x = h.aufgaben[0]; x.notiz += `\n${de(tag(0))}: Vom anderen Handy`; x.faellig = tag(21); x.anlagen = [{ art: 'mail', id: 'N3', name: 'Neu.eml' }]; x.ergaenzt = ['fremd']; W.kal = h; W.etag++; }
  await p.fill('#e-titel', 'Stromvertrag neu'); await p.click('#e-sichern'); await p.waitForTimeout(1500);
  a1 = A('A1'); pruef('Sichern überschreibt die Ergänzung nicht', a1.titel === 'Stromvertrag neu' && a1.notiz === `Zähler im Keller\n${de(tag(0))}: Vom anderen Handy` && a1.faellig === tag(21) && a1.anlagen?.[0]?.id === 'N3' && a1.bezug.id === 'ALT1', a1);

  console.log('--- Kalender: neuer Eintrag und Termin');
  neuerStand(); await kalender(p); await p.click('.plus'); await p.waitForTimeout(400);
  pruef('Neuer Eintrag: Vorgabe bleibt, Felder sichtbar', await p.isVisible('#e-titel') && await p.isVisible('#e-art') && await p.getAttribute('#e-ergaenzen [data-eg=neu]', 'aria-pressed') === 'true');
  await bild(p, 'kalender-neu-dunkel');
  await p.fill('#e-titel', 'Garage: Farbe bestellt'); await waehle(p, '#e-ergaenzen');
  pruef('Ergänzen: Felder für Neues weg, passende Aufgabe oben', !(await p.isVisible('#e-art')) && /Garage/.test(await p.innerText('.eg-liste li:nth-child(2)')) && await p.innerText('#e-sichern') === 'Ergänzen');
  await p.click('#e-ergaenzen [data-eg-id="A4"]');
  pruef('Getipptes geht als Text mit', await p.inputValue('.eg-text') === 'Garage: Farbe bestellt');
  await p.setInputFiles('#e-anlage-datei', { name: 'Farbe.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') }); await p.waitForTimeout(200); await bild(p, 'kalender-ergaenzen-dunkel');
  await p.click('#e-sichern'); await p.waitForTimeout(1200);
  pruef('Gespeichert: Text, Datei, Datum unverändert, kein neuer Eintrag', A('A4').notiz === `${de(tag(0))}: Garage: Farbe bestellt` && /Farbe\.pdf/.test(A('A4').bezug?.name || '') && A('A4').faellig === tag(-3) && W.kal.aufgaben.length === 38 && !(await p.isVisible('#dlg')), A('A4'));
  await p.click('.plus'); await p.waitForTimeout(300); await waehle(p, '#e-ergaenzen'); await p.click('#e-ergaenzen [data-eg=neu]'); await p.fill('#e-titel', 'Ganz neu'); await p.click('#e-art [data-w=aufgabe]'); await p.click('#e-sichern'); await p.waitForTimeout(900);
  pruef('Zurückgeschaltet: „Neuer Eintrag“ legt wie bisher an', W.kal.aufgaben.length === 39 && W.kal.aufgaben.at(-1).titel === 'Ganz neu' && !W.kal.aufgaben.at(-1).ergaenzt);
  const termin = JSON.stringify(W.kal.termine[0]);
  await kalender(p, 'kalender'); await p.click('[data-termin="T1"]'); await p.waitForTimeout(400); await p.click('#e-zur-aufgabe'); await p.waitForSelector('#ta-feld .eg-liste [data-eg-id]');
  pruef('Aus Termin: passende Aufgabe oben', /Stromvertrag Stadtwerke/.test(await p.innerText('#ta-feld .eg-liste li:nth-child(2)')));
  await p.click('#ta-feld [data-eg-id="A3"]'); await p.fill('#ta-feld .eg-datum', tag(6));
  pruef('Serie und neues Datum: deutlicher Hinweis', await p.isVisible('.eg-serie') && /ganze Serie/.test(await p.innerText('.eg-serie'))); await bild(p, 'termin-serie-dunkel');
  await p.click('#ta-feld .eg-andere'); await p.click('#ta-feld [data-eg-id="A1"]'); await p.click('#taform button[type=submit]'); await p.waitForTimeout(1000);
  a1 = A('A1'); pruef('Termin als Text mit Datum, Unterlagen ohne Doppel, Termin unverändert', a1.notiz.includes('Termin „Ablesung Stadtwerke“ am') && a1.notiz.includes(de(tag(0)) + ', 09:00–10:00 Uhr, Keller') && a1.anlagen?.length === 1 && a1.anlagen[0].id === 'TD1' && a1.faellig === tag(10) && JSON.stringify(W.kal.termine[0]) === termin, a1);

  console.log('--- Büro: Scan, Nachhaken, Antworten, Entwurf, Scan-Antwort');
  neuerStand(); W.dateien = []; await buero(p);
  await p.click('[data-pruefen="C1"]'); await p.waitForSelector('#az-aktion'); await p.click('#az-aktion'); await p.click('#sa-aufgabe'); await p.waitForTimeout(900);
  await waehle(p, '#p-todo', 'A2');
  pruef('Scan: Aufgabe ohne Datum bleibt ohne Datum, Text aus dem Scan', await p.inputValue('.eg-datum') === '' && /ohne Datum/.test(await p.innerText('.eg-stand')) && /Bescheid prüfen\nBescheid über 100 Euro/.test(await p.inputValue('.eg-text')), await p.inputValue('.eg-text'));
  await p.click('#p-ok'); await p.waitForTimeout(2000); e = dateien()[0]?.eintraege[0];
  pruef('Scan ergänzt A2 mit der abgelegten Datei', dateien().length === 1 && e.id === 'A2' && !('datum' in e) && e.unterlagen[0]?.id === 'C1' && e.unterlagen[0].ordner === 'Steuer/Bescheide', dateien());
  pruef('Protokoll: keine falsche Textkorrektur gelernt', W.status.protokoll.at(-1).ergaenzt === true && !W.status.protokoll.at(-1).geaendert?.todoText, W.status.protokoll.at(-1));

  neuerStand(); W.calls = []; await buero(p, 'gesendet'); await p.click('[data-gesendet="G1"]'); await p.waitForTimeout(500);
  await waehle(p, '#g-art', 'A4'); await p.click('#g-ergaenzen'); await p.waitForTimeout(300);
  pruef('Nachhaken: ohne Frist kein Schreiben', !dateien().length && !W.calls.some((c) => /PATCH.*flag/.test(c)), W.calls);
  await p.click('[data-nach="7"]');
  pruef('Gewählte Frist steht als neues Datum da und ist änderbar', await p.inputValue('.eg-datum') === tag(7) && /neu/.test(await p.innerText('.eg-stand')) && !dateien().length); await bild(p, 'nachhaken-dunkel');
  await p.fill('.eg-datum', tag(8)); await p.click('#g-ergaenzen'); await p.waitForTimeout(900); e = dateien()[0]?.eintraege[0];
  pruef('Nachhaken ergänzt; Outlook-Kennzeichnung mit demselben Datum', e?.id === 'A4' && e.datum === tag(8) && e.unterlagen[0]?.url === 'https://outlook.test/G1' && W.calls.some((c) => c.includes('PATCH') && c.includes(tag(8))), [e, W.calls]);
  neuerStand(); await buero(p, 'gesendet'); await p.click('[data-gesendet="G1"]'); await p.waitForTimeout(400); await p.click('[data-nach="3"]'); await p.waitForTimeout(800);
  pruef('Nachhaken „Neue Aufgabe“ weiter mit einem Tipp', dateien()[0]?.format === 'rueb-vorschlag' && dateien()[0].eintraege[0].datum === tag(3) && /^Nachhaken: Garage/.test(dateien()[0].titel), dateien());

  neuerStand(); W.calls = []; await buero(p); await p.click('[data-mail="M1"]'); await p.waitForTimeout(700); await p.click('#p-aktion'); await p.click('#p-antworten'); await p.fill('#p-text', 'Danke'); await p.click('#pform button[type=submit]'); await p.waitForTimeout(500);
  pruef('Vor dem Senden: Umschalter erst nach der Fristwahl', !(await p.isVisible('#aw-art')));
  await p.click('[data-an=nein]'); await p.click('[data-aw="keine"]'); const ohne = await p.isVisible('#aw-art'); await p.click('[data-aw="14"]');
  pruef('„Keine“ ohne, „2 Wochen“ mit Umschalter', !ohne && await p.isVisible('#aw-art'));
  await waehle(p, '#aw-art'); await p.click('[data-ab=nein]'); await p.click('#sf-senden'); await p.waitForTimeout(300);
  pruef('Ohne gewählte Aufgabe wird nicht gesendet', !W.calls.some((c) => /reply|\/send/i.test(c)));
  await p.click('#aw-art [data-eg-id="A1"]'); await bild(p, 'senden-dunkel'); await p.click('#sf-senden'); await p.waitForTimeout(1200); e = dateien()[0]?.eintraege[0];
  pruef('Antwort gesendet, A1 bekommt die Frist als Datum', W.calls.some((c) => /E8\/send/.test(c)) && e?.id === 'A1' && e.datum === tag(14) && /Gesendet an Stadtwerke Muster/.test(e.text), [e, W.calls]);

  neuerStand(); await buero(p, 'entwuerfe'); await p.click('[data-entwurf="D1"]'); await p.waitForTimeout(700); await p.click('#e-senden'); await p.waitForTimeout(400);
  await p.click('[data-aw="datum"]'); await p.fill('#aw-datum', tag(17)); await waehle(p, '#aw-art', 'A3'); const serie = await p.isVisible('#aw-art .eg-serie');
  await p.click('[data-ab=nein]'); await p.click('#sf-senden'); await p.waitForTimeout(2500); e = dateien()[0]?.eintraege[0];
  pruef('Entwurf senden: ergänzt A3 mit Serienhinweis', serie && e?.id === 'A3' && e.datum === tag(17) && e.unterlagen[0]?.url === 'https://outlook.test/S1', [serie, dateien()]);

  neuerStand(); W.calls = []; await buero(p); await p.click('[data-pruefen="C1"]'); await p.waitForSelector('#az-aktion'); await p.click('#az-aktion'); await p.click('#sa-antworten'); await p.waitForTimeout(500);
  await p.fill('#s-an', 'amt@muster.test'); await p.click('#s-senden'); await p.waitForTimeout(500); await p.click('[data-aw="7"]'); await waehle(p, '#aw-art', 'A2'); await p.click('[data-ab=nein]'); await p.click('#sf-senden'); await p.waitForTimeout(3500); e = dateien()[0]?.eintraege[0];
  pruef('Aus Scan gesendet: ergänzt A2', e?.id === 'A2' && e.datum === tag(7) && /amt@muster\.test/.test(e.text), dateien());

  console.log('--- Kalender-Datei nicht lesbar, unveränderter Weg');
  neuerStand(); W.kalWeg = true; await buero(p); await p.click('[data-mail="M1"]'); await p.waitForTimeout(700); await p.click('#p-aktion'); await p.click('#p-aufgabe'); await p.waitForTimeout(900);
  await p.click('#a-auf-felder [data-eg=da]'); await p.waitForSelector('.eg-fehler');
  pruef('Verständliche Meldung', /konnten nicht geladen werden/.test(await p.innerText('.eg-fehler')) && await p.isVisible('.eg-nochmal'));
  await p.click('#a-auf-felder [data-eg=neu]'); await p.fill('#a-titel', 'Neuer Vorgang'); await p.fill('#a-frist', tag(4)); await p.click('#a-ok'); await p.waitForTimeout(1400);
  const v = dateien()[0]; pruef('„Neue Aufgabe“ geht weiter, Format wie bisher', v?.format === 'rueb-vorschlag' && v.sammlung === 'eintraege' && v.sofort === true && v.eintraege[0].titel === 'Neuer Vorgang' && v.eintraege[0].datum === tag(4) && /^E-Mail von Stadtwerke Muster vom /.test(v.eintraege[0].notiz) && v.eintraege[0].bezug?.art === 'mail', v);
  W.kalWeg = false; await kalender(p);
  pruef('Neue Aufgabe kommt im Kalender an', W.kal.aufgaben.length === 39 && W.kal.aufgaben.at(-1).titel === 'Neuer Vorgang' && W.kal.aufgaben.at(-1).faellig === tag(4) && !dateien().length);

  console.log('--- Ohne Netz');
  neuerStand(); await kalender(p); await p.click('.plus'); await p.waitForTimeout(300); await p.fill('#e-titel', 'Unterwegs notiert'); await waehle(p, '#e-ergaenzen', 'A1');
  await p._ctx.setOffline(true); await p.evaluate(() => { window.__f = window.fetch; window.fetch = () => Promise.reject(new TypeError('Failed to fetch')); });
  await p.click('#e-sichern'); await p.waitForTimeout(700); const wartet = !/Unterwegs/.test(A('A1').notiz) && await p.evaluate(() => /Unterwegs/.test(S.daten.aufgaben[0].notiz));
  await p._ctx.setOffline(false); await p.evaluate(() => { window.fetch = window.__f; return OFFLINE.nachholen(); }); await p.waitForTimeout(700);
  pruef('Ohne Netz gemerkt und danach genau einmal nachgetragen', wartet && A('A1').notiz.split('Unterwegs').length === 2 && A('A1').ergaenzt.length === 1, [wartet, A('A1')]);

  console.log('--- Darstellung');
  for (const thema of ['dunkel', 'hell']) {
    neuerStand((k) => { k.aufgaben.splice(1, 1); }); lege('z.json', { id: 'A2', titel: 'Steuerbescheid prüfen', datum: tag(9) });
    const h = await handy(b, { thema }); await buero(h); await h.click('[data-mail="M1"]'); await h.waitForTimeout(700); await h.click('#p-aktion'); await h.click('#p-aufgabe'); await h.waitForTimeout(900); await waehle(h, '#a-auf-felder');
    const mass = () => h.evaluate(() => { const s = [...document.querySelectorAll('.eg:not([hidden]) *, .eg-schalter *')].filter((x) => x.getClientRects().length); return { schrift: Math.min(...s.map((x) => parseFloat(getComputedStyle(x).fontSize))), hoehe: Math.min(...s.filter((x) => /BUTTON|INPUT/.test(x.tagName)).map((x) => x.getBoundingClientRect().height)), quer: Math.max(...[...document.querySelectorAll('dialog[open] .blatt-inhalt')].map((x) => x.scrollWidth - x.clientWidth)) }; });
    const m1 = await mass(); await h.locator('.eg-schalter:visible').evaluate((x) => x.scrollIntoView({ block: 'start' })); await bild(h, `liste-${thema}`);
    await h.click('[data-eg-id="A3"]'); await h.fill('.eg-datum', tag(9)); const m2 = await mass(); await h.locator('.eg-schalter:visible').evaluate((x) => x.scrollIntoView({ block: 'start' })); await bild(h, `gewaehlt-${thema}`);
    pruef(`${thema}: Schrift ab 13 px, Tippflächen, kein Querscrollen`, m1.schrift >= 13 && m2.schrift >= 13 && m1.hoehe >= 44 && m2.hoehe >= 34 && m1.quer <= 0 && m2.quer <= 0, [m1, m2]);
    // Offene Tastatur: nur gut die halbe Höhe bleibt
    await h.click('.eg-andere'); await h.setViewportSize({ width: 390, height: 400 }); await h.click('.eg-suche'); await h.fill('.eg-suche', 'vorgang'); await h.waitForTimeout(500);
    const t = await h.evaluate(() => { const s = document.querySelector('.eg-suche').getBoundingClientRect(), z = document.querySelector('.eg-liste [data-eg-id]').getBoundingClientRect(), f = document.querySelector('dialog[open] #a-ok').getBoundingClientRect(); return { s: s.top, z: z.bottom, f: f.top, u: f.bottom }; });
    pruef(`${thema}: bei offener Tastatur Suchfeld, erster Treffer und Knopf sichtbar`, t.s >= 0 && t.z <= t.f && t.u <= 400, t); await bild(h, `tastatur-${thema}`);
    await h.setViewportSize({ width: 390, height: 664 }); await kalender(h); await bild(h, `karte-${thema}`); await h.click('.plus'); await h.waitForTimeout(400); await bild(h, `neu-${thema}`); await waehle(h, '#e-ergaenzen', 'A3'); await h.fill('.eg-datum', tag(9)); await bild(h, `kalender-${thema}`); await h._ctx.close();
  }
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'ALLES OK' : 'FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch: ' + e.message.slice(0, 1200)); process.exit(1); });
