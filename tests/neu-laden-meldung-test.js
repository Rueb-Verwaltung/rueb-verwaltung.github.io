// C143: Rückmeldung nach „Neueste Version laden“. Testserver auf 8780
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', serviceWorkers: 'block' }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let pruefung = 'echt', seite = 'echt';   // echt | neu | weg
  await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await ctx.route((u) => u.port === '8780' && u.pathname === '/', async (r) => {
    const art = r.request().url().includes('pruefen=') ? pruefung : seite;
    if (art === 'weg') return r.abort();
    const a = await r.fetch(); let t = await a.text(); if (art === 'neu') t = t.replace(/cockpit\.js\?v=\d+/, 'cockpit.js?v=999');
    r.fulfill({ response: a, body: t });
  });
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const los = async () => { await p.goto('http://localhost:8780/#mehr'); await p.waitForTimeout(1200); };
  // Text lesen, sobald die Meldung erscheint: Erfolg steht nur gut 2 s (C209)
  const klick = async () => { await p.evaluate(() => document.querySelector('#rb-neu-meldung')?.remove()); await p.click('#m-update'); const m = p.locator('#rb-neu-meldung'); await m.waitFor({ timeout: 8000 }).catch(() => {}); const t = (await m.count()) ? await m.innerText() : ''; await p.waitForTimeout(300); return t; };
  await los(); pruef('Beim normalen Öffnen keine Meldung', await p.locator('#rb-neu-meldung').count() === 0);
  let t = await klick(); pruef('Schon aktuell: „Sie haben die neueste Version“', t.includes('Sie haben die neueste Version'), t);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.waitForTimeout(3500); pruef('Meldung verschwindet von selbst', await p.locator('#rb-neu-meldung').count() === 0);
  pruefung = 'weg'; t = await klick(); pruef('Ohne Verbindung: nicht neu geladen, Knopf wieder frei', t.includes('keine Verbindung') && await p.isEnabled('#m-update'), t);
  pruefung = 'neu'; t = await klick(); pruef('Alte Version kommt zurück: ehrlicher Hinweis', t.includes('noch nicht angekommen'), t);
  seite = 'neu'; t = await klick(); pruef('Neue Version: „Hat geklappt“', t.includes('Hat geklappt'), t);
  pruef('Ergebnis bleibt unter dem Knopf stehen', /Geprüft um \d\d:\d\d Uhr/.test(await p.innerText('#m-update-info')), await p.innerText('#m-update-info'));
  // Hängende Schritte: früher blieb es bei „Wird geladen …“, ohne Meldung
  pruefung = seite = 'echt'; await p.goto('http://localhost:8780/sw.js'); await los(); await p.evaluate(() => { window.fetch = () => new Promise(() => {}); }); await p.click('#m-update');
  pruef('Prüfung hängt: nach höchstens 10 Sekunden Meldung, Knopf wieder frei', await p.waitForSelector('#rb-neu-meldung', { timeout: 13000 }).then(() => p.isEnabled('#m-update'), () => false));
  await p.goto('http://localhost:8780/sw.js'); await los(); await p.evaluate(() => { ServiceWorkerContainer.prototype.getRegistrations = () => new Promise(() => {}); }); await p.click('#m-update');
  pruef('Aufräumen hängt: lädt trotzdem neu und meldet es', await p.waitForSelector('#rb-neu-meldung', { timeout: 12000 }).then(() => p.innerText('#rb-neu-meldung').then((x) => x.includes('neueste Version')), () => false));
  pruef('Keine Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'NEU LADEN: BESTANDEN' : 'NEU LADEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
