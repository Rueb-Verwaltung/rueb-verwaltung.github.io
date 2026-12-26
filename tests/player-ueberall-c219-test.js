// C219: Mit Playlist öffnen Module in einem Rahmen über der Startseite: Musik spielt ohne Unterbrechung weiter, die Leiste bleibt unten bedienbar.
// Ohne Playlist, bei Passwörtern und bei der Anmeldung bleibt es beim gewöhnlichen Seitenwechsel. Braucht ffmpeg.
// Start: Testserver auf 8780, dann node tests/player-ueberall-c219-test.js
const { chromium } = require('playwright');
require('./graph-strom.js');
const H = require('./musik-hilfe.js'), lied = H.ton(120), HEIM = 'http://localhost:8780/';
(async () => {
  let ok = true; const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  async function lauf(name, tun, mitMusik = true) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'de-DE' });
    const od = await H.onedrive(ctx, { T1: { name: '01 Eins.mp3', inhalt: lied }, T2: { name: '02 Zwei.mp3', inhalt: lied }, T3: { name: '03 Drei.mp3', inhalt: lied } });
    await ctx.route('https://login.microsoftonline.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Anmeldung</title>', headers: { 'x-frame-options': 'DENY' } }));
    const p = await ctx.newPage(), errs = []; let ladungen = 0; p.on('pageerror', (e) => { if (!/ViewTransition opt-in disabled/.test(e.message)) errs.push(e.message); });   // Passwörter machen den Übergangseffekt nicht mit, der Browser meldet das p.on('load', () => ladungen++);
    await H.anmelden(p);
    await p.addInitScript(() => { for (const x of ['ka', 'se', 'fa', 'rc']) if (!localStorage.getItem('test.ab')) localStorage.setItem(x + '.token', localStorage.getItem('rb.token')); localStorage.setItem('rb.person', '"Jana"');
      const A = window.Audio; window.Audio = function () { const t = (window.__ton = new A()); window.__pausen = 0; t.addEventListener('pause', () => window.__pausen++); return t; }; });
    const h = { p, ctx, pr: (n, c, i) => pr(name + ': ' + n, c, i), bis: (f, a) => p.waitForFunction(f, a, { timeout: 12000 }).then(() => true, () => false), ladungen: () => ladungen };
    h.offen = (m) => h.bis((x) => { const f = document.querySelector('.rb-mantel iframe'); return f && f.contentDocument?.readyState === 'complete' && f.contentWindow.location.pathname === x && !!f.contentWindow.RB_UPDATE; }, m);
    h.zu = () => h.bis(() => !document.querySelector('.rb-mantel') && !!document.querySelector('#unten .mu-leiste'));
    h.modul = () => p.frames().find((f) => f.parentFrame() === p.mainFrame() && /8780\/(kalender|scan|familie|realcash)/.test(f.url()));
    h.spielt = () => p.evaluate(() => RB_MUSIK.laeuft() && __pausen === 0);
    await p.goto(HEIM + (mitMusik ? '#musik' : '')); await p.waitForTimeout(600);
    if (mitMusik) { await p.click('[data-titel="T2"]'); await h.bis(() => RB_MUSIK.laeuft() && __ton.currentTime > 0.3); await p.keyboard.press('Escape'); await h.bis(() => !document.querySelector('.mu')); await p.evaluate(() => { __pausen = 0; }); }
    await tun(h); h.pr('keine Fehler', !errs.length, errs); await ctx.close(); od.zu();
  }
  const kachel = (h, m) => h.p.evaluate((x) => { const a = [...document.querySelectorAll('a[href]')].find((y) => new URL(y.href).pathname === x && !y.target); a.click(); }, m);
  const teile = [
    () => lauf('Module', async (h) => {
      const { p, pr, bis } = h; const l = h.ladungen();
      for (const m of ['/scan-eingang/', '/kalender/', '/familie/', '/realcash/']) {
        await kachel(h, m); pr(m + ' öffnet im Rahmen', await h.offen(m)); await p.waitForTimeout(300);
        const leiste = await p.locator('.rb-mantel .mu-leiste').boundingBox(), rahmen = await p.locator('.rb-mantel iframe').boundingBox();
        pr(m + ' Musik ohne Pause, Leiste unten, Modul endet darüber', await h.spielt() && leiste && Math.round(leiste.y + leiste.height) === 844 && rahmen.y + rahmen.height <= leiste.y + 1, [leiste, rahmen]);
        const menue = await h.modul().evaluate(() => { const n = document.querySelector('.unten')?.getBoundingClientRect(); return n ? Math.round(n.bottom - innerHeight) : 0; }); pr(m + ' Menü des Moduls steht über der Leiste', menue === 0, menue);
        await h.modul().locator('.kopf .logo-link').first().click(); pr(m + ' ← führt heim', await h.zu() && await h.spielt());
      }
      pr('Startseite wurde nie neu geladen', h.ladungen() === l && await p.evaluate(() => !document.querySelector('body > [inert]:not(.rb-blatt)')), h.ladungen() - l);
    }),
    () => lauf('Leiste', async (h) => {
      const { p, pr, bis } = h; await kachel(h, '/kalender/'); await h.offen('/kalender/');
      await p.click('.rb-mantel [data-mu="pause"]'); pr('Pause', await bis(() => !RB_MUSIK.laeuft())); await p.click('.rb-mantel [data-mu="pause"]'); pr('Weiter', await bis(() => RB_MUSIK.laeuft()));
      await p.click('.rb-mantel .mu-leiste a'); await p.waitForSelector('.mu [data-titel="T3"]'); await p.click('.mu [data-titel="T3"]'); pr('Titel antippen öffnet den Player über dem Modul', await bis(() => RB_MUSIK.stand().i === 2 && RB_MUSIK.laeuft()));
      await p.click('.mu [data-zu]'); pr('← schließt nur den Player, das Modul bleibt', await bis(() => !document.querySelector('.mu')) && await p.evaluate(() => RB_MANTEL.offen() && RB_MANTEL.fenster().location.pathname === '/kalender/'));
      await p.evaluate(() => { __ton.currentTime = 118; }); await p.click('.rb-mantel [data-mu="stopp"]'); await p.waitForTimeout(2500);
      pr('✕ beendet die Musik, das Modul bleibt offen', await p.evaluate(() => RB_MANTEL.offen() && RB_MUSIK.stand().i === -1 && !document.querySelector('.mu-leiste')));
      await p.route(/\/\?pruefen=/, async (r) => { const a = await r.fetch(); r.fulfill({ response: a, body: (await a.text()).replace(/cockpit\.js\?v=\d+/, 'cockpit.js?v=999') }); });
      const l = h.ladungen(); await p.evaluate(() => RB_UPDATE.pruefen()); await p.waitForTimeout(2500); pr('Neue Fassung der Startseite reißt das offene Modul nicht weg', h.ladungen() === l && await p.evaluate(() => RB_MANTEL.offen()));
    }),
    () => lauf('Wege', async (h) => {
      const { p, pr, bis } = h; await kachel(h, '/scan-eingang/'); await h.offen('/scan-eingang/'); await p.waitForTimeout(400);
      await h.modul().locator('body').click({ position: { x: 200, y: 300 } }).catch(() => {}); await p.goBack().catch(() => {}); pr('Zurück-Geste führt heim', await h.zu() && await h.spielt());
      await kachel(h, '/scan-eingang/'); await h.offen('/scan-eingang/'); await h.modul().evaluate(() => { location.href = '/familie/#listen'; }); pr('Von Modul zu Modul bleibt es im Rahmen', await h.offen('/familie/') && await h.spielt());
      await h.modul().evaluate(() => { location.href = '/#suche=' + encodeURIComponent('Müll'); }); pr('„überall suchen“ landet auf der Startseite', await h.zu() && await bis(() => document.querySelector('#suche').value === 'Müll') && await h.spielt());
      await kachel(h, '/kalender/'); await h.offen('/kalender/');
      await h.modul().evaluate(() => navigator.mediaDevices.getUserMedia({ audio: true }).then((x) => x.getTracks().forEach((t) => t.stop()))); pr('Mikrofon im Modul pausiert die Musik', await bis(() => !RB_MUSIK.laeuft())); await p.click('.rb-mantel [data-mu="pause"]'); await bis(() => RB_MUSIK.laeuft());
      await h.modul().evaluate(() => { location.href = '/realcash/'; }); await h.offen('/realcash/'); await h.modul().evaluate(() => navigator.mediaDevices.getUserMedia({ audio: true }).then((x) => x.getTracks().forEach((t) => t.stop()))); pr('auch in Real Cash', await bis(() => !RB_MUSIK.laeuft())); await p.click('.rb-mantel [data-mu="pause"]'); await bis(() => RB_MUSIK.laeuft());
      await h.modul().evaluate(() => navigator.mediaDevices.getUserMedia({ video: true }).then((x) => x.getTracks().forEach((t) => t.stop()))); pr('Kamera (Scanner) stört die Musik nicht', await p.evaluate(() => RB_MUSIK.laeuft()));
      await h.modul().evaluate(() => { location.href = '/passwoerter/'; }); await p.waitForURL('**/passwoerter/', { timeout: 8000 }).catch(() => {}); pr('Passwörter öffnen als eigene Seite', p.url() === HEIM + 'passwoerter/' && await p.evaluate(() => !!document.body.children.length));
      await p.goto(HEIM + '#heute'); pr('danach ist die Playlist wieder da', await bis(() => RB_MUSIK.stand().i === 1));
    }),
    () => lauf('Anmeldung', async (h) => {
      const { p, pr } = h; await kachel(h, '/kalender/'); await h.offen('/kalender/'); await h.modul().evaluate(() => { AUTH.anmelden(); }); await p.waitForURL('https://login.microsoftonline.com/**', { timeout: 8000 }).catch(() => {});
      pr('Anmeldung nutzt das ganze Fenster und kehrt ins Modul zurück', /^https:\/\/login\.microsoftonline\.com/.test(p.url()) && new URL(p.url()).searchParams.get('redirect_uri') === HEIM + 'kalender/', p.url());
    }),
    () => lauf('Ohne Musik', async (h) => { await kachel(h, '/kalender/'); await h.p.waitForURL('**/kalender/**', { timeout: 8000 }).catch(() => {}); h.pr('gewöhnlicher Seitenwechsel', new URL(h.p.url()).pathname === '/kalender/', h.p.url()); }, false),
  ];
  await Promise.all([0].map(async () => { let t; while ((t = teile.shift())) await t().catch((e) => pr('Abbruch ' + e.message.slice(0, 200), false)); }));
  await b.close(); console.log(ok ? 'PLAYER-UEBERALL: BESTANDEN' : 'PLAYER-UEBERALL: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
