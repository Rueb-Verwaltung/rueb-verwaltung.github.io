// C229: Medien wie der Kalender aufgebaut: Leiste unten (Musik, Erinnerungen, Filme & Serien; Reihenfolge seit C235), gleiche Maße, Verlauf, kleine Musikleiste. Graph gemockt.
// Start: Testserver auf 8780, dann: node tests/medien-leiste-c229-test.js (BILD=Ordner speichert Bilder)
const { chromium, devices } = require('playwright');
const wav = () => { const n = 8000 * 60, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = true;
  await Promise.all(['iPhone 13', 'Pixel 7'].map(async (geraet) => {
    const pruef = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + geraet + ': ' + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
    const ctx = await b.newContext({ ...devices[geraet], serviceWorkers: 'block' }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.includes('/root:/Erinnerungen')) return json({ value: ['1995', '2018 Hochzeit'].map((name, i) => ({ id: 'E' + i, name, folder: { childCount: 3 } })) });
      if (/\/root:\/Musik[:?]/.test(u)) return json(u.includes('/children') ? { value: [{ id: 'CD', name: 'Album Eins', folder: { childCount: 1 } }] } : { id: 'M' });
      if (u.includes('/items/M/children')) return json({ value: [{ id: 'CD', name: 'Album Eins', folder: { childCount: 1 } }] });
      if (u.includes('/items/CD/children')) return json({ value: [{ id: 'T1', name: '1 Lied.wav', file: {}, audio: { duration: 60000 } }] });
      if (u.includes('/items/root/children')) return json({ value: [{ id: 'O', name: 'Urlaub', folder: { childCount: 0 } }] });
      if (/\/items\/E\d\/children/.test(u) || u.includes('/items/O/children')) return json({ value: [] });
      if (/\/items\/T1(\?|$)/.test(u)) return json({ id: 'T1', '@microsoft.graph.downloadUrl': 'https://dl.test/T1.wav' });
      return json({}, 404);
    });
    await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'audio/wav', body: wav() }));
    await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
    const auf = async () => { await p.waitForTimeout(700); return p.evaluate(() => ({ eri: document.querySelectorAll('.eri').length, mu: document.querySelectorAll('.mu').length, med: document.querySelectorAll('.med').length, hash: location.hash, titel: [...document.querySelectorAll('.med-oben h2')].map((x) => x.textContent).join(), aktiv: [...document.querySelectorAll('.med-nav [aria-current]')].map((x) => x.textContent).join() })); };
    const nav = (h, in_ = '') => p.click(`${in_} .med-nav a[href="${h}"]`), nur = (s, k, t) => s.eri + s.mu + s.med === 1 && s[k] === 1 && s.titel === t && s.aktiv === t;
    const bild = async (n) => { if (process.env.BILD) await p.screenshot({ path: `${process.env.BILD}/${geraet.replace(/ /g, '')}-${n}.png` }); };
    const zurueck = () => p.evaluate(() => history.back());
    const masse = (sel, k) => p.evaluate(([s, kopf]) => { const n = document.querySelector(s), a = n.querySelector('a'), c = getComputedStyle(a), h = document.querySelector(kopf), hc = getComputedStyle(h), z = h.parentElement.querySelector('a, button').getBoundingClientRect(); return { hoehe: Math.round(n.getBoundingClientRect().height), unten: Math.round(innerHeight - n.getBoundingClientRect().bottom), schrift: c.fontSize, titel: hc.fontSize + hc.fontWeight, zurueck: [z.x, z.width, z.height].map(Math.round).join() }; }, [sel, k]);

    await p.goto('http://localhost:8780/'); await p.waitForTimeout(900); const start = await p.evaluate(() => history.length);
    await p.click('a.modul[href="#medien"]'); let s = await auf(); pruef('Medien beginnt mit Musik (C235)', nur(s, 'mu', 'Musik') && s.hash === '#musik', s); await bild('musik');
    pruef('Reihenfolge der Leiste', await p.$$eval('.med-nav a', (l) => l.map((x) => x.textContent).join()) === 'Musik,Erinnerungen,Filme & Serien');
    await nav('#erinnerungen'); s = await auf(); pruef('Leiste: Erinnerungen ersetzt Musik', nur(s, 'eri', 'Erinnerungen') && s.hash === '#erinnerungen', s); await bild('erinnerungen');
    pruef('Kein „Weitere laden“ ohne weitere Einträge', !(await p.isVisible('.eri-mehr')));
    const m = await masse('.med-nav', '.med-oben h2');
    await nav('#musik'); s = await auf(); pruef('Leiste: zurück zur Musik', nur(s, 'mu', 'Musik') && s.hash === '#musik', s);
    await nav('#dateien'); s = await auf(); pruef('Leiste: Filme & Serien', nur(s, 'med', 'Filme & Serien') && s.hash === '#dateien', s); await bild('filme');
    pruef('Ohne Ordner: Hinweis statt ganzem OneDrive (C235)', await p.locator('.med [data-ordner]').count() === 0 && /Ordner „Filme“ und „Serien“/.test(await p.innerText('.med-info')));
    pruef('Keine Liste der Bereiche mehr', await p.locator('.med [data-bereich]').count() === 0);
    pruef('Verlauf wächst beim Wechseln nicht', await p.evaluate(() => history.length) === start + 1);
    await zurueck(); s = await auf(); pruef('Zurück führt aus jedem Bereich ins Hauptmenü', !s.eri && !s.mu && !s.med && !s.hash, s);

    await p.click('a.modul[href="#medien"]'); await nav('#erinnerungen'); await p.waitForSelector('.eri [data-ordner="E0"]'); await p.click('.eri [data-ordner="E0"]'); await p.waitForTimeout(400);
    await nav('#erinnerungen'); s = await auf(); pruef('Aktiver Bereich angetippt: oberste Ebene', nur(s, 'eri', 'Erinnerungen'), s);
    await p.click('.eri [data-ordner="E0"]'); await p.waitForTimeout(400); await nav('#musik'); s = await auf(); pruef('Wechsel aus einem Unterordner', nur(s, 'mu', 'Musik'), s);
    await p.click('[data-ordner="CD"]'); await p.click('[data-titel="T1"]'); await p.waitForFunction(() => RB_MUSIK.laeuft()); await bild('musik-laeuft');
    await nav('#erinnerungen'); s = await auf(); pruef('Musik läuft weiter, Leiste über dem Menü', nur(s, 'eri', 'Erinnerungen') && await p.evaluate(() => RB_MUSIK.laeuft()) && await p.locator('.eri .mu-leiste').isVisible(), s); await bild('leiste');
    await p.click('.eri .mu-leiste a'); s = await auf(); pruef('Kleine Leiste öffnet Musik darüber', s.eri === 1 && s.mu === 1, s);
    await nav('#dateien', '.mu'); s = await auf(); pruef('Von dort zu Filme & Serien', s.mu === 0 && s.med === 1 && s.hash === '#dateien', s);
    await p.click('.med .mu-leiste a'); await auf(); await nav('#erinnerungen', '.mu'); await p.waitForTimeout(900); s = await auf(); pruef('Bereich, der schon darunter liegt: nichts bleibt darüber', nur(s, 'eri', 'Erinnerungen') && s.hash === '#erinnerungen', s);
    await zurueck(); s = await auf(); pruef('Zurück: Hauptmenü, Musikleiste ist dort', !s.eri && !s.mu && !s.med && await p.locator('#unten .mu-leiste').count() === 1, s);

    await p.evaluate(() => document.querySelector('.mu-leiste [data-mu="stopp"]').click());
    await p.goto('http://localhost:8780/?direkt#musik'); s = await auf(); await nav('#dateien'); s = await auf(); pruef('Direkt mit #musik gestartet: Wechsel', nur(s, 'med', 'Filme & Serien'), s);
    await p.click('.med [data-zu]'); s = await auf(); pruef('… und ← führt auf die Startseite', !s.med && !s.mu && new URL(p.url()).pathname === '/' && p.url().startsWith('http'), [s, p.url()]);
    await p.setViewportSize({ width: 320, height: 568 }); await p.click('a.modul[href="#medien"]'); await nav('#dateien'); await auf(); pruef('Schmales Handy: nichts abgeschnitten', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.med-nav span, .med-werkzeug button')].every((x) => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).display === 'inline'))); await bild('schmal');
    await p.setViewportSize(devices[geraet].viewport); await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForSelector('.nav a', { state: 'attached' }); await p.evaluate(() => { document.querySelector('.nav').hidden = false; }); const k = await masse('.nav', '.kopf h1'); await bild('kalender');
    pruef('Leiste und Kopf wie im Kalender', JSON.stringify(m) === JSON.stringify(k), { medien: m, kalender: k });
    pruef('Keine Fehler', errs.length === 0, errs);
  }));
  await b.close(); console.log(ok ? 'MEDIEN-LEISTE: BESTANDEN' : 'MEDIEN-LEISTE: FEHLER'); process.exit(ok ? 0 : 1);
})();
