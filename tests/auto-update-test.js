// Neue Version lädt von selbst: sofort, wenn nichts offen ist; mit offenem Blatt erst nach dem Schließen; kein Neuladen ohne Änderung
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 300)); } };
  const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE' });
  let neu = false;
  // Server-Prüfabruf: bei „neu“ eine höhere app.js-Version melden
  await ctx.route(/\/familie\/\?pruefen=/, async (r) => {
    const res = await r.fetch(); let t = await res.text();
    if (neu) t = t.replace(/app\.js\?v=(\d+)/, (m, v) => 'app.js?v=' + (+v + 1));
    r.fulfill({ response: res, body: t });
  });
  await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await ctx.addInitScript(() => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); let ladungen = 0; p.on('load', () => ladungen++);
  await p.goto('http://localhost:8780/familie/#listen'); await p.waitForTimeout(2000);
  const l0 = ladungen;
  await p.evaluate(() => RB_UPDATE.pruefen()); await p.waitForTimeout(1500);
  pr('Gleiche Version: kein Neuladen', ladungen === l0, ladungen);
  // Blatt offen → warten
  neu = true;
  await p.evaluate(() => { const d = document.createElement('dialog'); d.id = 'tdlg'; d.innerHTML = '<input id="ti">'; document.body.appendChild(d); d.showModal(); document.getElementById('ti').focus(); });
  await p.evaluate(() => RB_UPDATE.pruefen()); await p.waitForTimeout(2500);
  pr('Mit offenem Blatt: kein Neuladen, Hinweis sichtbar', ladungen === l0 && await p.isVisible('#rb-update'), ladungen);
  await p.evaluate(() => document.getElementById('tdlg').close()); await p.waitForTimeout(3500);
  pr('Nach Schließen des Blatts: lädt von selbst neu', ladungen === l0 + 1, ladungen);
  // Schutz gegen Schleife: direkt danach noch einmal „neu“ → nur Hinweis
  await p.waitForTimeout(800); const l1 = ladungen;
  await p.evaluate(() => RB_UPDATE.pruefen()); await p.waitForTimeout(2000);
  pr('Kein zweites automatisches Neuladen innerhalb einer Minute', ladungen === l1, ladungen);
  await b.close(); console.log(ok ? 'AUTO-UPDATE: BESTANDEN' : 'AUTO-UPDATE: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
