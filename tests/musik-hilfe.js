// C202/C203: Gemeinsames für musik-cover-c202-, pause-c202- und vorladen-c203-test.js. Bilder und Töne entstehen hier selbst (braucht ffmpeg), nichts davon ist echt.
const { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'musik-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const bau = (name, ...a) => { const f = path.join(TMP, name); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a, f]); return fs.readFileSync(f); };
const farbe = (name, f, g = '400x400') => bau(name, '-f', 'lavfi', '-i', `color=c=${f}:size=${g}`, '-frames:v', '1');
const ton = (sek) => bau(`t${sek}.mp3`, '-f', 'lavfi', '-i', 'sine=frequency=330', '-t', String(sek), '-b:a', '64k', '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '0');

/* ---------- ID3-Köpfe bauen ---------- */
const be = (n) => Buffer.from([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
const sync = (n) => Buffer.from([(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127]);
const unsync = (b) => { const z = []; for (let i = 0; i < b.length; i++) { z.push(b[i]); if (b[i] === 255 && (b[i + 1] >= 0xe0 || b[i + 1] === 0 || i + 1 === b.length)) z.push(0); } return Buffer.from(z); };
const apic = (bild, { mime = 'image/jpeg', art = 3, kod = 0, text = '' } = {}) => Buffer.concat([Buffer.from([kod]), Buffer.from(mime + '\0', 'latin1'), Buffer.from([art]),
  kod === 1 ? Buffer.concat([Buffer.from([255, 254]), Buffer.from(text + '\0', 'utf16le')]) : Buffer.from(text + '\0', kod === 3 ? 'utf8' : 'latin1'), bild]);
const pic = (bild, format = 'JPG', art = 3) => Buffer.concat([Buffer.from([0]), Buffer.from(format), Buffer.from([art, 0]), bild]);
const rahmen = (v, id, d, { flags = 0, gewoehnlich = false } = {}) => v === 2 ? Buffer.concat([Buffer.from(id), be(d.length).subarray(1), d]) : Buffer.concat([Buffer.from(id), v === 4 && !gewoehnlich ? sync(d.length) : be(d.length), Buffer.from([0, flags]), d]);
const titelText = (v, t) => rahmen(v, v === 2 ? 'TT2' : 'TIT2', Buffer.concat([Buffer.from([0]), Buffer.from(t, 'latin1')]));
const tag = (v, teile, { flags = 0, rand = 200, erweitert = null } = {}) => { let k = Buffer.concat([...(erweitert ? [erweitert] : []), ...teile, Buffer.alloc(rand)]); if (v < 4 && flags & 0x80) k = unsync(k); return Buffer.concat([Buffer.from([73, 68, 51, v, 0, flags]), sync(k.length), k]); };

/* ---------- Nachgestelltes OneDrive ----------
   Download-Server wie SharePoint: eigene Herkunft, CORS nur für einfache Abrufe, keine Vorabfrage, Adressen laufen ab. */
async function onedrive(ctx, dateien) {
  const o = { links: 0, gueltigAb: 0, anfragen: [], gesendet: {}, langsam: {}, hoechstens: {}, dateien, schreib: [], offline: false, netzWeg: false };
  const srv = http.createServer(async (q, a) => {
    const u = new URL(q.url, 'http://x'), id = u.pathname.slice(1), d = dateien[id];
    o.anfragen.push({ id, art: q.method, auth: q.headers.authorization, range: q.headers.range, wofuer: q.headers['sec-fetch-dest'] });
    if (o.netzWeg) return a.destroy();
    if (q.method !== 'GET') { a.writeHead(405); return a.end(); }
    const kopf = { 'access-control-allow-origin': '*', 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'content-type': d?.typ || 'audio/mpeg' };
    if (!d || +u.searchParams.get('n') < o.gueltigAb) { a.writeHead(401, kopf); return a.end(); }
    if (o.langsam[id]) await new Promise((r) => setTimeout(r, o.langsam[id]));
    const g = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), von = g ? +g[1] : 0, bis = g && g[2] ? Math.min(+g[2], d.inhalt.length - 1) : d.inhalt.length - 1;
    a.writeHead(g ? 206 : 200, { ...kopf, 'content-length': bis - von + 1, ...(g ? { 'content-range': `bytes ${von}-${bis}/${d.inhalt.length}` } : {}) });
    const cover = q.headers['sec-fetch-dest'] === 'empty' && !o.schnell; let p = von, offen = true; a.on('close', () => { offen = false; });
    while (offen && p <= bis) {
      if (!cover && o.hoechstens[id] && p >= o.hoechstens[id]) { a.destroy(); return; }   // Verbindung reißt mitten im Titel ab
      const s = d.inhalt.subarray(p, Math.min(bis + 1, p + 16384)); a.write(s); p += s.length; if (cover) { o.gesendet[id] = p; await new Promise((r) => setTimeout(r, 4)); } else if (o.hoechstens[id]) await new Promise((r) => setTimeout(r, 20));
    }
    a.end();
  });
  await new Promise((r) => srv.listen(0, r)); const basis = `http://localhost:${srv.address().port}`;
  await ctx.route('https://graph.microsoft.com/**', (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(); if (o.offline) return r.abort();
    if (m !== 'GET' && !u.endsWith('/$batch')) o.schreib.push(m + ' ' + u);
    const json = (x, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(x) });
    if (u.includes('/root:/Musik?')) return json({ id: 'M' });
    if (u.includes('/items/root/children')) return json({ value: [{ id: 'M', name: 'Alles', folder: { childCount: 9 } }] });
    if (u.includes('/items/M/children')) return json({ value: Object.entries(dateien).map(([id, d]) => ({ id, name: d.name, size: d.groesse ?? d.inhalt.length, file: {}, ...(d.audio ? { audio: d.audio } : {}) })) });
    const t = u.match(/\/items\/([A-Z]+\d+)$/); if (t) return json({ id: t[1], '@microsoft.graph.downloadUrl': `${basis}/${t[1]}?n=${++o.links}` });
    return json({}, 404);
  });
  o.ablaufen = () => { o.gueltigAb = o.links + 1; };
  o.zu = () => { srv.closeAllConnections(); srv.close(); };
  return o;
}
const anmelden = (p) => p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 90 * 864e5 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
module.exports = { farbe, ton, tag, rahmen, apic, pic, titelText, sync, be, unsync, onedrive, anmelden };
