// C38-Rest: Sprachbefehle Frist, Vertrag, Zählerstand, „Was steht heute an?“ (Vorlesen)
const { chromium, devices } = require('playwright');
const tag = new Date().toLocaleDateString('sv');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', info); } };
  let fam = { version: 1, listen: [], routinen: [], vertraege: [], darlehen: [], zaehler: [{ id: 'z1', name: 'Strom Wohnung VS', einheit: 'kWh', staende: [] }, { id: 'z2', name: 'Wasser Stockach', staende: [] }], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [] }, etag = 0;
  const eingang = {};
  const cockpitKal = { format: 'rueb-cockpit', version: 1, eintraege: [
    { id: 'a', art: 'termin', titel: 'Zahnarzt', datum: tag, zeit: '09:30', person: 'Peter' },
    { id: 'b', art: 'aufgabe', titel: 'Bio rausstellen', datum: tag, zeit: '19:00', person: 'Peter & Jana' },
    { id: 'c', art: 'termin', titel: 'Yoga', datum: tag, zeit: '18:00', person: 'Jana' },
    { id: 'd', art: 'aufgabe', titel: 'Alt', datum: '2026-01-01', person: 'Peter', ueberfaellig: true }],
    zurufe: [{ id: 'z', titel: 'Reifen wechseln', an: 'Peter', von: 'Jana' }] };
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => {
    window.__gesagt = [];
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, getVoices() { return [{ lang: 'de-DE', name: 'Anna' }]; }, speak(u) { window.__gesagt.push(u); } } });
    const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
    for (const k of ['ka', 'fa', 'rb', 'se']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true');
  });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('familie-daten.json?')) return json({ eTag: 'e' + etag, '@microsoft.graph.downloadUrl': 'https://dl.test/f' });
    if (u.includes('familie-daten.json:/content') && m === 'PUT') { fam = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (u.includes('Familie App/Eingang/') && m === 'PUT') { eingang[u.split('Eingang/')[1].split(':')[0]] = r.request().postData(); return json({ id: 'v' }); }
    if (u.includes('Familie App/Eingang/') && m === 'DELETE') { delete eingang[u.split('Eingang/')[1]]; return r.fulfill({ status: 204 }); }
    if (u.includes('Familie App/Eingang:/children')) return json({ value: Object.keys(eingang).map((n) => ({ name: n, file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/e/' + encodeURIComponent(n) })) });
    if (u.includes('Rüb Cockpit/kalender.json:/content') && m === 'GET') return json(cockpitKal);
    if (u.includes('Rüb Cockpit/familie.json:/content') && m === 'GET') return json({ format: 'rueb-cockpit', eintraege: [] });
    if (m === 'PUT') return json({ id: 'f' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({ id: 'x', folder: {} });
  });
  await ctx.route('https://dl.test/f', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(fam) }));
  await ctx.route('https://dl.test/e/**', (r) => r.fulfill({ contentType: 'application/json', body: eingang[decodeURIComponent(r.request().url().split('/e/')[1])] || '{}' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => {
    const v = (t) => RB_SPRACHE.verstehen(t), d = (s) => RB_SPRACHE.datumAus(s, new Date(2026, 11, 14));
    return { frist: v('Frist Steuererklärung bis 31. Juli'), frist2: v('Grundsteuer muss bis Ende Februar bezahlt sein'), fristX: v('Frist Reifen bis irgendwann'),
      vertrag: v('Vertrag Handy Telekom 25 Euro monatlich'), vertrag2: v('Neuer Vertrag Haftpflicht 89,50 € jährlich'),
      z: v('Zählerstand Strom 12.345'), z2: v('Zählerstand Wasser 345,6 Kubikmeter'), vor: v('Was steht heute an?'), vor2: v('was ist heute los'),
      alt: [v('Milch auf die Einkaufsliste').art, v('Sag Jana, Brot holen').art, v('Steuer erledigt').art, v('Morgen 10 Uhr Zahnarzt').art],
      d: [d('31. Juli'), d('31.7.'), d('5.1.2027'), d('Ende Februar'), d('in 2 Wochen'), d('morgen'), d('30. Februar'), d('1. Dezember')] };
  });
  pruef('Frist „bis 31. Juli“', r.frist.art === 'frist' && r.frist.titel === 'Steuererklärung' && r.frist.datum === `${new Date().getFullYear() + (new Date() > new Date(new Date().getFullYear(), 6, 31) ? 1 : 0)}-07-31`, r.frist);
  pruef('Frist „muss bis Ende Februar bezahlt sein“', r.frist2.art === 'frist' && r.frist2.titel === 'Grundsteuer' && /-02-2[89]$/.test(r.frist2.datum), r.frist2);
  pruef('Frist ohne Datum: kein Speichern', r.fristX.art === 'frist' && !r.fristX.datum && /nicht erkannt/.test(r.fristX.text), r.fristX);
  pruef('Vertrag mit Betrag monatlich', r.vertrag.art === 'vertrag' && r.vertrag.name === 'Handy Telekom' && r.vertrag.betrag === 25 && r.vertrag.intervall === 'monat', r.vertrag);
  pruef('Vertrag 89,50 € jährlich', r.vertrag2.name === 'Haftpflicht' && r.vertrag2.betrag === 89.5 && r.vertrag2.intervall === 'jahr', r.vertrag2);
  pruef('Zählerstand Strom 12.345', r.z.art === 'zaehlerstand' && r.z.zaehler === 'Strom' && r.z.wert === '12.345', r.z);
  pruef('Zählerstand Wasser 345,6', r.z2.zaehler === 'Wasser' && r.z2.wert === '345,6', r.z2);
  pruef('Vorlesen erkannt (2 Formen)', r.vor.art === 'vorlesen' && r.vor2.art === 'vorlesen');
  pruef('Bisherige Befehle unverändert', r.alt.join() === 'liste,zuruf,abhaken,eintrag', r.alt);
  pruef('Datumsleser', JSON.stringify(r.d) === JSON.stringify(['2027-07-31', '2027-07-31', '2027-01-05', '2027-02-28', '2026-12-28', '2026-12-15', null, '2027-12-01']), r.d);
  // Vorlesen
  await p.click('#rb-mikro'); await p.fill('#rb-text', 'Was steht heute an?'); await p.dispatchEvent('#rb-text', 'input');
  pruef('Knopf heißt „Vorlesen“', (await p.innerText('#rb-ok')) === 'Vorlesen');
  await p.click('#rb-ok'); await p.waitForTimeout(800);
  const gesagt = await p.evaluate(() => window.__gesagt.map((u) => [u.text, u.lang, u.voice && u.voice.name]));
  pruef('Vorgelesen auf Deutsch, nur Peters Einträge, sortiert', gesagt.length === 1 && gesagt[0][1] === 'de-DE' && gesagt[0][2] === 'Anna' && /stehen 2 Sachen an\. 9 Uhr 30: Zahnarzt\. 19 Uhr: Bio rausstellen\. Eine Aufgabe ist überfällig\. Ein offener Zuruf: Reifen wechseln\./.test(gesagt[0][0]) && !/Yoga/.test(gesagt[0][0]), gesagt);
  pruef('Text steht auch im Fenster', /Zahnarzt/.test(await p.innerText('#rb-vers')));
  await p.click('#rb-zu');
  // Speichern: Frist und Zählerstand landen in Familie
  for (const t of ['Frist Steuererklärung bis 31. Juli', 'Zählerstand Strom 12.345', 'Zählerstand Gas 777', 'Vertrag Handy Telekom 25 Euro monatlich']) {
    await p.click('#rb-mikro'); await p.fill('#rb-text', t); await p.dispatchEvent('#rb-text', 'input'); await p.click('#rb-ok'); await p.waitForTimeout(700);
  }
  pruef('4 Dateien im Familie-Eingang', Object.keys(eingang).length === 4, Object.keys(eingang));
  await p.goto('http://localhost:8780/familie/#haus'); await p.waitForTimeout(3500);
  const st = fam.zaehler.find((z) => z.id === 'z1');
  pruef('Strom-Stand beim vorhandenen Zähler', st.staende.length === 1 && st.staende[0].wert === '12.345' && st.staende[0].datum === tag, st);
  pruef('Unbekannter Zähler „Gas“ neu angelegt', fam.zaehler.some((z) => z.name === 'Gas' && z.staende[0].wert === '777'), fam.zaehler);
  pruef('Frist übernommen', fam.fristen.some((f) => f.titel === 'Steuererklärung' && /-07-31$/.test(f.datum)), fam.fristen);
  pruef('Vertrag übernommen', fam.vertraege.some((v) => v.name === 'Handy Telekom' && v.betrag === '25' && v.intervall === 'monat'), fam.vertraege);
  pruef('Eingang geleert', Object.keys(eingang).length === 0, Object.keys(eingang));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC38: BESTANDEN' : '\nC38: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
