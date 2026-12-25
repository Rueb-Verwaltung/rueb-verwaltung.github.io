// C208: Testseite für den künftigen OneDrive-Zugriff (Graph nachgestellt): nur lesen, keine Namen, richtige Bewertung. Mit test-c208.html entfernen.
// Start: Testserver auf 8780, dann node tests/zugriff-c208-test.js
const { chromium } = require('playwright'), H = require('./musik-hilfe.js');
(async () => {
  const b = await chromium.launch(); let ok = true; const jpg = H.farbe('z.jpg', 'teal', '800x600'), film = Buffer.alloc(5 * 1048576, 3), json = Buffer.from('{"geheim":"Inhalt"}');
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
  async function lauf({ token = true, strom = true, range = true } = {}) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage(), schreib = [], errs = [], fremd = []; p.on('pageerror', (e) => errs.push(e.message));
    const inhalt = { D: json, F: jpg, V: film }, cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), j = (x, s = 200) => r.fulfill({ status: s, headers: cors, contentType: 'application/json', body: JSON.stringify(x) }); if (m !== 'GET' && m !== 'OPTIONS') schreib.push(m);
      if (/Startseite\/ausbau\.json$/.test(u)) return j({ id: 'D', size: json.length }); if (/root:\/Rüb\/Erinnerungen$/.test(u)) return j({ id: 'E' });
      const s = /(beta|v1\.0)\/me\/drive\/items\/(\w)\/contentStream$/.exec(u); if (s) {
        if (!strom || s[1] !== 'beta') return j({}, 400); const d = inhalt[s[2]], g = /bytes=(\d+)-(\d+)/.exec(r.request().headers().range || '');
        return g && range ? r.fulfill({ status: 206, headers: cors, body: d.subarray(+g[1], +g[2] + 1) }) : r.fulfill({ status: 200, headers: cors, body: d });
      }
      if (/items\/E\/children/.test(u)) return j({ value: [{ id: 'P', name: 'PRIVAT.jpg', size: 9 }, { id: 'F', name: 'Familie Muster.jpg', size: jpg.length, parentReference: { id: 'E' }, thumbnails: [{ c480x480: { url: 'https://dl.test/F' } }] }, { id: 'V', name: 'Fest.mp4', size: film.length }] });
      if (/thumbnails\/0\/c2048x2048$/.test(u)) return j({ url: 'https://dl.test/F' }); const i = /items\/(\w)$/.exec(u); if (i) return j({ id: i[1], '@microsoft.graph.downloadUrl': 'https://dl.test/' + i[1] + '?tempauth=x' });
      return r.abort();
    });
    await ctx.route('https://dl.test/**', (r) => { const h = r.request().headers(); if (h.authorization) fremd.push(h.authorization); if (r.request().method() === 'OPTIONS' || h.authorization) return r.abort(); r.fulfill({ headers: cors, body: inhalt[new URL(r.request().url()).pathname[1]] }); });
    if (token) await H.anmelden(p); await p.goto('http://localhost:8780/test-c208.html'); await p.click('#los'); await p.waitForFunction(() => document.querySelector('#los').textContent === 'Test wiederholen', null, { timeout: 20000 });
    const t = await p.innerText('body'); await ctx.close(); return { t, schreib, errs, fremd };
  }
  const [gut, zu, kurz, ohne] = await Promise.all([lauf(), lauf({ strom: false }), lauf({ range: false }), lauf({ token: false })]);
  pruef('Alles möglich: positives Fazit, Inhalte verglichen', /neue Weg funktioniert auf diesem Gerät/.test(gut.t) && (gut.t.match(/Inhalt gleich/g) || []).length === 2 && /800 x 600/.test(gut.t), gut.t);
  pruef('Keine Namen, Inhalte oder Adressen in der Ausgabe', !/Muster|Fest|geheim|PRIVAT|dl\.test|tempauth/.test(gut.t), gut.t);
  pruef('Echte Anmeldung geht nie an die Download-Adresse', gut.fremd.every((x) => x === 'Bearer test'), gut.fremd);
  pruef('Neuer Weg gesperrt: ehrlich gemeldet', /funktioniert hier nicht/.test(zu.t) && /App-Datei, Weg heute/.test(zu.t), zu.t);
  pruef('Kein Teilabruf bei Videos: eigenes Fazit', /bei Videos noch nicht/.test(kurz.t) && /Teilabruf nicht möglich/.test(kurz.t), kurz.t);
  pruef('Ohne Anmeldung: Hinweis zur Startseite', /noch niemand angemeldet/.test(ohne.t));
  const alle = [gut, zu, kurz, ohne]; pruef('Nur gelesen, keine Fehler', alle.every((x) => !x.schreib.length && !x.errs.length), alle.map((x) => [x.schreib, x.errs]));
  await b.close(); console.log(ok ? 'ZUGRIFF: BESTANDEN' : 'ZUGRIFF: FEHLER'); process.exit(ok ? 0 : 1);
})();
