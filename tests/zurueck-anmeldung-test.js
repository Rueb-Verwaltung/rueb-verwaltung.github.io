// Zurück-Geste: nie zurück in die Microsoft-Anmeldung. Modul → Startseite → bleibt auf der Startseite (mit Hinweis); Blatt → schließt.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 300)); } };
  const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE' });
  await ctx.route('https://login.microsoftonline.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Microsoft Anmeldung</title><h1>Anmelden</h1>' }));
  await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb', 'fa', 'rc', 'se']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const zurueck = async () => { await p.goBack({ waitUntil: 'load' }).catch(() => {}); await p.waitForTimeout(900); };
  const wo = () => p.url();
  // Fall 1: Anmeldung → Modul direkt (Rückkehr von Microsoft)
  await p.goto('https://login.microsoftonline.com/oauth'); await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(1500);
  await zurueck();
  pr('Modul: Zurück führt zur Startseite', /localhost:8780\/(#.*)?$/.test(wo()), wo());
  for (let i = 0; i < 3; i++) await zurueck();
  pr('Startseite: mehrfach Zurück bleibt auf der Startseite (nie Microsoft)', /localhost:8780\/(#.*)?$/.test(wo()), wo());
  pr('Startseite: Hinweis „oberste Ebene“', await p.isVisible('#rb-oben'));
  // Fall 2: Startseite → Modul → Reiterwechsel → Zurück
  await p.goto('http://localhost:8780/familie/#listen'); await p.waitForTimeout(1500);
  const reiter = await p.$('.nav a[href="#routinen"]'); if (reiter && await reiter.isVisible()) { await reiter.click(); await p.waitForTimeout(400); }
  await zurueck();
  pr('Reiter in Familie: Zurück führt direkt zur Startseite', /localhost:8780\/(#.*)?$/.test(wo()), wo());
  // Fall 3: Anmeldung → Startseite direkt
  await p.goto('https://login.microsoftonline.com/oauth2'); await p.goto('http://localhost:8780/'); await p.waitForTimeout(1500);
  await zurueck(); await zurueck();
  pr('Startseite nach Anmeldung: Zurück landet nicht bei Microsoft', !/microsoftonline/.test(wo()), wo());
  pr('Keine JS-Fehler', !errs.filter((e) => !/Failed to fetch|NichtAngemeldet/.test(e)).length, errs);
  await b.close(); console.log(ok ? 'ZURÜCK: BESTANDEN' : 'ZURÜCK: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
