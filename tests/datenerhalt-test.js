// Start: Testserver auf 8780 (Ordner mit kalender/, familie/ …), dann: node tests/datenerhalt-test.js
// Datenerhalt-Test: Vor jedem Push laufen lassen. Prüft für Kalender und Familie:
// 1) unbekannte Felder (oben und in Einträgen) überleben das Speichern,
// 2) vor dem ersten Speichern wird eine Tagessicherung angelegt,
// 3) eine neuere Datenversion wird nicht überschrieben.
const { chromium } = require('playwright');
const tag = new Date().toLocaleDateString('sv');

async function lauf(b, { name, url, datei, ls, daten, klick }) {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let akt = JSON.parse(JSON.stringify(daten)), etag = 0; const puts = [];
  await p.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (m === 'PUT') puts.push({ u, body: r.request().postData() });
    if (u.includes(datei + '?')) return json({ eTag: 'e' + etag, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
    if (u.includes(datei + ':/content') && m === 'PUT') { akt = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (m === 'PUT') return json({ id: 'f' });
    if (u.includes('/children') && m === 'GET') return json({ value: [] });
    return json({ id: 'x', folder: {} });
  });
  await p.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(akt, null, 1) }));
  await p.addInitScript((ls) => { for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, JSON.stringify(v)); }, ls);
  await p.goto(url); await p.waitForTimeout(1500);
  await p.click(klick); await p.waitForTimeout(1500);
  const sich = puts.find((x) => x.u.includes('/Sicherung/') && x.u.includes(tag));
  const haupt = puts.filter((x) => x.u.includes(datei + ':/content'));
  const text = await p.innerText('body');
  await p.context().close();
  return { akt, sich, haupt, errs, text };
}

(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) ok = false; };

  const kal = (version) => ({ version, zukunft: { feld: 'bleibt' }, termine: [], verlauf: [], export: null,
    aufgaben: [{ id: 'a1', titel: 'Test-Aufgabe', faellig: tag, neuFeld: 'bleibt', angelegt: '2026-12-01T10:00:00Z', von: 'Peter' }] });
  const kls = { 'ka.token': { access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }, 'ka.ich': 'Peter', 'ka.cockpitTag': tag, 'ka.export': '0' };
  let r = await lauf(b, { name: 'Kalender', url: 'http://localhost:8780/kalender/#aufgaben', datei: 'kalender-daten.json', ls: kls, daten: kal(1), klick: '[data-erledigt="a1"]' });
  pruef('Kalender: gespeichert (' + r.haupt.length + 'x)', r.haupt.length >= 1 && JSON.stringify(r.akt).includes('erledigt'));
  pruef('Kalender: oberes Zusatzfeld erhalten', r.akt.zukunft?.feld === 'bleibt');
  pruef('Kalender: Zusatzfeld im Eintrag erhalten', JSON.stringify(r.akt).includes('"neuFeld":"bleibt"'));
  pruef('Kalender: Tagessicherung vorher', !!r.sich && JSON.parse(r.sich.body).aufgaben[0].neuFeld === 'bleibt');
  pruef('Kalender: keine JS-Fehler', !r.errs.length); if (r.errs.length) console.log(r.errs);
  r = await lauf(b, { name: 'Kalender v2', url: 'http://localhost:8780/kalender/#aufgaben', datei: 'kalender-daten.json', ls: kls, daten: kal(2), klick: '[data-erledigt="a1"]' });
  pruef('Kalender: neuere Datei nicht überschrieben', r.haupt.length === 0);
  pruef('Kalender: Hinweis „neu laden“', /neueren App-Version/.test(r.text));

  const fam = (version) => ({ version, zukunft: 1, routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [],
    listen: [{ id: 'l1', name: 'Einkauf', neuFeld: 'bleibt', punkte: [{ id: 'p1', text: 'Milch', erledigt: false, menge: '2 l' }] }] });
  const fls = { 'fa.token': { access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }, 'fa.ich': 'Peter' };
  r = await lauf(b, { name: 'Familie', url: 'http://localhost:8780/familie/#listen', datei: 'familie-daten.json', ls: fls, daten: fam(1), klick: '[data-punkt="l1|p1"]' });
  pruef('Familie: gespeichert', r.haupt.length === 1);
  pruef('Familie: Zusatzfelder erhalten', r.akt.zukunft === 1 && r.akt.listen[0].neuFeld === 'bleibt' && r.akt.listen[0].punkte[0].menge === '2 l');
  pruef('Familie: abgehakt', r.akt.listen[0].punkte[0].erledigt === true);
  pruef('Familie: Tagessicherung vorher', !!r.sich);
  pruef('Familie: keine JS-Fehler', !r.errs.length); if (r.errs.length) console.log(r.errs);
  r = await lauf(b, { name: 'Familie v2', url: 'http://localhost:8780/familie/#listen', datei: 'familie-daten.json', ls: fls, daten: fam(2), klick: '[data-punkt="l1|p1"]' });
  pruef('Familie: neuere Datei nicht überschrieben', r.haupt.length === 0);

  await b.close(); console.log(ok ? '\nDATENERHALT: BESTANDEN' : '\nDATENERHALT: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
