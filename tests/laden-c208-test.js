// C208: gemeinsame Ladefunktion (laden.js) mit echtem Netzverkehr: nachgestelltes Graph über HTTPS mit CORS-Vorabfragen, echter Service Worker.
// Geprüft: neuer Weg zuerst, Teilabruf, Abbruch, Token-Ablauf, Warten, Rückfall, Video und Musik samt Spulen, Direktladen, Schutz des Tokens, Vorschau-Fehler (C205).
// Bilder, Töne und Videos entstehen hier selbst (braucht ffmpeg und openssl), nichts davon ist echt. Safari prüft dieser Test nicht.
// Start: Testserver auf 8780, dann node tests/laden-c208-test.js
const { chromium } = require('playwright'), https = require('https'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process'), H = require('./musik-hilfe.js');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'laden-')); process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const lauf = (p, ...a) => execFileSync(p, a, { stdio: ['ignore', 'pipe', 'ignore'] }), MB = 1048576;
lauf('openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=graph.microsoft.com', '-keyout', TMP + '/k.pem', '-out', TMP + '/c.pem');
// Rauschen, damit das Video groß wird (rund 45 MB, 60 s)
lauf('ffmpeg', '-y', '-f', 'lavfi', '-i', 'nullsrc=s=320x240:r=25,geq=random(1)*255:128:128', '-t', '60', '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '6M', '-minrate', '6M', '-maxrate', '6M', '-bufsize', '6M', '-g', '25', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', TMP + '/v.mp4');
const film = fs.readFileSync(TMP + '/v.mp4'), bild = H.farbe('b.jpg', 'orange', '2048x1536'), large = H.farbe('l.jpg', 'gray', '800x600'), kachel = H.farbe('k.jpg', 'green', '480x360'), orig = H.farbe('o.jpg', 'teal', '3000x2000');
const lied = Buffer.concat([H.tag(3, [H.titelText(3, 'Lied'), H.rahmen(3, 'APIC', H.apic(kachel))]), H.ton(120)]);
const DATEIEN = { F1: { name: 'Foto.jpg', d: orig }, F2: { name: 'Zwei.jpg', d: orig }, G1: { name: 'Bild.gif', d: kachel }, V1: { name: 'Film.mp4', d: film }, V2: { name: 'Zweiter (1) „ü“.mp4', d: film }, T1: { name: 'Lied.mp3', d: lied }, T2: { name: 'Lied2.mp3', d: lied }, K1: { name: 'Kaputt.mp3', d: Buffer.alloc(3000, 7) }, J1: { name: 'daten.json', d: Buffer.from('{"a":"ä"}') } };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

(async () => {
  let ok = true; const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)?.slice(0, 700)); } };
  // o steuert das nachgestellte OneDrive; alt = es gibt noch Adressen ohne Anmeldung
  const o = {}, neu = () => Object.assign(o, { alt: true, strom: 'gut', gueltig: 'tok1', naechstes: 2, log: [], erneuert: 0, warten: 0, vorschau: 'gut', bytes: {}, upload: 'gut', put: [] }); neu();
  const srv = https.createServer({ key: fs.readFileSync(TMP + '/k.pem'), cert: fs.readFileSync(TMP + '/c.pem') }, async (q, a) => {
    const host = q.headers.host, u = new URL(q.url, 'https://' + host), p = decodeURIComponent(u.pathname), auth = q.headers.authorization || '', body = []; for await (const s of q) body.push(s);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,range,content-type,content-range', 'access-control-allow-methods': 'GET,PUT,POST', 'access-control-expose-headers': 'content-range,retry-after', 'cache-control': 'no-store' };
    const aus = (s, d = '', k = {}) => { a.writeHead(s, { ...cors, ...k }); a.end(d); }, json = (x, s = 200, k) => aus(s, JSON.stringify(x), { 'content-type': 'application/json', ...k });
    o.log.push({ host, art: q.method, p, suche: u.search, auth, range: q.headers.range || '' });
    if (q.method === 'OPTIONS') return host === 'graph.microsoft.com' ? aus(204) : aus(405);
    const senden = async (id, typ) => {   // liefert so schnell, wie abgenommen wird
      const d = DATEIEN[id].d, g = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), von = g ? +g[1] : 0, bis = g && g[2] ? Math.min(+g[2], d.length - 1) : d.length - 1; if (von >= d.length) return aus(416);
      a.writeHead(g ? 206 : 200, { ...cors, 'content-type': typ, 'content-length': bis - von + 1, ...(g ? { 'content-range': `bytes ${von}-${bis}/${d.length}` } : {}) });
      for (let k = von; k <= bis && !a.destroyed; k += 65536) { const s = d.subarray(k, Math.min(bis + 1, k + 65536)); o.bytes[id] = (o.bytes[id] || 0) + s.length; if (!a.write(s)) await new Promise((r) => { const f = () => { a.off('drain', f); a.off('close', f); r(); }; a.on('drain', f); a.on('close', f); }); }
      a.end();
    };
    if (host === 'login.microsoftonline.com') { o.erneuert++; if (o.erneuern === false) return json({ error: 'invalid_grant' }, 400); o.gueltig = 'tok' + o.naechstes++; return json({ access_token: o.gueltig, refresh_token: 'r', expires_in: 3600 }); }
    if (host === 'dl.test') return p.startsWith('/up') ? aus(o.upload === 'gut' ? 202 : 401) : senden(p.slice(1), 'application/octet-stream');
    if (auth !== 'Bearer ' + o.gueltig) return json({ error: {} }, 401);
    let m = /\/items\/(\w+)\/contentStream$/.exec(p); if (m) {
      if (o.warten) { o.warten--; return json({}, 429, { 'retry-after': '1' }); }
      if (o.strom === '401') return json({}, 401); if (o.strom === 'fehler') return json({}, 500); if (o.strom === 'gesperrt') { a.writeHead(200); return a.end('x'); }   // ohne CORS-Kopf
      return DATEIEN[m[1]] ? senden(m[1], 'application/octet-stream') : json({}, 404);
    }
    m = /\/items\/(\w+)\/thumbnails\/0\/(\w+)(\/content)?$/.exec(p); if (m) {
      if (!m[3]) { a.writeHead(200, { 'content-type': 'application/json' }); return a.end('{}'); }   // C205: als JSON gelesen keine lesbare Antwort
      if (o.vorschau === 'nur-large' && m[2] !== 'large') { a.writeHead(302, { location: 'https://dl.test/ohne-cors' }); return a.end(); }
      return aus(200, m[2] === 'c2048x2048' ? bild : m[2] === 'large' ? large : kachel, { 'content-type': 'image/jpeg' });
    }
    if (/:\/createUploadSession$/.test(p)) return json({ uploadUrl: 'https://dl.test/up' });
    if (q.method === 'PUT') { o.put.push({ p, n: Buffer.concat(body).length }); return json({ id: 'NEU', name: 'x' }, 201); }
    if (/Erinnerungen:\/children$/.test(p)) return json({ value: ['F1', 'F2'].map((id) => ({ id, name: DATEIEN[id].name, file: {}, image: { width: 3000, height: 2000 }, thumbnails: [{ medium: {}, large: {} }] })) });
    if (/Startseite\/ausbau\.json$/.test(p)) return json({ id: 'J1', size: 9 }); if (/\/(Erinnerungen|Musik)$/.test(p)) return json({ id: p.endsWith('k') ? 'M' : 'E' });
    m = /\/items\/([EM])\/children$/.exec(p); if (m) return json({ value: (m[1] === 'E' ? ['F1', 'V1'] : ['T1']).map((id) => ({ id, name: DATEIEN[id].name, size: Math.max(1.1 * MB, DATEIEN[id].d.length), file: {}, parentReference: { id: 'E' } })) });
    m = /\/items\/(\w+)$/.exec(p); if (m && DATEIEN[m[1]]) return json({ id: m[1], name: DATEIEN[m[1]].name, size: DATEIEN[m[1]].groesse || DATEIEN[m[1]].d.length, webUrl: 'https://od.test/x', ...(o.alt ? { '@microsoft.graph.downloadUrl': 'https://dl.test/' + m[1] } : {}) });
    return json({}, 404);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const ziel = '127.0.0.1:' + srv.address().port;
  const b = await chromium.launch({ env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_proxy$/i.test(k))), LC_ALL: 'C.UTF-8' }, args: ['--autoplay-policy=no-user-gesture-required', '--ignore-certificate-errors', '--no-proxy-server', `--host-resolver-rules=${['graph.microsoft.com', 'dl.test', 'login.microsoftonline.com'].map((h) => `MAP ${h}:443 ${ziel}`).join(',')}`] });
  const errs = [], konsole = [];
  async function seite({ sw = true, pfad = '/' } = {}) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true, serviceWorkers: sw ? 'allow' : 'block', acceptDownloads: true }), p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => konsole.push(m.text()));
    await ctx.addInitScript(() => { if (!localStorage.getItem('rb.token')) for (const k of ['rb.', 'ka.', 'fa.', 'se.', 'rc.']) localStorage.setItem(k + 'token', JSON.stringify({ access: 'tok1', refresh: 'geheimR', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
    await p.goto('http://localhost:8780' + pfad); await p.waitForFunction(() => window.RB_LADEN);
    if (sw) await p.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; });
    return { ctx, p, bis: (f, a, t = 10000) => p.waitForFunction(f, a, { timeout: t }).then(() => true, () => false) };
  }
  const graph = (re) => o.log.filter((x) => x.art !== 'OPTIONS' && re.test(x.p)), alteWege = () => o.log.filter((x) => x.host === 'dl.test' && x.art === 'GET');
  const laden = (p, x, opt = {}) => p.evaluate(async ([y, z]) => { try { const r = await RB_LADEN.datei(y, z), d = await r.arrayBuffer(); return { s: r.status, n: d.byteLength, cr: r.headers.get('content-range'), h: [...new Uint8Array(await crypto.subtle.digest('SHA-256', d))].map((v) => v.toString(16).padStart(2, '0')).join('') }; } catch (e) { return { f: e.name, t: e.message }; } }, [x, opt]);
  const DL = '@microsoft.graph.downloadUrl';

  /* ---------- Ladefunktion ---------- */
  {
    const { p, ctx } = await seite({ sw: false }); await p.waitForTimeout(800); o.log.length = 0;
    let r = await laden(p, { id: 'F1', [DL]: 'https://dl.test/F1' }); pruef('Neuer Weg zuerst, bytegleich, alte Adresse unberührt', r.s === 200 && r.h === sha(orig) && !alteWege().length, [r, alteWege()]);
    r = await laden(p, { id: 'V1' }, { bereich: 'bytes=1000000-1099999' }); pruef('Teilabruf: genau das verlangte Stück', r.s === 206 && r.n === 100000 && r.h === sha(film.subarray(1e6, 1100000)) && /^bytes 1000000-1099999\//.test(r.cr), r);
    o.gueltig = 'andere'; o.erneuert = 0; r = await laden(p, { id: 'J1' }); pruef('Token abgelehnt: einmal erneuert, dann geladen', r.s === 200 && o.erneuert === 1 && !alteWege().length, [r, o.erneuert]);
    // Eine einzelne Datei wird abgelehnt und Microsoft erneuert nicht: niemand wird abgemeldet, die alte Adresse hilft, keine Flut von Nachfragen
    const g = o.gueltig; o.strom = '401'; o.erneuern = false; o.erneuert = 0; await p.evaluate(() => { const d = Date.now; Date.now = () => d() + 61e3; }); const vorher = await p.evaluate(() => localStorage.getItem('rb.token')); r = [await laden(p, { id: 'J1' }), await laden(p, { id: 'J1' })];
    pruef('401 nur für die Datei: Anmeldung bleibt, Rückfall, eine Nachfrage', r.every((x) => x.s === 200) && o.erneuert <= 5 && o.erneuert > 0 && await p.evaluate(() => localStorage.getItem('rb.token')) === vorher, [r, o.erneuert, vorher]); o.strom = 'gut'; o.erneuern = true; o.gueltig = g; o.log.length = 0;
    o.warten = 1; let t = Date.now(); r = await laden(p, { id: 'J1' }); pruef('429: Wartezeit eingehalten, dann geladen', r.s === 200 && Date.now() - t >= 1000 && !alteWege().length, r);
    r = await p.evaluate(async () => { const a = new AbortController(); setTimeout(() => a.abort(), 30); try { const x = await RB_LADEN.datei({ id: 'V1' }, { signal: a.signal }); await RB_LADEN.lesen(x); return 'fertig'; } catch (e) { return e.name; } }); pruef('Abbruch bricht ab, ohne Rückfall', r === 'AbortError' && !alteWege().length, r);
    o.warten = 9; r = await p.evaluate(async () => { const a = new AbortController(), t = Date.now(); setTimeout(() => a.abort(), 200); try { await RB_LADEN.datei({ id: 'J1' }, { signal: a.signal }); } catch (e) { return [e.name, Date.now() - t < 700]; } }); o.warten = 0; pruef('Abbruch auch während der Wartezeit', r?.[0] === 'AbortError' && r[1], r);
    for (const art of ['fehler', 'gesperrt']) { o.strom = art; o.log.length = 0; r = await laden(p, { id: 'F1' }); pruef(`Neuer Weg ${art}: Rückfall auf die alte Adresse, ohne Anmeldung`, r.s === 200 && r.h === sha(orig) && alteWege().length === 1 && !alteWege()[0].auth, [r, alteWege()]); }
    o.alt = false; r = await laden(p, { id: 'F1' }); pruef('Beides weg: Fehler statt falscher Daten', r.f === 'TypeError', r); o.strom = 'fehler'; r = await laden(p, { id: 'F1' }); pruef('… und Fehlerantwort bleibt erkennbar', r.s === 500, r);
    r = await p.evaluate(async () => { try { await RB_LADEN.abruf('https://graph.microsoft.com.boese.test/x'); return 'ging'; } catch (e) { return e.message; } }); pruef('Token nur an graph.microsoft.com', /keine Anmeldung/.test(r), r);
    r = await p.evaluate(async () => { const f = new File([new Uint8Array(6e6)], 'g.bin'); return (await RB_LADEN.ganzHochladen('https://graph.microsoft.com/v1.0/me/drive/root:/x.bin:/content', f)).status; }); pruef('Hochladen in einem Stück als Rückfall', r === 201 && o.put[0]?.n === 6e6, [r, o.put]);
    await ctx.close();
  }

  /* ---------- Vorschau in der Großansicht (C205) ---------- */
  for (const [wie, breite] of [['gut', 2048], ['nur-large', 800]]) {
    neu(); o.alt = false; o.vorschau = wie; const { p, ctx, bis } = await seite({ sw: false }); DATEIEN.F1.groesse = DATEIEN.F2.groesse = 90 * MB;   // zu groß fürs Original: die Vorschau bleibt stehen
    await p.evaluate(() => RB_MEDIEN.zeigen([{ id: 'F1', name: 'Foto.jpg' }, { id: 'F2', name: 'Zwei.jpg' }]));
    pruef(wie === 'gut' ? 'Großansicht zeigt 2048 px statt „large“' : '2048 px nicht lesbar: „large“ als Rückfall', await bis((w) => document.querySelector('.med-gross .buehne img')?.naturalWidth === w, breite), await p.evaluate(() => document.querySelector('.med-gross .buehne')?.innerHTML));
    await p.waitForTimeout(600); const n = graph(/F2\/thumbnails/).length; await p.click('.med-gross [data-nach]'); pruef('… das Vorladen (C203) greift: nächstes Bild ohne neuen Abruf', n > 0 && await bis((w) => document.querySelector('.med-gross .buehne img')?.alt === 'Zwei.jpg' && document.querySelector('.med-gross .buehne img').naturalWidth === w, breite) && graph(/F2\/thumbnails/).length === n, n);
    delete DATEIEN.F1.groesse; delete DATEIEN.F2.groesse; await ctx.close();
  }
  {
    neu(); o.alt = false; const { p, ctx, bis } = await seite({ sw: false, pfad: '/#erinnerungen' });
    pruef('Kacheln ohne Adressen in der Liste: Bilder mit Anmeldung', await bis(() => [...document.querySelectorAll('.eri-raster img')].filter((i) => i.naturalWidth === 480).length === 2), graph(/thumbnails/));
    await p.click('.eri-raster [data-i="0"]'); pruef('Original in der Großansicht ohne alte Adresse', await bis(() => document.querySelector('.med-gross .buehne img')?.naturalWidth === 3000) && !alteWege().length);
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('.med-gross [data-sichern]')]); pruef('„Original sichern“ ohne alte Adresse, bytegleich', d.suggestedFilename() === 'Foto.jpg' && sha(fs.readFileSync(await d.path())) === sha(orig)); await ctx.close();
  }

  /* ---------- Video und Musik über den Service Worker ---------- */
  {
    neu(); o.alt = false; const { p, ctx, bis } = await seite(), V = '.med-gross video';
    await p.evaluate(() => RB_MEDIEN.zeigen([{ id: 'V1', name: 'Film.mp4' }]));
    pruef('Video spielt ganz ohne alte Adresse', await bis((v) => document.querySelector(v)?.currentTime > 0.5, V), await p.evaluate(() => document.querySelector('.med-gross .buehne')?.innerHTML));
    pruef('Adresse gehört der App und enthält kein Token', await p.$eval(V, (v) => /^http:\/\/localhost:8780\/od-strom\/V1\?typ=video%2Fmp4$/.test(v.src)));
    await p.$eval(V, (v) => v.pause()); await p.waitForTimeout(1000); const vor = o.bytes.V1; pruef('Großes Video wird nicht ganz geladen', vor < film.length * 0.7, [vor, film.length]);
    const t = await p.$eval(V, (v) => new Promise((f) => { v.onseeked = () => f(v.currentTime); v.currentTime = 50; })); pruef('Spulen: Stück aus der Mitte per Range', t === 50 && graph(/V1\/contentStream/).some((x) => +/bytes=(\d+)/.exec(x.range)?.[1] > film.length * 0.6), graph(/V1\/contentStream/).map((x) => x.range));
    o.gueltig = 'abgelaufen'; o.erneuert = 0; const t2 = await p.$eval(V, (v) => new Promise((f) => { v.onseeked = () => f(v.currentTime); setTimeout(() => f(-1), 8000); v.currentTime = 25; v.play().catch(() => {}); })); pruef('Token läuft beim Ansehen ab: erneuert, spielt weiter', Math.abs(t2 - 25) < 0.3 && o.erneuert === 1 && await bis((v) => document.querySelector(v)?.currentTime > 25.3, V), [t2, o.erneuert]);
    await p.click('.med-gross [data-zu]'); await p.waitForTimeout(300);

    // Bereiche, wie Safari sie stellt: erst 2 Byte, dann alles mit festem Ende
    const saf = await p.evaluate(async (n) => { const g = async (r) => { const a = await fetch('/od-strom/V1?typ=video%2Fmp4', { headers: { Range: r } }), d = await a.arrayBuffer(); return [a.status, a.headers.get('content-range'), a.headers.get('content-length'), a.headers.get('content-type'), a.headers.get('accept-ranges'), d.byteLength]; }; return [await g('bytes=0-1'), await g(`bytes=${n - 500}-${n - 1}`)]; }, film.length);
    pruef('Anfragen wie von Safari genau beantwortet', JSON.stringify(saf) === JSON.stringify([[206, `bytes 0-1/${film.length}`, '2', 'video/mp4', 'bytes', 2], [206, `bytes ${film.length - 500}-${film.length - 1}/${film.length}`, '500', 'video/mp4', 'bytes', 500]]), saf);

    await p.evaluate(() => RB_MUSIK.starten([{ id: 'T1', name: 'Lied.mp3', file: {} }, { id: 'T2', name: 'Lied2.mp3', file: {} }], 0));
    pruef('Musik spielt, Cover erscheint', await bis(() => RB_MUSIK.laeuft() && RB_MUSIK.stand().stelle > 0.5) && await bis(() => document.querySelector('.mu-leiste .mu-cover img')?.naturalWidth > 0), await p.evaluate(() => RB_MUSIK.stand()));
    pruef('Nächstes Lied vorgeladen (C203)', await bis(() => RB_MUSIK.stand().vorgeladen.includes('Lied2.mp3')));

    /* Schutz */
    const zu = await p.evaluate(async () => { const g = async (u, x) => { try { return (await fetch(u, x)).status; } catch (e) { return e.name; } }; const rahmen = await new Promise((f) => { const i = document.createElement('iframe'); i.src = '/od-strom/J1?typ=text%2Fhtml'; i.onload = () => { let t = ''; try { t = i.contentDocument.body.textContent; } catch {} i.remove(); f(t); }; document.body.append(i); }); return [await g('/od-strom/' + encodeURIComponent('../../x')), await g('/od-strom/V1', { method: 'POST' }), (await fetch('/od-strom/J1?typ=text%2Fhtml')).headers.get('content-type'), await g('/od-strom/laden/' + '0'.repeat(32)), rahmen]; });
    pruef('Falsche Kennung, POST, HTML und Rahmen abgewiesen', zu[0] === 404 && zu[1] === 405 && zu[2] === 'application/octet-stream' && zu[3] === 404 && zu[4] === '', zu);
    const spur = await p.evaluate(async () => { let t = performance.getEntriesByType('resource').map((x) => x.name).join(' '); for (const n of await caches.keys()) for (const k of await (await caches.open(n)).keys()) t += ' CACHE ' + k.url; return t; });
    pruef('Kein Token in Adressen, nichts im Zwischenspeicher', !/tok\d|geheimR/.test(spur) && !/CACHE \S*od-strom/.test(spur) && !o.log.some((x) => /tok\d/.test(x.p + x.suche)), spur.slice(0, 300));

    /* Direkt laden, über 200 MB */
    DATEIEN.V2.groesse = 300 * MB; await p.evaluate(() => { RB_MUSIK.anhalten(); RB_MEDIEN.zeigen([{ id: 'V2', name: 'Zweiter (1) „ü“.mp4' }]); }); await bis((v) => document.querySelector(v)?.readyState > 0, V);
    await p.click('.med-gross [data-sichern]'); await p.waitForSelector('.tafel [data-direkt]');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('.tafel [data-direkt]')]); pruef('„Direkt laden“ ohne alte Adresse: Name und Inhalt stimmen', d.suggestedFilename() === 'Zweiter (1) „ü“.mp4' && sha(fs.readFileSync(await d.path())) === sha(film), d.suggestedFilename());
    pruef('… und die App sagt es', await bis(() => /landet bei den Downloads/.test(document.querySelector('.tafel').textContent)));
    const nochmal = await p.evaluate(async (a) => (await fetch(a)).status, d.url()); pruef('Die Lade-Adresse gilt nur einmal', nochmal === 404, nochmal); delete DATEIEN.V2.groesse;
    await ctx.close();
  }
  for (const [n, sw, strom, alt] of [['Service Worker fehlt, alte Adresse da', false, 'gut', true], ['Service Worker fehlt, keine alte Adresse', false, 'gut', false], ['Neuer Weg gestört, alte Adresse da', true, 'fehler', true]]) {
    neu(); o.alt = alt; o.strom = strom; const { p, ctx, bis } = await seite({ sw });
    await p.evaluate(() => RB_MEDIEN.zeigen([{ id: 'V1', name: 'Film.mp4' }])); pruef(n + ': Video spielt', await bis(() => document.querySelector('.med-gross video')?.currentTime > 0.2, null, 15000), await p.evaluate(() => document.querySelector('.med-gross .buehne')?.innerHTML)); await p.click('.med-gross [data-zu]');
    await p.evaluate(() => RB_MUSIK.starten([{ id: 'K1', name: 'Kaputt.mp3', file: {} }, { id: 'T1', name: 'Lied.mp3', file: {} }], 0)); const kaputt = await bis(() => RB_MUSIK.stand().i === 1); await p.waitForTimeout(400); const wie = graph(/K1\/contentStream/).length; pruef(n + ': defektes Lied wird übersprungen, keine Schleife', kaputt && wie <= 6, wie);
    await p.evaluate(() => RB_MUSIK.starten([{ id: 'T1', name: 'Lied.mp3', file: {} }], 0)); pruef(n + ': Musik spielt', await bis(() => RB_MUSIK.stand().stelle > 0.2, null, 15000), await p.evaluate(() => RB_MUSIK.stand()));
    await ctx.close();
  }
  // Module mit eigenem Service Worker
  for (const m of ['kalender', 'scan-eingang', 'familie']) {
    neu(); o.alt = false; const { p, ctx, bis } = await seite({ pfad: `/${m}/` }); await p.evaluate(() => RB_MEDIEN.zeigen([{ id: 'V1', name: 'Film.mp4' }]));
    pruef(`${m}: Video über den eigenen Service Worker`, await bis((x) => document.querySelector('.med-gross video')?.currentTime > 0.2 && document.querySelector('.med-gross video').src.includes(`/${x}/od-strom/`), m), await p.evaluate(() => document.querySelector('.med-gross .buehne')?.innerHTML)); await ctx.close();
  }
  {
    neu(); const { p, ctx, bis } = await seite({ pfad: '/test-c208.html' }); await p.click('#los'); await bis(() => document.querySelector('#los').textContent === 'Test wiederholen', null, 30000);
    await p.click('#film'); await bis(() => /Video spulen, zurück/.test(document.querySelector('#liste').textContent), null, 20000); await p.click('#lied'); await bis(() => /Musik spulen, zurück/.test(document.querySelector('#liste').textContent), null, 20000);
    const t = await p.innerText('#liste'); pruef('Testseite: große Vorschau, Video und Musik samt Spulen', ['Große Vorschau mit Anmeldung', 'Video abspielen', 'Video spulen, nach vorn', 'Video spulen, zurück', 'Musik abspielen', 'Musik spulen, nach vorn', 'Musik spulen, zurück'].every((x) => t.includes('✅ ' + x)) && /2048 x 1536/.test(t), t);
    pruef('Testseite liest nur und nennt keine Namen', !o.log.some((x) => !/GET|OPTIONS/.test(x.art)) && !/Film|Lied\.mp3|Foto\.jpg|od-strom|dl\.test/.test(t), t); await ctx.close();
  }
  pruef('Anmeldung ging nie an eine alte Adresse', !o.log.some((x) => x.host === 'dl.test' && x.auth && x.auth !== 'Bearer test'));
  pruef('Kein Token im Protokoll, keine Skriptfehler', !konsole.some((x) => /tok\d|geheimR|Bearer/.test(x)) && !errs.length, [errs, konsole.filter((x) => /tok/.test(x))]);
  await b.close(); srv.closeAllConnections(); srv.close(); console.log(ok ? 'LADEN: BESTANDEN' : 'LADEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
