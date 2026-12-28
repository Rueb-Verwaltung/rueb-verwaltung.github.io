// C150: Startseite ohne Kachel „Scans“; eine gespeicherte Wahl „Scans“ wird zu „Post“.
// Start: Testserver auf 8780, dann: node tests/kachel-scans-c150-test.js
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; console.log('     ', JSON.stringify(info)); } };
  const lauf = async (fav) => {
    const ctx = await b.newContext({ ...devices['iPhone 13'] });
    await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
    await ctx.addInitScript((f) => { localStorage.setItem('rb.person', '"Peter"'); if (f) localStorage.setItem('rb.favoriten', JSON.stringify(f)); }, fav);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/'); await p.waitForTimeout(1200);
    const r = await p.evaluate(() => { favoritenRender(); mehrRender(); favWahlRender(); return { kacheln: [...document.querySelectorAll('#favoriten a')].map((x) => x.textContent), wahl: [...document.querySelectorAll('#fav-wahl input')].map((x) => x.value), gewaehlt: [...document.querySelectorAll('#fav-wahl input:checked')].map((x) => x.value), post: [...document.querySelectorAll('#favoriten a')].find((x) => x.textContent === 'Post')?.getAttribute('href') }; });
    r.errs = errs; await ctx.close(); return r;
  };
  const [std, beide, nurScans] = await Promise.all([lauf(null), lauf(['scans', 'aufgaben', 'post', 'ki']), lauf(['aufgaben', 'scans'])]);
  pruef('Auswahl ohne „Scans“, „Post“ bleibt', !std.wahl.includes('scans') && std.wahl.includes('post') && beide.post === 'scan-eingang/#post', [std, beide]);
  pruef('Beide gewählt: nur noch einmal „Post“', beide.kacheln.join() === 'Post,Aufgaben,KI' && beide.gewaehlt.join() === 'post,aufgaben,ki', beide);
  pruef('Nur „Scans“ gewählt: daraus wird „Post“', nurScans.kacheln.join() === 'Aufgaben,Post', nurScans);
  const kurz = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../manifest.webmanifest'), 'utf8')).shortcuts.map((x) => x.short_name);
  pruef('Schnellzugriff am App-Symbol: „Post“ ja, „Scans“ nein (C152)', kurz.includes('Post') && !kurz.includes('Scans'), kurz);
  pruef('Keine JS-Fehler', ![std, beide, nurScans].some((x) => x.errs.length), [std.errs, beide.errs, nurScans.errs]);
  await b.close(); console.log(ok ? '\nKACHEL: BESTANDEN' : '\nKACHEL: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
