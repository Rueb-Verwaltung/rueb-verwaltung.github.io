// C27 Familie/Haus: Briefe an Mieter – Fristen nach §§ 556, 558, 558b BGB, Brieftext, Merken in der OneDrive-Datei; keine Mieterdaten im Code
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('    ', JSON.stringify(i).slice(0, 600)); } };
  let daten = { version: 1, listen: [], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], maengel: [], tagebuch: [], unbekannt: { bleibt: true } };
  const ctx = await b.newContext({ ...devices['iPhone 13'] }); let et = 1;
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('familie-daten.json') && m === 'GET') return json({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
    if (u.includes('familie-daten.json') && m === 'PUT') { daten = JSON.parse(r.request().postData()); et++; return json({ eTag: 'e' + et }); }
    if (m === 'PUT') return json({ id: 'x' });
    return json({ value: [] }, u.includes('children') ? 200 : 404); });
  await ctx.route('https://dl.test/d', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.addInitScript(() => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#haus'); await p.waitForTimeout(2500);
  pr('Haus: Karte „Briefe an Mieter“ mit drei Vorlagen', (await p.$$('[data-vorlage]')).length === 4, await p.innerText('main'));

  // Rechenregeln direkt
  const r = await p.evaluate(() => ({
    e1: erhoehungRechnen({ mieteAlt: '700', mieteNeu: '800', miete3J: '700', kappung: '20', zugang: '2027-01-20', letzteErhoehung: '2025-10-01', begruendungText: 'Mietspiegel' }),
    e2: erhoehungRechnen({ mieteAlt: '700', mieteNeu: '850', miete3J: '700', kappung: '20', zugang: '2027-01-20', letzteErhoehung: '2026-06-01', begruendungText: 'x' }),
    e3: erhoehungRechnen({ mieteAlt: '700', mieteNeu: '800', kappung: '15', zugang: '2027-01-20', begruendungText: 'x' }),
    n1: nebenkostenRechnen({ ergebnis: '120,50', zeitraumBis: '2025-12-31', datum: '2026-12-15', zahlungsziel: '30' }),
    n2: nebenkostenRechnen({ ergebnis: '120', zeitraumBis: '2024-12-31', datum: '2026-01-05' }),
    z: vlZahl('1.234,56'),
  }));
  pr('Mieterhöhung: Zustimmung bis Ende 2. Monat, neu ab 1. des 3. Monats (§ 558b)', r.e1.fristEnde === '2027-03-31' && r.e1.wirksam === '2027-04-01' && !r.e1.fehler.length, r.e1);
  pr('Mieterhöhung: Kappungsgrenze 20 % und Sperrfristen erkannt', r.e2.fehler.some((t) => /Kappungsgrenze/.test(t)) && r.e2.fehler.some((t) => /Zu früh/.test(t)) && r.e2.fehler.some((t) => /15 Monate/.test(t)), r.e2.fehler);
  pr('Mieterhöhung: 15 %-Grenze greift', r.e3.fehler.some((t) => /Kappungsgrenze/.test(t)) && r.e3.hinweise.some((t) => /letzten Mieterhöhung fehlt/.test(t)), r.e3);
  pr('Nebenkosten: Frist 12 Monate nach Zeitraum (§ 556 Abs. 3)', r.n1.spaetestens === '2026-12-31' && !r.n1.fehler.length && r.n1.ziel === '2027-01-14', r.n1);
  pr('Nebenkosten: verspätete Abrechnung gewarnt', r.n2.fehler.some((t) => /Frist abgelaufen/.test(t)), r.n2);
  pr('Zahlen mit Tausenderpunkt und Komma', r.z === 1234.56, r.z);

  // Staffelmiete
  const st = await p.evaluate(() => ({ e: erhoehungRechnen({ vertragsart: 'staffel', mieteAlt: '600', mieteNeu: '620', begruendungText: 'x' }), t: briefText('staffel', { staffelAb: '2028-01-01', mieteAlt: '630', mieteNeu: '650', vorauszahlung: '220', vertragsstelle: '§ 3a', jobcenter: 'ja', datum: '2027-11-15' }) }));
  pr('Staffelmiete sperrt Mieterhöhung (§ 557a Abs. 2)', st.e.fehler.some((t) => /557a/.test(t)), st.e.fehler);
  pr('Staffel-Brief: neue/alte Miete, Gesamtmiete, Dauerauftrag, Jobcenter', /650,00 € \(bisher 630,00 €\)/.test(st.t) && /Gesamtmiete: 870,00 €/.test(st.t) && /01\.01\.2028/.test(st.t) && /Dauerauftrag/.test(st.t) && /Jobcenter/.test(st.t) && /§ 3a/.test(st.t), st.t);
  // Mieterhöhung im Formular
  await p.click('[data-vorlage="erhoehung"]'); await p.waitForTimeout(400);
  await p.fill('#f-objekt', 'Wohnung Test'); await p.fill('#f-mieteAlt', '700'); await p.fill('#f-mieteNeu', '770'); await p.fill('#f-flaeche', '70');
  await p.fill('#f-letzteErhoehung', '2024-01-01'); await p.fill('#f-miete3J', '700'); await p.fill('#f-begruendungText', 'Mietspiegel, Feld B3'); await p.fill('#f-zugang', '2027-02-10');
  await p.fill('#f-mieter', 'Max Muster'); await p.fill('#f-anrede', 'Sehr geehrter Herr Muster,');
  let txt = await p.textContent('#vl-text'), pruef = await p.textContent('#vl-pruef');
  pr('Brief: alte/neue Miete, €/m², Wirksamkeit, Zustimmungsfrist, Gruß', /700,00 €/.test(txt) && /770,00 €/.test(txt) && /11,00 € je m²/.test(txt) && /ab 01\.05\.2027/.test(txt) && /bis zum 30\.04\.2027/.test(txt) && /Gruß\nJana und Peter Rüb/.test(txt) && /§ 558 BGB/.test(txt), txt);
  pr('Prüfzeile: +70 € (10 %), keine Fehler', /\+70,00 € monatlich \(10 %\)/.test(pruef) && !/class="neg"/.test(await p.innerHTML('#vl-pruef')), pruef);
  pr('Rechtsgrundlage genannt', /§ 558a BGB/.test(await p.textContent('#dlg')));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c27-erhoehung.png', fullPage: false });
  await p.click('#vl-merken'); await p.waitForTimeout(1500);
  pr('Merken: in OneDrive-Datei, andere Daten bleiben', daten.vorlagenWerte && daten.vorlagenWerte.erhoehung.mieteNeu === '770' && daten.vorlagenWerte.allgemein.mieter === 'Max Muster' && !('datum' in daten.vorlagenWerte.allgemein) && daten.unbekannt.bleibt, daten.vorlagenWerte);
  await p.evaluate(() => $('#dlg').close()); await p.waitForTimeout(300);

  // Nebenkosten: übernimmt gemeinsame Angaben
  await p.click('[data-vorlage="nebenkosten"]'); await p.waitForTimeout(400);
  pr('Gemerkter Mieter wird übernommen', (await p.inputValue('#f-mieter')) === 'Max Muster');
  await p.fill('#f-zeitraumVon', '2025-01-01'); await p.fill('#f-zeitraumBis', '2025-12-31'); await p.fill('#f-ergebnis', '-85,40'); await p.fill('#f-neueVorauszahlung', '190'); await p.fill('#f-vorauszahlungAb', '2027-02-01');
  txt = await p.textContent('#vl-text');
  pr('NK-Brief: Guthaben, neue Vorauszahlung, Belegeinsicht', /Guthaben von 85,40 €/.test(txt) && /190,00 €/.test(txt) && /§ 560 Abs\. 4/.test(txt) && /Belege/.test(txt) && /Anlage: Betriebskostenabrechnung/.test(txt), txt);
  await p.evaluate(() => $('#dlg').close()); await p.waitForTimeout(300);

  // Ablesung
  await p.click('[data-vorlage="ablesung"]'); await p.waitForTimeout(400);
  await p.fill('#f-termin', '2027-01-15'); await p.fill('#f-zaehler', 'Wasser, Heizkostenverteiler');
  txt = await p.textContent('#vl-text');
  pr('Ablesung: Wochentag, Zeitfenster, Absage bis 3 Tage vorher', /Fr\w*, 15\.01\.2027, zwischen 08:00 und 12:00/.test(txt) && /bis 12\.01\.2027/.test(txt) && /Heizkostenverteiler/.test(txt), txt);
  await p.click('#vl-kopie'); await p.waitForTimeout(300);
  await p.evaluate(() => $('#dlg').close());

  // Keine Mieterdaten im Code
  const code = fs.readFileSync(path.join(__dirname, '..', 'familie', 'vorlagen.js'), 'utf8');
  pr('Code ohne Namen/Adressen/Beträge von Mietern', !/Muster|Schwenningen|Villingen|\b\d{5}\s+[A-ZÄÖÜ]/.test(code));
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC27: BESTANDEN' : '\nC27: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
