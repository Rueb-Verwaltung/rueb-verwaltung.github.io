// Vorschläge im Eingang auch dann lesen, wenn Graph in der Ordnerliste keine Download-Adresse mitliefert (Familie + Kalender)
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 400)); } };
  const famV = { format: 'rueb-vorschlag', version: 1, von: 'Claude', titel: 'Karte', sammlung: 'karten', eintraege: [{ name: 'Testmarkt Bonus', nummer: '4006381333931', format: 'ean13' }] };
  const kalV = { format: 'rueb-vorschlag', version: 1, von: 'Claude', sofort: true, titel: 'Aufgabe', sammlung: 'eintraege', eintraege: [{ titel: 'Testaufgabe aus Eingang', person: 'Peter', mitHaken: true }] };
  let fam = { version: 1, listen: [], karten: [] }, kal = { version: 1, termine: [], aufgaben: [], verlauf: [], export: { monat: new Date().toISOString().slice(0, 7), zeit: new Date().toISOString() } }, et = 1;
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['fa', 'ka', 'rb']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('ka.export', '"0"'); });
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const j = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return j({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('familie-daten.json?')) return j({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/f' });
    if (u.includes('kalender-daten.json?')) return j({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('familie-daten.json:/content') && m === 'PUT') { fam = JSON.parse(r.request().postData()); et++; return j({ eTag: 'e' + et }); }
    if (u.includes('kalender-daten.json:/content') && m === 'PUT') { kal = JSON.parse(r.request().postData()); et++; return j({ eTag: 'e' + et }); }
    // Ordnerliste ohne Download-Adresse (wie Graph bei $select auf Listen)
    if (u.includes('Familie App/Eingang:/children')) return j({ value: [{ id: 'idF', name: 'v.json', file: {} }] });
    if (u.includes('Kalender App/Eingang:/children')) return j({ value: [{ id: 'idK', name: 'k.json', file: {}, lastModifiedDateTime: new Date().toISOString() }, { id: 'idA', name: 'alt.json', file: {}, lastModifiedDateTime: '2026-12-14T11:03:45Z' }] });
    if (u.includes('/items/idA/content')) return j({ format: 'rueb-vorschlag', version: 1, von: 'Peter', sofort: true, titel: 'Sprachbefehl', sammlung: 'eintraege', eintraege: [{ sprache: 'Termin morgen 18 Uhr Alttest' }] });
    if (u.includes('/items/idF/content')) return j(famV);
    if (u.includes('/items/idK/content')) return j(kalV);
    if (m === 'DELETE') return r.fulfill({ status: 204 });
    if (u.includes('/children')) return j({ value: [] });
    if (m === 'PUT' || m === 'POST') return j({ id: 'f' });
    return j({}, 404); });
  await ctx.route('https://dl.test/f', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(fam) }));
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#karten'); await p.waitForTimeout(2500);
  pr('Familie: Vorschlag ohne Download-Adresse sichtbar', /Testmarkt Bonus/.test(await p.innerText('main')), await p.innerText('main'));
  await p.click('[data-vs-ok]'); await p.waitForTimeout(1500);
  pr('Familie: Karte übernommen', fam.karten.some((k) => k.nummer === '4006381333931'));
  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(3000);
  pr('Kalender: Sofort-Vorschlag ohne Download-Adresse übernommen', kal.aufgaben.some((a) => a.titel === 'Testaufgabe aus Eingang'), kal.aufgaben);
  pr('Kalender: alter Sofort-Befehl NICHT still übernommen', !kal.aufgaben.some((a) => /Alttest/.test(a.titel || '')) && !kal.termine.some((a) => /Alttest/.test(a.titel || '')), kal);
  const txt = await p.innerText('main');
  pr('Kalender: alter Befehl wird zur Prüfung gezeigt', /Alttest/.test(txt) && /bitte prüfen/.test(txt), txt.slice(0, 400));
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'EINGANG: BESTANDEN' : 'EINGANG: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
