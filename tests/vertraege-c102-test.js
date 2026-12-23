// C102: Büro › Verträge – Excel lesen, Vertrag im OneDrive öffnen, ändern, hinzufügen, Fragen beantworten, Fristen an die Startseite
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
  // 1. Fristen landen auf der Startseite, ohne dass Verträge geöffnet wurde
  await auf('post'); await p.waitForTimeout(3500);
  const fr = (cockpit?.eintraege || []).filter((e) => String(e.id).startsWith('v:'));
  pruef('Startseite: nur die Frist in den nächsten 60 Tagen', fr.length === 1 && fr[0].datum === bald && /Haftpflicht/.test(fr[0].titel) && fr[0].link.endsWith('#vertraege'), cockpit);
  // 2. Liste
  await auf(); let t = await text();
  pruef('Fünf Menüpunkte, Verträge aktiv', (await p.locator('.nav a').count()) === 5 && (await p.innerText('.nav a[aria-current]')) === 'Verträge');
  pruef('Summen aus Excel: 250 € im Jahr', /250,00/.test(t) && /20,83/.test(t), t);
  pruef('Gruppen, Frist und fehlende Datei sichtbar', /Versicherung/.test(t) && /Mobilfunk/.test(t) && /in 40 Tagen/.test(t) && /Vertrag fehlt/.test(t), t);
  pruef('Kein seitliches Scrollen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await bild(p, '1-liste');
  await p.fill('#vt-suche', 'funk uhr'); pruef('Suche findet nur die Uhr', (await p.locator('[data-vt-such]:visible').count()) === 1);
  await p.fill('#vt-suche', 'xyz'); pruef('Suche ohne Treffer', await p.isVisible('#vt-nichts')); await p.fill('#vt-suche', '');
  // 3. Öffnen über OneDrive
  const zeile = (n) => p.click(`[data-vt-such] [data-vt="${n}"]`);
  await zeile(0); await p.waitForSelector('#vt-link[href]'); await p.waitForTimeout(400);
  pruef('Vertrag öffnet im OneDrive', (await p.getAttribute('#vt-link[href]', 'href')) === 'https://onedrive.test/haftpflicht' && /0012/.test(await p.innerText('#dlg')));
  await bild(p, '2-vertrag');
  await p.click('#dlg [data-zu]'); await zeile(1); await p.waitForTimeout(500);
  pruef('Verschobene Datei wird gemeldet', /nicht gefunden/.test(await p.innerText('#vt-datei')));
  // 4. Ändern: nur das geänderte Feld
  await p.click('#dlg [data-zu]'); await zeile(0); await p.click('#vt-aendern');
  pruef('Formel, Nummer und Link nicht bearbeitbar', !(await p.$('[data-vt-f="Kosten pro Jahr"]')) && !(await p.$('[data-vt-f="Nr."]')) && !(await p.$('[data-vt-f="Datei"]')));
  await bild(p, '3-aendern');
  await p.fill('[data-vt-f="Betrag"]', '1.080,50'); await p.click('#vt-ok'); await p.waitForTimeout(1200);
  let l = schreib[schreib.length - 1];
  pruef('Nur der Betrag geschrieben', l[0] === 'patch' && l[2].filter((c) => c !== null).length === 1 && V[0][10] === 1080.5 && V[0][12] === '=K' && V[0][4] === '0012', l);
  pruef('Neue Summe angezeigt', /1\.260,50/.test(await text()), await text());
  await zeile(0); await p.click('#vt-aendern'); let vor = schreib.length; await p.fill('[data-vt-f="Betrag"]', 'abc'); await p.click('#vt-ok'); await p.waitForTimeout(300);
  pruef('Falscher Betrag abgelehnt', schreib.length === vor && /Zahl/.test(await p.innerText('#dlg .blatt-meldung')));
  await p.fill('[data-vt-f="Betrag"]', '80'); V[0][14] = 'In Excel geändert'; await p.click('#vt-ok'); await p.waitForTimeout(700);
  pruef('Fremde Änderung wird nicht überschrieben', schreib.length === vor && V[0][10] === 1080.5 && /inzwischen in Excel/.test(await p.innerText('#dlg .blatt-meldung')));
  await p.click('#dlg [data-zu]');
  // 5. Hinzufügen
  await p.click('#vt-neu'); await p.click('#vt-ok'); await p.waitForTimeout(200);
  pruef('Ohne Namen kein Eintrag', V.length === 3 && /ausfüllen/.test(await p.innerText('#dlg .blatt-meldung')));
  await p.fill('[data-vt-f="Bereich"]', 'Freizeit'); await p.fill('[data-vt-f="Vertrag"]', '=böse()'); await p.fill('[data-vt-f="Vertragsnummer"]', '007'); await p.fill('[data-vt-f="Kündigen bis"]', spaet); await p.fill('[data-vt-f="Betrag"]', '12'); await p.click('#vt-ok'); await p.waitForTimeout(200);
  pruef('Betrag ohne Rhythmus abgelehnt', V.length === 3 && /Rhythmus/.test(await p.innerText('#dlg .blatt-meldung')));
  await p.selectOption('[data-vt-f="Rhythmus"]', 'monatlich'); await p.click('#vt-ok'); await p.waitForTimeout(1200);
  pruef('Angehängt: Nr. V04, Rechenformel da, Text nie als Formel', V.length === 4 && V[3][0] === 'V04' && V[3][12] === '=K' && V[3][2] === "'=böse()" && V[3][4] === "'007" && V[3][9] === serial(spaet), V[3]);
  // 6. Übrige Register
  await p.click('[data-vt-art="kredite"]'); await zeile(0); pruef('Kredit: Sollzins in Prozent', /3,31 %/.test(await p.innerText('#dlg')));
  await p.click('#dlg [data-zu]'); await p.click('[data-vt-art="miete"]'); pruef('Miete: 6.000 € Einnahmen im Jahr', /6\.000,00/.test(await text()));
  await p.click('[data-vt-art="klaeren"]'); pruef('Fragen: kein Hinzufügen', !(await p.$('#vt-neu')));
  await zeile(0); await p.click('#vt-aendern'); pruef('Fragen: nur die Antwort', (await p.locator('[data-vt-f]').count()) === 1);
  await p.fill('[data-vt-f="Antwort"]', 'Ja, behalten'); await p.click('#vt-ok'); await p.waitForTimeout(1200);
  pruef('Antwort steht in der Excel', T.ZuKlaeren.z[0][5] === 'Ja, behalten' && /Antwort: Ja, behalten/.test(await text()));
  await bild(p, '4-klaeren');
  await p.click('[data-vt-art="beendet"]'); pruef('Beendet sichtbar', /Altes Internet/.test(await text())); await p.click('[data-vt-art="vertraege"]');
  // 7. Testmodus, mehrere Dateien
  status.testmodus = true; await auf(); vor = schreib.length; await zeile(0); await p.click('#vt-aendern'); await p.fill('[data-vt-f="Anbieter"]', 'X'); await p.click('#vt-ok'); await p.waitForTimeout(400);
  pruef('Testmodus: nichts geschrieben', schreib.length === vor);
  await p.evaluate(() => localStorage.removeItem('se.vertragDatei')); treffer = 2; await auf();
  pruef('Zwei Vertrags-Dateien: melden statt raten', /2 Vertrags-Dateien/.test(await text()), await text());
  await p.evaluate(() => localStorage.removeItem('se.vertragDatei')); treffer = 0; await auf();
  pruef('Keine Datei: verständliche Meldung, Sicherung zählt nicht', /nicht gefunden/.test(await text()));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nVerträge C102: BESTANDEN' : '\nVerträge C102: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch: ' + e.message); process.exit(1); });
