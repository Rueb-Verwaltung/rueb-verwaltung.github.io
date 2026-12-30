// C245: Schlägt die Tagessicherung fehl, wird trotzdem gespeichert und der Ausfall gemeldet (Real Cash, Kalender, Familie).
// Start: Testserver auf 8780 (siehe datenerhalt-test.js), dann: node tests/sicherung-ausfall-c245-test.js. Daten erfunden.
const { chromium } = require('playwright');
const tag = new Date().toLocaleDateString('sv');
const HINWEIS = /Sicherungskopie von heute konnte nicht angelegt werden/;
const RC = JSON.parse(require('fs').readFileSync(__dirname + '/rc-demo.json', 'utf8'));
const KAL = { version: 1, termine: [], verlauf: [], export: { monat: tag.slice(0, 7) }, aufgaben: [{ id: 'a1', titel: 'Eins', faellig: tag, person: 'Peter' }] };
const FAM = { version: 1, routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [], listen: [{ id: 'l1', name: 'Einkauf', punkte: [{ id: 'p1', text: 'Milch', erledigt: false }] }] };
const MODULE = [
  { name: 'Real Cash', url: 'realcash/#heute', datei: 'realcash-daten.json', k: 'rc', daten: RC, tun: (n) => aendern((d) => { d.posten[0].betrag = 800 + n; }) },
  { name: 'Kalender', url: 'kalender/#aufgaben', datei: 'kalender-daten.json', k: 'ka', daten: KAL, tun: (n) => speichern((d) => { d.aufgaben[0].titel = 'Nr ' + n; }).then(() => status('Gespeichert')) },
  { name: 'Familie', url: 'familie/#listen', datei: 'familie-daten.json', k: 'fa', daten: FAM, tun: (n) => speichern((d) => { d.listen[0].name = 'Nr ' + n; }).then(() => status('Gespeichert')) },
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
    return u.includes('/items/') ? json({}, 404) : m.k === 'rc' ? json({}, 404) : json({ id: 'x', folder: {} });
  });
  await ctx.addInitScript((k) => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const x of [k, 'rb']) localStorage.setItem(x + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem(k + '.ich', '"Peter"'); localStorage.setItem('ka.export', '"0"'); }, m.k);
  await p.goto('http://localhost:8780/' + m.url); await p.waitForTimeout(1800);
  // jeden Text mitschreiben, den die Meldungszeile zeigt
  await p.evaluate(() => { window.gesehen = []; const el = document.querySelector('#meldung'); new MutationObserver(() => gesehen.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true }); });
  const zahl = () => p.evaluate((h) => gesehen.filter((t) => new RegExp(h).test(t)).length, HINWEIS.source);
  await p.evaluate(m.tun, 1);
  if (ARTEN[artName].melden) await p.waitForFunction((h) => gesehen.some((t) => new RegExp(h).test(t)), HINWEIS.source, { timeout: 9000 }).catch(() => {});
  else await p.waitForTimeout(7000);
  const erste = await zahl(), hauptNach1 = haupt, sichtbar = await p.evaluate(() => { const e = document.querySelector('#meldung'); return e.classList.contains('an') && e.classList.contains('fehler'); });
  let zweite = null, sichNach2 = null, sichNach3 = null;
  if (artName === 'voll') {
    await p.evaluate(m.tun, 2); await p.waitForTimeout(6000); zweite = await zahl(); sichNach2 = sich;
    art = 'ok'; await p.evaluate(m.tun, 3); await p.waitForTimeout(500); await p.evaluate(m.tun, 4); await p.waitForTimeout(500); sichNach3 = sich;
  }
  await ctx.close();
  return { erste, sichtbar, hauptNach1, zweite, sichNach2, sichNach3, errs };
}
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; console.log('     ', JSON.stringify(info)); } };
  await Promise.all(MODULE.map(async (m) => {
    for (const a of Object.keys(ARTEN)) {
      const r = await lauf(b, m, a);
      pruef(`${m.name} (${a}): Eingabe gespeichert, keine JS-Fehler`, r.hauptNach1 === 1 && !r.errs.length, r);
      pruef(`${m.name} (${a}): ${ARTEN[a].melden ? 'Ausfall sichtbar gemeldet' : 'kein Hinweis'}`, ARTEN[a].melden ? r.erste === 1 && r.sichtbar : r.erste === 0, r);
      if (a === 'voll') {
        pruef(`${m.name}: am selben Tag nicht noch einmal gemeldet, aber erneut versucht`, r.zweite === 1 && r.sichNach2 === 2, r);
        pruef(`${m.name}: nach geglückter Sicherung kein weiterer Versuch`, r.sichNach3 === 3, r);
      }
    }
  }));
  await b.close(); console.log(ok ? '\nSICHERUNG-AUSFALL: BESTANDEN' : '\nSICHERUNG-AUSFALL: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
