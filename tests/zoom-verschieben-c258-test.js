// C258: Vergrößertes Dokument mit einem Finger frei verschieben – Foto (medien.js), PDF im Kalender, PDF im Büro.
// Echte Berührungen über das DevTools-Protokoll in Chromium; Safari selbst prüft das nicht. Start: Testserver auf 8780, dann: node tests/zoom-verschieben-c258-test.js (TEIL=Foto|Kalender|Büro: nur eine Anzeige)
const { chromium, devices } = require('playwright');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const pdf=(n)=>{const o=['<</Type/Catalog/Pages 2 0 R>>',`<</Type/Pages/Count ${n}/Kids[${Array.from({length:n},(_,i)=>`${4+2*i} 0 R`).join(' ')}]>>`,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];for(let i=0;i<n;i++){const s=`BT /F1 40 Tf 60 700 Td (Seite ${i+1}) Tj ET`;o.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5+2*i} 0 R>>`,`<</Length ${s.length}>>stream\n${s}\nendstream`)}let t='%PDF-1.4\n';const p=o.map((x,i)=>{const a=t.length;t+=`${i+1} 0 obj${x}endobj\n`;return a});const x=t.length;t+=`xref\n0 ${o.length+1}\n0000000000 65535 f \n${p.map(a=>String(a).padStart(10,'0')+' 00000 n \n').join('')}trailer<</Size ${o.length+1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;return t};

(async () => {
  const b = await chromium.launch(); let ok = true;
  const lauf = async (geraet, art) => {
    const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + geraet + ', ' + art + ': ' + n); if (!bed) { ok = false; console.log('     ', JSON.stringify(info)); } };
    const ctx = await b.newContext({ ...devices[geraet] }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await ctx.route('https://graph.microsoft.com/**', (r) => (/items\/P1/.test(r.request().url()) ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 'P1', name: 'a.pdf', size: 900, '@microsoft.graph.downloadUrl': 'https://dl.test/a' }) }) : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
    await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/pdf', headers: { 'access-control-allow-origin': '*' }, body: Buffer.from(pdf(3), 'latin1') }));
    await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rb', 'ka', 'se']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); });
    await p.goto('http://localhost:' + (process.env.PORT || 8780) + '/' + { Foto: '', Kalender: 'kalender/', 'Büro': 'scan-eingang/' }[art]);
    await p.waitForFunction((a) => !!window.RB_MEDIEN && (a === 'Foto' || typeof ANZEIGE !== 'undefined'), art); await p.waitForTimeout(800);
    await p.evaluate(({ art, t }) => {
      if (art === 'Kalender') return void ANZEIGE.oeffnen({ id: 'P1', name: 'a.pdf' });
      if (art === 'Büro') return void ANZEIGE.vollbild({ name: 'a.pdf', typ: 'application/pdf', holen: async () => new Blob([t], { type: 'application/pdf' }) });
      const bild = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#6a8"/></svg>'], { type: 'image/svg+xml' });
      RB_MEDIEN.zeigen([1, 2, 3].map((i) => ({ name: i + '.jpg', typ: 'image/jpeg', holen: async () => bild })));
    }, { art, t: pdf(3) });
    const [f, blatt, fertig] = { Foto: ['.med-gross .buehne', '.med-gross img', '.med-gross img'], Kalender: ['.anz-pdf', '.anz-seite', '.anz-seite canvas'], 'Büro': ['.az-flaeche', '.az-blatt', '.az-blatt canvas'] }[art];
    await p.waitForSelector(fertig); await p.waitForTimeout(400);
    const cdp = await ctx.newCDPSession(p), T = (type, pk) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pk.map(([x, y, id], i) => ({ x, y, id: id ?? i })) });
    const st = () => p.evaluate(([f, b]) => { const e = document.querySelector(f), r = document.querySelector(b).getBoundingClientRect(); return { l: e.scrollLeft, o: e.scrollTop, w: r.width, seite: visualViewport.scale, x: r.left, y: r.top }; }, [f, blatt]);
    const nr = async () => (art === 'Foto' ? (await p.innerText('.med-gross .leiste span')).match(/\((\d)\/3\)/)?.[1] : '1');
    // ruhig = Finger hält vor dem Loslassen an, sonst rollt es aus
    const zug = async (v, n, ruhig = true) => { await T('touchStart', v); for (let i = 1; i <= 10; i++) { await T('touchMove', v.map((a, k) => [a[0] + (n[k][0] - a[0]) * i / 10, a[1] + (n[k][1] - a[1]) * i / 10])); await p.waitForTimeout(8); } if (ruhig) await p.waitForTimeout(120); await T('touchEnd', []); await p.waitForTimeout(ruhig ? 150 : 900); };
    const nah = (a, b) => Math.abs(a - b) <= 3;

    const s0 = await st();
    if (art !== 'Foto') { await zug([[200, 400]], [[200, 250]]); pruef('nicht vergrößert: ein Finger blättert senkrecht weiter', (await st()).o > 60, await st()); await p.$eval(f, (e) => { e.scrollTop = 0; }); await p.waitForTimeout(150); }
    await zug([[170, 350], [220, 350]], [[120, 350], [270, 350]]); const s1 = await st();
    pruef('zwei Finger: Dokument dreifach, Seite selbst nicht gezoomt', Math.abs(s1.w / s0.w - 3) < .1 && s1.seite === 1, [s0, s1]);
    pruef('Stelle unter den Fingern bleibt stehen', nah((195 - s1.x) / s1.w * s0.w, 195 - s0.x) && (art === 'Foto' || nah((350 - s1.y) / s1.w * s0.w, 350 - s0.y)), [s0, s1]);   // Foto: senkrecht erst, wenn es höher ist als die Fläche
    await zug([[250, 350]], [[130, 250]]); const s2 = await st();
    pruef('ein Finger schräg: folgt in beide Richtungen', nah(s2.l - s1.l, 120) && nah(s2.o - s1.o, 100), [s1, s2]);
    await zug([[150, 250]], [[250, 330]]); const s3 = await st();
    pruef('und schräg zurück', nah(s2.l - s3.l, 100) && nah(s2.o - s3.o, 80), [s2, s3]);
    // Die nächsten beiden Abläufe als Ereignisse in der Seite: Das Protokoll kann keinen einzelnen Finger abheben, und das Ausrollen soll nicht an der Last des Rechners hängen
    const folge = (schritte) => p.evaluate(([b, schritte]) => {
      const ziel = document.querySelector(b), da = new Map(), leiste = document.createElement('div'), ergebnis = [], f = ziel.closest('.buehne,.anz-pdf,.az-flaeche');
      for (const [typ, ...pkt] of schritte) {
        const neu = pkt.map(([id, x, y]) => new Touch({ identifier: id, target: id === 9 ? leiste : ziel, clientX: x, clientY: y }));
        neu.forEach((t) => (typ === 'touchend' ? da.delete(t.identifier) : da.set(t.identifier, t)));
        const echt = (neu[0].target === leiste ? leiste : ziel).dispatchEvent(new TouchEvent(typ, { bubbles: true, cancelable: true, touches: [...da.values()], targetTouches: [...da.values()], changedTouches: neu }));
        ergebnis.push([f.scrollLeft, f.scrollTop, ziel.getBoundingClientRect().width, echt]); const bis = performance.now() + 8; while (performance.now() < bis);
      }
      return ergebnis;
    }, [blatt, schritte]);
    const r = await folge([['touchstart', [1, 300, 350]], ...[1, 2, 3, 4, 5].map((i) => ['touchmove', [1, 300 - 20 * i, 350]]), ['touchend', [1, 200, 350]]]);
    await p.waitForTimeout(900); const s4 = await st(); pruef('rollt nach dem Loslassen aus', nah(r[6][0] - s3.l, 100) && s4.l - r[6][0] > 20, [s3, r, s4]);
    const q = await folge([['touchstart', [1, 170, 350]], ['touchstart', [2, 220, 350]], ['touchmove', [1, 165, 350], [2, 225, 350]], ['touchend', [1, 165, 350]], ['touchmove', [2, 265, 310]], ['touchmove', [2, 305, 270]], ['touchend', [2, 305, 270]]]);
    pruef('nach dem Zoomen verschiebt der liegen gebliebene Finger weiter', q[2][2] > s4.w * 1.1 && nah(q[3][2], q[5][2]) && nah(q[3][0] - q[5][0], 80) && nah(q[5][1] - q[3][1], 80), q);
    await p.waitForTimeout(700);
    // Beide Finger kurz nacheinander abgehoben, noch in Bewegung: Der vergrößerte Ausschnitt rollt nicht weg
    const k = await folge([['touchstart', [1, 170, 350]], ['touchstart', [2, 220, 350]], ['touchmove', [1, 168, 350], [2, 222, 350]], ['touchend', [1, 168, 350]], ['touchmove', [2, 226, 350]], ['touchmove', [2, 230, 350]], ['touchend', [2, 230, 350]]]);
    await p.waitForTimeout(400); pruef('kurz nacheinander abgehoben: Ausschnitt bleibt stehen', nah((await st()).l, k[6][0]), [k, await st()]);
    // Daumen (9) liegt auf der Knopfleiste: ein Finger verschiebt trotzdem, ohne zu zoomen
    const d = await folge([['touchstart', [9, 200, 700]], ['touchstart', [1, 250, 350]], ['touchmove', [1, 220, 330]], ['touchmove', [1, 190, 310]], ['touchend', [9, 200, 700]], ['touchmove', [1, 170, 310]]]);
    pruef('Daumen auf der Leiste stört nicht', nah(d[3][0] - d[0][0], 60) && nah(d[5][0] - d[0][0], 80) && nah(d[3][2], d[0][2]), d); await folge([['touchstart', [1, 1, 1]], ['touchend', [1, 1, 1]]]);
    // Tippen hält das Ausrollen nur an (kein Klick auf einen Link, kein Doppeltipp)
    await folge([['touchstart', [1, 200, 350]], ...[1, 2, 3, 4].map((i) => ['touchmove', [1, 200 + 15 * i, 350]]), ['touchend', [1, 260, 350]]]); await p.waitForTimeout(60);
    const h = await folge([['touchstart', [1, 200, 350]], ['touchend', [1, 200, 350]]]), j = await folge([['touchstart', [1, 200, 350]], ['touchend', [1, 200, 350]]]);
    pruef('Tippen beim Ausrollen hält nur an', h[1][3] === false && j[1][3] === true && nah(j[1][2], h[0][2]), [h, j]); await p.waitForTimeout(400);
    for (let i = 0; i < 12; i++) await zug([[60, 350]], [[340, 350]]); const s7 = await st();
    pruef('stoppt am Rand, kein Blättern', s7.l === 0 && await nr() === '1' && await p.locator(f).count() === 1, [s7, await nr()]);
    await zug([[95, 350], [295, 350]], [[185, 350], [205, 350]]); const s8 = await st(); pruef('wieder ganz herausgezoomt', nah(s8.w, s0.w), [s0, s8]);
    if (art === 'Foto') { await zug([[300, 350]], [[120, 355]]); await p.waitForTimeout(200); pruef('danach blättert ein Finger wieder', await nr() === '2', await nr()); }
    else { await p.$eval(f, (e) => { e.scrollTop = 0; }); await p.waitForTimeout(150); await zug([[200, 400]], [[200, 250]]); pruef('danach scrollt ein Finger wieder', (await st()).o > 60, await st()); }
    pruef('keine Fehler', !errs.length, errs); await ctx.close();
  };
  const teile = process.env.TEIL ? [process.env.TEIL] : ['Foto', 'Kalender', 'Büro'];
  for (const art of teile) await Promise.all(['Pixel 7', 'iPhone 13'].map((g) => lauf(g, art)));
  await b.close(); console.log(ok ? 'ZOOM-VERSCHIEBEN: BESTANDEN' : 'ZOOM-VERSCHIEBEN: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
