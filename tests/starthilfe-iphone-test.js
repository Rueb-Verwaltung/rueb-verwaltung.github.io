// Einrichtung neues iPhone per QR-Code: Starthilfe zeigt 4 Schritte inkl. Mitteilungen; Hinweis bei Chrome auf dem iPhone
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 500)); } };
  const seite = async (opt, init) => {
    const ctx = await b.newContext({ ...devices['iPhone 13'], ...opt });
    if (init) await ctx.addInitScript(init);
    await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
    await ctx.route('https://login.microsoftonline.com/**', (r) => r.fulfill({ status: 404, body: '' }));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/'); await p.waitForTimeout(1500); return [p, errs];
  };
  // 1) Frisch aus der Kamera in Safari
  let [p, errs] = await seite({});
  const txt = await p.textContent('#start-hilfe');
  pruef('Starthilfe sichtbar', await p.isVisible('#start-hilfe'));
  const push = await p.evaluate(() => !!(window.RB_PUSH && RB_PUSH.konfiguriert()));
  pruef('Schritt Mitteilungen ' + (push ? 'da' : '(Push nicht konfiguriert)'), !push || txt.includes('Mitteilungen erlauben'), txt);
  pruef('Hinweis Home-Bildschirm', txt.includes('Zum Home-Bildschirm'));
  pruef('Keine Safari-Warnung in Safari', !(await p.$('.sh-warn')));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/sh-safari.png' });
  pruef('Keine JS-Fehler (Safari)', !errs.length, errs);
  // 2) Chrome auf dem iPhone
  [p, errs] = await seite({ userAgent: devices['iPhone 13'].userAgent.replace('Version/', 'CriOS/120.0 Version/') });
  pruef('Warnung „Bitte in Safari öffnen“', !!(await p.$('.sh-warn')));
  // 3) Vom Home-Bildschirm, angemeldet, Jana gewählt
  [p, errs] = await seite({}, () => { Object.defineProperty(navigator, 'standalone', { get: () => true }); localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Jana"'); });
  if (push) pruef('Knopf „Mitteilungen einschalten“', !!(await p.$('#sh-push')));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/sh-home.png' });
  pruef('Keine JS-Fehler (Home)', !errs.length, errs);
  await b.close(); console.log(ok ? '\nSTARTHILFE: BESTANDEN' : '\nSTARTHILFE: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
