// C202: Cover aus der Musikdatei, im Player, in der Leiste, auf dem Sperrbildschirm und groß (OneDrive nachgestellt, nur lesen).
// Braucht ffmpeg. Start: Testserver auf 8780, dann node tests/musik-cover-c202-test.js (BILD=Ordner speichert Bilder)
const { chromium, devices } = require('playwright'), path = require('path');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const H = require('./musik-hilfe.js');
const rot = H.farbe('r.jpg', 'red'), blau = H.farbe('b.png', 'blue'), gruen = H.farbe('g.jpg', 'green'), gelb = H.farbe('y.png', 'yellow');
const TON = H.ton(120), mit = (t) => Buffer.concat([t, TON]);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
  const ctx = await b.newContext({ ...devices['Pixel 7'], colorScheme: 'dark' }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => { if (p.url() !== 'about:blank') errs.push(e.message); });
  const sechs = Buffer.alloc(6); const T = H.titelText;
  const od = await H.onedrive(ctx, {
    T1: { name: '01 Rotes Lied.mp3', audio: { artist: 'Die Beispielband', title: 'Rotes Lied' }, inhalt: mit(H.tag(3, [T(3, 'Rot'), H.rahmen(3, 'APIC', H.apic(rot, { kod: 1, text: 'Vorne' }))])) },
    T2: { name: '02 Blaues Lied.mp3', inhalt: mit(H.tag(3, [H.rahmen(3, 'APIC', H.apic(blau, { mime: 'image/png' }))])) },
    T3: { name: '03 Grün.mp3', inhalt: mit(H.tag(4, [T(4, 'Neu'), H.rahmen(4, 'APIC', H.apic(gruen, { mime: 'image/jpg', kod: 3, text: 'Hülle' }))])) },
    T4: { name: '04 Ohne Kopf.mp3', inhalt: TON },
    T5: { name: '05 Kaputt.mp3', inhalt: mit(Buffer.concat([Buffer.from([73, 68, 51, 3, 0, 0]), H.sync(400), Buffer.from('APIC'), H.be(2 ** 31 - 5), Buffer.alloc(392, 0xff)])) },
    T6: { name: '06 Kaputtes Bild.mp3', inhalt: mit(H.tag(3, [H.rahmen(3, 'APIC', H.apic(Buffer.concat([rot.subarray(0, 12), Buffer.alloc(300, 7)])))])) },
    T7: { name: '07 Ein sehr langer Titel, der im Player abgeschnitten und in der Großansicht auf zwei Zeilen steht.mp3', inhalt: mit(H.tag(3, [T(3, 'kein Bild')])) },
    T8: { name: '08 Großer Kopf.mp3', groesse: 30e6, inhalt: mit(H.tag(3, [H.rahmen(3, 'APIC', H.apic(gelb, { mime: 'image/png' }))], { rand: 600000 })) },
  });
  const start = async () => { await p.evaluate(() => document.querySelector('[data-mu="stopp"]')?.click()); /* sonst spielt die Playlist auf der neuen Seite weiter */ await p.goto('about:blank'); await p.goto('http://localhost:8780/'); await p.waitForTimeout(600); await p.evaluate(() => { location.hash = '#musik'; }); await p.waitForSelector('[data-titel="T1"]'); };
  await H.anmelden(p); await start();

  /* Leser für sich: Sonderfälle, die in der Sammlung vorkommen können */
  const lies = (buf) => p.evaluate((l) => { const d = Uint8Array.from(atob(l), (c) => c.charCodeAt(0)); let c; try { c = RB_COVER.lesen(d); } catch (e) { return 'wirft ' + e.message; } return c && { typ: c.typ, n: c.daten.length, art: c.art }; }, buf.toString('base64'));
  const gut = async (n, buf, bild, typ) => { const c = await lies(buf); pruef('Leser: ' + n, c?.typ === typ && c.n >= bild.length && c.n <= bild.length + 200, c); };
  await gut('v2.2 PIC', H.tag(2, [T(2, 'Alt'), H.rahmen(2, 'PIC', H.pic(rot))]), rot, 'image/jpeg');
  await gut('v2.3 Unsynchronisation', H.tag(3, [H.rahmen(3, 'APIC', H.apic(rot))], { flags: 0x80 }), rot, 'image/jpeg');
  await gut('v2.3 erweiterter Kopf', H.tag(3, [H.rahmen(3, 'APIC', H.apic(rot))], { flags: 0x40, erweitert: Buffer.concat([H.be(6), sechs]) }), rot, 'image/jpeg');
  await gut('v2.4 erweiterter Kopf', H.tag(4, [H.rahmen(4, 'APIC', H.apic(blau))], { flags: 0x40, erweitert: Buffer.concat([H.sync(6), Buffer.from([1, 0])]) }), blau, 'image/png');
  const u = H.unsync(H.apic(rot)); await gut('v2.4 Unsynchronisation je Eintrag mit Längenangabe', H.tag(4, [H.rahmen(4, 'APIC', Buffer.concat([H.sync(H.apic(rot).length), u]), { flags: 3 })]), rot, 'image/jpeg');
  await gut('v2.4 mit gewöhnlichen statt syncsicheren Längen', H.tag(4, [H.rahmen(4, 'APIC', H.apic(blau), { gewoehnlich: true }), T(4, 'danach')]), blau, 'image/png');
  await gut('Beschreibung falsch abgeschlossen', H.tag(3, [H.rahmen(3, 'APIC', Buffer.concat([Buffer.from([1]), Buffer.from('image/jpeg\0'), Buffer.from([3, 0]), rot]))]), rot, 'image/jpeg');
  let c = await lies(H.tag(3, [H.rahmen(3, 'APIC', H.apic(blau, { mime: 'image/png', art: 4 })), H.rahmen(3, 'APIC', H.apic(rot))])); pruef('Leser: Vorderseite vor Rückseite', c?.typ === 'image/jpeg', c);
  const ganz = H.tag(3, [H.rahmen(3, 'APIC', H.apic(rot))]), zufall = []; let same = 7;
  for (let i = 0; i < 60; i++) { const k = Buffer.from(ganz.subarray(0, i % 3 ? ganz.length : 20 + i * 9)); for (let j = 0; j < 12; j++) { same = (same * 1103515245 + 12345) % 2147483648; k[3 + (same % Math.min(60, k.length - 3))] = same >> 8 & 255; } zufall.push(await lies(k)); }
  pruef('Leser: 60 beschädigte Köpfe ohne Absturz', !zufall.some((x) => typeof x === 'string'), zufall.filter((x) => typeof x === 'string'));

  /* Player */
  const pixel = (wo) => p.evaluate(async (w) => { const i = document.querySelector(w + ' .mu-cover img'); if (!i || i.hidden) return 'platzhalter'; await i.decode(); const k = document.createElement('canvas'); k.width = k.height = 1; const x = k.getContext('2d'); x.drawImage(i, 0, 0, 1, 1); const [r, g, bl] = x.getImageData(0, 0, 1, 1).data; return r > 200 && g > 200 ? 'gelb' : r > 200 ? 'rot' : bl > 200 ? 'blau' : g > 90 ? 'gruen' : [r, g, bl].join(); }, wo);
  const wird = async (wo, f) => { for (let i = 0; i < 50; i++) { if (await pixel(wo).catch(() => '') === f) return true; await p.waitForTimeout(100); } return false; };
  const spielt = (n) => p.waitForFunction((t) => RB_MUSIK.laeuft() && RB_MUSIK.stand().namen[RB_MUSIK.stand().i].startsWith(t), n, { timeout: 6000 }).then(() => true, () => false);
  const bild = async (n) => { if (process.env.BILD) await p.screenshot({ path: path.join(process.env.BILD, n + '.png') }); };
  await p.tap('[data-titel="T1"]');
  pruef('Lied startet ohne Großansicht', await spielt('01') && await p.locator('.mu-voll').count() === 0);
  pruef('v2.3 JPEG im Player', await wird('.mu-spieler', 'rot')); await bild('player-dunkel');
  const art = () => p.evaluate(async () => { const a = navigator.mediaSession.metadata?.artwork[0]; return { typ: a?.type, blob: a?.src.startsWith('blob:'), da: a?.src.startsWith('blob:') && (await fetch(a.src)).ok, zustand: navigator.mediaSession.playbackState, titel: navigator.mediaSession.metadata?.title, wer: navigator.mediaSession.metadata?.artist }; });
  let a = await art(); pruef('Sperrbildschirm: Cover, Titel, Interpret, spielt', a.da && a.typ === 'image/jpeg' && a.zustand === 'playing' && a.titel === 'Rotes Lied' && a.wer === 'Die Beispielband', a);
  // Nichts neu bauen: gleicher Bild-Knoten, Fokus bleibt
  await p.evaluate(() => { window.__img = document.querySelector('.mu-spieler .mu-cover img'); window.__src = __img.src; document.querySelector('.mu-spieler [data-mu="pause"]').focus(); });
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  pruef('Pause/Weiter: Cover flackert nicht, Fokus bleibt', await p.evaluate(() => __img.isConnected && __img.src === __src && document.activeElement.dataset.mu === 'pause') && await spielt('01'));

  for (const [t, n, f] of [['T2', 'v2.3 PNG', 'blau'], ['T3', 'v2.4 mit „image/jpg“', 'gruen']]) { await p.tap(`[data-titel="${t}"]`); pruef(n, await spielt('0' + t[1]) && await wird('.mu-spieler', f)); }
  for (const [t, n] of [['T4', 'ohne Kopf'], ['T5', 'kaputter Kopf'], ['T6', 'kaputtes Bild'], ['T7', 'Kopf ohne Bild']]) { await p.tap(`[data-titel="${t}"]`); const s = await spielt('0' + t[1]); await p.waitForTimeout(500); pruef(`${n}: spielt, Notensymbol`, s && await pixel('.mu-spieler') === 'platzhalter'); }
  a = await art(); pruef('Ohne Cover: Sperrbildschirm mit App-Symbol', a.typ === 'image/png' && !a.blob, a); await bild('player-ohne-dunkel');

  await p.tap('[data-titel="T8"]'); await wird('.mu-spieler', 'gelb'); const kopf = 600000 + gelb.length, ges = od.gesendet.T8, voll = od.dateien.T8.inhalt.length;
  await p.waitForTimeout(400); pruef('Lädt für das Cover nur den Kopf der Datei', od.gesendet.T8 >= kopf && od.gesendet.T8 < voll - 200000, { ges, kopf, voll });
  const cov = od.anfragen.filter((x) => x.wofuer === 'empty'); pruef('Cover-Abruf ohne Anmeldung, ohne Range, ohne Vorabfrage', cov.length > 5 && !od.anfragen.some((x) => x.auth) && !cov.some((x) => x.range) && !od.anfragen.some((x) => x.art !== 'GET'), cov);
  const vorher = cov.filter((x) => x.id === 'T1').length; await p.tap('[data-titel="T1"]'); await wird('.mu-spieler', 'rot'); pruef('Schon geladenes Cover kommt aus dem Speicher', od.anfragen.filter((x) => x.wofuer === 'empty' && x.id === 'T1').length === vorher);

  // Schneller Wechsel auf frischer Seite: das Cover des ersten Titels ist langsam
  await start(); od.langsam.T1 = 1200;
  await p.evaluate(() => { window.__gesehen = []; new MutationObserver(() => { const i = document.querySelector('.mu-spieler .mu-cover img'); if (i && !i.hidden) __gesehen.push(RB_MUSIK.stand().i); }).observe(document.querySelector('.mu-spieler'), { subtree: true, attributes: true }); });
  await p.tap('[data-titel="T1"]'); await p.waitForTimeout(250); await p.tap('[data-titel="T2"]'); await wird('.mu-spieler', 'blau'); await p.waitForTimeout(1600);
  pruef('Schneller Titelwechsel: nie das alte Cover', await pixel('.mu-spieler') === 'blau' && await p.evaluate(() => !__gesehen.includes(0)), await p.evaluate(() => __gesehen));
  await p.tap('[data-titel="T4"]'); await p.waitForTimeout(500); pruef('Danach Titel ohne Cover: Notensymbol', await pixel('.mu-spieler') === 'platzhalter'); od.langsam = {};

  /* Großansicht */
  await p.tap('[data-titel="T1"]'); await wird('.mu-spieler', 'rot');
  const gross = () => p.locator('.mu-voll').count(), auf = async () => { await p.tap('.mu-oeffnen'); await p.waitForSelector('.mu-voll'); };
  const zu = async (n) => { await p.waitForTimeout(700); pruef(n + ' schließt nur die Großansicht', await gross() === 0 && await p.locator('.mu').count() === 1 && await p.evaluate(() => RB_MUSIK.laeuft() && document.activeElement.className === 'mu-oeffnen'), await p.evaluate(() => [document.activeElement.className, location.hash])); };
  await auf(); pruef('Groß: Cover, Titel, Interpret', await wird('.mu-voll', 'rot') && /Rotes Lied[\s\S]*Die Beispielband/.test(await p.innerText('.mu-voll')), await p.innerText('.mu-voll')); await bild('gross-dunkel');
  const m = await p.evaluate(() => { const r = (s) => document.querySelector('.mu-voll ' + s).getBoundingClientRect(); return { c: r('.mu-cover').width, unten: r('[data-mu="pause"]').top / innerHeight, breit: document.documentElement.scrollWidth <= innerWidth, h: r('[data-mu="pause"]').bottom <= innerHeight }; });
  pruef('Groß: Cover groß, Tasten in der Daumenzone', m.c > 300 && m.unten > 0.75 && m.breit && m.h, m);
  await p.tap('.mu-voll [data-klein]'); await zu('Pfeil');
  await auf(); await p.keyboard.press('Escape'); await zu('Escape');
  await auf(); await p.evaluate(() => history.back()); await zu('Zurück-Geste');
  const cdp = await ctx.newCDPSession(p), zug = async (x1, y1, x2, y2) => { const s = (type, l) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: l }); await s('touchStart', [{ x: x1, y: y1 }]); for (let i = 1; i <= 6; i++) await s('touchMove', [{ x: x1 + (x2 - x1) * i / 6, y: y1 + (y2 - y1) * i / 6 }]); await s('touchEnd', []); };
  await auf(); await zug(200, 300, 210, 350); await p.waitForTimeout(300); pruef('Kurzes Wischen schließt nicht', await gross() === 1 && await p.evaluate(() => !document.querySelector('.mu-voll').style.transform));
  await zug(200, 250, 210, 520); await zu('Nach unten wischen');
  await auf(); await p.tap('.mu-voll [data-mu="vor"]'); pruef('Groß: nächster Titel mit Cover', await spielt('02') && await wird('.mu-voll', 'blau') && await gross() === 1);
  await p.locator('.mu-voll input[type=range]').evaluate((r) => { r.value = 500; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); }); await p.waitForTimeout(300);
  pruef('Groß: Zeitleiste springt', await p.evaluate(() => RB_MUSIK.stand().stelle) > 55);
  await p.tap('.mu-voll [data-mu="stopp"]'); await p.waitForTimeout(700); pruef('Beenden schließt die Großansicht, Liste bleibt', await gross() === 0 && await p.locator('.mu').count() === 1 && !(await p.locator('.mu-spieler').isVisible()));
  await p.evaluate(() => history.back()); await p.waitForTimeout(500); pruef('Danach ein Zurück: Musik zu', await p.locator('.mu').count() === 0);

  /* Leiste, helles Thema, Bilder */
  await p.evaluate(() => { location.hash = '#musik'; }); await p.waitForSelector('[data-titel="T1"]'); await p.tap('[data-titel="T1"]'); await wird('.mu-spieler', 'rot'); await p.evaluate(() => history.back()); await p.waitForTimeout(500);
  pruef('Kleine Leiste zeigt das Cover', await pixel('.mu-leiste') === 'rot'); await bild('leiste-dunkel');
  await p.emulateMedia({ colorScheme: 'light' }); await p.waitForTimeout(200); await bild('leiste-hell'); await p.tap('.mu-leiste a'); await p.waitForSelector('[data-titel="T7"]'); await p.waitForTimeout(300); await bild('player-hell'); await auf(); await bild('gross-hell');
  await p.keyboard.press('Escape'); await p.waitForTimeout(700); await p.tap('[data-titel="T7"]'); await spielt('07'); await p.waitForTimeout(300); await auf(); await bild('gross-ohne-hell'); await p.emulateMedia({ colorScheme: 'dark' }); await bild('gross-ohne-dunkel');
  await p.setViewportSize({ width: 840, height: 380 }); await p.waitForTimeout(200); await bild('gross-quer');
  const q = await p.evaluate(() => { const r = document.querySelector('.mu-voll [data-mu="pause"]').getBoundingClientRect(); return r.bottom <= innerHeight && r.top > 0; }); pruef('Querformat: Tasten sichtbar', q);
  pruef('Nur gelesen, nichts geschrieben', od.schreib.length === 0, od.schreib); pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); od.zu(); console.log(ok ? 'COVER: BESTANDEN' : 'COVER: FEHLER'); process.exit(ok ? 0 : 1);
})();
