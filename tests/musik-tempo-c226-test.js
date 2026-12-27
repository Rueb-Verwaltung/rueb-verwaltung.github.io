// C226: Vorschläge übernehmen – Stand in der Fußleiste, Anhalten, mehrere Lieder gleichzeitig, Abbruch, 429, hängendes Cover, gleicher Zielname, Zurücknehmen.
// Nachgestelltes OneDrive mit künstlicher Verzögerung, das wirklich speichert; alle Namen erfunden. Start: Testserver auf 8780, dann node tests/musik-tempo-c226-test.js (braucht ffmpeg)
// Nur messen: MESSEN=1 (ADRESSE=http://localhost:… misst eine andere Fassung), einzelne Fälle: NUR=Wort. Bilder: SHOT=Pfadanfang
const { chromium } = require('playwright'), crypto = require('crypto');
const { farbe, ton, tag, apic, rahmen, titelText } = require('./musik-hilfe.js'), ID3 = require('../id3.js');
const ADRESSE = process.env.ADRESSE || 'http://localhost:8780', hash = (b) => crypto.createHash('sha1').update(b).digest('hex'), U = (b) => new Uint8Array(b), warte = (ms) => new Promise((f) => setTimeout(f, ms));
const jpg = farbe('a.jpg', 'red'), altJpg = farbe('b.jpg', 'blue'), laut = ton(2), APP = 'Rüb-Verwaltung App', FERTIG = 'Musik/Fertig', mb = (n) => `${String(n).padStart(8, '0')}-2222-3333-4444-555555555555`;
let ok = true; const pruef = (wo) => (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + wo + ': ' + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)?.slice(0, 900)); } };

/* Eine Welt für sich: n Lieder in „To Do/Musik“, je ein Vorschlag aus vorschlag(i) (null = keiner) */
async function welt(b, { n, vorschlag, mitCover = () => false, breite = 1400, hoehe = 900, dauer = {} }) {
  const D = new Map(); let z = 0; const neu = (id, name, eltern, inhalt) => D.set(id, { id, name, eltern, inhalt, v: ++z });
  neu('R', '', null); neu('APP', APP, 'R'); neu('KI', 'KI-Gedächtnis', 'APP'); neu('AM', 'Musik', 'APP'); neu('M', 'Musik', 'R'); neu('F', 'Fertig', 'M'); neu('TD', 'To Do', 'R'); neu('TM', 'Musik', 'TD');
  const id = (i) => 'S' + String(i).padStart(2, '0'), ids = [...Array(n)].map((_, i) => id(i));
  ids.forEach((s, i) => neu(s, `Stück ${s}.mp3`, 'TM', Buffer.concat([tag(3, [titelText(3, 'Alt ' + s), ...(mitCover(i) ? [rahmen(3, 'APIC', apic(altJpg))] : [])]), laut])));
  neu('V', 'vorschlaege.json', 'AM', Buffer.from(JSON.stringify({ format: 'rueb-musik-vorschlaege', version: 1, vorschlaege: ids.map((s, i) => [s, vorschlag(i, s)]).filter(([, v]) => v).map(([s, v]) => ({ id: s, lied: `Stück ${s}.mp3`, status: 'offen', ...v })) })));
  const w = { D, ids, id, log: [], cover: [], jetzt: { lied: 0, json: 0 }, hoechst: { lied: 0, json: 0 }, eingriff: null, coverTat: null, dauer: { lesen: 5, laden: 40, hoch: 60, um: 20, json: 15, cover: 100, ...dauer } };
  const pfadZu = (p) => { let x = D.get('R'); for (const t of p.split('/').filter(Boolean)) { x = [...D.values()].find((y) => y.eltern === x.id && y.name === t); if (!x) return null; } return x; };
  const raus = (x) => ({ id: x.id, name: x.name, eTag: `"e${x.v}"`, cTag: `"c${x.v}"`, size: x.inhalt?.length || 0, ...(x.inhalt ? { file: {} } : { folder: { childCount: 1 } }) });
  const ctx = await b.newContext({ viewport: { width: breite, height: hoehe }, serviceWorkers: 'block' });
  await ctx.route('https://login.microsoftonline.com/**', (r) => r.fulfill(w.abgemeldet ? { status: 400, json: { error: 'invalid_grant' } } : { json: { access_token: 'schreib', refresh_token: 'y', expires_in: 3600 } }));
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const q = r.request(), m = q.method(), u = new URL(q.url()), json = (o, s = 200) => r.fulfill({ status: s, json: o }).catch(() => {}), p = decodeURIComponent(u.pathname).replace('/v1.0', '');
    if (p === '/$batch') return json({ responses: JSON.parse(q.postData()).requests.map((a) => { if (a.url.includes('/root/children')) return { id: a.id, status: 200, body: { value: [{ name: 'Musik' }, { name: 'To Do' }, { name: APP }] } }; const x = pfadZu((/root:\/([^?]*)/.exec(decodeURIComponent(a.url)) || [])[1] || ''); return x ? { id: a.id, status: 200, body: { ...raus(x), value: [] } } : { id: a.id, status: 404, body: {} }; }) });
    let g = /\/items\/([^/]+)(\/.*)?$/.exec(p), x, rest; if (g) { x = D.get(g[1]); rest = g[2] || ''; } else if ((g = /\/root:\/(.+?)(?::(\/.*))?$/.exec(p))) { x = pfadZu(g[1]); rest = g[2] || ''; } else return json({}, 404);
    const e = { t: Date.now(), m, id: x?.id, was: g[1], rest, bereich: q.headers().range }; w.log.push(e); const fertig = () => { e.bis = Date.now(); };
    const eingriff = await w.eingriff?.(r, e); if (eingriff) return;
    if (rest === '/content' && m === 'PUT') {
      const art = /^S\d/.test(x?.id || '') ? 'lied' : 'json', inhalt = q.postDataBuffer(), im = q.headers()['if-match']; w.hoechst[art] = Math.max(w.hoechst[art], ++w.jetzt[art]); await warte(art === 'lied' ? w.dauer.hoch : w.dauer.json); w.jetzt[art]--; fertig();
      if (x) { if (im && im !== `"e${x.v}"`) return json({}, 412); if (!im && !/\.md$/.test(g[1])) return json({}, 409); x.inhalt = inhalt; x.v = ++z; return json(raus(x)); }
      const t = g[1].split('/'), name = t.pop(), o = pfadZu(t.join('/')); if (!o) return json({}, 404); const n = 'N' + ++z; neu(n, name, o.id, inhalt); return json(raus(D.get(n)), 201);
    }
    if (!x) return json({}, 404);
    if (rest === '/children' && m === 'POST') { const o = JSON.parse(q.postData()), n = 'N' + ++z; neu(n, o.name, x.id); return json(raus(D.get(n)), 201); }
    if (rest === '/children') return json({ value: [...D.values()].filter((y) => y.eltern === x.id).map(raus) });
    if (rest === '/contentStream') { const k = /bytes=(\d+)-(\d+)/.exec(e.bereich || ''); if (!k) { if (/^S\d/.test(x.id)) await warte(w.dauer.laden); fertig(); return r.fulfill({ status: 200, body: x.inhalt, contentType: 'application/octet-stream' }).catch(() => {}); } const bis = Math.min(+k[2], x.inhalt.length - 1); return r.fulfill({ status: 206, body: x.inhalt.subarray(+k[1], bis + 1), headers: { 'content-range': `bytes ${k[1]}-${bis}/${x.inhalt.length}` } }).catch(() => {}); }
    if (m === 'PATCH') { const o = JSON.parse(q.postData()), n = o.name || x.name, el = o.parentReference?.id || x.eltern; await warte(w.dauer.um); fertig(); if ([...D.values()].some((y) => y !== x && y.eltern === el && y.name.toLowerCase() === n.toLowerCase())) return json({}, 409); x.name = n; x.eltern = el; x.v = ++z; return json(raus(x)); }
    if (m === 'GET' && !rest) { await warte(w.dauer.lesen); fertig(); return json(raus(x)); } return json({}, 404);
  });
  await ctx.route(/coverartarchive\.org/, async (r) => { const k = /release\/([^/]+)/.exec(r.request().url())[1]; w.cover.push(k); if (await w.coverTat?.(r, k, w.cover.filter((x) => x === k).length)) return; await warte(w.dauer.cover); r.fulfill({ body: jpg, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' } }).catch(() => {}); });
  const p = w.p = await ctx.newPage(); w.fehler = []; p.on('pageerror', (e) => w.fehler.push(e.message)); p.on('dialog', (d) => d.accept()); w.ladungen = 0; p.on('load', () => w.ladungen++);
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'lese', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  w.daten = (n) => JSON.parse(pfadZu(`${APP}/Musik/${n}.json`)?.inhalt.toString() || 'null'); w.tags = (s) => ID3.lesen(U(D.get(s).inhalt)); w.status = (s) => w.daten('vorschlaege').vorschlaege.find((x) => x.id === s)?.status;
  w.uebernommen = () => w.daten('vorschlaege').vorschlaege.filter((x) => x.status === 'übernommen').map((x) => x.id); w.tonGleich = () => ids.every((s) => hash(U(D.get(s).inhalt).subarray(ID3.tonAb(U(D.get(s).inhalt)))) === hash(laut));
  w.liste = async () => { await p.click('[data-w="werkstatt"]'); await p.waitForSelector('[data-art="vorschlag"]', { timeout: 30000 }); await p.click('[data-art="vorschlag"]'); await p.waitForSelector('[data-ja]'); };
  w.auf = async () => { await p.goto(ADRESSE + '/#musik'); await p.waitForSelector('[data-w="werkstatt"]', { timeout: 20000 }); await w.liste(); };
  // Text eines Elements, nur wenn es ohne Scrollen ganz im sichtbaren Ausschnitt liegt und nichts darüber liegt
  w.sicht = (s) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && r.height > 0 && (e.contains(x) || x?.contains(e)) ? e.textContent.trim() : null; }, s);
  w.bis = (f, a, ms = 40000) => p.waitForFunction(f, a, { timeout: ms, polling: 50 }).then(() => true, () => false); w.ende = (ms) => w.bis(() => !document.querySelector('.mw-lauf') && /^\d+ Lied/.test(document.querySelector('.mw-meldung')?.textContent || ''), null, ms);
  w.text = () => p.innerText('.mw-meldung'); w.stand = () => p.evaluate(() => +(/^(\d+) von/.exec(document.querySelector('.mw-lauf [role=status]')?.textContent || '') || [])[1]); w.zu = () => ctx.close(); return w;
}

const FAELLE = {
  async Laptop(b, pr) {
    const N = 44, w = await welt(b, { n: N, mitCover: (i) => i % 4 === 0, vorschlag: (i, s) => ({ felder: { titel: 'Neu ' + s }, name: 'Neu ' + s, cover: { mb: mb(i % 3) }, ziel: FERTIG, playlists: ['Sport'] }), dauer: { hoch: 250, laden: 100 } }), { p } = w;
    await w.auf(); pr('vor dem Übernehmen kein Cover geladen', w.cover.length === 0, w.cover); await p.evaluate(() => document.querySelectorAll('.mw-gruppe details').forEach((d) => { d.open = true; }));
    await p.evaluate(() => { const f = document.querySelector('.mu-flaeche'); f.scrollTop = 900; }); const vorher = await p.evaluate(() => document.querySelector('.mu-flaeche').scrollTop);
    await p.click('[data-ja]'); await warte(60); const s0 = await w.sicht('.mw-lauf [role=status]'), roll = await p.evaluate(() => document.querySelector('.mu-flaeche').scrollTop);
    pr('sofort nach dem Tippen steht der Stand sichtbar in der Fußleiste', s0 === `0 von ${N} gespeichert`, s0); pr('die Liste springt nicht weg', vorher > 500 && Math.abs(roll - vorher) < 60, [vorher, roll]);
    pr('Knöpfe der Leiste weg, Rest gesperrt, Anhalten bedienbar', await p.evaluate(() => !document.querySelector('[data-ja]').offsetParent && !!document.querySelector('.mw-gruppe').closest('[inert]') && !document.querySelector('[data-halt]').closest('[inert]')) && (await warte(800), await p.isEnabled('[data-halt]')));
    await w.bis(() => +(/^(\d+)/.exec(document.querySelector('.mw-lauf [role=status]')?.textContent || '') || [])[1] >= 5); const s1 = await w.sicht('.mw-lauf [role=status]'), balken = await p.evaluate(() => document.querySelector('.mw-balken i').getBoundingClientRect().width / document.querySelector('.mw-balken').getBoundingClientRect().width);
    pr('Zähler und Balken laufen mit', /^\d+ von 44 gespeichert$/.test(s1 || '') && balken > 0.05 && balken < 1, [s1, balken]);
    pr('Schließen wird gewarnt', await p.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })))); const l = w.ladungen; await p.evaluate(() => RB_UPDATE.aktualisieren()); const man = await p.evaluate(() => RB_UPDATE.manuell()); await warte(300);
    pr('Neu laden unterbleibt beim Speichern, mit Hinweis', w.ladungen === l && man === false && await p.evaluate(() => document.getElementById('rb-neu-meldung')?.textContent.includes('Es werden noch Lieder gespeichert')), [w.ladungen, l, man]); await p.evaluate(() => document.getElementById('rb-neu-meldung')?.remove());
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-laptop-lauf.png' });
    // Weggehen und zurückkommen
    await p.click('[data-zu]'); await p.waitForSelector('[data-w="werkstatt"]'); await p.click('[data-w="werkstatt"]'); pr('zurück in der Ansicht: Stand ist wieder da', await w.bis(() => /von 44/.test(document.querySelector('.mw-lauf [role=status]')?.textContent || ''), null, 5000)); pr('fertig, Meldung ohne Scrollen zu sehen', await w.ende() && /^44 Lieder gespeichert\.$/.test(await w.sicht('.mw-meldung') || ''), await p.innerText('.mu-flaeche').then((t) => t.slice(0, 300)));
    pr('alle Lieder geschrieben, Tondaten gleich', w.ids.every((s) => w.tags(s).felder.titel === 'Neu ' + s && hash(w.tags(s).bild.daten) === hash(jpg) && w.D.get(s).name === `Neu ${s}.mp3` && w.D.get(s).eltern === 'F') && w.tonGleich());
    pr('mehrere Lieder gleichzeitig, höchstens 4', w.hoechst.lied >= 3 && w.hoechst.lied <= 4, w.hoechst); pr('gleiches Cover nur einmal geladen', w.cover.length === 3 && new Set(w.cover).size === 3, w.cover); pr('Bestand, Protokoll, Status nie gleichzeitig geschrieben', w.hoechst.json === 1, w.hoechst);
    const puts = (n) => w.log.filter((x) => x.m === 'PUT' && x.was.endsWith(n)).length; pr('in kleinen Schritten vermerkt', w.uebernommen().length === N && puts('vorschlaege.json') >= 2 && puts('protokoll.json') === puts('vorschlaege.json') && w.daten('protokoll').eintraege.length === N && w.daten('sammlung').playlists[0].lieder.length === N, [puts('vorschlaege.json'), puts('protokoll.json')]);
    pr('danach keine Warnung mehr', await p.evaluate(() => dispatchEvent(new Event('beforeunload', { cancelable: true })))); pr('alte Cover liegen nicht im Arbeitsspeicher, gleiche nur einmal', await p.evaluate(async () => { const n = (await caches.keys()).filter((k) => k.startsWith('musik-alt-')); return n.length === 1 && (await (await caches.open(n[0])).keys()).length === 1; }));
    await p.click('[data-t="zurueck"]'); await warte(60); pr('Zurücknehmen zeigt den Stand an derselben Stelle', /^\d+ von 44 zurückgenommen$/.test(await w.sicht('.mw-lauf [role=status]') || '')); await w.bis(() => /^44 Lieder zurückgenommen/.test(document.querySelector('.mw-meldung')?.textContent || ''));
    pr('Zurücknehmen gilt für den ganzen Lauf, mit alten Covern', w.ids.every((s, i) => w.tags(s).felder.titel === 'Alt ' + s && (i % 4 ? !w.tags(s).bild : hash(w.tags(s).bild.daten) === hash(altJpg)) && w.D.get(s).name === `Stück ${s}.mp3` && w.D.get(s).eltern === 'TM') && w.tonGleich(), await w.text()); pr('Zwischenspeicher der alten Cover ist wieder leer', await p.evaluate(async () => !(await caches.keys()).some((k) => k.startsWith('musik-alt-')))); return w;
  },
  async Handy(b, pr) {
    const w = await welt(b, { n: 14, breite: 390, hoehe: 700, vorschlag: (i, s) => ({ felder: { titel: 'Neu ' + s }, ...(i === 3 ? { cover: { mb: mb(9) } } : {}) }), dauer: { hoch: 200 } }), { p } = w; w.coverTat = (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }).then(() => true);
    await w.auf(); await p.evaluate(() => { const f = document.querySelector('.mu-flaeche'); f.scrollTop = f.scrollHeight; }); await p.click('[data-ja]'); await warte(60); pr('sofort sichtbar', (await w.sicht('.mw-lauf [role=status]')) === '0 von 14 gespeichert'); if (process.env.SHOT) { await warte(900); await p.screenshot({ path: process.env.SHOT + '-handy-lauf.png' }); }
    await w.ende(); const t = await w.sicht('.mw-meldung'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-handy-ende.png' }); pr('Fehler am Ende ohne Scrollen zu sehen, als „alert“', /^13 Lieder gespeichert\. Nicht ganz geklappt: Stück S03\.mp3 \(Cover: Dort gibt es kein Bild\.\)/.test(t || '') && await p.getAttribute('.mw-meldung', 'role') === 'alert', t);
    pr('am Handy höchstens 2 gleichzeitig', w.hoechst.lied === 2, w.hoechst); pr('Lied ohne Cover bleibt unverändert und offen', w.status('S03') === 'offen' && w.tags('S03').felder.titel === 'Alt S03'); return w;
  },
  async Anhalten(b, pr) {
    const w = await welt(b, { n: 30, vorschlag: (i, s) => ({ felder: { titel: 'Neu ' + s } }), dauer: { hoch: 300 } }), { p } = w; await w.auf(); await p.click('[data-ja]'); await w.bis(() => +(/^(\d+)/.exec(document.querySelector('.mw-lauf [role=status]')?.textContent || '') || [])[1] >= 5);
    await p.click('[data-halt]'); const begonnen = w.log.filter((x) => x.m === 'GET' && !x.rest && /^S\d/.test(x.id || '')).length; pr('sagt, dass es anhält', /Hält an/.test(await p.innerText('.mw-lauf').catch(() => 'Hält an'))); await w.ende(); const t = await w.text(), f = w.uebernommen(), geschrieben = w.ids.filter((s) => w.tags(s).felder.titel.startsWith('Neu'));
    pr('laufende Lieder werden fertig, kein neues beginnt', f.length === begonnen && f.length < 30 && f.length >= 5, [f.length, begonnen]); pr('geschrieben = übernommen, Rest offen', f.join() === geschrieben.join() && t === `${f.length} Lieder gespeichert. Angehalten, ${30 - f.length} Lieder stehen noch aus.`, [f, geschrieben, t]);
    await p.click('[data-ja]'); await warte(200); await w.ende(); pr('danach geht es mit dem Rest weiter', w.uebernommen().length === 30 && w.daten('protokoll').eintraege.length === 30); return w;
  },
  async Offline(b, pr) {
    const w = await welt(b, { n: 40, vorschlag: (i, s) => ({ felder: { titel: 'Neu ' + s } }), dauer: { hoch: 100 } }), { p } = w; await w.auf(); await p.evaluate(() => { RB_BESTAND.FRISTEN.wieder = 300; RB_BESTAND.FRISTEN.ohneNetz = 1500; }); let weg = false; w.eingriff = async (r) => { if (weg) { await r.abort(); return true; } };
    await p.click('[data-ja]'); await w.bis(() => +(/^(\d+)/.exec(document.querySelector('.mw-lauf [role=status]')?.textContent || '') || [])[1] >= 24); weg = true; await w.ende(); const t = await w.sicht('.mw-meldung'), f = w.uebernommen(), geschrieben = new Set(w.ids.filter((s) => w.tags(s).felder.titel.startsWith('Neu')));
    pr('nur wirklich Gespeichertes gilt als übernommen', f.length >= 10 && f.length < 40 && f.every((s) => geschrieben.has(s)), [f.length, geschrieben.size]); pr('ehrliche Meldung, sichtbar', /Keine Verbindung/.test(t || '') && /nicht mehr versucht|weitere/.test(t || '') && (geschrieben.size === f.length || /fehlt noch der Vermerk/.test(t)), t);
    weg = false; await p.click('[data-ja]'); await warte(200); await w.ende(); pr('noch einmal „Übernehmen“ macht den Rest', w.uebernommen().length === 40 && w.ids.every((s) => w.tags(s).felder.titel === 'Neu ' + s) && w.tonGleich()); pr('Protokoll am Ende vollständig, nichts doppelt', w.daten('protokoll').eintraege.length === 40 && new Set(w.daten('protokoll').eintraege.map((x) => x.id)).size === 40, w.daten('protokoll').eintraege.length); return w;
  },
  // Verbindung mitten im Lauf 5 Sekunden weg; bei S05 ist das Lied geschrieben, nur die Antwort fehlt, bei S06 kam es nie an
  async Funkloch(b, pr) {
    const N = 30, w = await welt(b, { n: N, mitCover: () => true, vorschlag: (i, s) => ({ felder: { titel: 'Neu ' + s }, name: 'Neu ' + s, cover: { mb: mb(i % 3) }, ziel: FERTIG }), dauer: { hoch: 150 } }), { p } = w; await w.auf(); await p.evaluate(() => { RB_BESTAND.FRISTEN.wieder = 400; });
    let weg = false, einmal = new Set(), versionen = 0;
    w.eingriff = async (r, e) => {
      if (weg) { await r.abort(); return true; }
      if (e.m === 'PUT' && e.id === 'S05') versionen++;
      if (e.m === 'PUT' && ['S05', 'S06'].includes(e.id) && !einmal.has(e.id)) { einmal.add(e.id); if (e.id === 'S05') { const x = w.D.get('S05'); x.inhalt = r.request().postDataBuffer(); x.v += 1e6; } weg = true; setTimeout(() => { weg = false; }, 5000); await r.abort(); return true; }
    };
    await p.click('[data-ja]'); pr('Verbindung weg: Hinweis in der Fußleiste, der Lauf wartet', await w.bis(() => /Keine Verbindung, es geht von selbst weiter/.test(document.querySelector('.mw-lauf small')?.textContent || ''), null, 15000)); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-funkloch.png' });
    await w.ende(60000); const t = await w.text(); pr('danach geht es ohne Zutun weiter, alle Lieder gespeichert', t === `${N} Lieder gespeichert.` && w.uebernommen().length === N && w.ids.every((s) => w.tags(s).felder.titel === 'Neu ' + s && w.D.get(s).name === `Neu ${s}.mp3` && w.D.get(s).eltern === 'F') && w.tonGleich(), t);
    const e = w.daten('protokoll').eintraege; pr('Antwort verloren, aber geschrieben: erkannt und nicht noch einmal gesendet', einmal.size === 2 && versionen === 1, versionen); pr('Protokoll vollständig, mit den alten Werten', e.length === N && e.every((x) => x.vorher.titel === 'Alt ' + x.id), e.length);
    await p.click('[data-t="zurueck"]'); await w.bis(() => /zurückgenommen\./.test(document.querySelector('.mw-meldung')?.textContent || '')); pr('Zurücknehmen stellt auch diese Lieder samt Cover wieder her', w.ids.every((s) => w.tags(s).felder.titel === 'Alt ' + s && hash(w.tags(s).bild.daten) === hash(altJpg) && w.D.get(s).name === `Stück ${s}.mp3`), await w.text()); return w;
  },
  // Ein einzelnes Lied scheitert immer, das Netz ist da: Die anderen laufen weiter. Dazu Anhalten, solange das Netz weg ist
  async Einzeln(b, pr) {
    const w = await welt(b, { n: 24, vorschlag: (i, s) => ({ felder: { titel: 'Neu ' + s } }), dauer: { hoch: 300 } }), { p } = w; await w.auf(); await p.evaluate(() => { RB_BESTAND.FRISTEN.wieder = 200; }); let weg = false;
    w.eingriff = async (r, e) => { if (weg || (e.m === 'PUT' && e.id === 'S02')) { await r.abort(); return true; } };
    await p.click('[data-ja]'); await w.bis(() => +(/^(\d+)/.exec(document.querySelector('.mw-lauf [role=status]')?.textContent || '') || [])[1] >= 8); weg = true; await w.bis(() => /Keine Verbindung/.test(document.querySelector('.mw-lauf small')?.textContent || '')); await p.click('[data-halt]'); pr('Anhalten wirkt auch ohne Netz', await w.ende(8000), await w.text().catch(() => ''));
    weg = false; await p.click('[data-ja]'); await warte(200); await w.ende(); const t = await w.text(); pr('nur das eine Lied bleibt offen, alle anderen sind gespeichert', w.uebernommen().length === 23 && w.status('S02') === 'offen' && w.tags('S02').felder.titel === 'Alt S02' && /Nicht ganz geklappt: Stück S02\.mp3 \(Keine Verbindung\)$/.test(t), t); return w;
  },
  async Ansicht(b, pr) {
    const w = await welt(b, { n: 40, hoehe: 700, vorschlag: () => ({ felder: { titel: 'Neu' } }) }), { p } = w; await w.auf();
    await p.evaluate(() => { const g = document.querySelector('.mw-gruppe'), e = g.parentElement; for (let i = 0; i < 14; i++) g.after(g.cloneNode(true)); document.body.style.minHeight = '3000px'; });
    const oben = await p.evaluate(() => { const u = document.querySelector('.mw-unten').getBoundingClientRect(); let drueber = 0, geprueft = 0; const f = document.querySelector('.mu-flaeche'); for (let s = 0; s < 120; s += 6) { f.scrollTop = s; for (const k of document.querySelectorAll('.mw-gruppe > input')) { const r = k.getBoundingClientRect(), x = r.left + 11, y = r.top + 11; if (y > u.top + 2 && y < Math.min(u.bottom, innerHeight) - 2) { geprueft++; if (document.elementFromPoint(x, y) === k) drueber++; } } } return { drueber, geprueft }; });
    pr('Kästchen liegen nie über der Fußleiste', oben.geprueft > 0 && oben.drueber === 0, oben); pr('nur ein Rollbalken, die Seite dahinter rollt nicht mit', await p.evaluate(() => { scrollTo(0, 500); return getComputedStyle(document.documentElement).overflowY === 'hidden' && innerWidth === document.documentElement.clientWidth; }));
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-ansicht.png' }); await p.evaluate(() => document.querySelector('.mu').remove()); pr('danach rollt die Startseite wieder', await p.evaluate(() => getComputedStyle(document.documentElement).overflowY !== 'hidden')); return w;
  },
  async Abgemeldet(b, pr) {
    const w = await welt(b, { n: 30, vorschlag: (i, s) => ({ felder: { titel: 'Neu ' + s } }), dauer: { hoch: 150 } }), { p } = w; await w.auf(); await p.click('[data-ja]'); await w.bis(() => +(/^(\d+)/.exec(document.querySelector('.mw-lauf [role=status]')?.textContent || '') || [])[1] >= 12);
    w.abgemeldet = true; await p.evaluate(() => localStorage.removeItem('rb.token')); await w.ende(); const f = w.uebernommen(); pr('nur Gespeichertes gilt als übernommen, Meldung nennt die Anmeldung', f.length < 30 && f.every((s) => w.tags(s).felder.titel === 'Neu ' + s) && /anmelden/.test(await w.text()), [f.length, await w.text()]); return w;
  },
  async Geschlossen(b, pr) {
    const w = await welt(b, { n: 40, vorschlag: (i, s) => ({ felder: { titel: 'Neu ' + s } }), dauer: { hoch: 100 } }); await w.auf(); await w.p.click('[data-ja]'); await w.bis(() => +(/^(\d+)/.exec(document.querySelector('.mw-lauf [role=status]')?.textContent || '') || [])[1] >= 24); await w.p.close(); await warte(500);
    const f = w.uebernommen(), g = w.ids.filter((s) => w.tags(s).felder.titel.startsWith('Neu')); pr('App mittendrin geschlossen: übernommen ist nur, was geschrieben ist, höchstens ein kleiner Schritt fehlt', f.length >= 10 && f.every((s) => g.includes(s)) && g.length - f.length <= 24 && w.tonGleich(), [f.length, g.length]); return w;
  },
  async Bremse(b, pr) {
    const w = await welt(b, { n: 24, vorschlag: (i, s) => ({ felder: { titel: 'Neu ' + s } }), dauer: { hoch: 120 } }), { p } = w; await w.auf(); let seit = 0, trotzdem = 0, zahl = 0;
    w.eingriff = async (r, e) => { if (seit && e.t > seit + 150 && e.t < seit + 2900) trotzdem++; if (e.m === 'PUT' && /^S/.test(e.id || '') && ++zahl === 7) { seit = Date.now(); await r.fulfill({ status: 429, headers: { 'retry-after': '3', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Retry-After' }, json: {} }); return true; } };
    await p.click('[data-ja]'); await w.bis(() => /bittet um eine Pause/.test(document.querySelector('.mw-lauf small')?.textContent || '')); pr('Pause wird angezeigt', /weiter in \d Sekunden/.test(await w.sicht('.mw-lauf small') || ''), await w.sicht('.mw-lauf small')); await w.ende();
    pr('429: Retry-After gilt für alle Anfragen', seit > 0 && trotzdem === 0, trotzdem); pr('danach alles gespeichert', w.uebernommen().length === 24 && w.daten('protokoll').eintraege.length === 24, await w.text()); const nach = w.log.filter((x) => x.m === 'PUT' && /^S/.test(x.id || '') && x.t > seit + 2900).slice(0, 5); pr('danach zunächst weniger gleichzeitig', Math.max(...nach.map((x) => nach.filter((y) => y.t <= x.t && (y.bis || 1e15) > x.t).length)) <= 2, nach.map((x) => [x.t - seit, x.bis - seit])); return w;
  },
  async Cover(b, pr) {
    const w = await welt(b, { n: 20, vorschlag: (i, s) => ({ felder: { titel: 'Neu ' + s }, cover: { mb: mb(i < 6 ? 1 : i < 12 ? 2 : 10 + i) } }), dauer: { hoch: 80, cover: 50 } }), { p } = w; let los = 0, geduld = 0;
    w.coverTat = async (r, k, mal) => { if (k === mb(1)) { los ||= Date.now(); return true; } if (k === mb(2) && mal === 1) { geduld = Date.now(); await r.fulfill({ status: 503, headers: { 'retry-after': '1', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Retry-After' } }); return true; } };
    await w.auf(); await p.evaluate(() => { RB_WERKSTATT.FRISTEN.cover = 6000; }); await p.click('[data-ja]'); await w.bis(() => +(/^(\d+)/.exec(document.querySelector('.mw-lauf [role=status]')?.textContent || '') || [])[1] >= 14, null, 15000); const ms = Date.now() - los;
    pr('hängendes Cover hält die anderen Lieder nicht auf', await w.stand() === 14 && ms < 5500, [await w.stand(), ms]); await w.ende(); pr('seine Lieder bleiben nach der Zeitgrenze offen und unverändert', [0, 1, 2, 3, 4, 5].every((i) => w.status(w.id(i)) === 'offen' && w.tags(w.id(i)).felder.titel.startsWith('Alt')) && w.uebernommen().length === 14 && /Cover Art Archive antwortet nicht/.test(await w.text()), await w.text());
    pr('hängendes Cover nur einmal versucht, 503 nach der verlangten Pause wiederholt', w.cover.filter((x) => x === mb(1)).length === 1 && w.cover.filter((x) => x === mb(2)).length === 2 && geduld > 0, w.cover); return w;
  },
  async Zielname(b, pr) {
    // 0 und 1 wollen denselben Namen; 3 will den Namen, den 2 gerade abgibt; 4 bis 9 nur verschieben
    const w = await welt(b, { n: 10, vorschlag: (i, s) => (i < 2 ? { felder: { titel: 'Doppelt ' + i }, name: 'Doppelt', ziel: FERTIG } : i === 2 ? { name: 'Weitergezogen' } : i === 3 ? { name: 'Stück S02' } : { ziel: FERTIG }), dauer: { hoch: 80, um: 150 } }), { p } = w; await w.auf(); const vor = w.log.length; await p.click('[data-ja]'); await w.ende(); const t = await w.text(), o = (i) => w.D.get(w.id(i)).eltern + '/' + w.D.get(w.id(i)).name;
    pr('gleicher Zielname: das erste gewinnt, das zweite bleibt offen, nichts überschrieben', o(0) === 'F/Doppelt.mp3' && o(1) === 'TM/Stück S01.mp3' && w.tags('S00').felder.titel === 'Doppelt 0' && w.tags('S01').felder.titel === 'Doppelt 1' && w.status('S01') === 'offen' && w.tonGleich() && t.includes('gibt es dort schon'), [o(0), o(1), t]);
    pr('frei werdender Name wird abgewartet', o(2) === 'TM/Weitergezogen.mp3' && o(3) === 'TM/Stück S02.mp3' && w.status('S03') === 'übernommen', [o(2), o(3)]); pr('nur Verschieben: ohne Herunterladen', [4, 5, 6, 7, 8, 9].every((i) => w.D.get(w.id(i)).eltern === 'F' && !w.log.slice(vor).some((x) => x.id === w.id(i) && x.rest)));
    await p.click('[data-t="zurueck"]'); await w.bis(() => /zurückgenommen\./.test(document.querySelector('.mw-meldung')?.textContent || '')); pr('Zurücknehmen löst auch die Namenskette', w.ids.every((s) => w.D.get(s).name === `Stück ${s}.mp3` && w.D.get(s).eltern === 'TM' && w.tags(s).felder.titel === 'Alt ' + s), w.ids.map((s, i) => o(i))); return w;
  },
};
// Vergleich mit künstlicher Verzögerung, ein Zehntel der echten Zeiten: Lied laden 1,5 s, hochladen 2,2 s, Cover 1,4 s, 6 Alben
async function messen(b, breite) {
  const w = await welt(b, { n: 24, breite, hoehe: 800, vorschlag: (i, s) => (i % 4 === 3 ? { ziel: FERTIG } : { felder: { titel: 'Neu ' + s }, cover: { mb: mb(i % 6) } }), dauer: { lesen: 30, laden: 1500, hoch: 2200, um: 60, json: 60, cover: 1400 } }), { p } = w; await w.auf(); const t = Date.now(); await p.click('[data-ja]'); await w.bis(() => /^\d+ Lied/.test(document.querySelector('.mw-meldung')?.textContent || ''), null, 400000);
  console.log(`MESSUNG ${ADRESSE} Breite ${breite}: ${((Date.now() - t) / 1000).toFixed(1)} s, ${w.uebernommen().length} von 24 übernommen, Cover-Abrufe ${w.cover.length}, höchstens ${w.hoechst.lied} Lieder gleichzeitig`); await w.zu();
}
(async () => {
  const b = await chromium.launch(); if (process.env.MESSEN) { await Promise.all([1400, 390].map((x) => messen(b, x))); await b.close(); return; }
  await Promise.all(Object.entries(FAELLE).filter(([n]) => !process.env.NUR || n === process.env.NUR).map(async ([n, f]) => { const pr = pruef(n); try { const w = await f(b, pr); pr('keine Fehler im Skript, nichts gelöscht', !w.fehler.length && !w.log.some((x) => x.m === 'DELETE'), w.fehler); await w.zu(); } catch (e) { pr('läuft durch', false, e.message); } }));
  await b.close(); console.log(ok ? 'MUSIK-TEMPO: BESTANDEN' : 'MUSIK-TEMPO: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ABBRUCH', e.message.slice(0, 800)); process.exit(1); });
