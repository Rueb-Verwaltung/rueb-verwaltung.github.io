// C118: Medien (Graph gemockt, nur lesen). Start: Testserver auf 8780, dann node tests/medien-test.js
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const clip = fs.readFileSync(path.join(__dirname, 'medien-clip.webm'));   // 90 s Testbild
const wav = (() => { const n = 8000 * 20, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; })();
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#6a8"/><circle cx="300" cy="350" r="180" fill="#fd6"/></svg>');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const schreib = [], geladen = []; let abgelaufen = false, links = 0;
  const th = [{ medium: { url: 'https://dl.test/bild.svg' }, large: { url: 'https://dl.test/bild.svg' } }];
  const d = (id, name, mehr = {}) => ({ id, name, file: {}, webUrl: 'https://od.test/' + id, ...mehr });
  await ctx.route('https://graph.microsoft.com/**', (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(); geladen.push(u);
    if (m !== 'GET' && !(u.endsWith('/$batch') && (JSON.parse(r.request().postData() || '{}').requests || []).every((q) => q.method === 'GET'))) schreib.push(m + ' ' + u);
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.includes('/root:/To Do/Musik?')) return json({ id: 'MU' });
    if (u.includes('/root:/Erinnerungen?')) return json({ id: 'ER' });
    if (u.includes('/items/root/children')) return json({ value: [{ id: 'MIX', name: 'Urlaub', folder: { childCount: 8 } }, { id: 'PV', name: 'PRIVAT Versuche', folder: { childCount: 1 } }] });
    if (u.includes('/items/MIX/children') && !u.includes('seite2')) return json({ value: [d('F1', '1 Strand.heic', { image: {}, thumbnails: th }), d('V2', '2 Musikvideo.webm', { video: { duration: 90000 }, thumbnails: th }), d('X1', 'brief.pdf'), d('PX', 'privat.jpg', { image: {} })], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/drive/items/MIX/children?seite2' });
    if (u.includes('seite2')) return json({ value: [d('V3', '3 Alt.wmv', { video: {} }), d('T1', '4 Lied.wav'), d('T2', '5 Lied.mp3', { audio: { duration: 200000 } })] });
    if (u.includes('/thumbnails/0/c2048x2048')) return json({ url: 'https://dl.test/bild.svg' });
    const t = u.match(/\/items\/([VT]\d)$/); if (t) { links++; return json({ id: t[1], '@microsoft.graph.downloadUrl': `https://dl.test/${t[1]}?n=${links}` }); }
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => {
    const u = r.request().url();
    if (u.includes('bild.svg')) return r.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
    if (abgelaufen && u.includes('V2') && !u.endsWith('n=' + links)) return r.fulfill({ status: 401, body: '' });
    const inhalt = u.includes('V2') ? clip : u.includes('T1') || u.includes('T2') ? wav : Buffer.from('kaputt'), typ = u.includes('V') ? 'video/webm' : 'audio/wav';
    const g = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range || ''); if (!g) return r.fulfill({ status: 200, contentType: typ, headers: { 'accept-ranges': 'bytes' }, body: inhalt });
    const von = +g[1], bis = g[2] ? Math.min(+g[2], inhalt.length - 1) : inhalt.length - 1;
    r.fulfill({ status: 206, contentType: typ, headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${von}-${bis}/${inhalt.length}` }, body: inhalt.subarray(von, bis + 1) });
  });
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const da = (sel) => p.waitForSelector(sel, { timeout: 5000 }).then(() => true, () => false);
  const bis = (f, a) => p.waitForFunction(f, a, { timeout: 6000 }).then(() => true, () => false);
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(1000);
  await p.click('a.modul[href="#medien"]'); await p.click('.med-nav a[href="#dateien"]'); await da('[data-ordner="root"]');
  let t = await p.innerText('.med');
  pruef('Einstieg: nur vorhandene Quellen, OneDrive und Gerät', /Ganzes OneDrive[\s\S]*Datei vom Gerät[\s\S]*Erinnerungen[\s\S]*Musik[\s\S]*Dateien/.test(t) && !/Filme|Serien/.test(t), t);
  await p.click('[data-ordner="root"]'); await da('[data-ordner="MIX"]');
  pruef('PRIVAT-Ordner unsichtbar', !/privat/i.test(await p.innerText('.med')));
  await p.click('[data-ordner="MIX"]'); await da('[data-ton]');
  t = await p.$$eval('[data-sicht]', (l) => l.map((x) => x.getAttribute('aria-label')));
  pruef('Fotos und Videos als Raster, alle Seiten, ohne PDF und PRIVAT', t.join() === 'Foto 1 Strand.heic,Video 2 Musikvideo.webm,Video 3 Alt.wmv', t);
  pruef('Musik als Liste', await p.locator('[data-ton]').count() === 2);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.click('[data-ton="T1"]'); await bis(() => RB_MUSIK.laeuft());
  pruef('Musik läuft, Leiste im Fuß von „Medien“ bedienbar', await p.evaluate(() => RB_MUSIK.laeuft()) && await p.locator('.med-fuss .mu-leiste').isVisible());
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-musik.png') });
  await p.click('.med-fuss .mu-leiste a'); await da('.mu'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  pruef('Musikplayer aus der Leiste, Escape führt zurück zum Ordner', await p.locator('.mu').count() === 0 && (await p.innerText('.med h2')) === 'Urlaub');
  await p.click('[data-sicht="0"]'); pruef('Foto groß (HEIC über Vorschau)', await da('.med-gross img'));
  pruef('Beim Foto läuft die Musik weiter', await p.evaluate(() => RB_MUSIK.laeuft()));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-foto.png') });
  await p.keyboard.press('ArrowRight');
  pruef('Video spielt nach dem Blättern', await bis(() => document.querySelector('.med-gross video')?.currentTime > 0.3));
  pruef('Musik hält dafür an', !(await p.evaluate(() => RB_MUSIK.laeuft())));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-video.png') });
  await p.evaluate(() => { document.querySelector('.med-gross video').currentTime = 50; }); await bis(() => document.querySelector('.med-gross video').currentTime > 50.2);
  await p.click('.med-gross [data-zu]');
  pruef('Stelle gemerkt, ohne Dateinamen', await p.evaluate(() => { const s = localStorage.getItem('rb.medien.stellen'); return JSON.parse(s).V2 >= 50 && !s.includes('Musikvideo'); }));
  pruef('Schließen lässt „Medien“ offen', await p.locator('.med-gross').count() === 0 && await p.locator('.med').count() === 1);
  await p.click('[data-sicht="1"]'); pruef('Weiterschauen an gemerkter Stelle', await bis(() => document.querySelector('.med-gross video')?.currentTime >= 50));
  // Abruf-Link abgelaufen: Fehler auslösen, Player holt einen neuen Link und macht an gleicher Stelle weiter
  abgelaufen = true; const vorher = links;
  await p.evaluate(() => { const v = document.querySelector('.med-gross video'); v.dispatchEvent(new Event('error')); }); await p.waitForTimeout(300);
  pruef('Abgelaufener Link: neu geholt, gleiche Stelle', links === vorher + 1 && await bis(() => { const v = document.querySelector('.med-gross video'); return v && v.readyState > 1 && v.currentTime >= 50; }));
  abgelaufen = false;
  await p.click('.med-gross [data-nach]'); await bis(() => /MP4/.test(document.querySelector('.med-gross .hinweis')?.textContent || ''));
  t = await p.innerText('.med-gross'); pruef('Nicht abspielbares Format: Hinweis und OneDrive-Link', /MP4/.test(t) && await p.getAttribute('.med-gross [data-od]', 'href') === 'https://od.test/V3', t);
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  pruef('Escape schließt nur den Betrachter', await p.locator('.med-gross').count() === 0 && (await p.innerText('.med h2')) === 'Urlaub');
  // Dateien vom Gerät
  let [w] = await Promise.all([p.waitForEvent('filechooser'), p.click('.med-geraet')]);
  await w.setFiles([{ name: 'a.svg', mimeType: 'image/svg+xml', buffer: svg }, { name: 'b.webm', mimeType: 'video/webm', buffer: clip }]);
  pruef('Gerät: Foto', await da('.med-gross img') && !(await p.locator('.med-gross [data-od]').isVisible()));
  await p.click('.med-gross [data-nach]'); pruef('Gerät: Video', await bis(() => document.querySelector('.med-gross video')?.currentTime > 0.2));
  await p.click('.med-gross [data-zu]');
  [w] = await Promise.all([p.waitForEvent('filechooser'), p.click('.med-geraet')]);
  await w.setFiles([{ name: 'Eigenes Lied.wav', mimeType: 'audio/wav', buffer: wav }]);
  pruef('Gerät: Musik im Musikplayer', await bis(() => RB_MUSIK.laeuft() && RB_MUSIK.stand().namen[0] === 'Eigenes Lied.wav'));
  for (let i = 0; i < 3; i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(250); } await p.waitForTimeout(200);
  pruef('Geschlossen: Musik läuft weiter, Leiste über dem Menü', await p.locator('.med').count() === 0 && await p.locator('#unten .mu-leiste').isVisible() && await p.evaluate(() => RB_MUSIK.laeuft()));
  pruef('PRIVAT nie abgerufen', !geladen.some((u) => /items\/P[VX]/.test(u)));
  pruef('Nur gelesen, nichts geschrieben', schreib.length === 0, schreib); pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'MEDIEN: BESTANDEN' : 'MEDIEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
