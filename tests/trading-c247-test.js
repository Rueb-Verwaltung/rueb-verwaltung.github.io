// C247 Trading: Regel, Einsatz, Tagebuch, Speichern, Kursdienst (alles gemockt, Daten erfunden). Testserver auf 8780, dann: node tests/trading-c247-test.js
const { chromium, devices } = require('playwright'); const path = require('path'), R = require('../trading/regel.js'), BILD = process.env.BILDER;
const heute = new Date().toLocaleDateString('sv'), tagVor = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv'); };
// Kursreihe: 200 ruhige Tage bei 100, Rückgang auf 90, letzter Tag nach Wunsch
const reihe = (ende, bis = 1) => { const c = [...Array(200).fill(100), 98, 96, 94, 92, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, ende]; return c.map((x, i) => ({ d: tagVor(c.length - 1 - i + bis), o: x, h: x + .5, l: x - .5, c: x })); };
(async () => {
  let ok = true; const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 500)); } };
  const D = (x) => ({ ...R.STANDARD, echt: false, trades: [], ...x }), T = (x) => ({ id: 'x', art: 'probe', auf: '2026-01-02', signal: '2026-01-01', einsatz: 50, hebel: 100, zu: '2026-01-05', erloes: 0, entnahme: 0, ...x });
  /* ---- Regel ---- */
  const kauf = R.lage(reihe(97)), nein = R.lage(reihe(91));
  pr('Umkehr nach Rückgang: kaufen', kauf.kaufen && R.anweisung(D(), kauf, false).was === 'kaufen', kauf);
  pr('Rückgang läuft noch: nicht kaufen, Schwelle genannt', !nein.kaufen && nein.kaufAb > 90 && R.anweisung(D(), nein, false).was === 'nichts', nein);
  pr('Ohne Rückgang kein Signal', !R.lage([...Array(215).fill(100), 101].map((x, i) => ({ d: String(i), o: x, h: x, l: x, c: x }))).kaufen);
  pr('Unter 10-Tage-Tief: verkaufen', R.anweisung(D({ trades: [T({ zu: null, erloes: null })] }), R.lage(reihe(85)), false).was === 'verkaufen');
  pr('Alte Kurse: nie ein Signal', R.anweisung(D(), kauf, true).was === 'keine' && R.zuAlt(tagVor(8), heute) && !R.zuAlt(tagVor(4), heute));
  pr('Zu wenige Kurse: kein Signal', R.lage(reihe(97).slice(-100)) === null);
  pr('Einsatz 5 % wächst und fällt mit', R.konto(D()).einsatz === 50 && R.konto(D({ start: 2000 })).einsatz === 100);
  pr('Knock-out kostet Einsatz und 1 €, Verkauf 2 € Gebühr', R.ergebnis(T({})) === -51 && R.ergebnis(T({ erloes: 152 })) === 100);
  const g = R.konto(D({ trades: [T({ erloes: 152, entnahme: 25 })] })); pr('Entnahme zählt nicht mehr zum Risikokapital', g.kapital === 1075 && g.entnommen === 25 && g.gesamt === 1100 && R.entnahme(D(), 100) === 25 && R.entnahme(D(), -5) === 0, g);
  pr('Stopp bei halbem Startkapital', R.anweisung(D({ trades: Array(10).fill(0).map(() => T({})) }), kauf, false).was === 'stopp');
  pr('Je Signal nur ein Trade', R.anweisung(D({ trades: [T({ signal: kauf.tag })] }), kauf, false).was === 'nichts');
  pr('Probe und echtes Geld getrennt', R.konto(D({ echt: true, trades: [T({})] })).kapital === 1000);
  /* ---- Kursdienst ---- */
  const w = await import('file://' + path.resolve(__dirname, '../kurse/worker.js')), S = 1767625200;   // 05.01.2026, 10 Uhr New York
  const roh = { chart: { result: [{ timestamp: [S - 86400 * 3, S], meta: { gmtoffset: -18000, currentTradingPeriod: { regular: { end: S + 21600 } } }, indicators: { quote: [{ open: [1, 2], high: [1, 2], low: [1, 2], close: [1, 2] }] } }] } };
  pr('Laufender Handelstag zählt nicht', w.tage(roh, (S + 3600) * 1000).length === 1 && w.tage(roh, (S + 21600 + 901) * 1000).length === 2);
  pr('Kursdienst: leere Antwort und fremder Pfad', w.tage({}).length === 0 && (await w.default.fetch(new Request('https://x.test/anders'))).status === 404);
  /* ---- Oberfläche ---- */
  const b = await chromium.launch(), od = { datei: null, etag: 0, puts: 0, sicherungen: 0, ordner: new Set(), kaputt: 0, konflikt: null, kurse: reihe(97), kursStatus: 200 };
  const ctx = await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, serviceWorkers: 'block', locale: 'de-DE', colorScheme: 'dark' });
  const json = (r, o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
  await ctx.route(/^https:/, async (r) => {
    const q = r.request(), u = decodeURIComponent(q.url()), m = q.method();
    if (u.includes('rueb-kurse')) return json(r, { tage: od.kurse }, od.kursStatus);
    if (u.includes('login.microsoftonline.com')) return json(r, { access_token: 'at', expires_in: 3600 });
    if (u.endsWith('/$batch')) return json(r, { responses: JSON.parse(q.postData()).requests.map((x) => ({ id: x.id, status: 200, body: { id: 'o' + x.id } })) });
    if (u.includes('/Sicherung/trading-')) { od.sicherungen++; return json(r, { id: 's' }); }
    if (u.includes('/contentStream')) return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: od.datei });
    if (u.includes('trading-daten.json')) {
      if (od.kaputt) return json(r, {}, od.kaputt);
      if (m === 'PUT') { if (od.konflikt) { od.datei = od.konflikt; od.konflikt = null; od.etag++; return json(r, {}, 412); } const im = q.headers()['if-match']; if (od.datei && im !== 'e' + od.etag) return json(r, {}, 412); od.datei = q.postData(); od.etag++; od.puts++; return json(r, { id: 't', eTag: 'e' + od.etag }); }
      return od.datei ? json(r, { id: 't', eTag: 'e' + od.etag }) : json(r, {}, 404);
    }
    if (m === 'POST') { od.ordner.add(JSON.parse(q.postData()).name); return json(r, { id: 'n' }, 201); }
    return od.ordner.has(u.replace(/\?.*/, '').split('/').pop()) ? json(r, { id: 'x' }) : json(r, {}, 404);
  });
  await ctx.addInitScript(() => localStorage.setItem('rb.token', JSON.stringify({ access: '', refresh: 'r', ablauf: 0 })));
  const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /Content Security/i.test(m.text())) errs.push(m.text()); });
  const auf = async () => { await p.goto('http://localhost:8780/trading/'); await p.waitForSelector('.signal, .leer h2'); }, bild = async (n) => { if (BILD) await p.screenshot({ path: `${BILD}/${n}.png`, fullPage: true }); }, weg = () => p.waitForSelector('#dlg', { state: 'hidden' });
  await auf(); pr('Anzeige „Kaufen“ mit Einsatz 50 €', (await p.innerText('.signal')).includes('Kaufen') && (await p.innerText('.signal')).includes('50,00'), await p.innerText('.signal')); await bild('kaufen');
  await p.click('#auf'); await p.fill('#f-einsatz', '100'); await p.click('#dlg [type=submit]'); pr('Mehr als 5 % wird abgelehnt', (await p.innerText('#grund')).includes('Einsatz') && od.puts === 0);
  await p.fill('#f-einsatz', '50'); await p.click('#dlg [type=submit]'); await weg(); pr('Kauf gespeichert', JSON.parse(od.datei).trades.length === 1 && od.puts === 1); await bild('halten');
  pr('Danach „Halten“', (await p.innerText('.signal h2')) === 'Halten');
  // Konflikt: anderes Gerät hat ein unbekanntes Feld ergänzt
  od.konflikt = JSON.stringify({ ...JSON.parse(od.datei), fremd: 7 });
  await p.click('#zu'); await p.fill('#f-erloes', '1.052'); await p.click('#dlg [type=submit]'); await weg(); let s = JSON.parse(od.datei);
  pr('Verkauf mit Tausenderpunkt ohne Komma, Entnahme 25 %, Konflikt zusammengeführt', s.fremd === 7 && s.trades[0].erloes === 1052 && s.trades[0].entnahme === 250 && s.trades.length === 1, s); pr('Tagessicherung angelegt', od.sicherungen === 1, od.sicherungen);
  pr('Kapital 1.750 €, kein zweiter Kauf am selben Signal', (await p.innerText('.zahlen')).includes('1.750,00') && (await p.isDisabled('#auf'))); await bild('tagebuch');
  await p.click('#einst'); await p.fill('#f-proz', '20'); await p.click('#dlg [type=submit]'); pr('Einsatz über 10 % gesperrt', (await p.innerText('#grund')).includes('Einsatz')); await p.click('#ab');
  od.kursStatus = 502; await auf(); pr('Kurse fehlen: kein Signal, Tagebuch bleibt', (await p.innerText('.signal h2')) === 'Kein Signal' && (await p.isDisabled('#auf')) && (await p.innerText('#inhalt')).includes('1.750,00')); od.kursStatus = 200;
  const vor = od.puts; od.kaputt = 500; await auf(); pr('OneDrive-Fehler sieht nicht aus wie „leer“', (await p.innerText('.leer h2')) === 'Nicht geladen' && !(await p.isVisible('#unten'))); od.kaputt = 0;
  const gut = od.datei; od.datei = '{kaputt'; await auf(); pr('Beschädigte Datei wird nicht überschrieben', (await p.innerText('.leer')).includes('beschädigt') && od.puts === vor);
  od.datei = JSON.stringify({ ...JSON.parse(gut), version: 9 }); od.etag++; await auf(); await p.click('#einst'); await p.click('#dlg [type=submit]'); await p.waitForFunction(() => document.getElementById('grund').textContent); pr('Neuere Datenversion wird nicht überschrieben', (await p.innerText('#grund')).includes('älter') && od.puts === vor);
  pr('Nichts läuft seitlich über', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); pr('Keine Skriptfehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'ALLES OK' : 'FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
