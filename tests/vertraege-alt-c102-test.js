// C102: Alte Vertragsliste in Familie abgelöst – Verträge nur noch im Büro, Sprachbefehl öffnet dort das Formular
// Excel ist nachgestellt, alle Daten erfunden. Bilder nach $BILDER, falls gesetzt.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const fam = { version: 1, listen: [], routinen: [], vertraege: [], darlehen: [{ id: 'd1', richtung: 'geliehen', person: 'Test', datum: '2026-01-01', betrag: '100', bemerkung: 'Probe' }], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [], karten: [], angebote: [] };
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  const bild = async (p, n) => { if (process.env.BILDER) await p.screenshot({ path: path.join(process.env.BILDER, n + '.png') }); };
  const iso = (t) => new Date(Date.now() + t * 864e5).toLocaleDateString('sv'), serial = (i) => Date.parse(i + 'T00:00:00Z') / 864e5 + 25569;
  const bald = iso(40), spaet = iso(200);
  const VK = ['Nr.', 'Bereich', 'Vertrag', 'Anbieter', 'Vertragsnummer', 'Für', 'Beginn', 'Läuft bis', 'Kündigungsfrist', 'Kündigen bis', 'Betrag', 'Rhythmus', 'Kosten pro Jahr', 'Zahlung', 'Hinweis', 'Datei', 'Ablage'];
  const T = {
    Vertraege: { blatt: 'Verträge', kopf: VK, z: [
      ['V01', 'Versicherung', 'Haftpflicht', 'Muster AG', '0012', 'Gemeinsam', serial('2025-01-01'), '', '3 Monate', serial(bald), 70, 'jährlich', '=K', 'Lastschrift', 'Testhinweis', 'öffnen', 'Test/Ablage/Haftpflicht & Co.pdf'],
      ['V02', 'Mobilfunk', 'Handy', 'Funk GmbH', '', 'Anna', '', '', 'offen', serial(spaet), 10, 'monatlich', '=K', '', '', 'öffnen', 'Test/Weg.pdf'],
      ['V03', 'Mobilfunk', 'Uhr', 'Funk GmbH', '', 'Anna', '', '', 'offen', '', 5, 'monatlich', '=K', '', '', 'fehlt', '']] },
    Kredite: { blatt: 'Kredite', kopf: ['Nr.', 'Objekt', 'Vertrag', 'Bank', 'Sollzins', 'Rate im Monat', 'Zahlung pro Jahr', 'Ablage'], z: [['K01', 'Haus', 'Darlehen', 'Testbank', .0331, 100, '=R', '']] },
    Mietvertraege: { blatt: 'Mietverträge', kopf: ['Nr.', 'Wohnung', 'Mieter', 'Kaltmiete', 'Nebenkosten', 'Miete gesamt', 'Einnahme pro Jahr', 'Ablage'], z: [['M01', 'EG', 'Test Mieter', 400, 100, '=G', '=J', '']] },
    ZuKlaeren: { blatt: 'Zu klären', kopf: ['Nr.', 'Zahlung', 'Betrag', 'Rhythmus', 'Frage', 'Antwort'], z: [['Z01', 'Streaming', 9.99, 'monatlich', 'Noch nötig?', '']] },
    Beendet: { blatt: 'Beendet', kopf: ['Nr.', 'Vertrag', 'Anbieter', 'Hinweis'], z: [['B01', 'Altes Internet', 'Netz AG', '']] } };
  const FAKTOR = { monatlich: 12, 'vierteljährlich': 4, 'halbjährlich': 2 };
  const wert = (x, z) => z.map((c, i) => { if (typeof c === 'string' && c.startsWith("'")) return c.slice(1); const g = (s) => +z[x.kopf.indexOf(s)] || 0;
    return c === '=K' ? g('Betrag') * (FAKTOR[z[11]] || 1) : c === '=R' ? g('Rate im Monat') * 12 : c === '=G' ? g('Kaltmiete') + g('Nebenkosten') : c === '=J' ? (g('Kaltmiete') + g('Nebenkosten')) * 12 : c; });
  const sp = (n) => String.fromCharCode(64 + n);
  let treffer = 1, cockpit = null, status = { version: 1, testmodus: false, todos: {}, protokoll: [] }; const schreib = [];
  const datei = (n) => ({ id: 'X' + n, name: 'Verträge Test.xlsx', file: {}, webUrl: 'https://office.test/x', parentReference: { path: '/drive/root:/Test/' + (n === 9 ? '0 Sicherung/Mitgliedschaften' : 'Mitgliedschaften') } });
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), post = () => JSON.parse(r.request().postData());
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: post().requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes("/root/search(")) return json({ value: [...Array(treffer)].map((_, i) => datei(i + 1)).concat(datei(9), { id: 'X8', name: 'Verträge alt.docx', file: {} }).map(({ parentReference, ...x }) => x) });
    const wb = /items\/X1\/workbook\/(.*)$/.exec(u);
    if (wb) {
      const t = /^tables\/([^/]+)\//.exec(wb[1])?.[1], x = T[t];
      if (x && wb[1].includes('/range') && m === 'GET') return json({ address: `'${x.blatt}'!A1:${sp(x.kopf.length)}${x.z.length + 1}`, values: [x.kopf, ...x.z.map((z) => wert(x, z))], formulas: [x.kopf, ...x.z] });
      if (x && wb[1].includes('/rows/add')) { const z = post().values[0]; schreib.push(['add', t, z]); x.z.push(z.map((c) => c ?? '')); return json({ index: x.z.length - 1 }, 201); }
      const ad = /^worksheets\/([^/]+)\/range\(address='A(\d+):([A-Z])\2'\)/.exec(wb[1]);
      if (ad && m === 'PATCH') { const n = Object.keys(T).find((k) => T[k].blatt === ad[1]), neu = post().values[0]; schreib.push(['patch', n, neu]); if (neu.length !== T[n].kopf.length) return json({ error: { message: 'Größe' } }, 400); neu.forEach((c, i) => { if (c !== null) T[n].z[+ad[2] - 2][i] = c; }); return json({}); }
      return json({ error: { message: 'unbekannt' } }, 400);
    }
    const it = /items\/X(\d)\?/.exec(u); if (it) return json(datei(+it[1]));
    if (u.includes('familie-daten.json')) return json({ eTag: 'f1', '@microsoft.graph.downloadUrl': 'https://dl.test/fam' });
    if (u.includes('Test/Ablage/Haftpflicht & Co.pdf')) return json({ name: 'Haftpflicht & Co.pdf', webUrl: 'https://onedrive.test/haftpflicht' });
    if (u.includes('Rüb Cockpit') || u.includes('scan-eingang.json')) { if (m === 'PUT') cockpit = post(); return json(m === 'PUT' ? { eTag: 'c' } : {}, m === 'PUT' ? 200 : 404); }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('/children') || u.includes('/me/m')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Test', mail: 't@x.test' })); });
  await ctx.route('https://dl.test/fam', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(fam) }));
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; for (const k of ['fa', 'rb', 'ka']) localStorage.setItem(k + '.token', localStorage.getItem('se.token')); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const auf = async (h = 'vertraege') => { await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#' + h); await p.waitForTimeout(1800); };
  const text = () => p.innerText('#inhalt'), V = T.Vertraege.z;
  const sag = async (t) => { await p.click('#rb-mikro'); await p.fill('#rb-text', t); await p.dispatchEvent('#rb-text', 'input'); await p.waitForTimeout(200); await p.click('#rb-ok'); await p.waitForTimeout(4000); };
  const formular = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#dlg [data-vt-f]')].map((x) => [x.dataset.vtF, x.value])));
  const familie = async () => { await p.goto('about:blank'); await p.goto('http://localhost:8780/familie/#geld'); await p.waitForTimeout(1800); };
  // 1. Familie: keine Verträge mehr, Darlehen seit C257 in Finanzen
  await familie(); let t;
  pruef('Alte Adresse #geld führt zu Finanzen › Darlehen', /\/realcash\/#darlehen$/.test(p.url()), p.url());
  await p.goto('about:blank'); await p.goto('http://localhost:8780/familie/#listen'); await p.waitForTimeout(1800);
  pruef('Familie: Kundenkarten statt Darlehen in der Leiste', (await p.$$eval('.nav a', (l) => l.map((x) => x.textContent.trim()))).join() === 'Listen,Kundenkarten,Wiki');
  // 2. Sprache aus Familie → Büro, vorausgefüllt, noch nichts geschrieben
  await sag('Neuer Vertrag Testabo 89,50 € jährlich');
  let f = await formular();
  pruef('Büro › Verträge geöffnet', /scan-eingang\/#vertraege$/.test(p.url()), p.url());
  pruef('Formular vorausgefüllt', f.Vertrag === 'Testabo' && f.Betrag === '89,5' && f.Rhythmus === 'jährlich', f);
  pruef('Noch nichts in die Excel geschrieben', schreib.length === 0, schreib);
  await bild(p, 'alt-2-formular');
  await p.fill('[data-vt-f="Bereich"]', 'Freizeit'); await p.click('#vt-ok'); await p.waitForTimeout(1500);
  pruef('Erst „Eintragen“ schreibt genau eine Zeile', schreib.length === 1 && V[3]?.[2] === 'Testabo' && V[3][10] === 89.5 && V[3][11] === 'jährlich', schreib);
  pruef('Auftrag verbraucht, Formular geht nicht erneut auf', !(await p.evaluate(() => sessionStorage.getItem('rb.auftrag'))) && !(await p.evaluate(() => document.querySelector('#dlg').open)));
  // 3. Sprache innerhalb des Büros, aus Post und aus Verträge heraus
  await auf('post'); await sag('Vertrag Zweitabo 5 Euro monatlich'); f = await formular();
  pruef('Aus Post heraus', f.Vertrag === 'Zweitabo' && f.Betrag === '5' && f.Rhythmus === 'monatlich', f);
  await p.click('#dlg [data-zu]'); await p.click('[data-vt-art="kredite"]');
  await sag('Vertrag Drittabo 7 Euro monatlich'); f = await formular();
  pruef('Aus Büro › Verträge › Kredite heraus: trotzdem ein Vertrag', f.Vertrag === 'Drittabo' && 'Rhythmus' in f, f);
  await p.click('#dlg [data-zu]'); await p.waitForTimeout(800);   // Schließen geht in der Verlaufsliste zurück, das muss vor dem Seitenwechsel fertig sein
  // 4. Auftrag einer älteren Fassung an Familie wird weitergereicht
  await p.goto('about:blank'); await p.goto('http://localhost:8780/familie/#listen'); await p.waitForTimeout(1800); await p.evaluate(() => { sessionStorage.setItem('rb.auftrag', JSON.stringify({ modul: 'familie', art: 'vertrag', name: 'Altfassung', betrag: '3', intervall: 'monat', zeit: Date.now() })); location.reload(); }); await p.waitForTimeout(5000); f = await formular();
  pruef('Alter Auftrag landet im Büro', /scan-eingang/.test(p.url()) && f.Vertrag === 'Altfassung', [p.url(), f]);
  // 5. Stehen doch noch alte Einträge in der Datei, bleiben sie sichtbar
  fam.vertraege = [{ id: 'v1', name: 'Altvertrag', betrag: '10', intervall: 'monat' }]; await familie(); t = await text();
  pruef('Alte Einträge bleiben sichtbar', /Alte Vertragsliste/.test(t) && /Altvertrag/.test(t), t);
  // 6. Startseite: Suche und Favorit führen ins Büro
  await p.goto('about:blank'); await p.goto('http://localhost:8780/'); await p.waitForTimeout(1200);
  pruef('Startseite: Ziel „Verträge“ ist das Büro', await p.evaluate(() => ZIELE.find(([k]) => k === 'vertraege')[2]) === 'scan-eingang/#vertraege');
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nVerträge alte Liste C102: BESTANDEN' : '\nVerträge alte Liste C102: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch: ' + e.message); process.exit(1); });
