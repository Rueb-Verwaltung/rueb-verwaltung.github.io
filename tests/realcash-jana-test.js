// Start: Testseite auf Port 8780, rc-demo.json aus demoDaten() daneben legen, dann: node tests/realcash-jana-test.js
// Real Cash im iPhone-Format als Jana (Testseite 8780, Beispieldaten aus demoDaten())
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const daten = fs.readFileSync(__dirname + '/rc-demo.json', 'utf8');
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const puts = [];
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (m === 'PUT') { puts.push(u.split('root:/')[1]); return json({ eTag: 'e2', id: 'f' }); }
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e1', lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: daten }));
  await p.addInitScript(() => {
    const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
    for (const k of ['rc', 'rb']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Jana"');
  });
  for (const v of ['heute', 'plan', 'kalender', 'vermoegen', 'mehr']) {
    await p.goto('http://localhost:8780/realcash/#' + v); await p.waitForTimeout(1500);
    await p.screenshot({ path: `rcj-${v}.png`, fullPage: v === 'mehr' });
    if (v === 'mehr') console.log('Import/Speicherort sichtbar:', await p.locator('[data-import], [data-pfad]').count());
    const kleine = await p.$$eval('button, a, input, select', (els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 40 || r.width < 40); }).map((e) => `${e.tagName}:${(e.innerText || e.getAttribute('aria-label') || e.name || '').trim().slice(0, 25)}(${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)})`));
    console.log(v, 'kleine Tippflächen:', kleine.slice(0, 12).join(' | ') || '-');
  }
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(1500);
  console.log('Startseite Favoriten:', await p.$$eval('#favoriten a', (a) => a.map((x) => x.innerText).join(', ')));
  console.log('PUTs:', puts); console.log('Fehler:', errs); await b.close();
})();
