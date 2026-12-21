// Start: Testseite mit allen Modulen unter einer Adresse auf Port 8780 (rueb als Wurzel, kalender/scan-eingang/realcash als Unterordner), dann: node tests/ordner-test.js
// Ordner-Umzug: Module finden ihre Daten am alten und am neuen Ort (Seite unter 8780 = alle Module auf einer Adresse)
const { chromium } = require('playwright');
const tag = new Date().toLocaleDateString('sv');
const OBEN = 'Rüb-Verwaltung App';

async function lauf(b, vorhanden, schritte, { gemerkt, wo } = {}) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const zugriffe = []; let etag = 0;
  const kal = { version: 1, termine: [], verlauf: [], export: null, aufgaben: [{ id: 'a1', titel: 'Test', faellig: tag, angelegt: '2026-12-01T10:00:00Z', von: 'Peter' }] };
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) {
      const req = JSON.parse(r.request().postData()).requests;
      return json({ responses: req.map((q) => { if (q.url.includes('/root/children')) return { id: q.id, status: 200, body: { value: ['Rüb', 'Privat', 'Bleibt'].map((name) => ({ name })) } }; if (q.url.includes('/items/')) return wo ? { id: q.id, status: 200, body: { id: 'K1', ...wo } } : { id: q.id, status: 404, body: {} }; const pf = decodeURIComponent(q.url).split('root:/')[1].split('?')[0]; return { id: q.id, status: vorhanden.includes(pf) ? 200 : 404, body: {} }; }) });
    }
    const pf = (u.split('root:/')[1] || '').split(/[?:]/)[0];
    if (pf) zugriffe.push(m + ' ' + pf);
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e' + etag, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'r', lastModifiedDateTime: '2026-12-01T00:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (m === 'PUT') { etag++; return json({ eTag: 'e' + etag, id: 'f' }); }
    if (u.includes('/children')) return json({ value: [] });
    if (u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ schema: 1, posten: [], vermoegen: [], listen: { konten: ['Girokonto'], verursacher: [] }, einstellungen: {} }) }));
  await p.addInitScript(() => {
    const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
    for (const k of ['ka', 'fa', 'rb', 'rc', 'se']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('ka.export', '"0"'); localStorage.setItem('rb.starthilfeFertig', 'true');
  });
  if (gemerkt) await p.addInitScript((g) => { if (!sessionStorage.da) { sessionStorage.da = 1; localStorage.setItem('rueb.ordner', JSON.stringify(g)); } }, gemerkt);
  const erg = await schritte(p);
  await ctx.close();
  return { zugriffe, errs, erg };
}

(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info) console.log('     ', info); } };
  const kalSchritte = async (p) => { await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(1500); await p.click('[data-erledigt="a1"]'); await p.waitForTimeout(1500); };

  // A: noch kein Umzug
  let r = await lauf(b, [], kalSchritte);
  const putA = r.zugriffe.filter((z) => z.startsWith('PUT') && z.includes('kalender-daten.json'));
  pruef('A Kalender speichert am alten Ort', putA.length && putA.every((z) => z.includes('PUT Kalender App/')), putA);
  pruef('A nichts unter neuem Ordner', !r.zugriffe.some((z) => z.includes(OBEN)), r.zugriffe.filter((z) => z.includes(OBEN)));
  pruef('A keine Fehler', !r.errs.length, r.errs);

  // B: Oberordner, Kalender und Startseite umgezogen, Rest noch alt
  const B = [OBEN, `${OBEN}/Kalender`, `${OBEN}/Startseite`, `${OBEN}/Real Cash`];
  r = await lauf(b, B, async (p) => {
    await kalSchritte(p);
    await p.goto('http://localhost:8780/realcash/'); await p.waitForTimeout(2000);
    await p.goto('http://localhost:8780/#mehr'); await p.waitForTimeout(1500);
    return (await p.innerText('#mehr').catch(() => '')).replace(/\s+/g, ' ');
  });
  const z = r.zugriffe;
  pruef('B Kalender liest am neuen Ort', z.some((x) => x === `GET ${OBEN}/Kalender/kalender-daten.json`), z.filter((x) => x.includes('kalender-daten')));
  pruef('B Kalender speichert am neuen Ort', z.some((x) => x === `PUT ${OBEN}/Kalender/kalender-daten.json`) && !z.some((x) => x === 'PUT Kalender App/kalender-daten.json'));
  pruef('B Sicherung am neuen Ort', z.some((x) => x.startsWith(`PUT ${OBEN}/Kalender/Sicherung/`)), z.filter((x) => x.includes('Sicherung')));
  pruef('B Cockpit-Übergabe am neuen Ort', z.some((x) => x.startsWith(`PUT ${OBEN}/Startseite/kalender.json`)), z.filter((x) => x.includes('kalender.json')));
  pruef('B Real Cash liest am neuen Ort', z.some((x) => x === `GET ${OBEN}/Real Cash/realcash-daten.json`), z.filter((x) => x.includes('realcash')));
  pruef('B Startseite liest Startseite-Ordner', z.some((x) => x.startsWith(`GET ${OBEN}/Startseite`)), z.filter((x) => x.includes('Startseite') || x.includes('Cockpit')));
  pruef('B Mehr zeigt Stand 3 von 8', /3 von 8 App-Ordnern/.test(r.erg), r.erg.slice(0, 300));
  pruef('B keine Fehler', !r.errs.length, r.errs);

  // C: Büro-Ordner und Büro/Scans angelegt, Büro-Daten (status.json) aber noch nicht umgezogen
  const seLauf = (vorh) => lauf(b, vorh, async (p) => { await p.goto('http://localhost:8780/scan-eingang/#mehr'); await p.waitForTimeout(2500); return (await p.innerText('main').catch(() => '')).replace(/\s+/g, ' '); });
  r = await seLauf([OBEN, `${OBEN}/Büro`, `${OBEN}/Büro/Scans`]);
  pruef('C Scans aus Büro/Scans', r.zugriffe.some((x) => x.startsWith(`GET ${OBEN}/Büro/Scans`)) && !r.zugriffe.some((x) => x === 'GET Scans'), r.zugriffe);
  pruef('C Daten bleiben am alten Ort', r.zugriffe.some((x) => x.startsWith('GET Scans/_Scan-Eingang/')) && !r.zugriffe.some((x) => x.includes('Büro/Scans/_Scan-Eingang') || x === `GET ${OBEN}/Büro/status.json`), r.zugriffe);
  pruef('C Offen unter Büro/Scans', r.zugriffe.some((x) => x.startsWith(`GET ${OBEN}/Büro/Scans/_Offen`)), r.zugriffe);
  pruef('C Einstellungen zeigen neuen Zielordner', r.erg.includes(`${OBEN}/Büro/Scans`), r.erg.slice(0, 400));
  pruef('C keine Fehler', !r.errs.length, r.errs);
  // D: alles umgezogen (status.json am neuen Ort)
  r = await seLauf([OBEN, `${OBEN}/Büro`, `${OBEN}/Büro/status.json`, `${OBEN}/Büro/Scans`]);
  pruef('D Daten aus Büro', r.zugriffe.some((x) => x === `GET ${OBEN}/Büro/status.json`) && !r.zugriffe.some((x) => x.startsWith('GET Scans')), r.zugriffe);

  // C139: Der ganze App-Ordner wurde verschoben
  const an = (o) => [o, `${o}/Kalender`, `${o}/Startseite`];
  const nurDort = (z, o) => z.some((x) => x === `PUT ${o}/Kalender/kalender-daten.json`) && !z.some((x) => /^(PUT|POST) (Kalender App|Rüb Cockpit)/.test(x));
  r = await lauf(b, an(`Rüb/${OBEN}`), kalSchritte);
  pruef('E Ordner unter Rüb/: neues Gerät findet ihn', nurDort(r.zugriffe, `Rüb/${OBEN}`), r.zugriffe);
  r = await lauf(b, an(`Rüb/${OBEN}`), async (p) => { await p.goto('http://localhost:8780/'); await p.waitForTimeout(1500);
    return p.evaluate(() => ['Rüb, Jana & Peter/Belege', 'Rüb/Rüb, Jana & Peter/Belege', 'Bleibt/x', 'Rüb-Verwaltung App/Startseite/a.json', 'Rüb Cockpit/b.json', 'Wiedervorlage'].map((x) => ORDNER.pfad(ORDNER.pfad(x))).join('|')); });
  pruef('E2 Gemerkte Pfade folgen in den Hauptordner', r.erg === `Rüb/Rüb, Jana & Peter/Belege|Rüb/Rüb, Jana & Peter/Belege|Bleibt/x|Rüb/${OBEN}/Startseite/a.json|Rüb/${OBEN}/Startseite/b.json|Rüb/Wiedervorlage`, r.erg);
  r = await lauf(b, an('Privat/Meine App'), kalSchritte, { gemerkt: { karte: { 'Kalender App': `${OBEN}/Kalender` }, basis: OBEN, kennung: 'K1' }, wo: { name: 'Meine App', parentReference: { path: '/drive/root:/Privat' } } });
  pruef('F Beliebig verschoben und umbenannt: über Kennung gefunden', nurDort(r.zugriffe, 'Privat/Meine App'), r.zugriffe);
  r = await lauf(b, [], async (p) => { await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(2000); return p.innerText('body'); }, { gemerkt: { karte: { 'Kalender App': `${OBEN}/Kalender` } } });
  pruef('G Ordner weg: Hinweis statt leerer neuer Daten', /wurde im OneDrive nicht gefunden/.test(r.erg) && !r.zugriffe.some((x) => /^(PUT|POST)/.test(x)), [r.erg.slice(0, 300), r.zugriffe]);

  await b.close(); console.log(ok ? '\nORDNER-UMZUG: BESTANDEN' : '\nORDNER-UMZUG: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
