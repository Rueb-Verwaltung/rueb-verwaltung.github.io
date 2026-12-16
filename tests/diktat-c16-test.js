// C16: Diktieren in allen Blättern (gemeinsam.js) – Text wird angehängt, eigene Mikrofone bleiben, Zahlenfelder ohne
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  const daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: [] });
    if (m === 'PUT') return json({ eTag: 'x', id: 'f' });
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e1', lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.addInitScript(() => {
    const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'rb', 'ka', 'fa']) localStorage.setItem(k + '.token', t);
    // Spracherkennung simulieren
    window.SpeechRecognition = class { start() { window.__gestartet = (window.__gestartet || 0) + 1; setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'Rechnung bis Freitag prüfen' }]] }); this.onend?.(); }, 50); } stop() { this.onend?.(); } };
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/realcash/#plan'); await p.waitForTimeout(2000);
  await p.evaluate(() => formular(S.daten.posten[0])); await p.waitForTimeout(500);
  const k = await p.$$eval('#dlg .rb-diktat', (x) => x.map((b) => b.getAttribute('aria-label')));
  pruef('Real Cash: Mikrofon bei Bezeichnung und Notiz, nicht bei Betrag und Staffel', k.some((x) => /Bezeichnung/.test(x)) && k.some((x) => /Notiz/.test(x)) && !k.some((x) => /^Diktieren: Betrag/.test(x) || /Staffel/.test(x)), k);
  await p.fill('#f-notiz', 'Vertrag'); await p.click('#f-notiz + .rb-diktat'); await p.waitForTimeout(300);
  pruef('Diktat wird an vorhandenen Text angehängt', (await p.inputValue('#f-notiz')) === 'Vertrag Rechnung bis Freitag prüfen', await p.inputValue('#f-notiz'));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c16-realcash.png' });
  // Neu gezeichnetes Formular (Segment wechseln) bekommt wieder Mikrofone, ohne doppelt
  await p.click('[data-seg="rhythmus"][data-wert="jährlich"]'); await p.waitForTimeout(400);
  const n = await p.$$eval('#f-notiz ~ .rb-diktat', (x) => x.length);
  pruef('Nach Neuzeichnen genau ein Mikrofon an der Notiz', n === 1, n);
  pruef('Real Cash: keine JS-Fehler', !errs.length, errs);
  // Kalender: Schnelleingabe hat eigenes Mikrofon → kein zweites
  await p.goto('http://localhost:8780/kalender/#heute'); await p.waitForTimeout(2000);
  await p.evaluate(() => eintragBlatt(null, true)); await p.waitForTimeout(500);
  const kal = await p.evaluate(() => ({ schnell: !!document.querySelector('#e-schnell + .rb-diktat'), titel: !!document.querySelector('#e-titel + .rb-diktat') }));
  pruef('Kalender: kein zweites Mikrofon an der Schnelleingabe, aber am Titel', !kal.schnell && kal.titel, kal);
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c16-kalender.png' });
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC16: BESTANDEN' : '\nC16: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
