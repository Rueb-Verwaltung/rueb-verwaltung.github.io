// C81: Miete vom Jobcenter (Buchungstext ohne „Miete“) wird dem richtigen Mietposten zugeordnet; genaue Beträge zuerst
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  const basis = { art: 'Überweisung', rhythmus: 'monatlich', tag: 3, fixVariabel: '-', kostenSparen: '-', konto: 'Girokonto', verursacher: 'Gemeinschaft', notiz: '' };
  daten.posten.push({ ...basis, id: 'mieteEG', richtung: 'Zugang', bezeichnung: 'Pestalozzistr. 41 - Miete EG', betrag: 850 }, { ...basis, id: 'mieteOG', richtung: 'Zugang', bezeichnung: 'Pestalozzistr. 41 - Miete 1. OG', betrag: 800 });
  let etag = 1; const cockpits = [];
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('realcash-daten.json:/content') && m === 'PUT') { daten = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (u.includes('realcash.json:/content') && m === 'PUT') { cockpits.push(JSON.parse(r.request().postData())); return json({ eTag: 'x', id: 'c' }); }
    if (m === 'PUT') return json({ eTag: 'x', id: 'f' });
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e' + etag, lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'rb']) localStorage.setItem(k + '.token', t); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/realcash/#kalender'); await p.waitForTimeout(2000);
  const kopf = 'Buchung;Auftraggeber/Empfänger;Verwendungszweck;Saldo;Betrag';
  const ab = (rows) => p.evaluate((t) => { const e = abgleichen(kontoauszugLesen(t), 'Girokonto'); const f = (l) => l.filter((x) => /^miete/.test(x.p.p.id)).map((x) => [x.p.p.id, x.b ? x.b.betrag : null]); return { passt: f(e.passt), abw: f(e.abweichend), fehlt: f(e.fehlt) }; }, [kopf, ...rows].join('\n'));
  // 1. Jobcenter zahlt weniger (KdU gekürzt), Wolf zahlt genau: Jobcenter-Zahlung gehört zur EG-Miete, nicht zum 1. OG
  let r = await ab(['20.01.2027;Online Shop;Bestellung;5.000,00;-54,99', '04.01.2027;Wolf Alexander;Januar;5.054,99;800,00', '30.12.2026;Bundesagentur fuer Arbeit Jobcenter;KdU 01.2027 BG 12345;4.254,99;790,00']);
  pruef('Wolf 800 € genau → 1. OG; Jobcenter 790 € → EG mit Abweichung', JSON.stringify(r.passt) === '[["mieteOG",800]]' && JSON.stringify(r.abw) === '[["mieteEG",790]]' && !r.fehlt.length, r);
  // 2. Reihenfolge der Posten egal: genauer Betrag wird nicht von einer Abweichung verdrängt
  r = await ab(['20.01.2027;Online Shop;Bestellung;5.000,00;-54,99', '30.12.2026;Jobcenter Schwarzwald-Baar;Leistungen SGB II Unterkunft;4.254,99;800,00', '04.01.2027;Noce;Miete;5.054,99;850,00']);
  pruef('Beide genau: Jobcenter 800 € → 1. OG, 850 € → EG', JSON.stringify(r.passt.sort()) === '[["mieteEG",850],["mieteOG",800]]', r);
  // 3. Fremde Gutschrift ohne Mietbezug wird nicht als Miete gewertet
  r = await ab(['20.01.2027;Online Shop;Erstattung;5.000,00;820,00', '04.01.2027;Wolf Alexander;Januar;5.054,99;800,00', '02.01.2027;Bank;Abschluss;4.254,99;-5,00']);
  pruef('Erstattung 820 € ohne Mietbezug → EG fehlt (kein falscher Treffer)', JSON.stringify(r.fehlt) === '[["mieteEG",null]]' && !r.abw.length, r);
  // 4. Mietprüfung: Hinweis „60 € zu wenig“ für EG
  await p.evaluate((t) => kontoauszugZeigen('Girokonto', kontoauszugLesen(t), 'x.csv'), [kopf, '20.01.2027;Online Shop;Bestellung;5.000,00;-54,99', '04.01.2027;Wolf Alexander;Januar;5.054,99;800,00', '30.12.2026;Bundesagentur fuer Arbeit Jobcenter;KdU 01.2027;4.254,99;790,00'].join('\n')); await p.waitForTimeout(300);
  const ls = await p.evaluate(() => LS.get('mietPruefung', {}));
  pruef('Mietprüfung merkt EG Januar 2027: Soll 850, Ist 790', ls['mieteEG@2027-01'] && ls['mieteEG@2027-01'].ist === 790 && !ls['mieteOG@2027-01'], ls);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close();
  console.log(ok ? '\nC81: BESTANDEN' : '\nC81: FEHLER'); process.exit(ok ? 0 : 1);
})();
