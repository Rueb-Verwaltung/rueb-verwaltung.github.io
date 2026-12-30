// C205: Großansicht im Original, „Original sichern“, Hinweis „Vorschau“, schärfere Kacheln (OneDrive nachgestellt, nur lesen).
// Bilder und Dateien entstehen hier selbst (braucht ffmpeg), nichts davon ist echt. Das Teilen-Menü des iPhones ist nachgestellt, Safari selbst prüft das nicht.
// Start: Testserver auf 8780, dann node tests/original-c205-test.js (SHOT=pfad.png speichert Bilder)
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path'), http = require('http'), H = require('./musik-hilfe.js');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const klein = H.farbe('klein.jpg', 'gray', '1024x768'), gross = H.farbe('gross.jpg', 'orange', '4032x3024'), kachel = H.farbe('k.jpg', 'green', '480x360');
const clip = fs.readFileSync(path.join(__dirname, 'medien-clip.webm'));
const ORIG = () => document.querySelector('.med-gross .buehne img')?.naturalWidth === 4032, MARKE = (t) => { const m = document.querySelector('.med-gross .marke'); return m && (t ? !m.hidden && m.textContent === t : m.hidden); };

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };

  // Eigenes nachgestelltes OneDrive je Block; o steuert Fehler und Verzögerung
  async function neu(ctxOpt = {}, { cors = true } = {}) {
    const o = { halt: false, offen: [], orig: [], abgebrochen: [], vor: [], listen: [], schreib: [], einzeln: 0, fehlt: new Set(), kaputt: new Set(), liste: [], ablehnen: false, leer: false, kachelWeg: false, groesse: {}, langsam: 0 };
    const srv = http.createServer(async (q, a) => {
      const u = new URL(q.url, 'http://x'), [, art, id] = u.pathname.split('/'), kopf = { 'cache-control': 'no-store', ...(cors || art !== 'o' ? { 'access-control-allow-origin': '*' } : {}) };
      if (q.method !== 'GET') { a.writeHead(405); return a.end(); }   // SharePoint beantwortet keine Vorabfrage
      if (art === 'v') { o.vor.push(id); a.writeHead(200, { ...kopf, 'content-type': 'image/jpeg' }); return a.end(klein); }
      if (art === 'k') { if (o.kachelWeg) { a.writeHead(404, kopf); return a.end(); } a.writeHead(200, { ...kopf, 'content-type': 'image/jpeg' }); return a.end(kachel); }
      o.orig.push({ id, auth: q.headers.authorization }); let fertig = false; a.on('close', () => { if (!fertig) o.abgebrochen.push(id); });
      if (o.fehlt.has(id)) { fertig = true; a.writeHead(404, kopf); return a.end(); }
      const d = o.kaputt.has(id) ? Buffer.alloc(5000, 7) : id.startsWith('V') ? clip : gross;
      a.writeHead(200, { ...kopf, 'content-type': 'application/octet-stream', 'content-length': d.length }); a.write(d.subarray(0, d.length >> 1));
      while (o.halt && !a.destroyed) await new Promise((r) => setTimeout(r, 20));
      if (o.langsam) await new Promise((r) => setTimeout(r, o.langsam));
      fertig = true; a.end(d.subarray(d.length >> 1));
    });
    await new Promise((r) => srv.listen(0, r)); const basis = `http://localhost:${srv.address().port}`;
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, ...ctxOpt }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (x, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(x) });
      if (m !== 'GET' && !u.endsWith('/$batch')) o.schreib.push(m + ' ' + u);
      if (u.includes('/root:/Erinnerungen')) {
        o.listen.push(u); const eigen = u.includes('c480x480'); if (eigen && o.ablehnen) return json({ error: {} }, 400);
        const th = { medium: { url: basis + '/v/medium' }, large: { url: basis + '/v/large' }, ...(eigen ? { c480x480: { url: basis + '/k/kachel' } } : {}) };
        return json({ value: o.liste.map((x) => ({ ...x, thumbnails: eigen && o.leer ? [] : [th] })) });
      }
      const t = /\/items\/(\w+)\/thumbnails\/0\/(\w+)$/.exec(u); if (t) { if (t[2] !== 'c2048x2048') o.einzeln++; return json({ url: `${basis}/v/${t[1]}` }); }
      const i = /\/items\/(\w+)$/.exec(u); if (i) return json({ id: i[1], webUrl: 'https://od.test/' + i[1], size: o.groesse[i[1]] ?? gross.length, '@microsoft.graph.downloadUrl': `${basis}/o/${i[1]}` });
      return json({}, 404);
    });
    await H.anmelden(p);
    await p.addInitScript(() => { window.__urls = new Set(); const n = URL.createObjectURL.bind(URL), w = URL.revokeObjectURL.bind(URL); URL.createObjectURL = (x) => { const u = n(x); __urls.add(u); return u; }; URL.revokeObjectURL = (u) => { __urls.delete(u); w(u); }; });
    await p.goto('http://localhost:8780/'); await p.waitForFunction(() => window.RB_MEDIEN);
    const bis = (f, a, t = 8000) => p.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
    return { o, ctx, p, bis, basis,
      auf: (namen, i = 0, mehr = {}) => p.evaluate(([l, n, m]) => RB_MEDIEN.zeigen(l.map((x) => ({ id: x.split('.')[0], name: x, file: {}, ...m })), n), [namen, i, mehr]),
      rect: () => p.$eval('.med-gross .buehne img', (e) => { const r = e.getBoundingClientRect(), f = e.parentElement; return [r.left, r.top, r.width, r.height, f.scrollLeft, f.scrollTop].map((x) => Math.round(x * 2) / 2); }),
      knopf: () => p.innerText('.med-gross [data-sichern]'),
      ende: async (n) => { pruef(n + ': keine Fehler, nichts geschrieben', !errs.length && !o.schreib.length, [errs, o.schreib]); await ctx.close(); srv.closeAllConnections(); srv.close(); } };
  }
  const gleich = (a, c) => a.every((x, i) => Math.abs(x - c[i]) <= 1), F = (n) => Array.from({ length: n }, (_, k) => `F${k}.jpg`);
  const shot = async (p, n) => { if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', `-${n}.png`) }); };

  await Promise.all([
    (async () => {
      const h = await neu(), { o, p, bis } = h; o.halt = true; await h.auf(F(9), 1);
      pruef('Vorschau steht sofort, Hinweis auf das Laden', await bis(MARKE, 'Original wird geladen …') && await bis(() => document.querySelector('.med-gross .buehne img')?.naturalWidth === 1024)); await shot(p, 'laedt');
      const vor = await h.rect(); while (!o.orig.length) await p.waitForTimeout(20);
      const nachbarn = ['F2', 'F3', 'F4', 'F5', 'F6', 'F0'];   // unter Last kommen die Vorschauen später (C251)
      const warten = async (f) => { for (const ende = Date.now() + 15000; Date.now() < ende && !f();) await p.waitForTimeout(20); };
      await warten(() => nachbarn.every((x) => o.vor.includes(x))); await p.waitForTimeout(500);   // danach darf nichts Weiteres kommen
      pruef('Nur das offene Foto im Original, die übrigen als Vorschau', o.orig.length === 1 && o.orig[0].id === 'F1' && nachbarn.every((x) => o.vor.includes(x)) && !o.vor.includes('F7'), [o.orig, o.vor]);
      pruef('Abruf ohne Anmeldekopf (sonst Vorabfrage)', !o.orig[0].auth);
      o.halt = false; pruef('Danach das Original, Hinweis weg', await bis(ORIG) && await bis(MARKE, '')); pruef('Kein Sprung beim Tausch', gleich(vor, await h.rect()), [vor, await h.rect()]); await shot(p, 'original');
      // Blättern: Original freigeben, neues laden
      await p.click('.med-gross [data-nach]'); pruef('Blättern: nächstes Original', await bis(ORIG) && o.orig.at(-1).id === 'F2'); pruef('Speicher: nur ein Original', await p.evaluate(() => __urls.size) === 1, await p.evaluate(() => __urls.size));
      // Blättern während des Ladens
      o.halt = true; await p.click('.med-gross [data-nach]'); while (o.orig.at(-1).id !== 'F3') await p.waitForTimeout(20); await p.click('.med-gross [data-nach]'); await warten(() => o.abgebrochen.includes('F3'));
      pruef('Blättern während des Ladens bricht ab', o.abgebrochen.includes('F3'), o.abgebrochen); o.halt = false;
      pruef('… und zeigt das richtige Original', await bis(ORIG) && await p.$eval('.med-gross .buehne img', (e) => e.alt) === 'F4.jpg');
      // Drei Klicks mit 60 ms Abstand. Zieht die Last sie auseinander (die App lädt nach 250 ms zu Recht), zählt der Versuch nicht
      let n = 0; for (let versuch = 0; versuch < 6; versuch++) {
        n = o.orig.length; const luecke = await p.evaluate(async () => { let max = 0, vor = 0; for (let i = 0; i < 3; i++) { if (i) await new Promise((r) => setTimeout(r, 60)); const jetzt = performance.now(); if (i) max = Math.max(max, jetzt - vor); vor = jetzt; document.querySelector('.med-gross [data-vor]').click(); } return max; });
        await warten(() => o.orig.length > n && o.orig.at(-1).id === 'F1'); await bis(ORIG); await p.waitForTimeout(500);
        if (luecke < 200 || versuch === 5) break;
        for (const x of ['F2', 'F3', 'F4']) { await p.click('.med-gross [data-nach]'); await warten(() => o.orig.at(-1).id === x); await bis(ORIG); }
      }
      pruef('Zügiges Blättern lädt keine Zwischenbilder', o.orig.length === n + 1 && o.orig.at(-1).id === 'F1', o.orig.slice(n));
      await p.click('.med-gross [data-zu]'); pruef('Schließen gibt alles frei', await p.evaluate(() => __urls.size) === 0); await h.ende('Tausch');
    })(),
    (async () => {   // C251: Schließen und Weiterblättern, während ein Nachbarfoto noch lädt: Nur das erste Bild darf fertig werden, alle weiteren hängen
      const h = await neu(), { o, p, bis } = h; o.halt = true;
      await p.evaluate(() => { let n = 0; const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'); Object.defineProperty(HTMLImageElement.prototype, 'src', { ...d, set(v) { if (!/^blob:/.test(v) || !n++) d.set.call(this, v); } }); });
      await h.auf(F(9), 1); pruef('Nachbarfoto hängt im Laden', await bis(() => document.querySelector('.med-gross .buehne img') && __urls.size === 1));
      await p.click('.med-gross [data-zu]'); pruef('Schließen gibt auch das noch ladende Nachbarfoto frei', await p.evaluate(() => __urls.size) === 0, await p.evaluate(() => __urls.size)); await h.ende('Abbruch');
    })(),
    (async () => {
      const h = await neu({ ...devices['iPhone 13'] }), { o, p, bis, ctx } = h; o.halt = true; await h.auf(F(3), 0); await bis(MARKE, 'Original wird geladen …');
      const cdp = await ctx.newCDPSession(p), t = (type, pkt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pkt.map(([x, y], id) => ({ x, y, id })) });
      const start = await h.rect(); await t('touchStart', [[170, 330], [220, 330]]); for (let i = 1; i <= 6; i++) await t('touchMove', [[170 - 10 * i, 330], [220 + 10 * i, 330]]);
      await p.evaluate(() => { const f = document.querySelector('.buehne'); f.scrollLeft += 60; f.scrollTop += 25; });
      const vor = await h.rect(); o.halt = false; await p.waitForTimeout(900); pruef('Finger liegt auf: noch kein Tausch', !(await p.evaluate(ORIG)));
      await t('touchEnd', []); pruef('Finger weg: Original', await bis(ORIG)); const nach = await h.rect(); pruef('Zoom und Ausschnitt bleiben beim Tausch', vor[2] > start[2] * 2 && vor[4] > 0 && gleich(vor, nach), [start, vor, nach]);
      await p.click('.med-gross [data-zoom]'); pruef('Verkleinern führt zur Ausgangsgröße', gleich(start, await h.rect()), [start, await h.rect()]);
      await p.click('.med-gross [data-zoom]'); await p.click('.med-gross [data-nach]'); await bis(ORIG); await p.click('.med-gross [data-vor]'); await bis((x) => document.querySelector('.med-gross .buehne img')?.alt === x, 'F0.jpg'); pruef('Zurückblättern: wieder normal groß', gleich(start, await h.rect())); await h.ende('Zoom');
    })(),
    (async () => {
      const h = await neu({ viewport: { width: 1900, height: 1000 } }), { o, p, bis } = h; o.halt = true; await h.auf(['F0.jpg'], 0, { image: { width: 4032, height: 3024 } }); await bis(MARKE, 'Original wird geladen …'); const vor = await h.rect(); o.halt = false; await bis(ORIG);
      pruef('Großer Bildschirm: kleine Vorschau schon in Endgröße', vor[3] > 850 && gleich(vor, await h.rect()), [vor, await h.rect()]);
      pruef('Einzelnes Foto: Sichern sichtbar, Blättern nicht', await p.isVisible('[data-sichern]') && !(await p.isVisible('.med-gross [data-nach]')));
      const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-sichern]')]); pruef('Desktop: Download, richtiger Name, unveränderte Datei', d.suggestedFilename() === 'F0.jpg' && fs.readFileSync(await d.path()).equals(gross), d.suggestedFilename());
      pruef('Dafür nicht noch einmal geladen', o.orig.length === 1); await p.click('.med-gross [data-zu]');
      o.halt = true; await h.auf(['F5.jpg']); await bis(MARKE, 'Original wird geladen …'); const warte = p.waitForEvent('download'); await p.click('[data-sichern]'); o.halt = false; pruef('Sichern während des Ladens: ein Abruf genügt', (await warte).suggestedFilename() === 'F5.jpg' && o.orig.filter((x) => x.id === 'F5').length === 1);
      await p.click('.med-gross [data-zu]'); await h.auf(['V1.webm']); await bis(() => document.querySelector('.med-gross video')); const [v] = await Promise.all([p.waitForEvent('download'), p.click('[data-sichern]')]); pruef('Desktop: Video sichern', v.suggestedFilename() === 'V1.webm' && fs.readFileSync(await v.path()).equals(clip));
      await h.ende('Desktop');
    })(),
    (async () => {
      const h = await neu(), { o, p, bis } = h; o.kaputt.add('H1').add('H2').add('F4'); o.fehlt.add('F3'); await h.auf(['H1.heic', 'H2.heic', 'F3.jpg', 'F4.jpg', 'F6.jpg'], 0);
      const bleibt = async () => await bis(MARKE, 'Vorschau') && await p.$eval('.med-gross .buehne img', (e) => e.naturalWidth) === 1024;
      pruef('Format nicht anzeigbar: Vorschau mit Hinweis', await bleibt()); await shot(p, 'vorschau'); pruef('Speicher frei', await bis(() => __urls.size === 0));
      const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-sichern]')]); pruef('… Sichern gibt trotzdem das Original', d.suggestedFilename() === 'H1.heic' && fs.readFileSync(await d.path()).length === 5000 && o.orig.length === 1);
      await p.click('.med-gross [data-nach]'); pruef('Gleiches Format danach nicht umsonst geladen', await bleibt() && !o.orig.some((x) => x.id === 'H2'));
      await p.click('.med-gross [data-nach]'); await bis(MARKE, 'Original wird geladen …'); pruef('Original nicht ladbar: Vorschau mit Hinweis', await bleibt()); await p.click('[data-sichern]'); pruef('… Sichern meldet es', await bis(() => /nicht/.test(document.querySelector('.med-gross .tafel:not([hidden])')?.textContent || '')));
      await p.click('.med-gross [data-nach]'); pruef('Meldung verschwindet beim Blättern', !(await p.isVisible('.tafel'))); await bis(MARKE, 'Original wird geladen …'); pruef('Beschädigtes JPEG: Vorschau mit Hinweis', await bleibt());
      await p.click('.med-gross [data-nach]'); pruef('Das nächste JPEG wieder im Original', await bis(ORIG)); await h.ende('Vorschau');
    })(),
    (async () => {
      const h = await neu({ ...devices['iPhone 13'] }), { o, p, bis } = h;
      await p.evaluate(() => { window.__geteilt = []; window.__art = ''; navigator.canShare = () => __art !== 'nein'; navigator.share = async ({ files: [f] }) => { const a = __art; __geteilt.push({ name: f.name, typ: f.type, n: f.size, aktiv: navigator.userActivation.isActive }); if (a === 'alt') { __art = ''; throw new DOMException('x', 'NotAllowedError'); } if (a === 'ab') throw new DOMException('x', 'AbortError'); }; });
      const geteilt = () => p.evaluate(() => __geteilt.splice(0)); await h.auf(['F1.jpg', 'H2.heic', 'V3.mov', 'V4.mp4', 'F5.jpg'], 0); await bis(ORIG);
      await p.click('[data-sichern]'); let g = await geteilt(); pruef('iPhone: Teilen-Menü sofort mit dem Original', g.length === 1 && g[0].name === 'F1.jpg' && g[0].typ === 'image/jpeg' && g[0].n === gross.length && g[0].aktiv, g);
      await p.evaluate(() => { __art = 'ab'; }); await p.click('[data-sichern]'); await p.waitForTimeout(100); await geteilt(); pruef('iPhone: Abbrechen im Menü bleibt still', await h.knopf() === 'Original sichern' && !(await p.isVisible('.tafel')));
      await p.click('.med-gross [data-nach]'); await p.click('.med-gross [data-nach]'); await bis(() => document.querySelector('.med-gross video, .med-gross .hinweis')); await p.evaluate(() => { __art = 'alt'; }); o.langsam = 500; await p.click('[data-sichern]');
      pruef('iPhone: Video lädt mit Anzeige und Abbrechen', await bis(() => /%/.test(document.querySelector('[data-sichern]').textContent))); pruef('iPhone: Tipp abgelaufen → „Jetzt sichern“', await bis(() => document.querySelector('[data-sichern]').textContent === 'Jetzt sichern')); await shot(p, 'jetzt'); await geteilt();
      const n = o.orig.length; await p.click('[data-sichern]'); g = await geteilt(); pruef('iPhone: zweiter Tipp teilt ohne neues Laden', g.length === 1 && g[0].name === 'V3.mov' && g[0].typ === 'video/quicktime' && g[0].n === clip.length && o.orig.length === n, g); pruef('iPhone: Knopf wieder normal', await h.knopf() === 'Original sichern');
      o.halt = true; await p.click('[data-sichern]'); await bis(() => /Abbrechen/.test(document.querySelector('[data-sichern]').textContent)); await p.waitForTimeout(200); await p.click('[data-sichern]'); await p.waitForTimeout(300); pruef('iPhone: Abbrechen stoppt das Laden', await h.knopf() === 'Original sichern' && o.abgebrochen.includes('V3'), o.abgebrochen); o.halt = false; o.langsam = 0;
      o.groesse.V4 = 1.2e9; await p.click('.med-gross [data-nach]'); await p.waitForTimeout(500); const vor = o.orig.length; await p.click('[data-sichern]'); await bis(() => !document.querySelector('.tafel').hidden); await shot(p, 'gross');
      pruef('Großes Video: Link statt Arbeitsspeicher', /1,2 GB/.test(await p.innerText('.tafel')) && (await p.getAttribute('.tafel a', 'href')).endsWith('/o/V4') && o.orig.length === vor && !(await geteilt()).length, await p.innerText('.tafel'));
      await p.click('.med-gross [data-nach]'); await bis(ORIG); await p.evaluate(() => { __art = 'nein'; }); await p.click('[data-sichern]'); pruef('iPhone nimmt die Datei nicht an: Link', await bis(() => !document.querySelector('.tafel').hidden && document.querySelectorAll('.tafel a').length === 2)); await h.ende('iPhone');
    })(),
    (async () => {
      const h = await neu({}, { cors: false }), { p, bis } = h; await h.auf(['F1.jpg']); pruef('Abruf gesperrt (CORS): Original trotzdem sichtbar', await bis(ORIG) && await bis(MARKE, ''));
      await p.click('[data-sichern]'); pruef('Abruf gesperrt: Sichern über Link', await bis(() => /Direkt laden/.test(document.querySelector('.tafel:not([hidden])')?.textContent || ''))); await h.ende('CORS');
    })(),
    (async () => {
      const L = [{ id: 'F1', name: 'a.jpg', file: {}, image: {} }, { id: 'F2', name: 'b.jpg', file: {}, image: {} }];
      for (const [n, stell, breite, anfragen] of [['Kacheln schärfer, ein Abruf für die ganze Liste', {}, 480, 1], ['OneDrive lehnt die Größe ab: wie bisher', { ablehnen: true }, 1024, 2], ['OneDrive liefert dafür keine Bilder: wie bisher', { leer: true }, 1024, 2], ['Kachelbild fehlt: Ersatzbild', { kachelWeg: true }, 1024, 1]]) {
        const h = await neu(), { o, p, bis } = h; Object.assign(o, stell, { liste: L }); await p.evaluate(() => { location.hash = '#erinnerungen'; });
        pruef(n, await bis((w) => { const l = [...document.querySelectorAll('.eri-raster img')]; return l.length === 2 && l.every((i) => i.naturalWidth === w); }, breite) && o.listen.length === anfragen && !o.einzeln, [o.listen, o.einzeln]);
        if (stell.ablehnen) { await p.click('.eri [data-neu]'); await p.waitForTimeout(400); pruef('… und fragt danach nicht erneut vergeblich', o.listen.length === 3 && !o.listen[2].includes('c480')); }
        await h.ende('Kacheln');
      }
    })(),
  ]);
  await b.close(); console.log(ok ? 'ORIGINAL: BESTANDEN' : 'ORIGINAL: FEHLER'); process.exit(ok ? 0 : 1);
})();
