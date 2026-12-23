// C168 Medien im Chat: Fotos, Videos, GIFs, Ton wählen, senden, empfangen, Großansicht, Teilstücke, Archiv, Suche, Ablehnung, Funkloch
// Braucht ffmpeg für die Testdateien (nichts davon liegt im Repo).
// Start: Testserver auf 8780, dann: node tests/chat-medien-c168-test.js (BILD=Ordner speichert Bilder)
const { chromium, devices } = require('playwright');
const OBEN = 'Rüb/Rüb-Verwaltung App', DATEN = OBEN + '/Chat/Nachrichten/', ARCHIV = OBEN + '/KI-Gedächtnis/Familien-Chat/';
const berlin = (d) => d.toLocaleDateString('sv', { timeZone: 'Europe/Berlin' });
const MED = /\/Chat\/Medien\//;
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'c168-'));
const bau = (name, ...a) => { const f = path.join(TMP, name); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a, f]); return fs.readFileSync(f); };
const FOTO = bau('f.jpg', '-f', 'lavfi', '-i', 'testsrc=size=600x800', '-frames:v', '1');
const GIF = bau('g.gif', '-f', 'lavfi', '-i', 'testsrc=size=120x90:rate=5', '-t', '1');
const FILM = bau('v.mp4', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10', '-t', '1', '-pix_fmt', 'yuv420p');
const TON = bau('t.mp3', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '1');
const MONAT = berlin(new Date()).slice(0, 7);
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 900)); } };
  const dateien = new Map(), ordner = new Set(['Rüb', OBEN, OBEN + '/Startseite', OBEN + '/KI-Gedächtnis']); let nr = 1, puts = [], loeschen = [], vorPut = null;
  const legen = (p, body) => { const x = { id: 'f' + nr, eTag: 'e' + nr++, body }; dateien.set(p, x); return x; };
  const alt = { format: 'rueb-chat', version: 1, monat: '2026-03', zusatz: { bleibt: 1 }, nachrichten: [{ id: 'alt1', zeit: '2026-03-04T17:30:00.000Z', gespeichert: '2026-03-04T17:30:01.000Z', von: 'Jana', text: 'Der Schlüssel liegt beim Nachbarn Beispielmann' }] };
  legen(DATEN + '2026-03.json', JSON.stringify(alt)); ordner.add(OBEN + '/Chat'); ordner.add(OBEN + '/Chat/Nachrichten');
  async function graph(r) {
    const q = r.request(), u = decodeURIComponent(q.url()), m = q.method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    const da = (p) => ordner.has(p) || dateien.has(p);
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(q.postData()).requests.map((x) => { const p = (/root:\/([^?]*)\?/.exec(decodeURIComponent(x.url)) || [])[1]; if (/root\/children/.test(x.url)) return { id: x.id, status: 200, body: { value: [{ name: 'Rüb' }] } }; return da(p) ? { id: x.id, status: 200, body: { id: 'o-' + p } } : { id: x.id, status: 404, body: {} }; }) });
    if (/\/search\(|\/me\/messages|mailFolders/.test(u)) return json({ value: [] });
    const th = /\/items\/([^/?]+)(\/thumbnails.*)?$/.exec(u); if (th) { const e = [...dateien].find(([, x]) => x.id === th[1]); return e ? json(th[2] ? { url: 'https://dl.test/vorschau.jpg' } : { id: th[1], '@microsoft.graph.downloadUrl': 'https://dl.test/' + encodeURIComponent(e[0]) }) : json({}, 404); }
    const it = /\/items\/([^/]+)\/content/.exec(u);
    if (it) { const f = [...dateien.values()].find((x) => x.id === it[1]); return f ? r.fulfill({ contentType: 'application/json', body: f.body }) : json({}, 404); }
    const t = /root:\/(.*?)(:\/(content|children|createUploadSession))?(\?.*)?$/.exec(u); if (!t) return json({}, 404);
    const p = t[1], art = t[3];
    if (m === 'DELETE') { loeschen.push(p); return json({}, 204); }
    if (m !== 'GET' && q.headers().authorization !== 'Bearer SCHREIB') return json({}, 403);
    if (art === 'createUploadSession') { if (!ordner.has(p.split('/').slice(0, -1).join('/'))) return json({}, 404); Object.assign(sitzung, { pfad: p, teile: [] }); return json({ uploadUrl: 'https://hoch.test/s' }); }
    if (art === 'children' && m === 'POST') { const n = JSON.parse(q.postData()).name; if (!ordner.has(p)) return json({}, 404); if (ordner.has(p + '/' + n)) return json({}, 409); ordner.add(p + '/' + n); return json({ id: 'neu' }); }
    if (art === 'children') return ordner.has(p) ? json({ value: [...dateien].filter(([k]) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map(([k, f]) => ({ id: f.id, eTag: f.eTag, name: k.split('/').pop(), file: {} })) }) : json({}, 404);
    if (m === 'PUT') {
      if (vorPut && p.startsWith(DATEN)) { const f = vorPut; vorPut = null; f(); }
      const x = dateien.get(p), wenn = q.headers()['if-match'];
      if (!ordner.has(p.split('/').slice(0, -1).join('/'))) return json({}, 404);
      if (wenn && x?.eTag !== wenn) return json({}, 412);
      if (/conflictBehavior=fail/.test(u) && x) return json({}, 409);
      puts.push(p); const n = legen(p, MED.test(p) ? q.postDataBuffer() : q.postData()); if (x) n.id = x.id; return json({ id: n.id, eTag: n.eTag });
    }
    if (dateien.has(p)) return json({ id: dateien.get(p).id, eTag: dateien.get(p).eTag, name: p.split('/').pop(), ...(MED.test(p) ? { ...(/\.(jpg|mp4)$/.test(p) ? { thumbnails: [{ large: { url: 'https://dl.test/vorschau.jpg' } }] } : {}), '@microsoft.graph.downloadUrl': 'https://dl.test/' + encodeURIComponent(p) } : {}) });
    return ordner.has(p) ? json({ id: 'o', folder: {} }) : json({}, 404);
  }
  // Teilstücke: eigene Adresse ohne Anmeldung, jedes Stück ein Vielfaches von 320 KiB (außer dem letzten)
  const sitzung = { pfad: '', teile: [], fehler: 0, auth: false, schief: false };
  async function stueck(r) {
    const q = r.request(), kopf = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: kopf });
    if (q.headers().authorization) sitzung.auth = true;
    if (sitzung.fehler > 0) { sitzung.fehler--; return r.abort(); }
    const [, ab, bis, ges] = /bytes (\d+)-(\d+)\/(\d+)/.exec(q.headers()['content-range']).map(Number), d = q.postDataBuffer();
    if (d.length !== bis - ab + 1 || (bis + 1 !== ges && d.length % 327680)) sitzung.schief = true;
    sitzung.teile.push(d);
    if (bis + 1 === ges) { puts.push(sitzung.pfad); legen(sitzung.pfad, Buffer.concat(sitzung.teile)); return r.fulfill({ status: 201, headers: kopf, contentType: 'application/json', body: '{"id":"x"}' }); }
    return r.fulfill({ status: 202, headers: kopf, contentType: 'application/json', body: '{}' });
  }
  const errs = []; let geladen = 0;
  async function geraet(wer, geraetName) {
    const ctx = await b.newContext({ ...devices[geraetName], locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
    await ctx.route('https://graph.microsoft.com/**', graph);
    await ctx.route('https://login.microsoftonline.com/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ access_token: /Files\.ReadWrite/.test(decodeURIComponent(r.request().postData())) ? 'SCHREIB' : 'LESEN', refresh_token: 'NEU', expires_in: 3600 }) }));
await ctx.route('https://hoch.test/**', stueck);
    await ctx.route('https://dl.test/**', (r) => { geladen++; const p = decodeURIComponent(new URL(r.request().url()).pathname.slice(1)), f = p === 'vorschau.jpg' ? { body: FOTO } : dateien.get(p); return f ? r.fulfill({ contentType: /\.gif$/.test(p) ? 'image/gif' : /mp4$/.test(p) ? 'video/mp4' : /mp3$/.test(p) ? 'audio/mpeg' : 'image/jpeg', body: f.body }) : r.fulfill({ status: 404 }); });
    await ctx.addInitScript((w) => { if (localStorage.getItem('rb.token')) return; localStorage.setItem('rb.starthilfeFertig', 'true'); if (w) localStorage.setItem('rb.person', JSON.stringify(w)); localStorage.setItem('rb.token', JSON.stringify({ access: 'LESEN', refresh: 'ALT', ablauf: Date.now() + 3600e3 })); }, wer);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.push('Dialog ' + d.message()); d.dismiss(); });
    return { ctx, p };
  }
  const bis = async (f, ms = 12000) => { const e = Date.now() + ms; while (Date.now() < e) { if (await f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
  const monat = () => JSON.parse(dateien.get(DATEN + MONAT + '.json')?.body || '{"nachrichten":[]}'), nr_ = (i) => monat().nachrichten[i] || {};
  const A = await geraet('Peter', 'Pixel 7'), J = await geraet('Jana', 'iPhone 13');
  await A.p.goto('http://localhost:8780/#chat'); await A.p.waitForSelector('.chat-n');
  const D = (name, buffer, mimeType) => ({ name, buffer, mimeType });
  const waehlen = (p, ...d) => p.setInputFiles('[data-datei]', d), senden = (p) => p.click('.chat [type=submit]');
  const wahl = (p, n) => bis(async () => await p.locator('.chat-wahl > div').count() === n), meld = (p, re) => bis(async () => re.test(await p.innerText('.chat-meldung')));
  pr('Eingabefeld bleibt breit genug', (await A.p.locator('.chat .chat-feld').boundingBox()).width >= 180);
  await waehlen(A.p, D('Rechnung.pdf', Buffer.from('%PDF'), 'application/pdf'));
  pr('Dokument wird abgelehnt, Hinweis auf Büro', await meld(A.p, /gehören ins Büro/) && await A.p.locator('.chat-wahl > div').count() === 0);
  await waehlen(A.p, D('x.svg', Buffer.from('<svg/>'), 'image/svg+xml')); pr('SVG wird abgelehnt', await meld(A.p, /x\.svg.*kein Foto/));
  await A.p.waitForTimeout(11000); pr('Fehler aus eigener Eingabe bleibt beim Abgleich stehen', /x\.svg/.test(await A.p.innerText('.chat-meldung')));

  // Mehrere Medien mit Text
  await waehlen(A.p, D('Strand & Meer.jpg', FOTO, 'image/jpeg'), D('party.gif', GIF, 'image/gif'), D('weg.jpg', FOTO, 'image/jpeg')); pr('Drei Vorschaubilder', await wahl(A.p, 3));
  await A.p.click('[data-weg="2"]'); pr('Eines entfernt', await wahl(A.p, 2));
  await A.p.fill('.chat .chat-feld', 'Endlich Urlaub'); if (process.env.BILD) await A.p.screenshot({ path: process.env.BILD + '/medien-wahl.png' });
  await senden(A.p); pr('Nachricht mit zwei Medien gespeichert', await bis(() => nr_(0).medien?.length === 2), monat());
  const [m1, m2] = nr_(0).medien || [{}, {}], pf = (m) => OBEN + '/Chat/Medien/' + m.datei;
  pr('Dateien unverändert im OneDrive', Buffer.compare(dateien.get(pf(m1))?.body || Buffer.alloc(0), FOTO) === 0 && Buffer.compare(dateien.get(pf(m2))?.body || Buffer.alloc(0), GIF) === 0, [...dateien.keys()]);
  pr('Dateiname mit Datum, Person und Namen', new RegExp(`^${MONAT}/${berlin(new Date())} \\d\\d-\\d\\d Peter Strand Meer \\w{4,6}\\.jpg$`).test(m1.datei), m1);
  pr('Art und Maße gemerkt', m1.art === 'bild' && m1.breite === 600 && m1.hoehe === 800 && m2.art === 'gif' && m2.breite === 120, [m1, m2]);
  pr('Dateien vor der Nachricht geschrieben', puts.indexOf(pf(m2)) >= 0 && puts.indexOf(pf(m2)) < puts.indexOf(DATEN + MONAT + '.json'), puts);
  await J.p.goto('http://localhost:8780/#chat');
  pr('Jana sieht beide Bilder', await bis(() => J.p.evaluate(() => [...document.querySelectorAll('.chat-medien img')].filter((b) => b.complete && b.naturalWidth > 0).length === 2)));
  if (process.env.BILD) await J.p.screenshot({ path: process.env.BILD + '/medien-jana.png' });
  await J.p.click('.chat-medien [data-pfad]'); pr('Antippen öffnet groß, 1 von 2', await bis(async () => /\(1\/2\)/.test(await J.p.innerText('.med-gross').catch(() => '')) && await J.p.locator('.med-gross img').count() === 1));
  await J.p.click('.med-gross [data-nach]'); pr('Blättern innerhalb der Nachricht', await bis(async () => /\(2\/2\)/.test(await J.p.innerText('.med-gross')) && await J.p.locator('.med-gross img').count() === 1));
  await J.p.click('.med-gross [data-zu]'); pr('Schließen führt zurück in den Chat', await bis(async () => await J.p.locator('.med-gross').count() === 0) && await J.p.isVisible('.chat'));
  const md = ARCHIV + MONAT + ' - Familien-Chat.md';
  pr('Archiv nennt Text und beide Dateien', await bis(() => (dateien.get(md)?.body || '').includes(`**Peter:** Endlich Urlaub [Foto: Chat/Medien/${m1.datei}] [GIF: Chat/Medien/${m2.datei}]`)), dateien.get(md)?.body);

  // Ohne Text
  await waehlen(J.p, D('IMG_1.jpg', FOTO, 'image/jpeg'), D('IMG_2.jpg', FOTO, 'image/jpeg')); await wahl(J.p, 2); await senden(J.p);
  pr('Ohne Text: „2 Fotos“ für Archiv und Suche', await bis(() => nr_(1).text === '2 Fotos' && nr_(1).ohneText === true), monat());
  pr('… im Chat nur die Bilder', await bis(async () => await J.p.locator('.chat-n.ich .chat-medien').count() === 1) && await J.p.locator('.chat-n.ich:has(.chat-medien) .chat-text').count() === 0);

  // Großes Video in Teilstücken, ein Stück scheitert zuerst; dazu Ton
  const gross = Buffer.concat([FILM, Buffer.alloc(11 * 1024 * 1024 + 7)]); sitzung.fehler = 1;
  await waehlen(A.p, D('film.mp4', gross, 'video/mp4'), D('Notiz.mp3', TON, 'audio/mpeg')); await wahl(A.p, 2); await senden(A.p);
  pr('Großes Video kommt vollständig an', await bis(() => nr_(2).medien?.length === 2, 20000) && Buffer.compare(dateien.get(pf(nr_(2).medien[0])).body, gross) === 0, monat());
  pr('Drei Teilstücke, passende Größe, ohne Anmeldung', sitzung.teile.length === 3 && !sitzung.schief && !sitzung.auth, [sitzung.teile.length, sitzung.schief, sitzung.auth]);
  pr('Text dazu: „Video, Tondatei“', nr_(2).text === 'Video, Tondatei', nr_(2));
  pr('Video mit Abspielzeichen, Ton als Zeile', await bis(async () => await A.p.locator('.chat-medien .spiel').count() === 1 && /Notiz\.mp3/.test(await A.p.innerText('.chat-medien .ton'))));
  await A.p.click('.chat-medien .ton'); pr('Ton öffnet den Abspieler', await bis(async () => await A.p.locator('.med-gross audio').count() === 1)); await A.p.click('.med-gross [data-zu]');
  await bis(async () => await A.p.locator('.med-gross').count() === 0); if (process.env.BILD) await A.p.screenshot({ path: process.env.BILD + '/medien-peter.png' });

  // Tastatur-GIF (Android) direkt im Text, Formatierung, Zeilen, Länge
  const feld = '.chat .chat-feld', ftext = (p) => p.evaluate(() => document.querySelector('.chat-feld').innerText);
  await A.p.fill(feld, ''); pr('Platzhalter im leeren Feld', await A.p.locator('.chat-feld.leer').count() === 1);
  await A.p.click(feld); await A.p.evaluate((b64) => document.execCommand('insertHTML', false, 'Haha <img src="data:image/gif;base64,' + b64 + '">'), GIF.toString('base64'));
  pr('GIF im Text wird zum Anhang', await wahl(A.p, 1) && await A.p.locator('.chat-feld img').count() === 0 && /^Haha/.test(await ftext(A.p)));
  await senden(A.p); pr('… und kommt als GIF an', await bis(() => { const n = monat().nachrichten.at(-1); return n.text === 'Haha' && n.medien?.[0].art === 'gif' && Buffer.compare(dateien.get(pf(n.medien[0])).body, GIF) === 0; }), monat().nachrichten.at(-1));
  pr('Feld danach leer', await bis(async () => await A.p.locator('.chat-feld.leer').count() === 1));
  await A.p.click(feld); await A.p.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'Zeile fett'); d.setData('text/html', '<b>Zeile</b> <i>fett</i><img src="https://boese.test/x.png">'); document.querySelector('.chat-feld').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); });
  pr('Einfügen übernimmt nur reinen Text', await ftext(A.p) === 'Zeile fett' && await A.p.locator('.chat-feld *').count() === 0, await ftext(A.p));
  await A.p.keyboard.press('Shift+Enter'); await A.p.keyboard.type('zwei'); await senden(A.p);
  pr('Zeilenumbruch bleibt genau einer', await bis(() => monat().nachrichten.at(-1).text === 'Zeile fett\nzwei'), monat().nachrichten.at(-1));
  await A.p.fill(feld, 'x'.repeat(4001)); await senden(A.p); pr('Zu langer Text wird gemeldet, nicht gekürzt', await meld(A.p, /zu lang/) && (await ftext(A.p)).length === 4001); await A.p.fill(feld, '');

  // Einfügen, Funkloch
  await A.p.evaluate((b64) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'x.gif', { type: 'image/gif' })); document.querySelector('.chat .chat-feld').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, GIF.toString('base64'));
  pr('Einfügen aus der Zwischenablage', await wahl(A.p, 1)); const vor = monat().nachrichten.length;
  await A.ctx.unroute('https://graph.microsoft.com/**'); await A.ctx.route('https://graph.microsoft.com/**', (r) => r.abort()); await senden(A.p);
  pr('Ohne Netz: Auswahl bleibt, nichts halb gesendet', await meld(A.p, /Auswahl bleibt/) && await wahl(A.p, 1) && monat().nachrichten.length === vor);
  await A.ctx.unroute('https://graph.microsoft.com/**'); await A.ctx.route('https://graph.microsoft.com/**', graph); await senden(A.p);
  pr('Mit Netz: geht genau einmal raus', await bis(() => monat().nachrichten.length === vor + 1) && await wahl(A.p, 0) && await bis(async () => !/Auswahl bleibt/.test(await A.p.innerText('.chat-meldung'))));

  await A.p.fill('.chat .chat-feld', 'Nur Text'); await senden(A.p); pr('Textnachricht ohne Medien-Feld', await bis(() => monat().nachrichten.some((x) => x.text === 'Nur Text' && !('medien' in x) && !('ohneText' in x))));
  const d = monat(); d.nachrichten.push({ id: 'boese', zeit: new Date().toISOString(), gespeichert: new Date().toISOString(), von: 'Jana', text: 'Falscher Verweis', medien: [{ art: 'bild', datei: '../../geheim.jpg' }, { art: 'x"><b>', datei: MONAT + '/a.jpg' }, null] }); legen(DATEN + MONAT + '.json', JSON.stringify(d));
  pr('Falscher Verweis: nur Text, kein Bild', await bis(async () => /Falscher Verweis/.test(await A.p.innerText('.chat')), 14000) && await A.p.locator('[data-id="boese"] [data-pfad]').count() === 0);
  await A.p.click('[data-suche]'); await A.p.fill('.chat input[type=search]', 'fotos'); pr('Suche „fotos“ findet die Nachricht ohne Text', await bis(async () => /1 Treffer/.test(await A.p.innerText('.chat-innen'))));
  pr('Seite nicht breiter als das Display', await J.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  pr('Nichts gelöscht', !loeschen.length, loeschen); pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); fs.rmSync(TMP, { recursive: true }); console.log(ok ? '\nC168 MEDIEN: BESTANDEN' : '\nC168 MEDIEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
