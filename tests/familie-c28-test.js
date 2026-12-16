// C28 Familie/Haus: Angebotsvergleich Handwerker – Wertungspreis, Positionen nachrechnen, Lücken, Risiken, Empfehlung, Bindefrist auf die Startseite
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('    ', JSON.stringify(i).slice(0, 700)); } };
  const bald = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
  let daten = { version: 1, listen: [], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], maengel: [], tagebuch: [], unbekannt: { bleibt: true },
    angebote: [
      { id: 'a1', gewerk: 'Elektro', firma: 'Firma A', netto: '10000', mwst: '19', nachlass: '0', skonto: '2', gewaehrleistung: '5', vertrag: 'BGB', status: 'offen', gueltigBis: bald,
        positionen: 'Steckdose; 40; Stk; 50\nZählerschrank; 1; psch; 4000\nLeitungen; 1; psch; 4000' },
      { id: 'a2', gewerk: 'Elektro', firma: 'Firma B', netto: '9000', mwst: '19', gewaehrleistung: '2', anzahlung: '30', vertrag: 'BGB', status: 'offen',
        positionen: 'Steckdose; 40; Stk; 45\nZählerschrank; 1; psch; 4100\nLeitungen; 1; psch; 3000' },
      { id: 'a3', gewerk: 'Elektro', firma: 'Firma C', netto: '9800', mwst: '19', gewaehrleistung: '5', eventual: '500', status: 'offen',
        positionen: 'Steckdose; 40; Stk; 55\nZählerschrank; 1; psch; 3900\nLeitungen; 1; psch; 3700' },
      { id: 'a4', gewerk: 'Dach', firma: 'Dachdecker X', netto: '20000', gewaehrleistung: '4', vertrag: 'VOB', gueltigBis: '2020-01-01', status: 'offen' },
    ] };
  const ctx = await b.newContext({ ...devices['iPhone 13'] }); let et = 1, cockpit = null;
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('familie-daten.json') && m === 'GET') return json({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
    if (u.includes('familie-daten.json') && m === 'PUT') { daten = JSON.parse(r.request().postData()); et++; return json({ eTag: 'e' + et }); }
    if (m === 'PUT' && /cockpit/i.test(u)) { cockpit = JSON.parse(r.request().postData()); return json({ id: 'c' }); }
    if (m === 'PUT') return json({ id: 'x' });
    return json({ value: [] }, u.includes('children') ? 200 : 404); });
  await ctx.route('https://dl.test/d', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.addInitScript(() => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#haus'); await p.waitForTimeout(2500);
  const t = await p.textContent('main');
  pr('Haus: Karte Angebote mit Gewerken', /Angebote/.test(t) && (await p.$$('[data-ang-gewerk]')).length === 2, t.slice(0, 400));

  const v = await p.evaluate(() => { const x = angVergleich(S.daten.angebote.filter((a) => a.gewerk === 'Elektro')); return { empf: x.empfehlung, r: x.r.map((y) => ({ f: y.a.firma, w: Math.round(y.wertung), rot: y.rot, gelb: y.gelb })), m: x.matrix.length }; });
  const by = Object.fromEntries(v.r.map((x) => [x.f, x]));
  pr('Wertungspreis A: brutto minus 2 % Skonto', by['Firma A'].w === Math.round(10000 * 1.19 * 0.98), by['Firma A']);
  pr('Wertungspreis C: Eventualposten brutto dazu', by['Firma C'].w === Math.round(9800 * 1.19 + 500 * 1.19), by['Firma C']);
  pr('B: Gewährleistung 2 J. und Vorauszahlung rot', by['Firma B'].rot.some((s) => /Gewährleistung nur 2/.test(s)) && by['Firma B'].rot.some((s) => /Vorauszahlung 30/.test(s)), by['Firma B'].rot);
  pr('B: Rechenfehler erkannt (Positionen 8.900 statt 9.000)', by['Firma B'].rot.some((s) => /Positionen ergeben 8\.900/.test(s)), by['Firma B'].rot);
  pr('A: Positionen stimmen, keine roten Punkte', !by['Firma A'].rot.length, by['Firma A'].rot);
  pr('Empfehlung: A trotz günstigerem B', /Empfehlung: Firma A/.test(v.empf) && /Firma B ist günstiger/.test(v.empf), v.empf);
  const d = await p.evaluate(() => { const x = angVergleich(S.daten.angebote.filter((a) => a.gewerk === 'Dach')); return { e: x.empfehlung, g: x.r[0].gelb, rot: x.r[0].rot }; });
  pr('Dach: VOB 4 J. nur gelb, Bindefrist abgelaufen, drei Angebote fehlen', !d.rot.length && d.g.some((s) => /VOB\/B: 4 Jahre/.test(s)) && d.g.some((s) => /Bindefrist abgelaufen/.test(s)) && /2 fehlen/.test(d.e), d);

  await p.click('[data-ang-gewerk="Elektro"]'); await p.waitForTimeout(500);
  const dt = await p.textContent('#dlg');
  pr('Vergleich: Empfehlung, Positions-Tabelle, Differenz in %', /Empfehlung: Firma A/.test(dt) && (await p.$$('.ang-tab tbody tr')).length === 3 && /\+.*€ \(/.test(dt), dt.slice(0, 500));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c28-vergleich.png' });
  // Angebot dazu: Lücke
  await p.click('#ang-neu'); await p.waitForTimeout(400);
  pr('Neues Angebot: Gewerk vorbelegt', (await p.inputValue('#f-gewerk')) === 'Elektro');
  await p.fill('#f-firma', 'Firma D'); await p.fill('#f-netto', '2000'); await p.fill('#f-positionen', 'Steckdose; 40; Stk; 50');
  await p.click('#fform [type=submit]'); await p.waitForTimeout(1500);
  pr('Gespeichert, andere Daten bleiben', daten.angebote.length === 5 && daten.angebote.find((a) => a.firma === 'Firma D').gewaehrleistung === '5' && daten.unbekannt.bleibt, daten.angebote.map((a) => a.firma));
  const luecke = await p.evaluate(() => angVergleich(S.daten.angebote.filter((a) => a.gewerk === 'Elektro')).r.find((x) => x.a.firma === 'Firma D').gelb);
  pr('Lücke erkannt: Zählerschrank fehlt bei D', luecke.some((s) => /Fehlt im Angebot: .*Zählerschrank/.test(s)), luecke);
  // Status beauftragt
  await p.click('[data-ang-gewerk="Elektro"]'); await p.waitForTimeout(400);
  await p.click('[data-ang="a1"]'); await p.waitForTimeout(400); await p.selectOption('#f-status', 'beauftragt'); await p.click('#fform [type=submit]'); await p.waitForTimeout(1500);
  pr('Beauftragt in Übersicht', /beauftragt: Firma A/.test(await p.textContent('main')));
  await p.waitForTimeout(3500);
  pr('Bindefrist offener Angebote auf die Startseite', !cockpit || !cockpit.eintraege.some((e) => e.id === 'a:a1'), cockpit && cockpit.eintraege.map((e) => e.titel));
  const ck = await p.evaluate(() => cockpitDaten().eintraege.map((e) => e.id));
  pr('Bindefrist: beauftragtes Angebot nicht mehr erinnert, abgelaufenes nicht', !ck.includes('a:a1') && !ck.includes('a:a4'), ck);
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC28: BESTANDEN' : '\nC28: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
