// C169: Büro › Verträge – Mandant je Eintrag, Filter statt Umschalten; ohne die Spalte „Mandant“ bleibt alles wie vorher
// Excel ist nachgestellt (Graph-Workbook), alle Daten erfunden. Bilder nach $BILDER, falls gesetzt.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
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
    if (u.includes('Test/Ablage/Haftpflicht & Co.pdf')) return json({ name: 'Haftpflicht & Co.pdf', webUrl: 'https://onedrive.test/haftpflicht' });
    if (u.includes('Rüb Cockpit') || u.includes('scan-eingang.json')) { if (m === 'PUT') cockpit = post(); return json(m === 'PUT' ? { eTag: 'c' } : {}, m === 'PUT' ? 200 : 404); }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('/children') || u.includes('/me/m')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Test', mail: 't@x.test' })); });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const auf = async (h = 'vertraege') => { await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#' + h); await p.waitForTimeout(1800); };
  const text = () => p.innerText('#inhalt'), V = T.Vertraege.z;
  const zeile = (n) => p.click(`[data-vt-such] [data-vt="${n}"]`), sicht = () => p.locator('[data-vt-such]:visible').count();
  // 1. Ohne Spalte in der Excel: kein Filter, kein Hinweis
  await auf(); let t = await text();
  pruef('Ohne Spalte: kein Filter, alle Einträge', !(await p.$('#vt-mandant')) && (await sicht()) === 3 && !/Mandant/.test(t), t);
  // 2. Spalte ergänzt
  const erg = (n, w) => { T[n].kopf.push('Mandant'); T[n].z.forEach((z, i) => z.push(w[i])); };
  erg('Vertraege', ['01 Haushalt A', '11 Haushalt B', '']); erg('Kredite', ['2.1 Haus']); erg('Mietvertraege', ['11.1 Anlage']);
  await auf(); t = await text();
  const wahl = await p.locator('#vt-mandant option').allInnerTexts();
  pruef('Mandanten aus allen Tabellen, nach Nummer sortiert', JSON.stringify(wahl) === JSON.stringify(['Alle Mandanten', '01 Haushalt A', '2.1 Haus', '11 Haushalt B', '11.1 Anlage', '(ohne Mandant)']), wahl);
  pruef('Alle: Mandant steht an der Zeile, Lücke fällt auf', (await sicht()) === 3 && /250,00/.test(t) && /Mandant fehlt/.test(t) && /11 Haushalt B/.test(await p.innerText('[data-vt-gruppe] [data-vt="1"]')), t);
  pruef('Kein seitliches Scrollen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await bild(p, '1-alle');
  // 3. Filtern
  await p.selectOption('#vt-mandant', '11 Haushalt B'); t = await text();
  pruef('Filter: nur dieser Mandant, Summe und Termine passen', (await sicht()) === 1 && /120,00/.test(t) && !/250,00/.test(t) && !/Haftpflicht/.test(t) && /in 200 Tagen/.test(t), t);
  await bild(p, '2-filter');
  await zeile(1); pruef('Richtiger Vertrag öffnet sich', /Handy/.test(await p.innerText('#dlg')) && /11 Haushalt B/.test(await p.innerText('#dlg'))); await p.click('#dlg [data-zu]'); await p.waitForTimeout(400);   // Schließen löst history.back() aus, erst danach neu laden
  await auf(); pruef('Auswahl bleibt nach Neustart', (await p.inputValue('#vt-mandant')) === '11 Haushalt B' && (await sicht()) === 1);
  await p.click('[data-vt-art="kredite"]'); pruef('Kredite: Filter gilt weiter, leer ist erkennbar', (await sicht()) === 0 && /Noch kein Eintrag/.test(await text()));
  await p.click('[data-vt-art="klaeren"]'); pruef('Klären ohne Spalte: ungefiltert', !(await p.$('#vt-mandant')) && (await sicht()) === 1);
  await p.click('[data-vt-art="miete"]'); await p.selectOption('#vt-mandant', '11.1 Anlage'); pruef('Miete: Summe des Mandanten', (await sicht()) === 1 && /6\.000,00/.test(await text()));
  await p.click('[data-vt-art="vertraege"]'); await p.selectOption('#vt-mandant', '(ohne Mandant)'); pruef('Ohne Mandant: genau die Lücke', (await sicht()) === 1 && /Uhr/.test(await text()));
  // 4. Zuordnen: nur diese Zelle
  await zeile(2); await p.click('#vt-aendern'); pruef('Mandant steht oben im Formular', (await p.locator('[data-vt-f]').first().getAttribute('data-vt-f')) === 'Mandant');
  await p.fill('[data-vt-f="Mandant"]', '01 Haushalt A'); await p.click('#vt-ok'); await p.waitForTimeout(1200);
  let l = schreib[schreib.length - 1];
  pruef('Nur der Mandant geschrieben', l[0] === 'patch' && l[2].filter((c) => c !== null).length === 1 && V[2][17] === '01 Haushalt A' && V[2][12] === '=K', l);
  // 5. Neu: Mandant aus dem Filter; gleicher Vertrag bei anderem Mandanten erlaubt
  await p.selectOption('#vt-mandant', '11 Haushalt B'); await p.click('#vt-neu');
  pruef('Neuer Eintrag übernimmt den Mandanten', (await p.inputValue('[data-vt-f="Mandant"]')) === '11 Haushalt B'); await bild(p, '3-neu');
  const fuell = async () => { for (const [k, w] of [['Bereich', 'Mobilfunk'], ['Vertrag', 'Handy'], ['Anbieter', 'Funk GmbH'], ['Für', 'Anna']]) await p.fill(`[data-vt-f="${k}"]`, w); };
  await fuell(); await p.click('#vt-ok'); await p.waitForTimeout(600);
  pruef('Doppelt beim selben Mandanten: abgelehnt', V.length === 3 && /schon/.test(await p.innerText('#dlg .blatt-meldung')));
  await p.fill('[data-vt-f="Mandant"]', '01 Haushalt A'); await p.click('#vt-ok'); await p.waitForTimeout(1200);
  pruef('Anderer Mandant: eingetragen, Formel übernommen', V.length === 4 && V[3][17] === '01 Haushalt A' && V[3][12] === '=K' && V[3][0] === 'V04', V[3]);
  // 6. Gelöschter Mandant hält keinen leeren Filter fest; Startseite meldet Fristen aller Mandanten
  await p.evaluate(() => localStorage.setItem('se.vertragMandant', JSON.stringify('99 weg'))); await auf(); pruef('Unbekannte Auswahl: alle Einträge', (await sicht()) === 4);
  await p.selectOption('#vt-mandant', '11 Haushalt B'); await p.evaluate(() => localStorage.removeItem('se.vertragFristen')); await auf('post'); await p.waitForTimeout(3500);
  pruef('Startseite: Frist auch bei gesetztem Filter', (cockpit?.eintraege || []).some((e) => /Haftpflicht/.test(e.titel)), cockpit);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nMandant C169: BESTANDEN' : '\nMandant C169: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch: ' + e.message); process.exit(1); });
