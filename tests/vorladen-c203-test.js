// C203: Vorladen im Hintergrund: 5 Fotos und das vorherige, 2 Lieder, keine Videos (OneDrive nachgestellt, nur lesen). Braucht ffmpeg.
// Start: Testserver auf 8780, dann node tests/vorladen-c203-test.js
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const H = require('./musik-hilfe.js'); const rot = H.farbe('r.jpg', 'red'), clip = fs.readFileSync(path.join(__dirname, 'medien-clip.webm'));
const lang = Buffer.concat([H.tag(3, [H.rahmen(3, 'APIC', H.apic(rot))]), H.ton(60)]);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
  async function neu(dateien) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    const od = await H.onedrive(ctx, dateien); od.schnell = true; await H.anmelden(p);
    await p.addInitScript(() => {
      const A = window.Audio; window.Audio = function () { return (window.__ton = new A()); };
      window.__urls = new Set(); const n = URL.createObjectURL.bind(URL), w = URL.revokeObjectURL.bind(URL); URL.createObjectURL = (x) => { const u = n(x); if (x.size > 200000) __urls.add(u); return u; }; URL.revokeObjectURL = (u) => { __urls.delete(u); w(u); };
    });
    const bis = (f, a, t = 8000) => p.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
    return { ctx, p, od, errs, bis, ende: async (n) => { pruef(n + ': keine Fehler, nichts geschrieben', !errs.length && !od.schreib.length, [errs, od.schreib]); await ctx.close(); od.zu(); } };
  }
  const L = (n, m = {}) => ({ name: `0${n} Lied.mp3`, inhalt: lang, ...m });
  const vor = (p) => p.evaluate(() => RB_MUSIK.stand().vorgeladen.map((x) => x.slice(0, 2)).join());
  const start = async (h, t) => { await h.p.goto('http://localhost:8780/#musik'); await h.p.click(`[data-titel="${t}"]`); await h.bis(() => RB_MUSIK.laeuft()); };
  const voll = (h, w) => h.bis((x) => RB_MUSIK.stand().vorgeladen.map((n) => n.slice(0, 2)).join() === x, w);
  const holte = (od, id) => od.anfragen.filter((x) => x.id === id && x.wofuer === 'empty').length;

  await Promise.all([
    (async () => {
      const h = await neu({ T1: L(1), T2: L(2), T3: L(3), T4: L(4), T5: L(5), T6: { ...L(6), name: '06 PRIVAT.mp3' } }), { p, od, bis } = h; await start(h, 'T1');
      pruef('Musik: das laufende und genau die nächsten 2 Lieder', await voll(h, '01,02,03') && !holte(od, 'T4'), await vor(p)); await p.waitForTimeout(500); pruef('Musik: das vierte bleibt liegen', !holte(od, 'T4') && !od.anfragen.some((x) => x.id === 'T6'));
      pruef('Musik: nacheinander, ohne Anmeldung, ohne Range', od.anfragen.filter((x) => x.wofuer === 'empty').every((x) => !x.auth && !x.range) && od.anfragen.findIndex((x) => x.id === 'T2') < od.anfragen.findIndex((x) => x.id === 'T3'));
      od.netzWeg = od.offline = true; const vorher = od.anfragen.length;
      await p.evaluate(() => { __ton.currentTime = __ton.duration - 0.6; }); pruef('Funkloch: nächstes Lied spielt aus dem Vorrat', await bis(() => RB_MUSIK.stand().i === 1 && RB_MUSIK.laeuft() && __ton.src.startsWith('blob:') && __ton.currentTime > 0.5));
      pruef('Funkloch: Cover kommt aus denselben Daten', await bis(() => { const i = document.querySelector('.mu-spieler .mu-cover img'); return i && !i.hidden && i.naturalWidth > 0; }) && !od.anfragen.slice(vorher).some((x) => x.id === 'T2'), od.anfragen.slice(vorher));
      await p.click('.mu-spieler [data-mu="vor"]'); pruef('Funkloch: auch das übernächste', await bis(() => RB_MUSIK.stand().i === 2 && RB_MUSIK.laeuft() && __ton.currentTime > 0.3));
      await p.evaluate(() => { __ton.currentTime = 30; __ton.pause(); const j = Date.now.bind(Date); Date.now = () => j() + 3 * 3600e3; }); await p.waitForTimeout(200); await p.click('.mu-spieler [data-mu="pause"]');
      pruef('Funkloch: nach 3 Stunden Pause ▶ an derselben Stelle', await bis(() => RB_MUSIK.laeuft() && __ton.currentTime > 30.2 && __ton.currentTime < 34));
      od.netzWeg = od.offline = false; await p.evaluate(() => { const j = Date.now.bind(Date); Date.now = () => j() + 10 * 60e3; });
      pruef('Netz wieder da: Vorrat rückt nach, Altes ist freigegeben', await voll(h, '03,04,05') && await p.evaluate(() => __urls.size) === 3, [await vor(p), await p.evaluate(() => __urls.size)]);
      await p.click('.mu-spieler [data-mu="zufall"]'); await p.waitForTimeout(100); const s = await p.evaluate(() => { const x = RB_MUSIK.stand(); return x.vorgeladen.every((n) => x.namen.slice(x.i, x.i + 3).includes(n)); }); pruef('Zufall: nur noch Passendes im Vorrat', s);
      await p.click('.mu-spieler [data-mu="stopp"]'); await p.waitForTimeout(300); pruef('Beenden gibt den Speicher frei', await p.evaluate(() => __urls.size) === 0, await p.evaluate(() => __urls.size)); await h.ende('Musik');
    })(),
    (async () => {
      const h = await neu({ T1: L(1), T2: L(2, { groesse: 30e6 }), T3: L(3), T4: { ...L(4), inhalt: Buffer.concat([lang, Buffer.alloc(21 * 1024 * 1024)]), groesse: 0 }, T5: L(5) }), { p, od, bis } = h; await start(h, 'T1');
      pruef('Über 20 MB: übersprungen', await voll(h, '01,03') && !holte(od, 'T2'), await vor(p)); await p.click('.mu-spieler [data-mu="vor"]'); pruef('Über 20 MB: spielt trotzdem', await bis(() => RB_MUSIK.stand().i === 1 && RB_MUSIK.laeuft() && !__ton.src.startsWith('blob:')));
      await p.waitForTimeout(1500); pruef('Größe unbekannt: beim Laden abgebrochen', holte(od, 'T4') === 1 && await vor(p) === '03', [holte(od, 'T4'), await vor(p)]); await h.ende('Größe');
    })(),
    (async () => {
      const h = await neu({ T1: L(1), T2: L(2), T3: L(3) }), { p, bis } = h;
      await p.addInitScript(() => { const f = fetch; window.fetch = (u, ...a) => (/localhost:\d+\/T\d|contentStream/.test(String(u)) ? Promise.reject(new TypeError('CORS')) : f(u, ...a)); });   // OneDrive lässt fetch nicht zu
      await start(h, 'T1'); await p.waitForTimeout(800); pruef('Vorladen gesperrt (CORS): still, kein Vorrat', await vor(p) === '' && !/Unterbrochen|nicht/.test(await p.innerText('.mu-spieler')));
      await p.evaluate(() => { __ton.currentTime = __ton.duration - 0.6; }); pruef('Vorladen gesperrt: nächstes Lied spielt direkt', await bis(() => RB_MUSIK.stand().i === 1 && RB_MUSIK.laeuft() && __ton.currentTime > 0.3)); await h.ende('CORS');
    })(),
    (async () => {
      const h = await neu({ T1: L(1), T2: L(2), T3: L(3) }), { p, bis } = h;
      await p.addInitScript(() => { const n = URL.createObjectURL.bind(URL); URL.createObjectURL = (x) => n(x.size > 200000 ? new Blob(['kaputt']) : x); });
      await start(h, 'T1'); await voll(h, '01,02,03'); await p.click('.mu-spieler [data-mu="vor"]');
      pruef('Vorgeladenes unbrauchbar: dasselbe Lied spielt direkt', await bis(() => RB_MUSIK.stand().i === 1 && RB_MUSIK.laeuft() && !__ton.src.startsWith('blob:') && __ton.currentTime > 0.3)); await h.ende('Unbrauchbar');
    })(),
    (async () => {
      const h = await neu({ T1: L(1) }), { ctx, p, bis } = h; const geholt = [], bilder = []; let langsam = 0, kaputt = '';
      await ctx.route('**/thumbnails/0/c2048x2048/content', async (r) => { const id = r.request().url().match(/items\/(\w+)\//)[1]; geholt.push(id); if (langsam) await new Promise((f) => setTimeout(f, langsam)); if (id === kaputt) return r.abort().catch(() => {}); r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: 'https://dl.test/' + id }) }).catch(() => {}); });
      await ctx.route('https://dl.test/**', (r) => { bilder.push(r.request().url().split('/').pop()); r.fulfill({ contentType: 'image/jpeg', body: rot }); });
      await ctx.route(/items\/V\d$/, (r) => { geholt.push(r.request().url().split('/').pop()); r.fulfill({ contentType: 'application/json', body: JSON.stringify({ '@microsoft.graph.downloadUrl': 'https://dl.test/film' }) }); });
      await p.goto('http://localhost:8780/'); await p.waitForFunction(() => window.RB_MEDIEN);
      const auf = (namen, i) => p.evaluate(([l, n]) => RB_MEDIEN.zeigen(l.map((x) => ({ id: x.split('.')[0], name: x, file: {} })), n), [namen, i]);
      const f = (n) => Array.from({ length: n }, (_, k) => `F${k}.jpg`), warte = () => p.waitForTimeout(500);
      await auf(f(12), 3); await warte(); pruef('Fotos: angezeigtes zuerst, dann die nächsten 5, dann das vorherige', geholt.join() === 'F3,F4,F5,F6,F7,F8,F2' && bilder.length === 7, geholt);
      geholt.length = 0; langsam = 3000; await p.click('.med-gross [data-nach]'); pruef('Fotos: Blättern ohne Wartezeit', await bis(() => document.querySelector('.med-gross img')?.alt === 'F4.jpg', null, 800)); await p.click('.med-gross [data-vor]'); pruef('Fotos: auch zurück', await bis(() => document.querySelector('.med-gross img')?.alt === 'F3.jpg', null, 800));
      langsam = 0; await p.click('.med-gross [data-zu]'); await warte(); geholt.length = 0; await warte(); pruef('Fotos: nach dem Schließen wird nichts mehr geladen', geholt.length === 0, geholt);
      await auf(['F0.jpg', 'V1.mp4', 'G2.gif', 'F3 privat.jpg', 'F4.jpg', 'V5.webm', 'F6.jpg'], 0); await warte(); pruef('Fotos: Videos, GIFs und PRIVAT nie vorgeladen', geholt.join() === 'F0,F4', geholt); await p.click('.med-gross [data-zu]'); await warte();
      geholt.length = 0; kaputt = 'F1'; await auf(f(4), 0); await warte(); pruef('Fotos: ein Fehlschlag bleibt still, die übrigen folgen', geholt.join() === 'F0,F1,F2,F3' && await p.evaluate(() => document.querySelector('.med-gross img').alt) === 'F0.jpg', geholt);
      kaputt = ''; await p.click('.med-gross [data-nach]'); pruef('Fotos: und lädt beim Blättern normal', await bis(() => document.querySelector('.med-gross img')?.alt === 'F1.jpg')); await h.ende('Fotos');
    })(),
  ]);
  await b.close(); console.log(ok ? 'VORLADEN: BESTANDEN' : 'VORLADEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
