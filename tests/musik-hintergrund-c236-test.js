// C236: Musik läuft bei gesperrtem Bildschirm weiter: kurze Netzlücken beenden sie nicht, der Sperrbildschirm behält den Player.
// Nachgestellt (Funkloch, abreißende Leitung); Sperrbildschirm und Einfrieren der App durch Android lassen sich hier nicht prüfen. Braucht ffmpeg.
// Start: Testserver auf 8780, dann node tests/musik-hintergrund-c236-test.js
const { chromium } = require('playwright'); require('./graph-strom.js');
const H = require('./musik-hilfe.js'), lied = H.ton(60);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
  async function lauf(name, dateien, tun, userAgent) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, ...(userAgent ? { userAgent } : {}) }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    const od = await H.onedrive(ctx, dateien); od.schnell = true; await H.anmelden(p);
    await p.addInitScript(() => {
      const A = window.Audio; window.Audio = function () { return (window.__ton = new A()); };
      const c = document.createElement.bind(document); document.createElement = (n, ...a) => { const e = c(n, ...a); if (n === 'audio' && !window.__stille) window.__stille = e; return e; };
      window.__lage = []; const d = Object.getOwnPropertyDescriptor(MediaSession.prototype, 'playbackState');
      Object.defineProperty(MediaSession.prototype, 'playbackState', { get: d.get, set(v) { if (__lage.at(-1) !== v) __lage.push(v); d.set.call(this, v); } });
    });
    const bis = (f, a, t = 8000) => p.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
    const start = async (t) => { await p.goto('http://localhost:8780/#musik'); await p.click(`[data-titel="${t}"]`); await bis(() => RB_MUSIK.laeuft() && __ton.currentTime > 0.3); };
    const lage = () => p.evaluate(() => ({ ...RB_MUSIK.stand(), laeuft: RB_MUSIK.laeuft(), lage: __lage, src: __ton.src.slice(0, 5), text: document.querySelector('.mu-spieler')?.innerText }));
    try { await tun({ p, od, bis, start, lage }); } catch (e) { pruef(name + ': Abbruch ' + e.message.slice(0, 200), false); }
    pruef(name + ': keine Fehler, nichts geschrieben', !errs.length && !od.schreib.length, [errs, od.schreib]); await ctx.close(); od.zu();
  }
  const L = (n, m = {}) => ({ name: `0${n} Lied.mp3`, inhalt: lied, ...m }), gross = { groesse: 30e6 };   // gross = wird nicht vorgeladen
  // C243: auf Android läuft die lautlose Spur durchgehend mit, damit die App den Ton zwischen zwei Titeln nie abgibt
  const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
  const still = (p) => p.evaluate(() => __stille.paused);
  await lauf('Android', { T1: L(1), T2: L(2), T3: L(3) }, async ({ p, bis, start, lage }) => {
    await start('T1'); pruef('Android: lautlose Spur läuft neben der Musik', await bis(() => !__stille.paused));
    await bis(() => RB_MUSIK.stand().vorgeladen.length === 3);
    await p.evaluate(() => { __lage.length = 0; window.__luecke = 0; window.__stille.addEventListener('pause', () => __luecke++); __ton.currentTime = __ton.duration - 0.8; });
    pruef('Android: vorgeladener Titel folgt', await bis(() => RB_MUSIK.stand().i === 1 && RB_MUSIK.laeuft() && __ton.src.startsWith('blob:') && __ton.currentTime > 0.3));
    await p.evaluate(() => { __ton.currentTime = __ton.duration - 0.8; }); await bis(() => RB_MUSIK.stand().i === 2 && RB_MUSIK.laeuft() && __ton.currentTime > 0.3);
    const s = await lage(); pruef('Android: zwei Titelwechsel ohne Lücke', s.i === 2 && !s.lage.includes('paused') && await p.evaluate(() => __luecke === 0 && !__stille.paused), s);
    await p.evaluate(() => { __stille.pause(); __ton.pause(); }); await p.waitForTimeout(300); pruef('Android: Anruf hält beides an', !(await lage()).laeuft && await still(p));
    await p.evaluate(() => __ton.play()); pruef('Android: danach läuft beides wieder', await bis(() => RB_MUSIK.laeuft() && !__stille.paused));
    await p.click('.mu-spieler [data-mu="pause"]'); pruef('Android: Pause-Knopf hält beides an', await bis(() => !RB_MUSIK.laeuft() && __stille.paused) && (await lage()).lage.at(-1) === 'paused');
    await p.click('.mu-spieler [data-mu="pause"]'); await bis(() => RB_MUSIK.laeuft() && !__stille.paused);
    await p.evaluate(() => { __ton.currentTime = __ton.duration - 0.5; }); pruef('Android: nach dem letzten Titel ist Ruhe', await bis(() => __ton.ended && __stille.paused));
  }, ANDROID);
  await Promise.all([
    lauf('Titelwechsel', { T1: L(1), T2: L(2, gross), T3: L(3) }, async ({ p, bis, start, lage }) => {
      await start('T1'); await p.evaluate(() => { __lage.length = 0; __ton.currentTime = __ton.duration - 0.8; });
      pruef('Titelwechsel ohne Vorgeladenes: spielt weiter', await bis(() => RB_MUSIK.stand().i === 1 && RB_MUSIK.laeuft()));
      const s = await lage(); pruef('Titelwechsel: Sperrbildschirm sieht nie „Pause“', !s.lage.includes('paused') && !s.lage.includes('none'), s.lage);
      pruef('Lautlose Spur schweigt, sobald Musik läuft', await bis(() => __stille.paused));
      await p.evaluate(() => __ton.pause()); await p.waitForTimeout(200); pruef('Pause von außen bleibt Pause', (await lage()).lage.at(-1) === 'paused' && await bis(() => __stille.paused));
    }),
    lauf('Funkloch', { T1: L(1), T2: L(2, gross), T3: L(3) }, async ({ p, od, bis, start, lage }) => {
      await start('T1'); od.netzWeg = od.offline = true; await p.evaluate(() => { __lage.length = 0; __ton.currentTime = __ton.duration - 0.8; });
      pruef('Funkloch beim Titelwechsel: wartet mit Hinweis', await bis(() => /von selbst weiter/.test(document.querySelector('.mu-spieler').innerText)), await lage());
      pruef('Funkloch: lautlose Spur hält den Player wach', await p.evaluate(() => !__stille.paused && __lage.at(-1) !== 'paused'), await lage());
      await p.waitForTimeout(2500); od.netzWeg = od.offline = false;
      pruef('Netz wieder da: von selbst weiter, gleicher Titel', await bis(() => RB_MUSIK.laeuft() && RB_MUSIK.stand().i === 1, null, 15000), await lage());
    }),
    lauf('Pause im Funkloch', { T1: L(1), T2: L(2, gross) }, async ({ p, od, bis, start, lage }) => {
      await start('T1'); od.netzWeg = od.offline = true; await p.evaluate(() => { __ton.currentTime = __ton.duration - 0.8; }); await bis(() => /von selbst weiter/.test(document.querySelector('.mu-spieler').innerText));
      await p.evaluate(() => RB_MUSIK.anhalten()); od.netzWeg = od.offline = false; await p.waitForTimeout(6000); const s = await lage();
      pruef('Pause im Funkloch: startet nicht von selbst', !s.laeuft && s.lage.at(-1) === 'paused' && await p.evaluate(() => __stille.paused), s);
      await p.click('.mu-spieler [data-mu="pause"]'); pruef('Pause im Funkloch: ▶ spielt', await bis(() => RB_MUSIK.laeuft()));
    }),
    lauf('Andere App', { T1: L(1), T2: L(2, gross) }, async ({ p, od, bis, start, lage }) => {
      await start('T1'); od.netzWeg = od.offline = true; await p.evaluate(() => { __ton.currentTime = __ton.duration - 0.8; }); await bis(() => /von selbst weiter/.test(document.querySelector('.mu-spieler').innerText));
      await p.evaluate(() => __stille.pause()); od.netzWeg = od.offline = false; await p.waitForTimeout(5000); pruef('Andere App übernimmt beim Warten: bleibt still', !(await lage()).laeuft);
    }),
    lauf('Leitung reißt', { T1: L(1), T2: L(2), T3: L(3) }, async ({ p, od, bis, start, lage }) => {
      await start('T1'); pruef('Laufender Titel liegt auch im Speicher', await bis(() => RB_MUSIK.stand().vorgeladen.length === 3), await lage());
      od.netzWeg = od.offline = true; await p.evaluate(() => { __ton.currentTime = 30; __ton.dispatchEvent(new Event('waiting')); });
      pruef('Leitung reißt: aus dem Speicher weiter, gleiche Stelle', await bis(() => RB_MUSIK.laeuft() && RB_MUSIK.stand().i === 0 && __ton.src.startsWith('blob:') && __ton.currentTime > 30.2 && __ton.currentTime < 35), await lage());
    }),
    lauf('App beendet', { T1: L(1), T2: L(2) }, async ({ p, start }) => {
      await start('T1'); pruef('Reihe ist schon während der Musik gemerkt', await p.evaluate(() => JSON.parse(sessionStorage.getItem('rb-musik-weiter'))?.reihe.length === 2));
      await p.click('.mu-spieler [data-mu="stopp"]'); pruef('Beenden vergisst sie', await p.evaluate(() => sessionStorage.getItem('rb-musik-weiter') === null && __stille.paused));
    }),
  ]);
  await b.close(); console.log(ok ? 'HINTERGRUND: BESTANDEN' : 'HINTERGRUND: FEHLER'); process.exit(ok ? 0 : 1);
})();
