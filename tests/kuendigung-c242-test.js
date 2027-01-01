// C242: Kündigung im Büro eintragen, Pflichtfrage zu Real Cash, Posten endet in Real Cash (Plan, Rücklage, Real Cash)
// Excel und Real Cash sind nachgestellt, alle Daten erfunden. Bilder nach $BILDER, falls gesetzt.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  const bild = async (p, n) => { if (process.env.BILDER) await p.screenshot({ path: path.join(process.env.BILDER, n + '.png') }); };
  const serial = (i) => Date.parse(i + 'T00:00:00Z') / 864e5 + 25569;
  // Feste Uhr, damit Fristen und Beträge jeden Tag gleich geprüft werden
  const JETZT = new Date('2026-12-30T10:00:00');
  const K = ['Nr.', 'Bereich', 'Vertrag', 'Anbieter', 'Läuft bis', 'Kündigen bis', 'Betrag', 'Rhythmus', 'Kosten pro Jahr', 'Hinweis', 'Ablage'];
  const V = [
    ['V01', 'Freizeit', 'Tanzkurs, 2 Personen', 'Tanzschule Muster', serial('2027-06-30'), serial('2027-02-02'), 76, 'monatlich', '=K', '2 × 38 €. Verlängert sich.', ''],
    ['V02', 'Freizeit', 'Chor', 'Verein', 'offen', '', 10, 'monatlich', '=K', '', ''],
    ['V03', 'Freizeit', 'Altvertrag', 'Früher', serial('2026-11-30'), '', 5, 'monatlich', '=K', 'Gekündigt zum 30.11.2026 (vorher: läuft bis –, kündigen bis –).', '']];
  const T = { Vertraege: ['Verträge', K, V], Kredite: ['Kredite', ['Nr.', 'Vertrag', 'Ablage'], [['', '', '']]], Mietvertraege: ['Mietverträge', ['Nr.', 'Mieter', 'Ablage'], [['', '', '']]], ZuKlaeren: ['Zu klären', ['Nr.', 'Zahlung', 'Antwort'], [['', '', '']]], Beendet: ['Beendet', ['Nr.', 'Vertrag'], [['', '']]] };
  const wert = (z) => z.map((c) => (c === '=K' ? z[6] * 12 : typeof c === 'string' && c.startsWith("'") ? c.slice(1) : c));
  let rc = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8')), etag = 1, cockpit = null; const status = { version: 1, testmodus: false, todos: {}, protokoll: [] };
  const basis = { richtung: 'Abgang', art: 'Lastschrift', fixVariabel: 'variabel', kostenSparen: 'Kosten', konto: 'Girokonto', verursacher: 'Gemeinschaft', notiz: '' };
  rc.posten.push({ ...basis, id: 'tanz', bezeichnung: 'Tanzschule (Muster)', rhythmus: 'monatlich', tag: 1, betrag: 76, zukunft: 'bleibt' }, { ...basis, id: 'tanz2', bezeichnung: 'Tanzsport', rhythmus: 'monatlich', tag: 3, betrag: 0 },
    { ...basis, id: 'jahr', bezeichnung: 'Jahresbeitrag', rhythmus: 'jährlich', tag: 15, monat: 5, intervall: 1, betrag: 120, ende: '2027-12-31' });
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  await ctx.clock.setFixedTime(JETZT);
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), post = () => JSON.parse(r.request().postData());
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: post().requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    const el = { id: 'X1', name: 'Verträge Test.xlsx', file: {}, webUrl: 'https://office.test/x', parentReference: { path: '/drive/root:/Test/Mitgliedschaften' } };
    if (u.includes("/root/search(q='Verträge')")) return json({ value: [el] });
    const wb = /items\/X1\/workbook\/(.*)$/.exec(u);
    if (wb) {
      const t = T[/^tables\/([^/]+)\//.exec(wb[1])?.[1]];
      if (t && m === 'GET') return json({ address: `'${t[0]}'!A1:${String.fromCharCode(64 + t[1].length)}${t[2].length + 1}`, values: [t[1], ...t[2].map(wert)], formulas: [t[1], ...t[2]] });
      const ad = /range\(address='A(\d+):/.exec(wb[1]);
      if (ad && m === 'PATCH') { post().values[0].forEach((c, i) => { if (c !== null) V[+ad[1] - 2][i] = c; }); return json({}); }
      return json({}, 400);
    }
    if (/items\/X1\?/.test(u)) return json(el);
    if (u.includes('realcash-daten.json:/content') && m === 'PUT') { rc = post(); etag++; return json({ eTag: 'e' + etag }); }
    if (u.includes('scan-eingang.json') && m === 'PUT') { cockpit = post(); return json({ eTag: 'c' }); }
    if (m === 'PUT') return json({ eTag: 'x', id: 'f' });
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e' + etag, lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('/children') || u.includes('/me/m') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(rc) }));
  await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 36e5 }); for (const k of ['rc', 'rb', 'se']) localStorage.setItem(k + '.token', t); localStorage.setItem('se.konto', JSON.stringify({ name: 'Test', mail: 't@x.test' })); });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const buero = async () => { await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#vertraege'); await p.waitForSelector('[data-vt-such]'); };
  const meldung = () => p.innerText('body');
  const oeffnen = async (n) => { await p.click(`[data-vt-such] [data-vt="${n}"]`); await p.click('#vt-kuendigung'); };

  // 1. Büro: Liste und Pflichtangaben
  await buero(); let t = await p.innerText('#inhalt');
  pruef('Abgelaufener Vertrag steht extra und zählt nicht in der Summe', /Gekündigt und abgelaufen/i.test(t) && /beendet 30\.11\.2026/.test(t) && /1\.032,00/.test(t), t);
  await oeffnen(0); const vorher = JSON.stringify(V);
  await p.click('#vk-ok'); await p.waitForTimeout(200);
  pruef('Ohne Datum kein Eintrag', /Datum eintragen/.test(await meldung()) && JSON.stringify(V) === vorher);
  await p.fill('#vk-ende', '2027-01-31'); await p.click('#vk-ok'); await p.waitForTimeout(200);
  pruef('Ohne Antwort zu Real Cash kein Eintrag', /ob sich in Finanzen etwas ändert/.test(await meldung()) && JSON.stringify(V) === vorher);
  await p.click('[data-vk-rc="ja"]'); await bild(p, '1-kuendigung');
  // 2. Ja → Excel geschrieben, Real Cash öffnet den richtigen Posten
  await p.click('#vk-ok'); await p.waitForURL('**/realcash/**'); await p.waitForSelector('#fform');
  pruef('Excel: Laufzeitende, Frist geleert, Hinweis mit alten Terminen', V[0][4] === serial('2027-01-31') && V[0][5] === '' && V[0][9] === 'Gekündigt zum 31.01.2027 (vorher: läuft bis 30.06.2027, kündigen bis 02.02.2027). 2 × 38 €. Verlängert sich.' && V[0][8] === '=K', V[0]);
  pruef('Startseite mahnt die Frist nicht mehr', cockpit && !cockpit.eintraege.some((e) => e.id === 'v:V01'), cockpit);
  pruef('Real Cash: richtiger Posten mit Enddatum', (await p.inputValue('#f-bez')) === 'Tanzschule (Muster)' && (await p.inputValue('#f-ende')) === '2027-01-31');
  const vs = await p.innerText('#vorschau');
  pruef('Vorschau: letzte Zahlung 01.01., ab 01.02. +76 €', /letzte Zahlung am 01\.01\.2027/.test(vs) && /ab 01\.02\.2027: \+76,00/.test(vs), vs);
  pruef('Vor „Sichern“ ist nichts gespeichert', !rc.posten.find((x) => x.id === 'tanz').ende);
  await p.locator('#f-ende').scrollIntoViewIfNeeded(); await bild(p, '2-realcash');
  await p.click('#fform [type="submit"]'); await p.waitForTimeout(1500);
  const x = rc.posten.find((q) => q.id === 'tanz');
  pruef('Gespeichert, unbekanntes Feld bleibt', x.ende === '2027-01-31' && x.betrag === 76 && x.zukunft === 'bleibt', x);
  pruef('Plan zeigt „endet 31.01.2027“', /endet 31\.01\.2027/.test(await p.innerText('main')));
  // 3. Rechnung
  const r = await p.evaluate(() => {
    const zahl = (j, id) => buchungen(j).filter((q) => q.p.id === id).map((q) => isoDatum(q.datum)), tanz = S.daten.posten.find((q) => q.id === 'tanz'), jahr = S.daten.posten.find((q) => q.id === 'jahr');
    const d = structuredClone(S.daten), ohne = structuredClone(S.daten); ohne.posten = ohne.posten.filter((q) => q.id !== 'tanz');
    const nurJahr = structuredClone(S.daten); nurJahr.posten = [structuredClone(jahr)];
    const summe = (j) => kalenderRoh(jahr.konto, j, nurJahr).tage.reduce((s, q) => s + q.zufuehrung, 0);
    const ue = structuredClone(S.daten); ue.posten = [{ ...tanz, konto: 'Haushaltskonto' }, { id: 'u', richtung: 'Übertrag', bezeichnung: 'Ü', rhythmus: 'monatlich', tag: 1, betragAuto: true, konto: 'Girokonto', zielkonto: 'Haushaltskonto' }];
    return { t27: zahl(2027, 'tanz'), t28: zahl(2028, 'tanz'), j27: zahl(2027, 'jahr'), j28: zahl(2028, 'jahr'), jan: monatswert(tanz, d, new Date(2027, 0, 31)), feb: monatswert(tanz, d, new Date(2027, 1, 1)), diffHeute: uebersicht(ohne).rc - uebersicht(d).rc,
      r27: summe(2027), r28: summe(2028), uebertrag: buchungen(2027, ue).filter((q) => q.p.id === 'u' && q.betrag > 0).length, end: kalender(tanz.konto, 2027, ohne).ende - kalender(tanz.konto, 2027, d).ende,
      schalt: isoDatum(letzteZahlung({ rhythmus: 'monatlich', tag: 31, ende: '2027-02-28' })), kurz: isoDatum(letzteZahlung({ rhythmus: 'monatlich', tag: 15, ende: '2027-01-10' })), drei: isoDatum(letzteZahlung({ rhythmus: 'jährlich', tag: 1, monat: 6, intervall: 3, bezugsjahr: 2024, ende: '2029-12-31' })) };
  });
  pruef('Nur noch die Januar-Zahlung', JSON.stringify(r.t27) === '["2027-01-01"]' && !r.t28.length && Math.abs(r.end - 76) < 0.01, r);
  pruef('Bis 31.01. zählt der Betrag, ab 01.02. nicht mehr', r.jan === 76 && r.feb === 0 && Math.abs(r.diffHeute - 76) < 0.01, r);
  pruef('Jährlich: letzte Zahlung 2027, Rücklage nur bis dahin', r.j27.length === 1 && !r.j28.length && Math.abs(r.r27 - 50) < 0.01 && r.r28 === 0, r);
  pruef('Übertrag aufs Zielkonto endet mit dem Posten', r.uebertrag === 1, r);
  pruef('Letzte Zahlung: Monatsende, Vormonat, alle 3 Jahre', r.schalt === '2027-02-28' && r.kurz === '2026-12-15' && r.drei === '2027-06-01', r);
  // 4. Ab Februar fällt der Betrag heraus
  await p.goto('about:blank'); await p.goto('http://localhost:8780/realcash/#plan'); await p.waitForTimeout(1500);
  await ctx.clock.setFixedTime(new Date('2027-02-01T10:00:00')); await p.evaluate(() => render()); await p.waitForTimeout(300);
  pruef('Am 01.02.: „beendet“, Real Cash 76 € höher als mit Vertrag', /beendet 31\.01\.2027/.test(await p.innerText('main')) && await p.evaluate(() => { const d = structuredClone(S.daten); delete d.posten.find((q) => q.id === 'tanz').ende; return Math.abs(uebersicht().rc - uebersicht(d).rc - 76) < 0.01; }));
  await ctx.clock.setFixedTime(JETZT);
  // 5. Zurücknehmen
  await buero(); pruef('Büro zeigt „gekündigt zum 31.01.2027“', /gekündigt zum 31\.01\.2027/.test(await p.innerText('#inhalt'))); await bild(p, '3-liste');
  await oeffnen(0); await p.fill('#vk-ende', ''); await p.click('[data-vk-rc="ja"]'); await p.click('#vk-ok'); await p.waitForURL('**/realcash/**'); await p.waitForSelector('#fform');
  pruef('Zurückgenommen: alte Termine und Hinweis wieder da', V[0][4] === serial('2027-06-30') && V[0][5] === serial('2027-02-02') && /^'?2 × 38 €\. Verlängert sich\.$/.test(V[0][9]), V[0]);
  await p.click('#fform [type="submit"]'); await p.waitForTimeout(1200);
  pruef('Real Cash: Enddatum wieder weg', !('ende' in rc.posten.find((q) => q.id === 'tanz')));
  // 6. Nein → Real Cash bleibt; nicht eindeutig → Auswahl
  const rcVor = JSON.stringify(rc); await buero(); await oeffnen(1); await p.fill('#vk-ende', '2027-03-31'); await p.click('[data-vk-rc="nein"]'); await p.click('#vk-ok'); await p.waitForTimeout(1200);
  pruef('Nein: Excel geändert, Real Cash unberührt, bleibt im Büro', /^Gekündigt zum 31\.03\.2027 \(vorher: läuft bis offen, kündigen bis –\)\.$/.test(V[1][9]) && JSON.stringify(rc) === rcVor && p.url().includes('scan-eingang'), V[1]);
  await oeffnen(1); await p.click('[data-vk-rc="ja"]'); await p.click('#vk-ok'); await p.waitForURL('**/realcash/**'); await p.waitForSelector('#veform');
  pruef('Kein passender Posten: Auswahl statt Raten', /Welcher Posten endet/.test(await p.innerText('#dlg')) && (await p.locator('[data-ve]').count()) > 5); await bild(p, '4-auswahl');
  await p.click('[data-ve="tanz2"]'); await p.waitForSelector('#fform'); pruef('Gewählter Posten öffnet mit Enddatum', (await p.inputValue('#f-ende')) === '2027-03-31' && (await p.inputValue('#f-bez')) === 'Tanzsport');
  // 7. Testmodus
  status.testmodus = true; await buero(); const v7 = JSON.stringify(V); await oeffnen(0); await p.fill('#vk-ende', '2027-01-31'); await p.click('[data-vk-rc="ja"]'); await p.click('#vk-ok'); await p.waitForTimeout(400);
  pruef('Testmodus: nichts geschrieben', JSON.stringify(V) === v7 && p.url().includes('scan-eingang'));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nKündigung C242: BESTANDEN' : '\nKündigung C242: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch: ' + e.message); process.exit(1); });
