// C142: Lesbarkeit aller Knöpfe und Texte der Startseite, hell und dunkel; Abmelden/Version oben unter „Mehr“. Testserver auf 8780
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  await Promise.all(['dark', 'light'].map(async (colorScheme) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
    await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('rb.person', '"Peter"'); });
    for (const a of ['heute', 'ki', 'mehr']) {
      await p.goto('http://localhost:8780/?' + Math.random() + '#' + a); await p.waitForTimeout(1200);
      const schlecht = await p.evaluate(() => {
        const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number), L = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
        const grund = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] === 1) return c.slice(0, 3); } return [255, 255, 255]; };
        return [...document.querySelectorAll('body *')].filter((e) => e.offsetParent && !e.disabled && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => { const x = L(rgb(getComputedStyle(e).color).slice(0, 3)), y = L(grund(e)); return [e.textContent.trim().slice(0, 30), +((Math.max(x, y) + .05) / (Math.min(x, y) + .05)).toFixed(1)]; }).filter((x) => x[1] < 4.5);
      });
      pruef(`${colorScheme} ${a}: alles lesbar (Kontrast ab 4,5)`, !schlecht.length, schlecht);
    }
    const t = await p.$$eval('#mehr h2', (l) => l.map((x) => x.textContent));
    pruef(`${colorScheme}: App-Version und Konto direkt unter „Dieses Gerät“`, t[1] === 'App-Version' && t[2] === 'Konto' && await p.locator('#m-ab').count() === 1, t);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + colorScheme + '.png' });
    await Promise.all([p.waitForNavigation({ timeout: 5000 }), p.click('#m-update')]).then(() => pruef(`${colorScheme}: „Neueste Version laden“ lädt neu`, true), (e) => pruef(`${colorScheme}: „Neueste Version laden“ lädt neu`, false, e.message));
    pruef(`${colorScheme}: keine Fehler`, !errs.length, errs);
  }));
  await b.close(); console.log(ok ? 'KONTRAST: BESTANDEN' : 'KONTRAST: FEHLER'); process.exit(ok ? 0 : 1);
})();
