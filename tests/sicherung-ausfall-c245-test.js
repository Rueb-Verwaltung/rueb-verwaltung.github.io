// C245/C246: Schlägt die Tagessicherung fehl, wird trotzdem gespeichert und der Ausfall gemeldet (Real Cash, Kalender, Familie, Büro).
// Start: Testserver auf 8780 (siehe datenerhalt-test.js), dann: node tests/sicherung-ausfall-c245-test.js. Daten erfunden.
const { chromium } = require('playwright');
const tag = new Date().toLocaleDateString('sv');
const RC = JSON.parse(require('fs').readFileSync(__dirname + '/rc-demo.json', 'utf8'));
const KAL = { version: 1, termine: [], verlauf: [], export: { monat: tag.slice(0, 7) }, aufgaben: [{ id: 'a1', titel: 'Eins', faellig: tag, person: 'Peter' }] };
const FAM = { version: 1, routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [], listen: [{ id: 'l1', name: 'Einkauf', punkte: [{ id: 'p1', text: 'Milch', erledigt: false }] }] };
const MODULE = [
  { name: 'Real Cash', url: 'realcash/#heute', datei: 'realcash-daten.json', k: 'rc', daten: RC, tun: (n) => aendern((d) => { d.posten[0].betrag = 800 + n; }) },
  { name: 'Kalender', url: 'kalender/#aufgaben', datei: 'kalender-daten.json', k: 'ka', daten: KAL, tun: (n) => speichern((d) => { d.aufgaben[0].titel = 'Nr ' + n; }).then(() => status('Gespeichert')) },
  { name: 'Familie', url: 'familie/#listen', datei: 'familie-daten.json', k: 'fa', daten: FAM, tun: (n) => speichern((d) => { d.listen[0].name = 'Nr ' + n; }).then(() => status('Gespeichert')) },
  { name: 'Büro', url: 'scan-eingang/', datei: 'status.json', k: 'se', daten: { version: 1, testmodus: true, todos: {}, protokoll: [] }, tun: (n) => statusAendern((d) => { d.probe = n; }).then(() => status('Gespeichert')) },
];
// art: was OneDrive auf die Tagessicherung antwortet
const ARTEN = {
  ok: { s: 201, b: { id: 's' }, melden: false },
  vorhanden: { s: 409, b: { error: { code: 'nameAlreadyExists', message: 'An item with the same name already exists' } }, melden: false },
  voll: { s: 507, b: { error: { message: 'Insufficient space' } }, melden: true },
  existText: { s: 400, b: { error: { message: 'The target location does not exist' } }, melden: true },
  weg: { s: 404, b: {}, melden: true },
};
async function lauf(b, m, artName) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let akt = structuredClone(m.daten), etag = 1, art = artName, sich = 0, haupt = 0;
  await ctx.route((u) => u.hostname !== 'localhost', (r) => {
    const q = r.request(), u = decodeURIComponent(q.url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.startsWith('https://dl.test/')) return json(akt);
    if (!u.startsWith('https://graph.microsoft.com/')) return r.abort();
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(q.postData()).requests.map((x) => ({ id: x.id, status: 404, body: {} })) });
    if (q.method() === 'PUT' && u.includes(tag + '.json:/content') && /sicherung/i.test(u)) { sich++; return json(ARTEN[art].b, ARTEN[art].s); }
    if (q.method() === 'PUT' && u.includes(m.datei + ':/content')) { haupt++; akt = JSON.parse(q.postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (q.method() === 'PUT') return json({ id: 'f', eTag: 'x' });
    if (u.endsWith('/items/d/contentStream')) return json(akt);
    if (u.includes(m.datei + '?')) return json({ id: 'd', eTag: 'e' + etag, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    if (m.k === 'se' && !/\/Sicherung(\?|$)/.test(u)) return u.includes('/mailFolders') ? json({ value: [] }) : json({}, 404);   // Büro: weitere Dateien gibt es nicht
    return u.includes('/items/') ? json({}, 404) : m.k === 'rc' ? json({}, 404) : json({ id: 'x', folder: {} });
  });
  await ctx.addInitScript((k) => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const x of [k, 'rb']) localStorage.setItem(x + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem(k + '.ich', '"Peter"'); localStorage.setItem('ka.export', '"0"'); }, m.k);
  await p.goto('http://localhost:8780/' + m.url); await p.waitForTimeout(1800);
  const hinweis = (s = p) => s.evaluate(() => document.querySelector('#rb-sicherung')?.textContent || '');
  await p.evaluate(m.tun, 1); await p.waitForTimeout(700);
  const erste = await hinweis(), hauptNach1 = haupt, x = {};
  if (artName === 'voll') {
    // andere Meldungen und weiteres Speichern verdrängen ihn nicht
    await p.evaluate(() => status('Etwas anderes')); await p.evaluate(m.tun, 2); await p.waitForTimeout(500);
    x.bleibt = await hinweis(); x.erneutVersucht = sich === 2;
    // Startseite (anderes Fenster, gleicher Gerätespeicher) zeigt ihn auch; Bestätigen dort schließt ihn hier
    const s = await ctx.newPage(); s.on('pageerror', (e) => errs.push(e.message)); await s.goto('http://localhost:8780/'); await s.waitForTimeout(1200);
    x.start = await hinweis(s); await s.click('#rb-sicherung button', { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(300);
    x.bestaetigt = !(await hinweis()) && !(await hinweis(s));
    await p.evaluate(m.tun, 3); await p.waitForTimeout(500); x.nichtNochmal = !(await hinweis());
    // Kommt der Ausfall in einem unsichtbaren Fenster dazu, erscheint er auf der offenen Startseite von selbst
    await p.evaluate(() => localStorage.removeItem('rb.sicherungFehlt')); await p.evaluate(m.tun, 4); await s.waitForTimeout(500); x.startLive = await hinweis(s);
    // Sicherung klappt wieder: Hinweis verschwindet, danach kein weiterer Versuch
    art = 'ok'; const vor = sich; await p.evaluate(m.tun, 5); await p.evaluate(m.tun, 6); await p.waitForTimeout(500);
    x.geheilt = !(await hinweis()) && sich === vor + 1;
    // Alter Merker, aber inzwischen gesichert (z. B. im zweiten Fenster): kein falscher Hinweis
    await p.evaluate((n) => TAGESSICHERUNG.fehlt(n, 'Test'), m.name); if (m.k !== 'rc') await p.evaluate(() => { OD._gesichert = {}; }); art = 'vorhanden';
    await p.evaluate(m.tun, 7); await p.waitForTimeout(500); x.keinFalscher = !(await hinweis());
    // Gleiches Fenster: ein gleichzeitiges Speichern hat schon gesichert, das andere scheiterte
    await p.evaluate((n) => TAGESSICHERUNG.fehlt(n, 'Test'), m.name); await p.evaluate(m.tun, 8); await p.waitForTimeout(500); x.keinFalscherParallel = !(await hinweis());
  }
  // Gibt es die Sicherung des Tages schon, wird sie nicht bei jedem Speichern erneut hochgeladen
  if (artName === 'vorhanden') { await p.evaluate(m.tun, 2); await p.waitForTimeout(300); x.nurEinVersuch = sich === 1 && haupt === 2; }
  await ctx.close();
  return { erste, hauptNach1, x, errs };
}
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; console.log('     ', JSON.stringify(info)); } };
  // Startseite und Büro laden die Fassung der Familie: überall dieselbe Versionsnummer, sonst bleibt auf den Handys die alte Datei
  const W = process.env.WURZEL || require('path').join(__dirname, '../..');
  const nr = (f) => (require('fs').readFileSync(f, 'utf8').match(/nachholen\.js\?v=(\d+)/) || [])[1];
  const nrn = [__dirname + '/../index.html', __dirname + '/../familie/index.html', ...['kalender', 'realcash', 'scan-eingang'].map((m) => `${W}/${m}/index.html`)].map(nr);
  pruef('nachholen.js überall mit gleicher Versionsnummer', !!nrn[0] && nrn.every((x) => x === nrn[0]), nrn);
  await Promise.all(MODULE.map(async (m) => {
    for (const a of Object.keys(ARTEN)) {
      const r = await lauf(b, m, a);
      pruef(`${m.name} (${a}): Eingabe gespeichert, keine JS-Fehler`, r.hauptNach1 === 1 && !r.errs.length, r);
      pruef(`${m.name} (${a}): ${ARTEN[a].melden ? 'Ausfall gemeldet' : 'kein Hinweis'}`, ARTEN[a].melden ? r.erste.includes('Sicherungskopie') && r.erste.includes(m.name) : !r.erste, r);
      for (const [k, v] of Object.entries(r.x)) pruef(`${m.name}: ${k}`, !!v, r);
    }
  }));
  await b.close(); console.log(ok ? '\nSICHERUNG-AUSFALL: BESTANDEN' : '\nSICHERUNG-AUSFALL: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
