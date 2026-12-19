// C94: Ein Schalter Hell/Dunkel gilt für Startseite und alle Module
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 300)); } };
  const ctx = await b.newContext({ colorScheme: 'light' });
  await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await ctx.route('https://login.microsoftonline.com/**', (r) => r.fulfill({ status: 404, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const thema = () => p.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const grund = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(800);
  pruef('Startseite folgt System (hell)', await thema() === 'light', await thema());
  await p.goto('http://localhost:8780/#mehr'); await p.waitForTimeout(800);
  await p.click('[data-thema="dunkel"]'); await p.waitForTimeout(200);
  pruef('Startseite dunkel nach Schalter', await thema() === 'dark');
  const g1 = await grund();
  for (const m of ['kalender/', 'familie/', 'realcash/', 'scan-eingang/']) {
    await p.goto('http://localhost:8780/' + m); await p.waitForTimeout(900);
    pruef(m + ' dunkel', await thema() === 'dark', await thema());
  }
  await p.goto('http://localhost:8780/#mehr'); await p.waitForTimeout(800);
  await p.click('[data-thema="hell"]'); await p.waitForTimeout(200);
  pruef('Startseite hell, Hintergrund geändert', await thema() === 'light' && (await grund()) !== g1);
  for (const m of ['kalender/', 'familie/', 'realcash/', 'scan-eingang/']) {
    await p.goto('http://localhost:8780/' + m); await p.waitForTimeout(900);
    pruef(m + ' hell', await thema() === 'light', await thema());
  }
  // Umschalten im Modul gilt auch für die Startseite
  await p.goto('http://localhost:8780/kalender/#mehr'); await p.waitForTimeout(1200);
  const k = await p.$('#m-design [data-w="dunkel"]');
  if (k) { await k.click(); await p.goto('http://localhost:8780/'); await p.waitForTimeout(700); pruef('Schalter im Kalender gilt für Startseite', await thema() === 'dark'); }
  else console.log('(Kalender-Mehr ohne Anmeldung nicht sichtbar – übersprungen)');
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nTHEMA: BESTANDEN' : '\nTHEMA: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
