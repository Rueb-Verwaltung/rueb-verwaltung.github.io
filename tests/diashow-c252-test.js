// C252: Diashow in den Erinnerungen (OneDrive nachgestellt, nur lesen). Start: Testserver auf 8780, dann node tests/diashow-c252-test.js (SHOT=pfad.png speichert Bilder)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const clip = fs.readFileSync(path.join(__dirname, 'medien-clip.webm'));   // 90 s Testbild
const farben = ['#6a8', '#a68', '#68a', '#aa6', '#a86', '#86a', '#6aa', '#999'];
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="${farben[n % 8]}"/><circle cx="600" cy="450" r="200" fill="#fd6"/></svg>`;
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
  const foto = (id) => ({ id, name: id + '.jpg', size: 9e6, file: { mimeType: 'image/jpeg' }, image: { width: 4000, height: 3000 }, photo: { takenDateTime: '2018-06-02T15:00:00Z' }, webUrl: 'https://od.test/' + id });
  const video = (id, name) => ({ id, name, size: clip.length, file: { mimeType: 'video/webm' }, video: { duration: 90000 } });
  const ordner = (id, name) => ({ id, name, folder: { childCount: 5 } });
  async function neu(baum) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' }), p = await ctx.newPage();
    const o = { errs: [], schreib: [], orig: [], listen: [] }; p.on('pageerror', (e) => o.errs.push(e.message)); o.meldungen = []; o.halt = new Set(); o.los = () => { o.halt.clear(); }; p.on('dialog', (d) => { o.meldungen.push(d.message()); d.accept(); });
    const kopf = { 'access-control-allow-origin': '*' };
    const frei = async (k) => { while (o.halt.has(k)) await new Promise((f) => setTimeout(f, 50)); };   // o.halt: Kennungen, deren Abruf hängt
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (d, s = 200) => r.fulfill({ status: s, headers: kopf, contentType: 'application/json', body: JSON.stringify(d) });
      if (m !== 'GET' && !u.endsWith('/$batch')) o.schreib.push(m + ' ' + u);
      let t = /\/root:\/Erinnerungen:\/children/.test(u) ? 'W' : (/\/items\/(\w+)\/children/.exec(u) || [])[1];
      if (t) { await frei(t); if (u.includes('$select=id,name,size')) o.listen.push(t); if (u.includes('seite2')) t += '2'; const l = baum[t]; return l ? json({ value: l, ...(baum[t + '2'] ? { '@odata.nextLink': `https://graph.microsoft.com/v1.0/me/drive/items/${t}/children?seite2` } : {}) }) : json({}, 404); }
      if ((t = /\/items\/F(\d+)\/thumbnails\//.exec(u))) { await frei('F' + t[1]); return r.fulfill({ status: 200, headers: kopf, contentType: 'image/svg+xml', body: svg(+t[1]) }).catch(() => {}); }
      if ((t = /\/items\/(F\d+)\/content/.exec(u))) { o.orig.push(t[1]); return r.fulfill({ status: 200, headers: kopf, contentType: 'image/svg+xml', body: svg(1) }); }
      if ((t = /\/items\/(V\d+)\/content/.exec(u))) { await frei(t[1]); return r.fulfill({ status: 200, headers: kopf, contentType: 'video/webm', body: clip }).catch(() => {}); }
      if ((t = /\/items\/([FV]\d+)(\?|$)/.exec(u))) return json({ id: t[1], size: 1000 });
      return json({}, 404);
    });
    await p.addInitScript(() => {
      localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true');
      window.wach = 0; Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { wach++; return { released: false, async release() { if (!this.released) { this.released = true; wach--; } } }; } } });
    });
    await p.goto('http://localhost:8780/#erinnerungen'); await p.waitForSelector('.eri-werkzeug:not([hidden])');
    o.p = p; o.ctx = ctx; o.titel = () => p.innerText('.med-gross .leiste span').catch(() => '');
    o.wechsel = async (alt, ms = 15000) => { await p.waitForFunction((a) => { const t = document.querySelector('.med-gross .leiste span')?.textContent; return t && t !== a && document.querySelector('.med-gross .buehne :is(img, video)'); }, alt, { timeout: ms }); return o.titel(); };
    return o;
  }
  const bild = '.med-gross .buehne img';

  // 1. Fotos aus allen Unterordnern
  {
    const o = await neu({ W: [ordner('A', '1995'), ordner('B', '2018'), ordner('P', 'PRIVAT Ordner'), foto('F0')], A: [foto('F1'), foto('F2'), video('X1', 'alt.avi')], B: [foto('F3'), ordner('C', 'Tiefer')], B2: [foto('F4')], C: [foto('F5'), { ...foto('F6'), name: 'privat F6.jpg' }], P: [foto('F7')] }), { p } = o;
    pruef('Knopf in der Daumenzone, mindestens 48 px', await p.$eval('[data-diashow]', (k) => { const r = k.getBoundingClientRect(); return r.top > innerHeight * .7 && r.height >= 48; }));
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-ordner.png') });
    pruef('Ohne Diashow keine Abfrage der Unterordner', o.listen.length === 0, o.listen);
    await p.evaluate(() => localStorage.setItem('rb.diashow.sek', '7'));   // ungültig: gilt als 6
    await p.click('[data-diashow]'); await p.waitForSelector(bild); let t = await o.titel(); const seit = Date.now();
    // Jedes gezeigte Foto mitschreiben, auch wenn die Diashow zwischendurch selbst weiterblättert
    await p.evaluate(() => { const s = document.querySelector('.med-gross .leiste span'); window.reihe = [s.textContent]; new MutationObserver(() => reihe.push(s.textContent)).observe(s, { childList: true }); });
    pruef('Vorgabe 6 Sekunden', (await p.innerText('[data-tempo]')) === '6 s');
    pruef('Bildschirm bleibt an', (await p.evaluate(() => wach)) === 1);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    await p.waitForSelector('.med-gross.ruhig'); pruef('Leisten verschwinden von selbst', true);
    await o.wechsel(t); const ms = Date.now() - seit; pruef('Nächstes Foto nach etwa 6 Sekunden', ms > 5000 && ms < 9000, ms);
    if (process.env.SHOT) { await p.waitForTimeout(900); await p.screenshot({ path: process.env.SHOT.replace('.png', '-ruhig.png') }); }
    pruef('Kein Original im Lauf (Datenvolumen)', o.orig.length === 0, o.orig);
    await p.evaluate(() => localStorage.setItem('rb.diashow.sek', '4'));
    await p.tap('.med-gross .buehne'); await p.waitForSelector('.med-gross:not(.ruhig)'); pruef('Antippen zeigt die Leisten', true);
    // Von Hand weiter: alle sechs kommen einmal, bevor sich eines wiederholt
    while ((await p.evaluate(() => reihe.length)) < 12) { t = await o.titel(); await p.evaluate(() => document.querySelector('.med-gross [data-nach]').click()); await o.wechsel(t); }
    const nr = (await p.evaluate(() => reihe.slice(0, 12))).map((x) => (/F\d/.exec(x) || [])[0]);
    pruef('Alle Unterordner und Folgeseiten, jedes einmal vor der Wiederholung', new Set(nr.slice(0, 6)).size === 6 && new Set(nr.slice(6)).size === 6 && nr.every((x) => /F[0-5]/.test(x)), nr);
    pruef('Nie zweimal dasselbe hintereinander', nr.every((x, i) => !i || x !== nr[i - 1]), nr);
    pruef('PRIVAT nie gelesen', !o.listen.includes('P'), o.listen);
    // Anhalten, Original, fortsetzen
    await p.keyboard.press('Shift'); await p.click('[data-show]'); t = await o.titel();
    pruef('Pause: Knopf „Weiter“, Bildschirm darf ausgehen', /Weiter/.test(await p.innerText('[data-show]')) && (await p.evaluate(() => wach)) === 0);
    for (let i = 0; i < 50 && !o.orig.length; i++) await p.waitForTimeout(100);
    pruef('Pause: jetzt kommt das Original', o.orig.length === 1, o.orig);
    await p.waitForTimeout(5000); pruef('Pause hält das Bild', (await o.titel()) === t);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-pause.png') });
    await p.click('[data-show]'); await p.click('[data-show]'); await p.waitForTimeout(300);
    pruef('Schnell weiter und wieder Pause: Bild bleibt sichtbar', await p.$eval(bild, (i) => !!i.getAttribute('src') && i.naturalWidth > 0));
    await p.click('[data-show]'); pruef('Fortsetzen läuft weiter', !!(await o.wechsel(t, 9000)));
    await p.keyboard.press('Shift'); await p.click('[data-tempo]'); pruef('Tempo umstellen, gemerkt', (await p.innerText('[data-tempo]')) !== '4 s' && (await p.evaluate(() => localStorage.getItem('rb.diashow.sek'))) === '6');
    await p.dblclick('.med-gross .buehne'); pruef('Vergrößern hält an', /Weiter/.test(await p.innerText('[data-show]')) && (await p.locator('.buehne.nah').count()) === 1);
    await p.click('[data-show]'); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.med-gross'));
    pruef('Schließen: zurück im Ordner, Bildschirmsperre frei, Knopf bereit', (await p.locator('.eri').count()) === 1 && (await p.evaluate(() => wach)) === 0 && await p.isEnabled('[data-diashow]'));
    pruef('Nichts geschrieben, keine Fehler', !o.schreib.length && !o.errs.length, [o.schreib, o.errs]);
    // Nur der offene Ordner
    o.listen.length = 0; await p.click('[data-ordner="A"]'); await p.waitForSelector('.eri-raster [data-i]'); await p.click('[data-diashow]'); await p.waitForSelector(bild);
    pruef('Im Unterordner nur dieser', o.listen.join() === 'A', o.listen);
    // Gewöhnliche Großansicht ohne Diashow-Knöpfe
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.med-gross')); await p.click('.eri-raster [data-i="0"]'); await p.waitForSelector(bild);
    pruef('Großansicht wie bisher', !(await p.isVisible('[data-show]')) && !(await p.isVisible('[data-tempo]')) && (await p.isVisible('[data-sichern]')) && /\(1\/3\)/.test(await o.titel()), await o.titel());
    await o.ctx.close();
  }
  // 2. Videos
  {
    const o = await neu({ W: [video('V1', 'V1.webm'), video('V2', 'V2.webm')] }), { p } = o; await p.evaluate(() => localStorage.setItem('rb.medien.stellen', '{"V1":40,"V2":40}'));
    const spielt = () => p.waitForFunction(() => { const v = document.querySelector('.med-gross video'); return v && !v.paused && v.currentTime > .3 && v.currentTime < 30; });
    await p.click('[data-diashow]');  await spielt(); let t = await o.titel();
    pruef('Video beginnt von vorn, ohne Bedienleiste, mit Ton', await p.$eval('.med-gross video', (v) => !v.controls && !v.muted));
    await p.keyboard.press('Shift'); await p.click('[data-show]'); pruef('Pause hält das Video an, Bedienleiste da', await p.$eval('.med-gross video', (v) => v.paused && v.controls));
    await p.click('[data-show]'); await spielt();
    await p.$eval('.med-gross video', (v) => { v.currentTime = 59; }); const t2 = await o.wechsel(t); pruef('Nach einer Minute das nächste', true); await spielt();
    await p.$eval('.med-gross video', (v) => { v.dispatchEvent(new Event('ended')); }); await o.wechsel(t2); pruef('Ende des Videos: das nächste', true); await spielt();
    pruef('Gemerkte Stellen unverändert', (await p.evaluate(() => localStorage.getItem('rb.medien.stellen'))) === '{"V1":40,"V2":40}');
    await p.$eval('.med-gross video', (v) => v.pause()); await p.waitForFunction(() => /Weiter/.test(document.querySelector('[data-show]').textContent)); pruef('Von außen angehalten (Mikrofon, Anruf): Diashow steht, Knöpfe da', !(await p.locator('.med-gross.lauf').count()));
    pruef('Keine Fehler (Videos)', !o.errs.length, o.errs);
    // Läuft Musik, bleibt sie an und das Video stumm
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.med-gross'));
    await p.evaluate(() => { window.aus = 0; RB_MUSIK.dran = () => true; const a = RB_MUSIK.anhalten; RB_MUSIK.anhalten = () => { aus++; a(); }; });
    await p.click('[data-diashow]'); await spielt();
    pruef('Mit Musik: Video stumm, Musik bleibt an', await p.$eval('.med-gross video', (v) => v.muted) && (await p.evaluate(() => aus)) === 0);
    await o.ctx.close();
  }
  // 3. Nichts da
  {
    const o = await neu({ W: [ordner('A', 'Leer'), ordner('B', 'Kaputt')], A: [] }), { p } = o;
    await p.click('[data-diashow]'); await p.waitForFunction(() => !document.querySelector('[data-diashow]').disabled);
    pruef('Fehler wird gemeldet, nicht als „leer“ ausgegeben', o.meldungen.length === 1 && /Konnte nicht laden/.test(o.meldungen[0]), o.meldungen);
    await p.click('[data-ordner="A"]'); await p.waitForFunction(() => /keine Fotos/.test(document.querySelector('.eri-flaeche').textContent)); pruef('Leerer Ordner ohne Knopf', !(await p.isVisible('[data-diashow]')));
    await o.ctx.close();
  }
  // 4. Befunde der Gesamtprüfung: nichts hängt, nichts drängt sich vor
  const weg = (p) => p.waitForFunction(() => !document.querySelector('.med-gross'));
  await Promise.all([
    (async () => {   // Ein Abruf antwortet nie
      const o = await neu({ W: [foto('F1'), foto('F2')] }), { p } = o; await p.evaluate(() => localStorage.setItem('rb.diashow.sek', '4')); o.halt.add('F1'); o.halt.add('F2');
      await p.click('[data-diashow]'); await p.waitForSelector('.med-gross'); const t = await o.titel(); o.halt.delete(/F1/.test(t) ? 'F2' : 'F1');
      pruef('Hängender Abruf eines Fotos: geht trotzdem weiter', await o.wechsel(t, 40000).then(() => true, () => false)); o.los(); await o.ctx.close();
    })(),
    (async () => {   // Pause, während das Video noch lädt; Leertaste; Speicher
      const o = await neu({ W: [video('V1', 'V1.webm'), video('V2', 'V2.webm')] }), { p } = o; o.halt.add('V1'); o.halt.add('V2');
      await p.evaluate(() => { window.blobs = new Set(); const a = URL.createObjectURL, w = URL.revokeObjectURL; URL.createObjectURL = (d) => { const u = a.call(URL, d); if (/video/.test(d.type)) blobs.add(u); return u; }; URL.revokeObjectURL = (u) => { blobs.delete(u); w.call(URL, u); }; });
      await p.click('[data-diashow]'); await p.waitForSelector('.med-gross'); await p.waitForTimeout(500); await p.keyboard.press(' ');
      pruef('Leertaste direkt nach dem Start hält an', /Weiter/.test(await p.innerText('[data-show]').catch(() => '')));
      if (await p.locator('.med-gross').count()) {
        o.los(); await p.waitForSelector('.med-gross video'); await p.waitForTimeout(1200);
        pruef('Pause während des Ladens: Video startet nicht', await p.$eval('.med-gross video', (v) => v.paused && v.controls));
        await p.click('[data-show]'); await p.waitForFunction(() => document.querySelector('.med-gross video')?.currentTime > .3);
        for (let i = 0; i < 3; i++) { const t = await o.titel(); await p.evaluate(() => document.querySelector('.med-gross [data-nach]').click()); await o.wechsel(t); }
        pruef('Ganz geladene Videos sammeln sich nicht an', (await p.evaluate(() => blobs.size)) === 1, await p.evaluate(() => blobs.size));
      }
      await o.ctx.close();
    })(),
    (async () => {   // Ein Ordner antwortet nicht
      const o = await neu({ W: [foto('F1'), foto('F2'), ordner('A', 'Lahm')], A: [foto('F3')] }), { p } = o; await p.evaluate(() => localStorage.setItem('rb.diashow.sek', '4')); o.halt.add('A');
      await p.click('[data-diashow]'); await p.waitForSelector(bild, { timeout: 9000 }); let gut = true; for (let i = 0; i < 3 && gut; i++) gut = await o.wechsel(await o.titel(), 9000).then(() => true, () => false);
      pruef('Lahmer Ordner: Diashow wiederholt, statt stehen zu bleiben', gut); o.los();
      pruef('Später gefundene Bilder kommen dazu', await p.waitForFunction(() => /F3/.test(document.querySelector('.med-gross .leiste span').textContent), null, { timeout: 30000 }).then(() => true, () => false)); await o.ctx.close();
    })(),
    (async () => {   // Inzwischen ein Foto geöffnet
      const o = await neu({ W: [foto('F1'), foto('F2'), ordner('A', 'Lahm')], A: [] }), { p } = o; o.halt.add('A');
      await p.click('[data-diashow]'); await p.click('.eri-raster [data-i="0"]'); await p.waitForSelector(bild); await p.waitForTimeout(5000);
      pruef('Inzwischen geöffnetes Foto bleibt offen', !(await p.isVisible('[data-show]')) && /F1/.test(await o.titel()) && await p.$eval('[data-diashow]', (k) => !k.disabled)); o.los();
      await p.keyboard.press('Escape'); await weg(p); await o.ctx.close();
    })(),
  ]);
  await b.close(); console.log(ok ? 'DIASHOW: alles OK' : 'DIASHOW: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
