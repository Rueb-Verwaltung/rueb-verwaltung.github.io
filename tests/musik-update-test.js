// Neue App-Fassung unterbricht die Playlist nicht: von selbst wird bei laufender Musik nie neu geladen; auf „Jetzt“ oder
// „Neueste Version laden“ geht es nach dem Neuladen mit derselben Reihe beim selben Titel an derselben Stelle weiter.
// Ebenso nach dem Wechsel in ein anderes Modul und zurück auf die Startseite.
// Braucht ffmpeg. Start: Testserver auf 8780, dann node tests/musik-update-test.js
const { chromium } = require('playwright');
require('./graph-strom.js');
const H = require('./musik-hilfe.js'), lied = H.ton(120);
(async () => {
  let ok = true; const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  async function lauf(name, tun) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    const od = await H.onedrive(ctx, { T1: { name: '01 Eins.mp3', inhalt: lied }, T2: { name: '02 Zwei.mp3', inhalt: lied }, T3: { name: '03 Drei.mp3', inhalt: lied } });
    const p = await ctx.newPage(), errs = []; let ladungen = 0; p.on('pageerror', (e) => errs.push(e.message)); p.on('load', () => ladungen++);
    await H.anmelden(p); await p.addInitScript(() => { const A = window.Audio; window.Audio = function () { return (window.__ton = new A()); }; });
    const bis = (f, a) => p.waitForFunction(f, a, { timeout: 12000 }).then(() => true, () => false), stand = () => p.evaluate(() => ({ ...RB_MUSIK.stand(), laeuft: RB_MUSIK.laeuft() }));
    await p.goto('http://localhost:8780/#musik'); await p.click('[data-titel="T2"]'); await bis(() => RB_MUSIK.laeuft() && __ton.duration > 60);
    await p.evaluate(() => { __ton.currentTime = 40; }); await bis(() => __ton.currentTime > 40.3);
    await p.route(/\?pruefen=/, async (r) => { const a = await r.fetch(); r.fulfill({ response: a, body: (await a.text()).replace(/musik\.js\?v=\d+/, 'musik.js?v=999') }); });
    const neu = async (tat) => { const l = ladungen; await tat(); for (let k = 0; k < 120 && ladungen === l; k++) await p.waitForTimeout(100); return ladungen === l + 1; };
    await tun({ p, bis, stand, neu, ladungen: () => ladungen, pr: (n, c, i) => pr(name + ': ' + n, c, i) });
    pr(name + ': keine Fehler', !errs.length, errs); await ctx.close(); od.zu();
  }
  const gleich = (s) => s.i === 1 && s.namen.join() === '01 Eins.mp3,02 Zwei.mp3,03 Drei.mp3' && s.stelle >= 40 && s.stelle < 90;
  await Promise.all([
    lauf('Läuft', async ({ p, bis, stand, neu, ladungen, pr }) => {
      const l = ladungen(); await p.evaluate(() => RB_UPDATE.pruefen()); await p.waitForTimeout(3500); let s = await stand();
      pr('lädt nicht von selbst neu, Musik spielt durch', ladungen() === l && s.laeuft && gleich(s), s);
      pr('Hinweis nennt die Musik', /nach der Musik/.test(await p.innerText('#rb-update')));
      pr('„Jetzt“ lädt neu', await neu(() => p.click('#rb-update button')));
      pr('danach spielt derselbe Titel an der Stelle weiter', await bis(() => RB_MUSIK.laeuft() && __ton.currentTime > 40 && !__ton.seeking) && gleich(s = await stand()), s = await stand());
      await p.evaluate(() => { __ton.currentTime = __ton.duration - 0.6; }); pr('danach kommt der nächste Titel der Playlist', await bis(() => RB_MUSIK.stand().i === 2 && RB_MUSIK.laeuft()));
      await p.evaluate(() => { document.querySelector('.mu-leiste [data-mu="stopp"], .mu-spieler [data-mu="stopp"]').click(); });
      pr('mit ✕ beendet: kommt nach dem Neuladen nicht wieder', await neu(() => p.evaluate(() => { location.reload(); })) && (await p.waitForTimeout(800), (await stand()).i === -1));
    }),
    lauf('Pausiert', async ({ p, bis, stand, neu, pr }) => {
      await p.evaluate(() => __ton.pause()); await p.waitForTimeout(200);
      pr('„Neueste Version laden“ lädt neu', await neu(() => p.evaluate(() => { RB_UPDATE.manuell(); }))); await p.waitForTimeout(1000); const s = await stand();
      pr('bleibt pausiert, Reihe, Titel und Stelle sind da', !s.laeuft && gleich(s) && await p.locator('.mu-leiste, .mu-spieler:not([hidden])').count() > 0, s);
      await p.evaluate(() => document.querySelector('.mu-spieler [data-mu="pause"], .mu-leiste [data-mu="pause"]').click());
      pr('▶ macht an der Stelle weiter', await bis(() => RB_MUSIK.laeuft() && __ton.currentTime > 40 && !__ton.seeking) && gleich(await stand()));
    }),
    lauf('Ton gesperrt', async ({ p, bis, stand, neu, pr }) => {
      // iPhone: ohne Tipp startet nach dem Neuladen kein Ton
      await p.addInitScript(() => { const s = HTMLMediaElement.prototype.play; window.__tipp = false; addEventListener('click', () => { window.__tipp = true; }, true); HTMLMediaElement.prototype.play = function () { return window.__tipp ? s.call(this) : Promise.reject(new DOMException('gesperrt', 'NotAllowedError')); }; });
      pr('lädt neu', await neu(() => p.evaluate(() => { RB_UPDATE.aktualisieren(); })));
      pr('Hinweis „auf ▶ tippen“, Stelle bleibt', await bis(() => /auf ▶ tippen/.test(document.querySelector('.mu-spieler .mu-meldung, .mu-leiste')?.textContent || '')) && gleich(await stand()), await stand());
      await p.click('.mu-spieler [data-mu="pause"]'); pr('ein Tipp genügt', await bis(() => RB_MUSIK.laeuft() && __ton.currentTime > 40 && !__ton.seeking) && gleich(await stand()), await stand());
    }),
    lauf('Modulwechsel', async ({ p, bis, stand, pr }) => {
      const hin = async (m) => { await p.goto('http://localhost:8780/' + m); await p.waitForTimeout(300); }, heim = () => p.goto('http://localhost:8780/#heute');
      await hin('scan-eingang/'); await hin('kalender/'); await heim();
      pr('nach Büro und Kalender spielt derselbe Titel an der Stelle weiter', await bis(() => RB_MUSIK.laeuft() && __ton.currentTime > 40 && !__ton.seeking) && gleich(await stand()), await stand());
      pr('Leiste ist auf „Heute“ da', await p.locator('#unten .mu-leiste').isVisible());
      await p.evaluate(() => { __ton.currentTime = 40; }); await bis(() => __ton.currentTime > 40.2 && !__ton.seeking);
      await hin('scan-eingang/'); await p.evaluate(() => { const m = JSON.parse(sessionStorage.getItem('rb-musik-weiter')); m.seit -= 45 * 60e3; sessionStorage.setItem('rb-musik-weiter', JSON.stringify(m)); });
      await heim(); await p.waitForTimeout(1000); let s = await stand(); pr('nach 45 Minuten: Playlist da, startet aber nicht von selbst', !s.laeuft && gleich(s), s);
      await p.click('.mu-leiste [data-mu="pause"]'); pr('▶ macht an der Stelle weiter', await bis(() => RB_MUSIK.laeuft() && __ton.currentTime > 40 && !__ton.seeking) && gleich(await stand()));
      await hin('scan-eingang/'); await p.addInitScript(() => localStorage.removeItem('rb.token')); await heim(); await p.waitForTimeout(800);
      pr('abgemeldet: Playlist ist vergessen', (await stand()).i === -1, await stand());
    }),
  ]);
  await b.close(); console.log(ok ? 'MUSIK-UPDATE: BESTANDEN' : 'MUSIK-UPDATE: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
