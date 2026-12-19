// Büro: Abmelden bleibt abgemeldet (geteilte Anmeldung übernimmt kein Token), „Neu anmelden“ fragt Berechtigungen neu ab
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 500)); } };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  let loginUrl = null;
  await ctx.route('https://login.microsoftonline.com/**', (r) => { loginUrl = r.request().url(); r.fulfill({ status: 200, contentType: 'text/html', body: '<p>Login</p>' }); });
  await ctx.route('https://graph.microsoft.com/**', (r) => {
    const u = r.request().url();
    if (u.includes('/me?') || u.endsWith('/me')) return r.fulfill({ contentType: 'application/json', body: '{"displayName":"Test","mail":"t@x"}' });
    if (u.endsWith('/$batch')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) }) });
    if (u.includes('/children')) return r.fulfill({ contentType: 'application/json', body: '{"value":[]}' });
    return r.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  });
  await ctx.addInitScript(() => { if (sessionStorage.getItem('init')) return; sessionStorage.setItem('init', '1'); const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rb', 'se', 'rc']) localStorage.setItem(k + '.token', t); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#mehr'); await p.waitForTimeout(1500);
  pruef('Mehr zeigt „Neu anmelden“ und „Abmelden“', await p.isVisible('#m-neu') && await p.isVisible('#m-ab'));
  await p.click('#m-ab'); await p.waitForTimeout(1800);
  const st = await p.evaluate(() => ({ se: localStorage.getItem('se.token'), ab: localStorage.getItem('se.abgemeldet'), rb: localStorage.getItem('rb.token') }));
  pruef('Nach Abmelden: kein Büro-Token, Merker gesetzt, andere Module unberührt', !st.se && st.ab && st.rb, st);
  await p.reload(); await p.waitForTimeout(1500);
  pruef('Nach erneutem Laden bleibt Büro abgemeldet', !(await p.evaluate(() => localStorage.getItem('se.token'))));
  // erneut angemeldet (Token wie nach echter Anmeldung) → Neu anmelden
  await p.evaluate(() => { localStorage.removeItem('se.abgemeldet'); localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); });
  await p.reload(); await p.waitForTimeout(1500);
  await p.evaluate(() => { location.hash = '#mehr'; }); await p.waitForTimeout(800);
  await p.click('#m-neu', { timeout: 5000 }); await p.waitForTimeout(1500);
  pruef('„Neu anmelden“ öffnet Microsoft mit prompt=consent und Mail.Send', loginUrl && /prompt=consent/.test(loginUrl) && /Mail\.Send/.test(decodeURIComponent(loginUrl)), loginUrl);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nBÜRO-ABMELDEN: BESTANDEN' : '\nBÜRO-ABMELDEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
