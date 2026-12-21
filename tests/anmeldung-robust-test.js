// C136: Anmeldung darf in keinem Modul in einer Sackgasse enden.
// Start: Testserver auf 8780 (siehe datenerhalt-test.js), dann: node tests/anmeldung-robust-test.js
const { chromium, devices } = require('playwright');
const B = 'http://localhost:8780';
const MODULE = [['fa', '/familie/'], ['ka', '/kalender/'], ['se', '/scan-eingang/'], ['rc', '/realcash/'], ['rb', '/']];
const frisch = () => ({ access: 'x', refresh: 'gut', ablauf: Date.now() + 3600e3 });
const alt = (r) => ({ access: 'x', refresh: r, ablauf: 1 });
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 400)); } };
  // tok: Verhalten des Token-Endpunkts; ls: Gerätespeicher
  async function neu({ ls = {}, tok = 'ok', init } = {}) {
    const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE', serviceWorkers: 'block' });
    const z = { authorize: [], anfragen: [], tok };
    await ctx.route('https://login.microsoftonline.com/**', (r) => {
      const u = new URL(r.request().url());
      if (u.pathname.endsWith('/authorize')) { z.authorize.push(u.searchParams); return r.fulfill({ contentType: 'text/html', body: '<h1>Microsoft</h1>' }); }
      const q = new URLSearchParams(r.request().postData()); z.anfragen.push(q);
      const h = { 'access-control-allow-origin': '*' }, art = typeof z.tok === 'function' ? z.tok(q) : z.tok;
      if (art === 'ok') return r.fulfill({ headers: h, json: { access_token: 'neu', refresh_token: 'neu-r', expires_in: 3600 } });
      if (art === 'nein') return r.fulfill({ status: 400, headers: h, json: { error: 'invalid_grant', error_description: 'abgelaufen' } });
      if (art === '503') return r.fulfill({ status: 503, headers: h, body: '<html>kaputt</html>' });
      if (art === 'netz') return r.abort();
      // 'haengt': nie antworten
    });
    await ctx.route('https://graph.microsoft.com/**', (r) => z.graphHaengt ? null : r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, json: {} }));
    const p = await ctx.newPage(); z.errs = []; p.on('pageerror', (e) => z.errs.push(e.message));
    await p.goto(B + '/fonts/'); await p.evaluate((o) => { for (const k in o) localStorage.setItem(k, JSON.stringify(o[k])); }, { 'rb.starthilfeFertig': true, ...ls });
    if (init) await p.evaluate(init);
    return { p, ctx, z };
  }
  const knopf = (p) => p.locator('#btn-login, #anmelden').first();
  const sichtbar = (p, ms = 4000) => knopf(p).waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
  const token = (p, k) => p.evaluate((x) => JSON.parse(localStorage.getItem(x + '.token') || 'null'), k);

  async function modul([k, pfad]) {
    { // Fehler aus dem Screenshot: Rückkehr mit unbekanntem state, keine Anmeldung vorhanden
      const { p, ctx, z } = await neu(); await p.goto(B + pfad + '?code=c&state=fremd');
      pr(k + ': ungültige Rückkehr zeigt Anmeldeknopf', await sichtbar(p), await p.innerText('body'));
      pr(k + ': Adresse ist bereinigt', !/code=/.test(p.url()), p.url());
      await knopf(p).click(); await p.waitForURL(/microsoftonline/);
      const st = z.authorize[0].get('state');
      await p.goto(B + pfad + '?code=c2&state=' + st); await p.waitForTimeout(1200);
      pr(k + ': zweiter Versuch meldet an', (await token(p, k))?.refresh === 'neu-r' && !await knopf(p).isVisible());
      await ctx.close(); }
    { // gleiche Lage, aber ein anderes Modul ist noch angemeldet
      const o = k === 'ka' ? 'fa' : 'ka';
      const { p, ctx } = await neu({ ls: { [o + '.token']: frisch() } }); await p.goto(B + pfad + '?code=c&state=fremd'); await p.waitForTimeout(1500);
      pr(k + ': ungültige Rückkehr nutzt Anmeldung des anderen Moduls', !!(await token(p, k))?.refresh && !await knopf(p).isVisible());
      await ctx.close(); }
    { // zwei Versuche offen: der erste bleibt gültig
      const { p, ctx, z } = await neu(); await p.goto(B + pfad); await sichtbar(p); await knopf(p).click(); await p.waitForURL(/microsoftonline/);
      await p.goto(B + pfad); await sichtbar(p); await knopf(p).click(); await p.waitForURL(/microsoftonline/);
      await p.goto(B + pfad + '?code=c&state=' + z.authorize[0].get('state')); await p.waitForTimeout(1200);
      pr(k + ': erster von zwei Versuchen bleibt gültig', (await token(p, k))?.refresh === 'neu-r');
      await ctx.close(); }
    { // Störung bei Microsoft: angemeldet bleiben
      const { p, ctx } = await neu({ ls: { [k + '.token']: alt('gut') }, tok: '503' }); await p.goto(B + pfad); await p.waitForTimeout(1500);
      pr(k + ': Störung bei Microsoft meldet nicht ab', (await token(p, k))?.refresh === 'gut');
      await ctx.close(); }
    { // eigene Anmeldung abgelaufen, die eines anderen Moduls gilt noch
      const o = k === 'ka' ? 'fa' : 'ka';
      const { p, ctx } = await neu({ ls: { [k + '.token']: alt('tot'), [o + '.token']: alt('gut') }, tok: (q) => q.get('refresh_token') === 'tot' ? 'nein' : 'ok' });
      await p.goto(B + pfad); await p.waitForTimeout(1500);
      pr(k + ': abgelaufen → andere Anmeldung übernommen', (await token(p, k))?.refresh === 'neu-r' && !await knopf(p).isVisible());
      await ctx.close(); }
    { // alles abgelaufen: Anmeldeknopf, bekanntes Konto ohne Auswahl
      const { p, ctx, z } = await neu({ ls: { [k + '.token']: alt('tot'), [k + '.konto']: { name: 'T', mail: 't@example.org' } }, tok: 'nein' });
      await p.goto(B + pfad); pr(k + ': abgelaufen zeigt Anmeldeknopf', await sichtbar(p), await p.innerText('body'));
      if (await knopf(p).isVisible()) { await knopf(p).click(); await p.waitForURL(/microsoftonline/); }
      pr(k + ': bekanntes Konto ohne Kontoauswahl', z.authorize[0]?.get('login_hint') === 't@example.org' && !z.authorize[0].get('prompt'));
      await ctx.close(); }
    { // Gerätespeicher voll: Anmeldung klappt trotzdem, Offline-Eingaben bleiben
      const { p, ctx, z } = await neu({ ls: { 'fa.offline-probe': 'wichtig' }, init: () => { localStorage.setItem('ka.cache', 'x'.repeat(3e6)); let n = 1e6; while (n > 0) { try { localStorage.setItem('fuell' + n + Math.random(), 'x'.repeat(n)); } catch { n = Math.floor(n / 2); } } } });
      await p.goto(B + pfad); await sichtbar(p); await knopf(p).click(); await p.waitForURL(/microsoftonline/);
      await p.goto(B + pfad + '?code=c&state=' + z.authorize[0].get('state')); await p.waitForTimeout(1200);
      pr(k + ': voller Gerätespeicher verhindert Anmeldung nicht', (await token(p, k))?.refresh === 'neu-r');
      pr(k + ': andere Gerätedaten bleiben', await p.evaluate(() => localStorage.getItem('fa.offline-probe')) === '"wichtig"');
      await ctx.close(); }
    { // OneDrive antwortet nie: Notausgang
      const { p, ctx, z } = await neu({ ls: { [k + '.token']: frisch() } }); z.graphHaengt = true; await p.goto(B + pfad); await p.waitForTimeout(16000);
      const not = await p.isVisible('#rb-notausgang'), t = (await p.innerText('body')).trim();
      pr(k + ': hängendes Netz → Notausgang', not, t);
      if (not) { await p.click('#rb-notausgang button:nth-of-type(2)'); pr(k + ': Notausgang führt zur Anmeldung', await p.waitForURL(/microsoftonline/, { timeout: 4000 }).then(() => true, () => false)); }
      await ctx.close(); }
  }
  async function willkommen() { // Anmeldung läuft ab, während die Willkommenskarte noch offen ist
    const { p, ctx } = await neu({ ls: { 'rb.starthilfeFertig': false, 'rb.token': alt('tot') }, tok: 'nein' });
    await p.goto(B + '/'); pr('rb: Willkommenskarte zeigt Anmeldeknopf nach Ablauf', await p.locator('#sh-an').waitFor({ state: 'visible', timeout: 4000 }).then(() => true, () => false));
    await ctx.close();
  }
  const nur = process.argv[2];
  if (!nur || nur === 'rb') await willkommen();
  await Promise.all(MODULE.filter(([k]) => !nur || k === nur).map((m) => modul(m).catch((e) => pr(m[0] + ': Testlauf', false, e.message))));
  await b.close(); console.log(ok ? 'ANMELDUNG: BESTANDEN' : 'ANMELDUNG: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
