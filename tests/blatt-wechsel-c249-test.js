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
    // Mehrere Wechsel hintereinander: der letzte zählt, auch über den alten Bereich hinweg; ein dabei geöffnetes Blatt bleibt offen
    for (const [name, ziele, neu, tot] of [['hin, zurück, weiter', ['#eins', 'alt', '#drei']], ['hin und zurück, neues Blatt', ['#eins', 'alt'], true], ['Browser verwirft den Schritt zurück', ['#eins', 'alt'], false, true]]) for (const wie of ['hash', 'reiter']) {
      const p = await c.newPage(); await p.goto('http://localhost:8780/' + url); await p.waitForFunction(() => window.RB_MELDUNG); await p.waitForTimeout(150);
      const r = await p.evaluate(async ([ziele, neu, tot, wie]) => {
        const w = (ms) => new Promise((f) => setTimeout(f, ms)), blatt = () => { const d = document.createElement('dialog'); document.body.append(d); d.showModal(); return d; };
        const alt = location.hash || '#start'; if (!location.hash) location.replace(alt); await w(50);
        const nav = document.createElement('div'); nav.className = 'reiter'; nav.innerHTML = '<a>x</a>'; document.body.append(nav);
        if (tot) history.back = () => {};
        const d = blatt(); await w(60); d.close(); await new Promise((f) => d.addEventListener('close', f, { once: true }));
        const l = ziele.map((z) => z === 'alt' ? alt : z); let e = null;
        for (const z of l) { if (wie === 'hash') location.hash = z; else { nav.firstChild.setAttribute('href', z); nav.firstChild.click(); } if (tot) await w(200); }
        if (neu) e = blatt(); await w(tot ? 2300 : 350); return { ziel: location.hash === l.at(-1), blattOffen: !e || e.open };
      }, [ziele, neu, tot, wie]).catch((e) => ({ fehler: false, text: e.message.slice(0, 80) }));
      n++; if (!Object.values(r).every(Boolean)) { ok = false; console.log(`FEHL ${url || 'Startseite'}, ${name}, ${wie}`, JSON.stringify(r)); } await p.close();
    }
    // Zwei Blätter übereinander, zugleich geschlossene Blätter, blockierte Seite
    for (const fall of ['gestapelt', 'zugleich', 'blockiert']) for (const wie of ['hash', 'reiter']) {
      const p = await c.newPage(); await p.goto('http://localhost:8780/' + url); await p.waitForFunction(() => window.RB_MELDUNG); await p.waitForTimeout(150);
      const r = await p.evaluate(async ([fall, wie]) => {
        const w = (ms) => new Promise((f) => setTimeout(f, ms)), blatt = () => { const d = document.createElement('dialog'); document.body.append(d); d.showModal(); return d; }, zu = (d) => { const f = new Promise((g) => d.addEventListener('close', g, { once: true })); d.close(); return f; };
        const nav = document.createElement('div'); nav.className = 'reiter'; nav.innerHTML = '<a href="#ziel">x</a>'; document.body.append(nav);
        const los = () => { if (wie === 'hash') location.hash = '#ziel'; else nav.firstChild.click(); };
        location.hash = '#bereich'; await w(80); const x = {}, a = blatt(); await w(60);
        if (fall === 'gestapelt') {
          const b = blatt(); await w(60); await zu(b); await w(150); await zu(a); los(); await w(350);
          x.ziel = location.hash === '#ziel'; history.back(); await w(250); x.zurueckInDenBereich = (location.hash === '#bereich') === (wie === 'hash');   // Reiter ersetzen den Eintrag
        } else if (fall === 'zugleich') {
          const b = blatt(); await w(60); b.close(); await zu(a); los(); await w(350); x.ziel = location.hash === '#ziel';
          await w(1700); const d = blatt(); await w(60); await zu(d); const e = blatt(); await w(500); x.neuesBlattOffen = e.open; x.bleibt = location.hash === '#ziel';
        } else {
          await zu(a); los(); const e = blatt(); const bis = performance.now() + 2600; while (performance.now() < bis); await w(900); x.neuesBlattOffen = e.open; x.ziel = location.hash === '#ziel';
        }
        return x;
      }, [fall, wie]).catch((e) => ({ fehler: false, text: e.message.slice(0, 80) }));
      n++; if (!Object.values(r).every(Boolean)) { ok = false; console.log(`FEHL ${url || 'Startseite'}, ${fall}, ${wie}`, JSON.stringify(r)); } await p.close();
    }
    // Startseite: Musik direkt nach dem Schließen geöffnet bleibt offen; ← schließt sie ohne den Hinweis „schon auf der Startseite“
    if (!url) for (const wie of ['adresse', 'knopf']) for (const wann of ['imClose', 0, 3, 10]) {
      const p = await c.newPage(); await p.goto('http://localhost:8780/'); await p.waitForFunction(() => window.RB_MELDUNG && window.RB_MUSIK); await p.waitForTimeout(150);
      const r = await p.evaluate(async ([wie, wann]) => {
        const w = (ms) => new Promise((f) => setTimeout(f, ms)), los = () => { if (wie === 'adresse') location.hash = '#musik'; else RB_MUSIK.oeffnen(); };
        const d = document.createElement('dialog'); document.body.append(d); d.showModal(); await w(60);
        if (wann === 'imClose') d.addEventListener('close', los); d.close();
        if (wann !== 'imClose') { await new Promise((f) => d.addEventListener('close', f, { once: true })); if (wann) await w(wann); los(); }
        await w(700); const x = { musik: location.hash === '#musik' }; history.back(); await w(300);
        const o = document.getElementById('rb-oben'); x.zu = location.hash !== '#musik'; x.keinHinweis = !o || o.hidden; return x;
      }, [wie, wann]).catch((e) => ({ fehler: false, text: e.message.slice(0, 80) }));
      n++; if (!Object.values(r).every(Boolean)) { ok = false; console.log(`FEHL Startseite, Musik per ${wie}, ${wann}`, JSON.stringify(r)); } await p.close();
    }
    if (errs.length) { ok = false; console.log('FEHL Skriptfehler', url, errs.slice(0, 3)); }
    await c.close();
  }));
  await b.close(); console.log(`${n} Fälle\nBLATT-WECHSEL: ${ok ? 'BESTANDEN' : 'FEHLGESCHLAGEN'}`); process.exit(ok ? 0 : 1);
})();
