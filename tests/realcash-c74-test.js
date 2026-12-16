// C74: Staffelmiete im Plan, Mieteingang gegen Soll prüfen, nur Abweichungen als Hinweis auf die Startseite
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  daten.posten.push({ id: 'mieteA', richtung: 'Zugang', bezeichnung: 'Mieteinnahme Wohnung A', betrag: 1000, art: 'Überweisung', rhythmus: 'monatlich', tag: 3, fixVariabel: '-', kostenSparen: '-', konto: 'Girokonto', verursacher: 'Gemeinschaft', notiz: '',
    staffel: [{ ab: '2026-11-01', betrag: 1050 }] });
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
  // Plan folgt der Staffel
  const plan = await p.evaluate(() => buchungen(2026).filter((x) => x.p.id === 'mieteA').map((x) => [x.datum.getMonth() + 1, x.betrag]));
  pruef('Plan: Oktober 1.000 €, ab November 1.050 €', JSON.stringify(plan.slice(9)) === JSON.stringify([[10, 1000], [11, 1050], [12, 1050]]), plan);
  // Auszug: im November nur 1.000 € eingegangen
  const kopf = 'Buchung;Auftraggeber/Empfänger;Verwendungszweck;Saldo;Betrag';
  const csv1 = [kopf, '25.11.2026;Online Shop;Bestellung;5.000,00;-54,99', '04.11.2026;Mieter A;Miete November;5.054,99;1.000,00', '03.10.2026;Mieter A;Miete Oktober;4.054,99;1.000,00'].join('\n');
  await p.evaluate((t) => kontoauszugZeigen('Girokonto', kontoauszugLesen(t), 'x.csv'), csv1); await p.waitForTimeout(300);
  const h1 = await p.evaluate(() => ({ ls: LS.get('mietPruefung', {}), cockpit: VERBUND.cockpit().eintraege.filter((e) => /^miete-/.test(e.id)).map((e) => e.titel) }));
  pruef('November: 50 € zu wenig gemerkt, Oktober ohne Hinweis', Object.keys(h1.ls).length === 1 && Object.keys(h1.ls)[0] === 'mieteA@2026-11' && h1.ls['mieteA@2026-11'].soll === 1050 && h1.ls['mieteA@2026-11'].ist === 1000, h1.ls);
  pruef('Startseite: „Miete prüfen: … November 2026 – 50,00 € zu wenig“', h1.cockpit.length === 1 && /Miete prüfen: Mieteinnahme Wohnung A November 2026 – 50,00\s€ zu wenig/.test(h1.cockpit[0]), h1.cockpit);
  await p.waitForTimeout(4600);
  pruef('Cockpit-Datei nach dem Abgleich neu geschrieben, mit Hinweis', cockpits.some((c) => c.eintraege.some((e) => /Miete prüfen/.test(e.titel))), cockpits.length);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // Neuer Auszug: Differenz nachgezahlt bzw. volle Miete → Hinweis verschwindet
  const csv2 = [kopf, '04.11.2026;Mieter A;Miete November;5.054,99;1.050,00', '28.11.2026;Online Shop;Bestellung;5.000,00;-54,99'].join('\n');
  await p.evaluate((t) => kontoauszugZeigen('Girokonto', kontoauszugLesen(t), 'y.csv'), csv2); await p.waitForTimeout(300);
  const h2 = await p.evaluate(() => VERBUND.cockpit().eintraege.filter((e) => /^miete-/.test(e.id)).length);
  pruef('Volle Miete gefunden: Hinweis weg', h2 === 0, h2);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // Formular: Staffel ansehen und ergänzen
  await p.evaluate(() => formular(S.daten.posten.find((x) => x.id === 'mieteA'))); await p.waitForTimeout(400);
  const feld = await p.inputValue('#f-staffel');
  pruef('Formular zeigt Staffel „01.11.2026 1.050“', /01\.11\.2026 1\.050/.test(feld), feld);
  await p.fill('#f-staffel', feld + '\n01.01.2028 1100,00'); await p.waitForTimeout(200);
  pruef('Vorschau nennt die Staffel', /ab 01\.01\.2028 1\.100,00/.test(await p.textContent('#vorschau')), await p.textContent('#vorschau'));
  await p.fill('#f-staffel', 'Januar 1100'); await p.click('#fform [type="submit"]'); await p.waitForTimeout(400);
  pruef('Fehlerhafte Staffel wird nicht gespeichert', await p.isVisible('#f-staffel') && !daten.posten.find((x) => x.id === 'mieteA').staffel.some((s) => s.betrag === 1100));
  await p.fill('#f-staffel', '01.11.2026 1.050,00\n01.01.2028 1100,00'); await p.click('#fform [type="submit"]'); await p.waitForTimeout(1800);
  const gesp = daten.posten.find((x) => x.id === 'mieteA');
  pruef('Gespeichert: zwei Stufen, Grundbetrag bleibt', JSON.stringify(gesp.staffel) === JSON.stringify([{ ab: '2026-11-01', betrag: 1050 }, { ab: '2028-01-01', betrag: 1100 }]) && gesp.betrag === 1000, gesp);
  const ohne = await p.evaluate(() => bereinigen({ ...S.daten.posten.find((x) => x.id === 'mieteA'), rhythmus: 'jährlich' }).staffel);
  pruef('Bei jährlichem Posten fällt die Staffel weg', ohne === undefined, ohne);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC74: BESTANDEN' : '\nC74: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
