// C249: Wechselt man den Bereich direkt nach dem Schließen eines Blatts, bleibt der Wechsel bestehen (gemeinsam.js).
// Start: Testserver auf 8780 (siehe datenerhalt-test.js), dann: node tests/blatt-wechsel-c249-test.js
const { chromium } = require('playwright');
const SEITEN = ['', 'familie/#haus', 'kalender/#aufgaben', 'realcash/#heute', 'scan-eingang/#post'];
const WANN = ['gleich', 'imClose', 0, 2, 5, 40];   // Zeitpunkt: vor, im oder ms nach dem Ereignis „close“
(async () => {
  const b = await chromium.launch(); let ok = true, n = 0;
  await Promise.all(SEITEN.map(async (url) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }), errs = [];
    await c.route((u) => u.hostname !== 'localhost', (r) => r.abort());
    for (const wie of ['hash', 'reiter']) for (const wann of WANN) for (const neu of [false, true]) {
      if (neu && wann === 'gleich') continue;   // Schließen, Wechseln und Öffnen im selben Programmschritt gibt es in der App nicht
      const p = await c.newPage(); p.on('pageerror', (e) => { if (/gemeinsam\.js/.test(e.stack)) errs.push(e.message); });   // ohne Anmeldung haben die Module keine Daten zum Zeichnen
      await p.goto('http://localhost:8780/' + url); await p.waitForFunction(() => window.RB_MELDUNG); await p.waitForTimeout(150);
      const r = await p.evaluate(async ([wie, wann, neu]) => {
        const w = (ms) => new Promise((f) => setTimeout(f, ms)), blatt = () => { const d = document.createElement('dialog'); document.body.append(d); d.showModal(); return d; };
        const nav = document.createElement('div'); nav.className = 'reiter'; nav.innerHTML = '<a href="#ziel">x</a>'; document.body.append(nav);
        const gemeldet = []; addEventListener('hashchange', () => gemeldet.push(location.hash));
        let e = null; const los = () => { if (wie === 'hash') location.hash = '#ziel'; else nav.firstChild.click(); if (neu) e = blatt(); };
        const d = blatt(); await w(60);
        if (wann === 'imClose') d.addEventListener('close', los);
        d.close();
        if (wann === 'gleich') los(); else if (wann !== 'imClose') { await new Promise((f) => d.addEventListener('close', f, { once: true })); if (wann) await w(wann); los(); }
        await w(300);
        const x = { ziel: location.hash === '#ziel', gezeichnet: gemeldet.at(-1) === '#ziel', neuesBlattOffen: !neu || e.open };
        e = e || blatt(); await w(60); history.back(); await w(200);   // Zurück schließt danach genau das nächste Blatt
        x.zurueckSchliesst = !e.open; x.zielBleibt = location.hash === '#ziel'; return x;
      }, [wie, wann, neu]).catch((e) => ({ fehler: false, text: e.message.slice(0, 80) }));
      n++; const gut = Object.values(r).every(Boolean); if (!gut) ok = false;
      if (!gut) console.log(`FEHL ${url || 'Startseite'}, ${wie}, ${wann}${neu ? ', mit neuem Blatt' : ''}`, JSON.stringify(r));
      await p.close();
    }
    if (errs.length) { ok = false; console.log('FEHL Skriptfehler', url, errs.slice(0, 3)); }
    await c.close();
  }));
  await b.close(); console.log(`${n} Fälle\nBLATT-WECHSEL: ${ok ? 'BESTANDEN' : 'FEHLGESCHLAGEN'}`); process.exit(ok ? 0 : 1);
})();
