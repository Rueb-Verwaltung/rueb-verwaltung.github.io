// C216: Musik-Bibliothek und Tag-Werkstatt mit nachgestelltem OneDrive, das wirklich speichert. Start: Testserver auf 8780, dann node tests/musik-werkstatt-c216-test.js (braucht ffmpeg)
const { chromium } = require('playwright'), crypto = require('crypto');
const { farbe, ton, tag, apic, rahmen, titelText } = require('./musik-hilfe.js'), ID3 = require('../id3.js');
const hash = (b) => crypto.createHash('sha1').update(b).digest('hex'), U = (b) => new Uint8Array(b);
(async () => {
  let ok = true; const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)?.slice(0, 900)); } };
  /* ---------- id3.js ohne Browser ---------- */
  const jpg = farbe('a.jpg', 'red'), t2 = ton(12), txt = (v, id, s) => rahmen(v, id, Buffer.concat([Buffer.from([0]), Buffer.from(s, 'latin1')]));
  for (const v of [2, 3, 4]) {
    const bild = v === 2 ? null : rahmen(v, 'APIC', apic(jpg)), popm = v === 2 ? null : rahmen(v, 'POPM', Buffer.from('a@b\0\xff', 'latin1'));
    const d = Buffer.concat([tag(v, [titelText(v, 'Alt'), txt(v, v === 2 ? 'TP1' : 'TPE1', 'Wer'), ...(popm ? [popm] : []), ...(bild ? [bild] : [])]), t2]);
    const n = ID3.schreiben(U(d), { felder: { titel: 'Ещё хочу – Ü', jahr: '2018', genre: 'Pop' } }), l = ID3.lesen(n);
    pruef(`ID3v2.${v}: schreiben, lesen, Tondaten unverändert`, l.felder.titel === 'Ещё хочу – Ü' && l.felder.jahr === '2018' && l.felder.interpret === 'Wer' && hash(n.subarray(ID3.tonAb(n))) === hash(t2) && l.version === Math.max(3, v), l);
    if (v > 2) pruef(`ID3v2.${v}: Cover und Bewertung bleiben`, l.rahmen.includes('POPM') && hash(l.bild.daten) === hash(jpg));
    const s = await ID3.sparsam(async (a, b) => n.subarray(a, b + 1), 300); pruef(`ID3v2.${v}: sparsames Lesen gleich`, s.felder.titel === l.felder.titel && s.felder.jahr === '2018' && s.bild === !!l.bild, s);
  }
  { const n = ID3.schreiben(U(t2), { felder: { titel: 'Neu' }, bild: { daten: U(jpg) } }), w = ID3.schreiben(n, { felder: { titel: '' }, bild: null }); pruef('Ohne Tag: Kopf entsteht; Leeren entfernt', ID3.lesen(n).felder.titel === 'Neu' && !!ID3.lesen(n).bild && !ID3.lesen(w)?.felder.titel && !ID3.lesen(w)?.bild); }
  for (const v of [3, 4]) { const lt = 'Zeile eins\nÜber zwei\n\nЕщё drei', d = Buffer.concat([tag(v, [titelText(v, 'Alt'), rahmen(v, 'APIC', apic(jpg))]), t2]), n = ID3.schreiben(U(d), { felder: { liedtext: lt.replace(/\n/g, '\r\n') } }), l = ID3.lesen(n), s = await ID3.sparsam(async (a, b) => n.subarray(a, b + 1), 300), o = ID3.schreiben(n, { felder: { liedtext: '' } });
    pruef(`ID3v2.${v}: Liedtext mit Zeilen, Cover bleibt, Leeren entfernt`, l.felder.liedtext === lt && !!l.bild && l.felder.titel === 'Alt' && s.text === true && !('liedtext' in s.felder) && !ID3.lesen(o).felder.liedtext && ID3.lesen(ID3.schreiben(n, { felder: { titel: 'Neu' } })).felder.liedtext === lt && hash(n.subarray(ID3.tonAb(n))) === hash(t2), [l.felder, s]); }
  { const v1 = Buffer.alloc(128); v1.write('TAG'); v1.write('Alt', 3); const d = Buffer.concat([tag(3, [titelText(3, 'Alt')]), t2, v1]), n = ID3.schreiben(U(d), { felder: { titel: 'Neu' } }); pruef('ID3v1 am Ende wird nachgezogen', Buffer.from(n.subarray(n.length - 125, n.length - 122)).toString() === 'Neu' && n.length - ID3.tonAb(n) === t2.length + 128); }

  /* ---------- OneDrive, das speichert ---------- */
  const D = new Map(); let z = 0; const neu = (id, name, eltern, inhalt) => D.set(id, { id, name, eltern, inhalt, v: ++z, c: ++z }); const APP = 'Rüb-Verwaltung App';
  neu('R', '', null); neu('APP', APP, 'R'); neu('KI', 'KI-Gedächtnis', 'APP'); neu('M', 'Musik', 'R'); neu('F', 'Fertig', 'M'); neu('TD', 'To Do', 'R'); neu('TM', 'Musik', 'TD'); neu('BE', 'Bearbeiten', 'TM');
  const lied = (t, i, c) => Buffer.concat([tag(3, [...(t ? [titelText(3, t)] : []), ...(i ? [txt(3, 'TPE1', i)] : []), ...(c ? [rahmen(3, 'APIC', apic(jpg))] : [])]), t2]);
  neu('L1', 'Fertiges Lied.mp3', 'F', lied('Fertiges Lied', 'Gruppe Eins', true)); neu('L2', 'Gruppe Zwei - Testlied (Official Video) ft. Gast Drei [ quelle.cc ].mp3', 'BE', t2); neu('L3', 'Gruppe Vier - Anderes Lied (Remix) (2019).mp3', 'BE', t2);
  neu('L4', 'PRIVAT Stimme.mp3', 'BE', t2); neu('B1', 'testlied.jpg', 'BE', jpg); neu('L5', 'Alt.wma', 'F', t2);
  const pfadZu = (p) => { let x = D.get('R'); for (const t of p.split('/').filter(Boolean)) { x = [...D.values()].find((y) => y.eltern === x.id && y.name === t); if (!x) return null; } return x; };
  const schreib = [], geholt = []; let stoerung = 0; const fremd = [];
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const raus = (x) => ({ id: x.id, name: x.name, eTag: `"e${x.v}"`, cTag: `"c${x.c}"`, size: x.inhalt?.length || 0, ...(x.inhalt ? { file: {} } : { folder: { childCount: 1 } }) });
  await ctx.route('https://login.microsoftonline.com/**', (r) => r.fulfill({ json: { access_token: 'schreib', refresh_token: 'y', expires_in: 3600 } }));
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const q = r.request(), m = q.method(), u = new URL(q.url()), json = (o, s = 200) => r.fulfill({ status: s, json: o }), p = decodeURIComponent(u.pathname).replace('/v1.0', '');
    if (p === '/$batch') return json({ responses: JSON.parse(q.postData()).requests.map((a) => { if (a.url.includes('/root/children')) return { id: a.id, status: 200, body: { value: [{ name: 'Musik' }, { name: 'To Do' }, { name: APP }] } }; const x = pfadZu((/root:\/([^?]*)/.exec(decodeURIComponent(a.url)) || [])[1] || ''); return x ? { id: a.id, status: 200, body: { ...raus(x), value: [] } } : { id: a.id, status: 404, body: {} }; }) });
    if (m !== 'GET') { schreib.push([m, p, q.headers()['if-match'] || '', q.headers().authorization]); if (stoerung && m === 'PUT' && p.includes('/items/')) { stoerung--; return json({}, 412); } }
    let g = /\/items\/([^/]+)(\/.*)?$/.exec(p), x, rest; if (g) { x = D.get(g[1]); rest = g[2] || ''; } else if ((g = /\/root:\/(.+?)(?::(\/.*))?$/.exec(p))) { x = pfadZu(g[1]); rest = g[2] || ''; } else return json({}, 404);
    if (rest === '/content' && m === 'PUT') {
      const inhalt = q.postDataBuffer(); if (x) { const im = q.headers()['if-match']; if (im && im !== `"e${x.v}"`) return json({}, 412); if (u.search.includes('fail')) return json({}, 409); x.inhalt = inhalt; x.v = ++z; x.c = ++z; return json(raus(x)); }
      const t = g[1].split('/'), name = t.pop(), e = pfadZu(t.join('/')); if (!e) return json({}, 404); neu('N' + ++z, name, e.id, inhalt); return json(raus(D.get([...D.keys()].pop())), 201);
    }
    if (!x) return json({}, 404);
    if (rest === '/children' && m === 'POST') { const o = JSON.parse(q.postData()); neu('N' + ++z, o.name, x.id); return json(raus([...D.values()].pop()), 201); }
    if (rest === '/children') return json({ value: [...D.values()].filter((y) => y.eltern === x.id).map(raus) });
    if (rest === '/contentStream') { geholt.push(x.id); const k = /bytes=(\d+)-(\d+)/.exec(q.headers().range || ''); if (!k) return r.fulfill({ status: 200, body: x.inhalt, contentType: 'application/octet-stream' }); const bis = Math.min(+k[2], x.inhalt.length - 1); return r.fulfill({ status: 206, body: x.inhalt.subarray(+k[1], bis + 1), headers: { 'content-range': `bytes ${k[1]}-${bis}/${x.inhalt.length}` } }); }
    if (m === 'PATCH') { const o = JSON.parse(q.postData()), n = o.name || x.name, e = o.parentReference?.id || x.eltern; if ([...D.values()].some((y) => y !== x && y.eltern === e && y.name === n)) return json({}, 409); x.name = n; x.eltern = e; x.v = ++z; return json(raus(x)); }
    return m === 'GET' && !rest ? json(raus(x)) : json({}, 404);
  });
  await ctx.route(/musicbrainz\.org|coverartarchive\.org/, (r) => { fremd.push(decodeURIComponent(r.request().url())); return r.request().url().includes('coverart') ? r.fulfill({ body: jpg, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { recordings: [{ title: 'Anderes Lied', 'first-release-date': '2019-05-01', 'artist-credit': [{ name: 'Gruppe Vier', joinphrase: ' ft. ' }, { name: 'Neun' }], releases: [{ id: 'rel', title: 'Das Album', media: [{ track: [{ number: '4' }] }] }] }] } }); });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'lese', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(700);

  /* ---------- Regeln ---------- */
  const R = await p.evaluate(() => { const r = RB_WERKSTATT.regeln; return { a: r.ausDateiname('Gruppe A - Lied Eins (Lyrics) ft. Gast B [ ezmp3.cc ].mp3'), b: r.ausDateiname('Name x Zweiter - Titel (Boris Mix) (Official Music Video).mp3'), c: r.ausDateiname('Nur Titel [ ezmp3.cc ].mp3'), d: r.ausDateiname('Eins feat. Zwei - Lied (2018).mp3'), e: r.musterLesen('%track%. %interpret% - %titel%', '03. Wer - Was.mp3'), f: r.musterSchreiben('%track% %titel%', { track: '3/12', titel: 'Was', name: 'x.mp3' }), g: r.feat('A ft. B'), h: r.GROSS.wort('über den wolken') }; });
  pruef('Dateiname → Titel, Interpret, Gast, Jahr', R.a.titel === 'Lied Eins' && R.a.interpret === 'Gruppe A feat. Gast B' && R.b.titel === 'Titel (Boris Mix)' && R.b.interpret === 'Name x Zweiter' && R.c.titel === 'Nur Titel' && !R.c.interpret && R.d.interpret === 'Eins feat. Zwei' && R.d.jahr === '2018' && R.d.titel === 'Lied', R);
  pruef('Muster, feat., Großschreibung', R.e.track === '03' && R.e.titel === 'Was' && R.f === '03 Was' && R.g === 'A feat. B' && R.h === 'Über Den Wolken', R);

  /* ---------- Werkstatt ---------- */
  const text = () => p.innerText('.mu-flaeche'), klick = async (s, ms = 500) => { await p.click(s); await p.waitForTimeout(ms); }, daten = (n) => JSON.parse(pfadZu(`${APP}/Musik/${n}.json`)?.inhalt.toString() || 'null');
  await p.evaluate(() => { location.hash = '#musik'; }); await p.waitForTimeout(800);
  pruef('Öffnen der Musik schreibt nichts', schreib.length === 0, schreib);
  await klick('[data-w="werkstatt"]', 1800); let t = await text();
  pruef('Unfertige aus „Musik“ und „To Do/Musik“, ohne PRIVAT', /Unfertig \(2\)/.test(t) && /Alle \(3\)/.test(t) && !/privat/i.test(t), t);
  pruef('Bestand und Gedächtnis im OneDrive', daten('bestand')?.lieder.L1.titel === 'Fertiges Lied' && daten('bestand').lieder.L1.bild === true && !daten('bestand').lieder.L4 && pfadZu(`${APP}/KI-Gedächtnis/Musik/Bestand.md`)?.inhalt.toString().includes('Unfertig: 2'), daten('bestand'));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-liste.png' });
  // Ein Lied: aus Dateiname, Cover aus dem Ordner, umbenennen
  await klick('[data-id="L2"]'); await klick('[data-t="name"]', 100);
  pruef('Formular aus Dateiname gefüllt', await p.inputValue('[data-feld="titel"]') === 'Testlied' && await p.inputValue('[data-feld="interpret"]') === 'Gruppe Zwei feat. Gast Drei');
  await klick('[data-ob="B1"]', 400); await p.fill('[data-feld="kommentar"]', 'Download'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-form.png' });
  await p.selectOption('[data-ordner]', { label: 'Musik/Fertig' }); await klick('[data-t="speichern"]', 1800);
  let l2 = D.get('L2'), i2 = ID3.lesen(U(l2.inhalt));
  pruef('Gespeichert: Tags, Cover, Name, Ordner; Tondaten gleich', i2?.felder.titel === 'Testlied' && i2.felder.kommentar === 'Download' && hash(i2.bild.daten) === hash(jpg) && l2.name === 'Testlied.mp3' && l2.eltern === 'F' && hash(U(l2.inhalt).subarray(ID3.tonAb(U(l2.inhalt)))) === hash(t2), [l2.name, i2?.felder]);
  pruef('Lied nur mit If-Match geschrieben, Schreib-Token getrennt', schreib.filter(([m, q]) => m === 'PUT' && q.includes('/items/')).every((s) => s[2] && s[3] === 'Bearer schreib') && await p.evaluate(() => JSON.parse(localStorage.getItem('rb.token')).access) === 'lese', schreib);
  t = await text(); pruef('Zurück in der Liste mit Ergebnis', t.includes('1 Lied gespeichert') && /Unfertig \(1\)/.test(t), t);
  pruef('Protokoll mit alten Werten', daten('protokoll').eintraege[0].vorher.name.startsWith('Gruppe Zwei') && daten('protokoll').eintraege[0].nachher.titel === 'Testlied', daten('protokoll'));
  await klick('[data-t="zurueck"]', 1800); l2 = D.get('L2');
  pruef('Zurücknehmen stellt Name, Ordner und Tags wieder her', l2.name.startsWith('Gruppe Zwei') && l2.eltern === 'BE' && !ID3.lesen(U(l2.inhalt))?.felder.titel && !ID3.lesen(U(l2.inhalt))?.bild, [l2.name, l2.eltern]);
  // Internet
  await klick('[data-id="L3"]'); await klick('[data-t="netz"]', 100); pruef('Ohne Tippen auf „Suchen“ geht nichts ins Internet', fremd.length === 0); await klick('[data-los]', 400); await klick('[data-n="0"]', 700);
  pruef('MusicBrainz füllt Felder und Cover', await p.inputValue('[data-feld="album"]') === 'Das Album' && await p.inputValue('[data-feld="interpret"]') === 'Gruppe Vier feat. Neun' && (await text()).includes('Cover aus dem Internet') && fremd.length === 2, fremd);
  stoerung = 1; const v3 = D.get('L3').inhalt; await klick('[data-t="speichern"]', 1200);
  pruef('Konflikt: Meldung, Datei unverändert, Formular bleibt', (await text()).includes('inzwischen woanders geändert') && D.get('L3').inhalt === v3 && await p.locator('[data-feld="titel"]').count() === 1, await text());
  await klick('[data-t="ab"]');
  // Aktionen für mehrere
  await p.check('[data-alle]'); await klick('[data-t="aktionen"]'); t = await text(); pruef('Aktion mit Vorschau', t.includes('Testlied') && t.includes('Anderes Lied (Remix)') && t.includes('2 von 2'), t);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-aktion.png' });
  await klick('.mu-innen [data-los]', 1800); pruef('Aktion schreibt alle', ID3.lesen(U(D.get('L3').inhalt))?.felder.jahr === '2019' && ID3.lesen(U(D.get('L2').inhalt))?.felder.interpret === 'Gruppe Zwei feat. Gast Drei');
  // Vorschläge von Claude
  const ordM = pfadZu(`${APP}/Musik`); neu('V', 'vorschlaege.json', ordM.id, Buffer.from(JSON.stringify({ format: 'rueb-musik-vorschlaege', version: 1, vorschlaege: [{ lied: D.get('L3').name, felder: { titel: 'Anderes Lied (Remix)', genre: 'Dance' }, name: 'Anderes Lied (Remix)', cover: { id: 'B1' }, von: 'Claude', status: 'open' }, { id: 'L3', lied: D.get('L3').name, felder: { genre: 'Dance', boese: 'x' }, playlists: ['Sport'], name: 'Anderes Lied (Remix)', cover: { datei: 'Testlied.jpg' }, von: 'Claude', eigenes: 1 }] })));
  await p.goto('http://localhost:8780/?neu#musik'); await p.waitForTimeout(900); await klick('[data-w="werkstatt"]', 1200); await klick('[data-art="vorschlag"]', 300); t = await text();
  pruef('Vorschlag sichtbar mit alt → neu', /Vorschläge \(1\)/.test(t) && t.includes('Dance'), t); await klick('[data-ja]', 2000); const v = daten('vorschlaege').vorschlaege;
  pruef('Vorschlag übernommen und vermerkt, fremde Felder bleiben', v[1].status === 'übernommen' && v[1].eigenes === 1 && D.get('L3').name === 'Anderes Lied (Remix).mp3' && ID3.lesen(U(D.get('L3').inhalt)).felder.genre === 'Dance' && !!ID3.lesen(U(D.get('L3').inhalt)).bild, v);
  pruef('Vorschlag legt in Playlist', daten('sammlung')?.playlists[0]?.name === 'Sport' && daten('sammlung').playlists[0].lieder.join() === 'L3', daten('sammlung'));
  // Playlists im Formular
  await klick('[data-art="alle"]', 300); const vorher = D.get('L2').inhalt, name2 = D.get('L2').name; await klick('[data-id="L2"]'); pruef('Formular bietet Sport und Karaoke', await p.locator('[data-plname]').evaluateAll((l) => l.map((x) => x.dataset.plname + x.checked).join()) === 'Sportfalse,Karaokefalse');
  await p.check('[data-plname="Karaoke"]'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-playlist.png', fullPage: true }); await klick('[data-t="speichern"]', 1200); let pl = daten('sammlung').playlists;
  pruef('Nur Playlist gewählt: gespeichert, Musikdatei unberührt', pl.find((x) => x.name === 'Karaoke')?.lieder.join() === 'L2' && D.get('L2').inhalt === vorher && D.get('L2').name === name2, pl);
  await p.check('[data-wahl="L2"]'); await p.check('[data-wahl="L3"]'); await klick('[data-t="tags"]'); pruef('Mehrere: teils enthalten = Strich', await p.locator('[data-plname="Sport"]').evaluate((x) => x.indeterminate) && await p.locator('[data-plname="Karaoke"]').evaluate((x) => x.indeterminate));
  await p.click('[data-plname="Sport"]'); if (!await p.isChecked('[data-plname="Sport"]')) await p.click('[data-plname="Sport"]'); await p.check('[data-plname="Karaoke"]'); await p.uncheck('[data-plname="Karaoke"]'); await p.fill('[data-plneu]', 'karaoke'); await p.fill('[data-plneu]', 'Autofahrt'); await klick('[data-t="speichern"]', 1200); pl = daten('sammlung').playlists; const inPl = (n) => pl.filter((x) => x.name === n).map((x) => x.lieder.join()).join('|');
  pruef('Mehrere: hinein, heraus, neue Playlist', inPl('Sport') === 'L3,L2' && inPl('Karaoke') === '' && inPl('Autofahrt') === 'L2,L3', pl);
  pruef('Playlists stehen im Gedächtnis', pfadZu(`${APP}/KI-Gedächtnis/Musik/Bestand.md`).inhalt.toString().includes('- Sport (2): Anderes Lied (Remix) – '));
  await p.fill('.mu input[type="search"]', 'autofahrt'); await p.waitForTimeout(300); pruef('Filter findet Playlist', await p.locator('.mw-lied').count() === 2); await p.fill('.mu input[type="search"]', ''); await p.waitForTimeout(250);
  // Bibliothek
  await p.keyboard.press('Escape'); await p.waitForTimeout(700); geholt.length = 0; await klick('[data-w="suche"]'); await p.fill('.mu input[type="search"]', 'gruppe dance'); await p.waitForFunction(() => document.querySelectorAll('[data-spiel]').length === 1, null, { timeout: 5000 }).catch(() => {});
  pruef('Suche über alle Felder', await p.locator('[data-spiel]').count() === 1, await text()); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-suche.png' }); await klick('[data-herz="L3"]', 900); pruef('Liebling gespeichert', daten('sammlung')?.lieblinge[0] === 'L3', daten('sammlung'));
  await klick('[data-spiel="L3"]', 900); pruef('Spielt aus der Suche, Titel aus dem Bestand', (await p.innerText('.mu-spieler .mu-titel')) === 'Anderes Lied (Remix)' && (await p.evaluate(() => RB_MUSIK.stand().i)) === 0);
  await klick('[data-mehr="L3"]'); await p.fill('[data-neu]', 'Fahrt'); await klick('[data-t="anlegen"]', 900); pruef('Playlist angelegt', daten('sammlung').playlists.find((x) => x.name === 'Fahrt')?.lieder[0] === 'L3' && daten('sammlung').lieblinge.length === 1, daten('sammlung'));
  pruef('Tagessicherung der Sammlung', [...D.values()].some((x) => /^sammlung-\d{4}/.test(x.name)));
  await p.goto('http://localhost:8780/?pl#musik'); await p.waitForTimeout(1000); await klick('.mw [data-p]:has-text("Sport")', 700); pruef('Playlist direkt auf der Musik-Startseite', await p.locator('[data-spiel]').count() === 2, await text()); await klick('[data-a=""]', 900); pruef('Playlist spielt ganz', (await p.evaluate(() => RB_MUSIK.stand().namen.length)) === 2);
  // C223: leere Playlist anlegen, dann aus allen Liedern an- und abwählen
  { const S = (n) => daten('sammlung').playlists.find((x) => x.name === n), musik = () => ['L1', 'L2', 'L3'].map((i) => D.get(i).v).join(), vor = musik(), haken = (id) => p.isChecked(`[data-lied="${id}"]`), such = async (s) => { await p.fill('.mw input[type="search"]', s); await p.waitForTimeout(300); };
    await p.goto('http://localhost:8780/?leer#musik'); await p.waitForTimeout(900); await klick('[data-w="listen"]', 600); await p.fill('[data-plname-neu]', 'sport'); await klick('.mw form button'); pruef('Doppelter Name wird abgelehnt', (await text()).includes('gibt es schon') && daten('sammlung').playlists.filter((x) => /^sport$/i.test(x.name)).length === 1);
    await p.fill('[data-plname-neu]', 'Leer'); await klick('.mw form button', 1200); pruef('Leere Playlist angelegt, Auswahl mit allen Liedern offen', S('Leer')?.lieder.length === 0 && await p.locator('[data-lied]').count() === 3 && await p.locator('[data-lied]:checked').count() === 0, await text());
    await such('gruppe vier'); pruef('Auswahl durchsuchen', await p.locator('[data-lied]').count() === 1); await p.check('[data-lied="L3"]'); await such(''); await p.check('[data-lied="L1"]'); pruef('Haken bleiben beim Suchen', await haken('L3') && await haken('L1') && (await text()).includes('2 ausgewählt'), await text());
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-auswahl.png' }); pruef('Vor „Speichern“ nichts geschrieben', S('Leer').lieder.length === 0);
    await p.keyboard.press('Escape'); await p.waitForTimeout(600); pruef('Zurück führt in die leere Playlist', (await text()).includes('noch leer'), await text()); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-leer.png' });
    await klick('[data-auswahl]', 600); pruef('Nicht gespeicherte Haken sind noch da', await haken('L3') && (await text()).includes('noch nicht gespeichert')); await klick('[data-t="speichern"]', 1300);
    pruef('Gespeichert in Tipp-Reihenfolge, zurück in der Playlist', S('Leer').lieder.join() === 'L3,L1' && await p.locator('[data-spiel]').count() === 2, S('Leer')); pruef('Neue Playlist im Gedächtnis', pfadZu(`${APP}/KI-Gedächtnis/Musik/Bestand.md`).inhalt.toString().includes('- Leer (2)'));
    await klick('[data-auswahl]', 600); await klick('[data-nur="1"]', 200); pruef('Nur Ausgewählte zeigen', await p.locator('[data-lied]').count() === 2); await klick('[data-nur=""]', 200); await p.uncheck('[data-lied="L3"]'); await p.check('[data-lied="L2"]');
    stoerung = 0; await ctx.route('**/root:/**/sammlung.json:/content*', (r) => (r.request().method() === 'PUT' ? r.fulfill({ status: 403, json: { error: { message: 'gesperrt' } } }) : r.fallback()), { times: 20 }); await klick('[data-t="speichern"]', 1500); pruef('Fehler beim Speichern: Meldung, Haken bleiben', (await text()).includes('Nicht gespeichert') && !await haken('L3') && await haken('L2') && S('Leer').lieder.join() === 'L3,L1', await text()); await ctx.unroute('**/root:/**/sammlung.json:/content*');
    await klick('[data-t="speichern"]', 1300); pruef('Abwählen und Dazuwählen in einem Zug', S('Leer').lieder.join() === 'L1,L2', S('Leer'));
    await klick('[data-auswahl]', 600); await such('gruppe zwei'); await p.uncheck('[data-alle]'); await such(''); await p.check('[data-lied="L3"]'); pruef('„Alle Treffer“ wirkt nur auf die Treffer', await haken('L1') && !await haken('L2')); await klick('[data-t="ab"]', 600); await klick('[data-auswahl]', 600); pruef('Abbrechen verwirft', S('Leer').lieder.join() === 'L1,L2' && await haken('L2') && !await haken('L3'));
    pruef('Playlists ändern keine Musikdatei', musik() === vor); }
  await p.goto('http://localhost:8780/?weiter#musik'); await p.waitForTimeout(900); await klick('[data-w="listen"]', 600);
  // Liedtext: eintragen, umschalten, mitlaufen
  await p.keyboard.press('Escape'); await p.waitForTimeout(500); await klick('[data-w="suche"]', 600); await klick('[data-mehr="L3"]'); await klick('[data-t="tags"]'); await p.waitForFunction(() => !document.querySelector('textarea[data-feld="liedtext"]').disabled, null, { timeout: 5000 });
  await p.fill('textarea[data-feld="liedtext"]', '[ar:Wer]\n[00:00.00]Erste Beispielzeile\n[00:01.00]Zweite Beispielzeile'); if (process.env.SHOT) { await p.locator('.mw textarea').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SHOT + '-textfeld.png' }); } await klick('[data-t="speichern"]', 1500);
  const l3 = ID3.lesen(U(D.get('L3').inhalt)); pruef('Liedtext in der MP3, Cover bleibt', l3.felder.liedtext?.includes('Zweite Beispielzeile') && !!l3.bild && hash(U(D.get('L3').inhalt).subarray(ID3.tonAb(U(D.get('L3').inhalt)))) === hash(t2), l3.felder);
  pruef('Liedtext nicht in Bestand, Protokoll oder Gedächtnis', daten('bestand').lieder.L3.text === true && ![...D.values()].some((x) => /\.(json|md)$/.test(x.name) && x.inhalt?.toString().includes('Beispielzeile')) && daten('protokoll').eintraege.at(-1).nachher.liedtext === 'Liedtext', daten('protokoll').eintraege.at(-1));
  await p.goto('http://localhost:8780/?lt#musik'); await p.waitForTimeout(900); await klick('[data-w="suche"]', 600); await p.fill('.mu input[type="search"]', ''); await p.waitForTimeout(300); await klick('[data-spiel="L3"]', 700); await klick('.mu-oeffnen', 500);
  const sicht = () => p.evaluate(() => ({ text: !document.querySelector('.mu-text').hidden, cover: !document.querySelector('.mu-voll .mu-cover').hidden, knopf: document.querySelector('[data-text]').textContent, zeilen: [...document.querySelectorAll('.mu-text p')].map((x) => x.textContent) }));
  let si = await sicht(); pruef('Großansicht beginnt mit dem Cover', si.cover && !si.text && si.knopf === 'Liedtext', si); await klick('[data-text]', 900); si = await sicht();
  pruef('Umschalten zeigt den Text ohne Zeitangaben', si.text && !si.cover && si.knopf === 'Cover' && si.zeilen.join('|') === 'Erste Beispielzeile|Zweite Beispielzeile', si);
  await p.waitForFunction(() => document.querySelector('.mu-text [aria-current]')?.textContent === 'Zweite Beispielzeile', null, { timeout: 6000 }).catch(() => {}); pruef('Zeile läuft mit', await p.locator('.mu-text [aria-current]').innerText().catch(() => '') === 'Zweite Beispielzeile'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-mitsingen.png' });
  await p.evaluate(() => RB_MUSIK.starten([{ id: 'L1', name: 'Fertiges Lied.mp3', size: 1, file: {} }], 0)); await p.waitForTimeout(1200); si = await sicht(); pruef('Nächstes Lied ohne Text: Hinweis, nie der alte Text', si.text && si.zeilen.length === 1 && si.zeilen[0].includes('noch kein Text'), si);
  await klick('[data-text]', 300); si = await sicht(); pruef('Zurück zum Cover', si.cover && !si.text, si);
  await p.setViewportSize({ width: 1400, height: 900 }); await p.goto('http://localhost:8780/?breit#musik'); await p.waitForTimeout(900); await klick('[data-w="werkstatt"]', 1200); await klick('[data-art="alle"]', 300);
  pruef('Breiter Bildschirm: Tabelle mit Sortierung', await p.locator('.mw-tab tbody tr').count() === 3); await klick('[data-nach="interpret"]', 200); pruef('Sortiert, leere Felder zuerst', (await p.locator('.mw-tab tbody tr').evaluateAll((l) => l.map((x) => x.dataset.id).join())) === 'L1,L3,L2'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-tabelle.png' });
  pruef('PRIVAT nie abgerufen oder geschrieben', !geholt.includes('L4') && !schreib.some((s) => s[1].includes('L4'))); pruef('Nichts gelöscht', !schreib.some((s) => s[0] === 'DELETE')); pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'MUSIK-WERKSTATT: BESTANDEN' : 'MUSIK-WERKSTATT: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ABBRUCH', e.message.slice(0, 800)); process.exit(1); });
