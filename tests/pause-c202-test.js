// C202: Unterbrechungen (Mikrofon, anderer Player, Telefon, abgelaufene Adresse) pausieren Musik und Videos nur; weiter geht es an derselben Stelle.
// Telefon und andere Apps sind nachgestellt: Das Handy hält den Ton an, die Seite sieht nur „pause“. Braucht ffmpeg.
// Start: Testserver auf 8780, dann node tests/pause-c202-test.js
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const H = require('./musik-hilfe.js'); const lied = H.ton(120), clip = fs.readFileSync(path.join(__dirname, 'medien-clip.webm'));   // 90 s Testbild
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); let ok = true;
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); let od;
  async function seite(wer, tun) {
    const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    const h = { p, pruef: (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + wer + ': ' + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } } };
    h.bis = (f, a) => p.waitForFunction(f, a, { timeout: 8000 }).then(() => true, () => false);
    await H.anmelden(p);
    await p.addInitScript(() => {
      const A = window.Audio; window.Audio = function () { return (window.__ton = new A()); };                  // Zugriff wie das Betriebssystem
      const jetzt = Date.now.bind(Date); window.__spaeter = 0; Date.now = () => jetzt() + window.__spaeter;      // Zeit vergehen lassen
      const SR = class { start() { window.__mikro = (window.__mikro || 0) + 1; } stop() { this.onend?.(); } abort() {} };
      for (const n of ['webkitSpeechRecognition', 'SpeechRecognition']) Object.defineProperty(window, n, { configurable: true, writable: true, value: SR });
      Object.defineProperty(navigator, 'audioSession', { configurable: true, value: Object.assign(new EventTarget(), { state: 'active', type: 'auto' }) });
    });
    await tun(h); h.pruef('Keine Fehler', errs.length === 0, errs); await p.close();
  }
  od = await H.onedrive(ctx, { T1: { name: '01 Eins.mp3', inhalt: lied }, T2: { name: '02 Zwei.mp3', inhalt: lied }, T3: { name: '03 Drei.mp3', inhalt: lied }, V1: { name: '10 Film.webm', typ: 'video/webm', inhalt: clip }, V2: { name: '11 Film.webm', typ: 'video/webm', inhalt: clip } });
  const stand = (p) => p.evaluate(() => ({ ...RB_MUSIK.stand(), laeuft: RB_MUSIK.laeuft(), ms: navigator.mediaSession.playbackState, knopf: document.querySelector('.mu-leiste [data-mu="pause"]')?.getAttribute('aria-label') }));
  const musikAn = async ({ p, bis }, ab = 40) => { await p.goto('http://localhost:8780/#musik'); await p.click('[data-titel="T2"]'); await bis(() => RB_MUSIK.laeuft() && __ton.duration > 60); await p.evaluate((s) => { __ton.currentTime = s; }, ab); await bis((s) => __ton.currentTime > s + 0.3, ab); };
  const pausiert = (s) => !s.laeuft && s.ms === 'paused' && s.knopf === 'Abspielen' && s.i === 1 && s.namen.length === 3 && s.stelle >= 40 && s.stelle < 44;
  const weiter = async (h, n, mehr = true) => { const vor = await stand(h.p); await h.p.click('.mu-spieler [data-mu="pause"]'); const l = await h.bis((s) => RB_MUSIK.laeuft() && !__ton.seeking && __ton.currentTime > s + 0.2, vor.stelle); const s = await stand(h.p); h.pruef(n, l && mehr && s.i === 1 && s.stelle < vor.stelle + 4 && s.ms === 'playing' && s.knopf === 'Pause', [vor, s]); };

  await Promise.all([
    seite('Musik', async (h) => {
      const { p, pruef, bis } = h; await musikAn(h);
      await p.evaluate(() => { __ton.pause(); }); await p.waitForTimeout(200); let s = await stand(p);
      pruef('Telefon/andere App: Pause, Titel, Reihe, Stelle und Leiste bleiben', pausiert(s) && await p.locator('.mu-leiste').count() === 1, s);
      await p.waitForTimeout(1200); pruef('setzt nicht von selbst fort', !(await stand(p)).laeuft); const l1 = od.links; await weiter(h, '▶ an derselben Stelle, ohne neu zu laden', od.links === l1);
      await p.evaluate(() => { navigator.audioSession.state = 'interrupted'; navigator.audioSession.dispatchEvent(new Event('statechange')); }); await p.waitForTimeout(100); s = await stand(p);
      pruef('Safari „interrupted“ wird als Pause gezeigt', s.knopf === 'Abspielen' && s.ms === 'paused' && s.i === 1, s);
      await p.evaluate(() => { navigator.audioSession.state = 'active'; navigator.audioSession.dispatchEvent(new Event('statechange')); }); await p.waitForTimeout(100); pruef('… und danach wieder als laufend', (await stand(p)).knopf === 'Pause');
      await p.evaluate(() => { __ton.currentTime = 40; }); await p.waitForTimeout(300);
      await p.evaluate(() => navigator.mediaDevices.getUserMedia({ audio: false, video: true }).then((x) => x.getTracks().forEach((t) => t.stop()))); pruef('Kamera ohne Ton stört nicht', (await stand(p)).laeuft);
      await p.evaluate(() => navigator.mediaDevices.getUserMedia({ audio: true }).then((x) => x.getTracks().forEach((t) => t.stop()))); s = await stand(p); pruef('Mikrofon (Aufnahme) pausiert', pausiert(s), s); await weiter(h, 'danach ▶ an derselben Stelle');
      await p.evaluate(() => { __ton.currentTime = 40; }); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600); await p.click('#rb-mikro'); await bis(() => window.__mikro > 0); s = await stand(p);
      pruef('Sprachbefehl auf der Startseite pausiert', await p.evaluate(() => __mikro > 0) && pausiert(s), s);
    }),
    seite('Laden', async (h) => {
      const { p, pruef, bis } = h; await p.goto('http://localhost:8780/#musik'); await p.waitForSelector('[data-titel="T2"]');
      await p.evaluate(() => { const f = fetch; window.fetch = async (u, ...a) => { const r = await f(u, ...a); if (String(u).includes('/items/T')) await new Promise((x) => setTimeout(x, 700)); return r; }; });
      await p.click('[data-titel="T2"]'); await p.waitForTimeout(200); await p.evaluate(() => new webkitSpeechRecognition().start()); await p.waitForTimeout(1500);
      let s = await stand(p); pruef('Mikrofon während des Ladens: Titel startet nicht hinein', !s.laeuft && s.i === 1 && s.knopf === 'Abspielen', s);
      await p.click('.mu-spieler [data-mu="pause"]'); pruef('danach startet ▶ diesen Titel', await bis(() => RB_MUSIK.laeuft() && RB_MUSIK.stand().i === 1));
      // Neue Fassung der App liegt bereit, während die Musik pausiert
      await p.evaluate(() => { __ton.currentTime = 40; }); await p.waitForTimeout(300); await p.evaluate(() => { __ton.pause(); window.__noch = true; });
      await p.route(/\?pruefen=/, async (r) => { const a = await r.fetch(); r.fulfill({ response: a, body: (await a.text()).replace(/musik\.js\?v=\d+/, 'musik.js?v=999') }); });
      await p.evaluate(() => RB_UPDATE.pruefen()); await p.waitForTimeout(2500); s = await stand(p).catch(() => null);
      pruef('Neue App-Fassung lädt nicht neu, solange Musik pausiert', await p.evaluate(() => window.__noch === true) && s && pausiert(s), s);
    }),
    seite('Alte Adresse', async (h) => {
      const { p, pruef, bis } = h;
      // Titel nicht im Speicher (z. B. zu groß), sonst spielte er seit C236 auch ohne Netz weiter
      await p.addInitScript(() => { const f = fetch; window.fetch = (u, ...a) => (/localhost:\d+\/T\d|contentStream/.test(String(u)) ? Promise.reject(new TypeError('CORS')) : f(u, ...a)); });
      await musikAn(h); await p.evaluate(() => { __ton.pause(); __spaeter = 3 * 3600e3; }); await p.waitForTimeout(200);
      await p.route('https://graph.microsoft.com/**/items/T2', (r) => r.abort()); await p.click('.mu-spieler [data-mu="pause"]'); await p.waitForTimeout(600); let s = await stand(p);
      pruef('ohne Netz: Meldung, Titel und Stelle bleiben', !s.laeuft && s.i === 1 && s.stelle >= 40 && s.stelle < 44 && /Keine Verbindung/.test(await p.innerText('.mu-spieler')), s);
      await p.unroute('https://graph.microsoft.com/**/items/T2'); const n = od.anfragen.length; await weiter(h, 'nach 3 Stunden mit neuer Adresse an derselben Stelle');
      pruef('neue Adresse wirklich geholt', od.anfragen.slice(n).some((x) => x.id === 'T2'));
    }),
    seite('Video', async (h) => {
      const { p, pruef, bis } = h; await musikAn(h); const v = (f, a) => p.evaluate(f, a); const film = () => v(() => RB_MEDIEN.zeigen([{ id: 'V1', name: '10 Film.webm', file: {} }, { id: 'V2', name: '11 Film.webm', file: {} }], 0));
      const vs = () => v(() => { const x = document.querySelector('.med-gross video'); return { t: x?.currentTime, halt: x?.paused, src: x?.src, nr: document.querySelector('.med-gross .leiste span')?.textContent }; });
      await film(); await bis(() => document.querySelector('.med-gross video')?.currentTime > 0.3); let s = await stand(p);
      pruef('Video startet, Musik pausiert', !s.laeuft && s.i === 1 && s.stelle >= 40 && s.stelle < 44, s); pruef('Sperrbildschirm gehört dem Video', s.ms === 'none' && await v(() => navigator.mediaSession.metadata === null), s);
      await v(() => { document.querySelector('.med-gross video').currentTime = 20; }); await bis(() => document.querySelector('.med-gross video').currentTime > 20.3);
      await v(() => __ton.play()); await p.waitForTimeout(300); let f = await vs(); pruef('Umgekehrt: Musik startet, Video pausiert', f.halt && f.t > 20 && (await stand(p)).laeuft, f);
      await v(() => document.querySelector('.med-gross video').play()); await p.waitForTimeout(300); pruef('und wieder zurück', !(await vs()).halt && !(await stand(p)).laeuft);
      await v(() => new webkitSpeechRecognition().start()); f = await vs(); pruef('Mikrofon pausiert das Video, Stelle bleibt', f.halt && f.t > 20 && f.t < 24, f);
      await v(() => document.querySelector('.med-gross video').play()); await p.waitForTimeout(400); await v(() => document.querySelector('.med-gross video').pause()); await p.waitForTimeout(200); f = await vs(); await p.waitForTimeout(500);
      pruef('Telefon: Video bleibt offen und pausiert', (await vs()).halt && (await vs()).t === f.t && f.nr.includes('(1/2)'), f);
      const alt = f; await v(() => { __spaeter = 3 * 3600e3; document.querySelector('.med-gross video').play(); });
      const da = await bis((a) => { const x = document.querySelector('.med-gross video'); return x && x.src !== a.src && !x.paused && !x.seeking && x.currentTime > a.t + 0.2; }, alt); f = await vs();
      pruef('nach 3 Stunden: neue Adresse, gleiche Stelle', da && f.t < alt.t + 4 && f.nr.includes('(1/2)'), [alt, f]);
      // Adresse läuft ab und das Netz ist weg: Knopf statt falscher Formatmeldung
      await v(() => { __spaeter = 6 * 3600e3; document.querySelector('.med-gross video').pause(); }); await p.waitForTimeout(200); const vor = await vs(); await p.route('https://graph.microsoft.com/**/items/V1', (r) => r.abort());
      await v(() => document.querySelector('.med-gross video').play().catch(() => {})); await p.waitForSelector('.med-gross [data-weiter]', { timeout: 5000 }).catch(() => {});
      pruef('ohne Netz: „An derselben Stelle weiter“', await p.locator('.med-gross [data-weiter]').count() === 1 && !/Format/.test(await p.innerText('.med-gross')), await p.innerText('.med-gross'));
      await p.unroute('https://graph.microsoft.com/**/items/V1'); await p.click('.med-gross [data-weiter]'); const w = await bis((t) => { const x = document.querySelector('.med-gross video'); return x && !x.paused && x.currentTime > t; }, vor.t); f = await vs();
      pruef('Knopf setzt an derselben Stelle fort', w && f.t < vor.t + 4, [vor, f]);
      await p.click('.med-gross [data-zu]'); await p.waitForTimeout(500); s = await stand(p); pruef('Video zu: Musik pausiert an ihrer Stelle, Sperrbildschirm wieder Musik', s.ms === 'paused' && s.i === 1 && s.stelle >= 40 && s.stelle < 46 && await v(() => !!navigator.mediaSession.metadata), s);
      await v(() => { __spaeter = 0; }); await weiter(h, 'Musik danach ▶ an derselben Stelle');
    }),
    ...['kalender', 'scan-eingang', 'familie'].map((m) => seite(m, async ({ p, pruef }) => {
      await p.goto(`http://localhost:8780/${m}/`); await p.waitForFunction(() => window.RB_MEDIEN);
      pruef('Mikrofon pausiert den Player auch hier', await p.evaluate(() => { let n = 0; RB_MEDIEN.anmelden({ el: document.createElement('video'), halt: () => n++ }); new webkitSpeechRecognition().start(); return n === 1 && __mikro === 1; }));
    })),
  ]);
  // Zuletzt, weil danach alle bisherigen Adressen ungültig sind: Adresse läuft mitten im Titel ab
  await seite('Abbruch', async (h) => {
    const { p, pruef, bis } = h; od.hoechstens = { T2: 200000, V1: 60000 }; await p.goto('http://localhost:8780/#musik'); await p.click('[data-titel="T2"]'); await bis(() => __ton.currentTime > 1);
    od.hoechstens = {}; od.ablaufen(); const l = od.links; await p.evaluate(() => { __ton.currentTime = 90; });
    const da = await bis(() => RB_MUSIK.laeuft() && !__ton.seeking && __ton.currentTime > 90.3); const s = await stand(p);
    pruef('Musik: neue Adresse, gleiche Stelle, gleicher Titel', da && od.links > l && s.i === 1 && s.stelle > 90 && s.stelle < 96, [s, od.links, l]);
  });
  { const g = od.schreib.length === 0; console.log((g ? 'OK   ' : 'FEHL ') + 'Nur gelesen, nichts geschrieben'); ok = ok && g; }
  await b.close(); od.zu(); console.log(ok ? 'PAUSE: BESTANDEN' : 'PAUSE: FEHLER'); process.exit(ok ? 0 : 1);
})();
