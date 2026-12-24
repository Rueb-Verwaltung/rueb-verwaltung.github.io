// C196: Kalender und Familie zeigen sofort den letzten Stand, Dateien kommen aus dem Speicher, Effekte beim Antippen.
// Start: node tests/schnell-c189-test.js   (eigener Server mit 150 ms Verzögerung; WURZEL = Ordner mit allen Repos, sonst ../../site). Daten erfunden.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const WURZEL = process.env.WURZEL || path.join(__dirname, '../../site'), NUR_MESSEN = !!process.env.MESSEN;
const TYP = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/json' };
const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
let zahl = 0, warten = 150;
const server = http.createServer((q, a) => { zahl++; const u = new URL(q.url, 'http://x'); let f = path.join(WURZEL, decodeURIComponent(u.pathname)); if (u.pathname.endsWith('/')) f += 'index.html';
  setTimeout(() => fs.readFile(f, (e, d) => { a.writeHead(e ? 404 : 200, { 'Content-Type': TYP[path.extname(f)] || 'text/plain', 'Cache-Control': 'max-age=600' }); a.end(e ? '' : d); }), warten); });
(async () => {
  await new Promise((r) => server.listen(0, r)); const B = `http://localhost:${server.address().port}/`;
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('     ', JSON.stringify(i ?? null).slice(0, 500)); } };
  const a = (id, titel) => ({ id, titel, faellig: tag(0), person: 'Peter', bereich: '', angelegt: '2026-12-01T10:00:00Z' });
  const alt = { version: 1, verlauf: [], export: null, archiv: [], termine: [], aufgaben: [a('a1', 'Alter Stand')] };
  let fern = { ...alt, aufgaben: [a('a1', 'Alter Stand'), a('a2', 'Neu vom anderen Handy')] }, puts = [], graphPause = 1500;
  const fam = { version: 1, listen: [{ id: 'l1', name: 'Einkauf', punkte: [] }], karten: [], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], maengel: [] };
  const neuCtx = async (sw, extra = {}) => {
    const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE', serviceWorkers: sw ? 'allow' : 'block', ...extra });
    await ctx.route(/openholidays|login\.microsoft|workers\.dev/, (r) => r.fulfill({ status: 404, body: '' }));
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('kalender-daten.json:/content') && m === 'PUT') { puts.push({ etag: r.request().headers()['if-match'], daten: JSON.parse(r.request().postData()) }); return json({ eTag: 'e2' }); }
      if (m === 'PUT') return json({ id: 'f', eTag: 'n' });
      if (/(kalender|familie)-daten\.json\?/.test(u)) { await new Promise((x) => setTimeout(x, graphPause)); return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/' + (u.includes('kalender-daten') ? 'kal' : 'fam') }); }
      if (u.includes('/children') || u.includes('search(') || u.includes('/me/m')) return json({ value: [] });
      return json({}, 404);
    });
    await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(r.request().url().endsWith('kal') ? fern : fam) }));
    await ctx.addInitScript(([alt, fam, h]) => {
      if (location.protocol === 'about:' || localStorage.getItem('da')) return;
      localStorage.setItem('da', '1'); const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
      for (const k of ['ka', 'rb', 'se', 'fa', 'rc']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.export', '"0"'); localStorage.setItem('ka.cockpitTag', JSON.stringify(h)); localStorage.setItem('rb.starthilfeFertig', 'true');
      localStorage.setItem('ka.cache', JSON.stringify({ daten: alt, zeit: 1 })); localStorage.setItem('fa.cache', JSON.stringify({ daten: fam, zeit: 1 }));
    }, [alt, fam, tag(0)]);
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); return { ctx, p, errs };
  };
  // 1. Zweites Öffnen mit Service Worker: Dateien aus dem Speicher
  {
    const { ctx, p, errs } = await neuCtx(true);
    const oeffnen = async () => { await p.goto('about:blank'); await p.waitForTimeout(300); zahl = 0; const t = Date.now(); await p.goto(B + 'kalender/#aufgaben', { waitUntil: 'commit' }); await p.waitForSelector('[data-aufgabe]'); return { ms: Date.now() - t, dateien: zahl }; };
    const erst = await oeffnen(); await p.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; }); await p.waitForTimeout(1500);
    await oeffnen(); await p.waitForTimeout(1500); const dann = await oeffnen();
    console.log('     Messung (150 ms je Datei, OneDrive 1500 ms): erstes Öffnen', erst, '· weiteres Öffnen', dann);
    if (NUR_MESSEN) { await b.close(); server.close(); return; }
    pr('Weiteres Öffnen: höchstens 3 Dateien aus dem Netz', dann.dateien <= 3, dann);
    pr('Aufgaben unter 1 Sekunde sichtbar, obwohl OneDrive länger braucht', dann.ms < 1000, dann);
    // Netz hängt: Seite kommt trotzdem
    warten = 5000; const haengt = await oeffnen(); warten = 150; pr('Hängendes Netz: Seite nach spätestens 1,5 s', haengt.ms < 1500, haengt);
    await p.waitForTimeout(5200);
    // Neue ?v=-Nummer wird sofort geholt
    const frisch = await p.evaluate(async () => { await fetch('/effekte.js?v=1'); await fetch('/effekte.js?v=999'); const c = await caches.open((await caches.keys()).find((k) => k.startsWith('kalender-'))); return (await c.keys()).map((k) => k.url).filter((u) => u.includes('effekte')); });
    await p.waitForTimeout(500); const spaeter = await p.evaluate(async () => { const c = await caches.open((await caches.keys()).find((k) => k.startsWith('kalender-'))); return (await c.keys()).map((k) => k.url).filter((u) => u.includes('effekte')); });
    pr('Neue Versionsnummer ersetzt die alte Datei im Speicher', spaeter.length === 1 && spaeter[0].endsWith('v=999'), [frisch, spaeter]);
    pr('Nichts von OneDrive im Zwischenspeicher', await p.evaluate(async () => { for (const n of await caches.keys()) for (const k of await (await caches.open(n)).keys()) if (new URL(k.url).origin !== location.origin) return false; return true; }));
    pr('Service Worker: keine JS-Fehler', !errs.length, errs); await ctx.close();
  }
  // 2. Erst letzter Stand, dann neuer; Speichern wartet auf den neuen Stand
  {
    const { ctx, p, errs } = await neuCtx(false); warten = 0; puts = [];
    await p.goto(B + 'kalender/#aufgaben'); await p.waitForSelector('[data-aufgabe="a1"]');
    pr('Letzter Stand sofort, Hinweis „Aktualisiere …“', !(await p.locator('[data-aufgabe="a2"]').count()) && /Aktualisiere/.test(await p.innerText('#stand')));
    await p.evaluate(() => { window.fertig = speichern((d) => { d.aufgaben.push({ id: 'a3', titel: 'Schnell getippt', faellig: heute(), person: 'Peter', bereich: '' }); }); });
    pr('Vor dem Laden wird nichts geschrieben', !puts.length);
    await p.evaluate(() => window.fertig); await p.waitForTimeout(300);
    pr('Gespeichert auf Basis des neuen Stands, mit Versionsprüfung', puts[0]?.etag === 'e1' && puts[0].daten.aufgaben.map((x) => x.id).join() === 'a1,a2,a3', puts);
    pr('Neuer Stand vom anderen Handy erscheint', await p.locator('[data-aufgabe="a2"]').count() === 1);
    await p.goto(B + 'familie/#listen'); await p.waitForSelector('text=Einkauf'); pr('Familie: letzter Stand sofort', /Aktualisiere/.test(await p.innerText('#stand')));
    pr('Daten: keine JS-Fehler', !errs.length, errs); await ctx.close();
  }
  // 3. Effekte
  for (const ruhig of [false, true]) {
    const n = ruhig ? 'Weniger Bewegung' : 'Effekte'; graphPause = 0;
    const { ctx, p, errs } = await neuCtx(false, { reducedMotion: ruhig ? 'reduce' : 'no-preference' });
    await p.addInitScript(() => { addEventListener('pagereveal', (e) => setTimeout(() => { window.WECHSEL = [!!e.viewTransition, document.documentElement.className, document.documentElement.style.getPropertyValue('--rb-x')]; })); });
    await p.goto(B); await p.waitForTimeout(1200); const k = await p.locator('a.modul[href="kalender/"]').boundingBox();
    await p.mouse.move(k.x + 30, k.y + 30); await p.mouse.down(); await p.waitForTimeout(120);
    const druck = await p.evaluate(() => getComputedStyle(document.querySelector('a.modul[href="kalender/"]')).scale);
    pr(`${n}: Kachel gibt beim Drücken ${ruhig ? 'nicht ' : ''}nach`, ruhig ? druck === 'none' : Math.abs(parseFloat(druck) - 0.96) < 0.01, druck);
    await p.mouse.up(); await p.waitForURL('**/kalender/**'); if (process.env.BILDER && !ruhig) await p.screenshot({ path: process.env.BILDER + '/uebergang.png' }).catch(() => {}); await p.waitForSelector('.kt');
    const w = await p.evaluate(() => window.WECHSEL); pr(`${n}: Kalender ${ruhig ? 'öffnet ohne Übergang' : 'wächst aus der Kachel'}`, ruhig ? !w?.[0] : w?.[0] && /rb-hin/.test(w[1]) && parseFloat(w[2]) > 0, w);
    await p.waitForTimeout(700); pr(`${n}: Übergang räumt auf`, !(await p.evaluate(() => document.documentElement.className)).includes('rb-h'));
    if (!ruhig) {
      await p.click('.nav [data-b="aufgaben"]'); await p.waitForTimeout(40); pr('Effekte: Lichtpunkt und Inhalt gleitet ein', await p.evaluate(() => !!document.querySelector('.rb-licht') && document.querySelector('main').classList.contains('rb-rein')));
      await p.waitForTimeout(700); pr('Effekte: nichts bleibt zurück', await p.evaluate(() => !document.querySelector('.rb-licht,.rb-tipp,.rb-los,.rb-huepf,.rb-rein')));
      await p.click('.logo-link'); await p.waitForURL(B + '**'); await p.waitForSelector('.module'); await p.waitForTimeout(100); const h = await p.evaluate(() => window.WECHSEL); pr('Effekte: zurück schrumpft die Seite zur Kachel', h?.[0] && /rb-her/.test(h[1]), h);
    }
    pr(`${n}: keine JS-Fehler`, !errs.length, errs); await ctx.close();
  }
  await b.close(); server.close(); console.log(ok ? '\nSCHNELL C196: BESTANDEN' : '\nSCHNELL C196: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch', e.message); process.exit(1); });
