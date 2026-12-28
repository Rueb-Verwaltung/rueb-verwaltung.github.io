// C114: Erinnerungen (Graph gemockt, nur lesen). Start: Testserver auf 8780, dann node tests/erinnerungen-test.js
const { chromium } = require('playwright');

(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const bild = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#8a8"/></svg>');
  const th = [{ medium: { url: bild }, large: { url: bild } }];
  let ordnerDa = true; const schreib = []; const geladen = [];
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method(); geladen.push(u);
    if (m !== 'GET' && !(u.endsWith('/$batch') && (JSON.parse(r.request().postData() || '{}').requests || []).every((q) => q.method === 'GET'))) schreib.push(m + ' ' + u);
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.includes('/root:/Erinnerungen:/children')) {
      if (!ordnerDa) return json({ error: { code: 'itemNotFound' } }, 404);
      return json({ value: [
        { id: 'O2', name: '2018 Hochzeit', folder: { childCount: 3 } },
        { id: 'O1', name: '1995', folder: { childCount: 1 } },
        { id: 'D1', name: 'liesmich.txt', file: { mimeType: 'text/plain' } },
      ] });
    }
    if (u.includes('/items/O2/children') && !u.includes('seite2')) return json({ value: [
      { id: 'B2', name: 'b.jpg', file: { mimeType: 'image/jpeg' }, image: {}, photo: { takenDateTime: '2018-06-02T15:00:00Z' }, thumbnails: th, webUrl: 'https://od.test/B2' },
      { id: 'B1', name: 'a.heic', file: { mimeType: 'image/heic' }, photo: { takenDateTime: '2018-06-01T15:00:00Z' }, thumbnails: th, webUrl: 'https://od.test/B1' },
      { id: 'V1', name: 'tanz.mov', file: { mimeType: 'video/quicktime' }, video: { duration: 95000 }, fileSystemInfo: { createdDateTime: '2018-06-03T20:00:00Z' }, thumbnails: th },
    ], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/drive/items/O2/children?seite2' });
    if (u.includes('seite2')) return json({ value: [{ id: 'B3', name: 'c.jpg', file: { mimeType: 'image/jpeg' }, photo: { takenDateTime: '2018-06-04T10:00:00Z' }, thumbnails: th }] });
    if (/\/items\/B\d\/thumbnails\/0\/c2048x2048/.test(u)) return json({ url: bild });
    if (/\/items\/V1$/.test(u)) return json({ id: 'V1', '@microsoft.graph.downloadUrl': 'https://dl.test/v1.mov' });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => r.fulfill({ status: 200, contentType: 'video/quicktime', body: '' }));
  await p.addInitScript(() => {
    localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }));
    localStorage.setItem('rb.starthilfeFertig', 'true');
  });
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(1500);
  pruef('Erinnerungen und Musik ohne eigene Kachel (C182)', (await p.locator('a.modul[href="#erinnerungen"], a.modul[href="#musik"]').count()) === 0);
  await p.click('a.modul[href="#medien"]'); await p.click('.med-nav a[href="#erinnerungen"]');   // Medien beginnt mit der Musik (C235)
  await p.waitForTimeout(800);
  const t1 = (await p.innerText('.eri')).replace(/\s+/g, ' ');
  pruef('Ordner als Kacheln, nach Jahr sortiert', /1995.*2018 Hochzeit/.test(t1), t1);
  pruef('Andere Dateien ausgeblendet', !t1.includes('liesmich'), t1);
  await p.click('[data-ordner="O2"]'); await p.waitForTimeout(800);
  pruef('Pfad zeigt Unterordner', (await p.innerText('.eri-pfad')).includes('2018 Hochzeit'));
  const kacheln = await p.$$eval('.eri-raster [data-i]', (l) => l.map((x) => x.getAttribute('aria-label')));
  pruef('Fotos und Video nach Aufnahmedatum', kacheln.length === 3 && /01\.06\.2018/.test(kacheln[0]) && /^Video/.test(kacheln[2]), kacheln);
  pruef('Video mit Dauer markiert', (await p.innerText('.eri-raster')).includes('1:35'));
  await p.click('.eri-mehr'); await p.waitForTimeout(600);
  pruef('Weitere laden (nächste Seite)', (await p.locator('.eri-raster [data-i]').count()) === 4);
  await p.click('.eri-raster [data-i="0"]'); await p.waitForTimeout(600);
  pruef('Großansicht Foto (auch HEIC über Vorschau)', (await p.locator('.med-gross img').count()) === 1 && (await p.innerText('.med-gross .leiste')).includes('a.heic'));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-gross.png') });
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400);
  pruef('Blättern mit Pfeiltaste', (await p.innerText('.med-gross .leiste')).includes('b.jpg'));
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(600);
  const vt = await p.innerText('.med-gross .buehne');
  pruef('Video mit Abspieler (oder Formathinweis)', (await p.locator('.med-gross video[src="https://dl.test/v1.mov"]').count()) === 1 || vt.includes('Videoformat'), vt);
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  pruef('Escape schließt Großansicht, Raster bleibt', (await p.locator('.med-gross').count()) === 0 && (await p.locator('.eri').count()) === 1);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.click('.eri-pfad [data-ebene="0"]'); await p.waitForTimeout(600);
  pruef('Zurück zur obersten Ebene', (await p.locator('[data-ordner="O1"]').count()) === 1);
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  pruef('Schließen', (await p.locator('.eri').count()) === 0);
  // Ordner fehlt noch
  ordnerDa = false;
  await p.evaluate(() => RB_ERI.oeffnen()); await p.waitForTimeout(600);
  pruef('Hinweis, wenn Ordner fehlt', (await p.innerText('.eri')).includes('Noch kein Ordner'));
  pruef('Nur gelesen, nichts geschrieben', schreib.length === 0, schreib);
  pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'ERINNERUNGEN: alles OK' : 'ERINNERUNGEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
