// C49: Büro › Steuer – Quellenliste mit amtlichen Links (auch ohne Steuerakte)
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: [] });
    if (u.includes('/mailFolders')) return json({ value: [] });
    if (u.includes('/children')) return json({ value: [] });
    if (m !== 'GET') return json({ id: 'x', eTag: 'e' });
    return json({}, 404);
  });
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['se', 'rb', 'sc']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#steuer'); await p.waitForTimeout(2500);
  pruef('Karte „Quellen“ im Steuerbereich', await p.isVisible('.st-quellen summary'));
  await p.click('.st-quellen summary'); await p.waitForTimeout(300);
  const links = await p.$$eval('.st-quellen a', (x) => x.map((a) => [a.textContent.trim(), a.href, a.target]));
  pruef('13 Links, alle amtlich und in neuem Fenster', links.length === 13 && links.every(([, u, t]) => /^https:\/\/(www\.)?(gesetze-im-internet\.de|esth\.bundesfinanzministerium\.de|bundesfinanzministerium\.de|bundesfinanzhof\.de|elster\.de)\//.test(u) && t === '_blank'), links);
  pruef('§ 21 und § 35a EStG enthalten', links.some(([t, u]) => /§ 21/.test(t) && u.endsWith('estg/__21.html')) && links.some(([t, u]) => /§ 35a/.test(t) && u.endsWith('estg/__35a.html')));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c49-quellen.png', fullPage: true });
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC49: BESTANDEN' : '\nC49: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
