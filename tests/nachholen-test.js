// Offline-Eingaben nachholen: Zusammenführung (Einheit), Real Cash und Kalender im Browser, Familie identisch
const { chromium, devices } = require('playwright');
const fs = require('fs'), vm = require('vm');
const W = '/home/user';
let ok = true;
const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };

/* ---------- 1. Dieselbe Datei in allen drei Modulen ---------- */
const quelle = fs.readFileSync(W + '/realcash/nachholen.js', 'utf8');
pruef('nachholen.js in Kalender identisch', fs.readFileSync(W + '/kalender/nachholen.js', 'utf8') === quelle);
pruef('nachholen.js in Familie identisch', fs.readFileSync(require('path').join(__dirname, '../familie/nachholen.js'), 'utf8') === quelle);

/* ---------- 2. Zusammenführung ---------- */
const ctxVm = { window: {}, console, navigator: { onLine: true } }; vm.createContext(ctxVm); vm.runInContext(quelle, ctxVm);
const { zusammen, setzen } = ctxVm.window.NACHHOLEN;
const Z = (b, l, f) => { const k = []; return { d: JSON.parse(JSON.stringify(zusammen(b, l, f, [], k))), k: JSON.parse(JSON.stringify(k)) }; };
const B = { posten: [{ id: 'a', betrag: 1, name: 'A' }, { id: 'b', betrag: 2 }, { id: 'c', betrag: 3 }], listen: { konten: ['Giro', 'Spar'] }, x: 1 };
const kl = (o) => JSON.parse(JSON.stringify(o));
{ // verschiedene Felder: beide bleiben
  const l = kl(B); l.posten[0].betrag = 10; l.posten.push({ id: 'n1', betrag: 9 }); l.listen.konten.push('Bar');
  const f = kl(B); f.posten[1].betrag = 20; f.posten.push({ id: 'n2', betrag: 8 }); f.x = 2;
  const r = Z(B, l, f);
  pruef('Getrennte Änderungen beider Geräte bleiben erhalten', r.d.posten.find((p) => p.id === 'a').betrag === 10 && r.d.posten.find((p) => p.id === 'b').betrag === 20 && r.d.x === 2 && !r.k.length, r);
  pruef('Neue Einträge beider Geräte bleiben erhalten', ['n1', 'n2'].every((i) => r.d.posten.some((p) => p.id === i)) && r.d.posten.length === 5, r.d.posten);
  pruef('Einfache Listen werden vereinigt', JSON.stringify(r.d.listen.konten) === '["Giro","Spar","Bar"]', r.d.listen);
}
{ // Löschen
  const l = kl(B); l.posten = l.posten.filter((p) => p.id !== 'c');
  const f = kl(B); f.posten = f.posten.filter((p) => p.id !== 'b');
  const r = Z(B, l, f);
  pruef('Löschungen beider Seiten werden übernommen', JSON.stringify(r.d.posten.map((p) => p.id)) === '["a"]' && !r.k.length, r);
  const l2 = kl(B); l2.posten = l2.posten.filter((p) => p.id !== 'a');
  const f2 = kl(B); f2.posten[0].betrag = 99;
  const r2 = Z(B, l2, f2);
  pruef('Offline gelöscht, anderswo geändert: Eintrag bleibt, Kollision gemeldet', r2.d.posten.find((p) => p.id === 'a')?.betrag === 99 && r2.k.length === 1 && r2.k[0].lokalWeg, r2);
}
{ // Kollision im selben Feld
  const l = kl(B); l.posten[0].betrag = 10;
  const f = kl(B); f.posten[0].betrag = 30;
  const r = Z(B, l, f);
  pruef('Gleiches Feld: Offline-Eingabe gilt, Kollision mit beiden Werten', r.d.posten[0].betrag === 10 && r.k.length === 1 && r.k[0].lokal === 10 && r.k[0].fern === 30, r);
  const d = kl(r.d); setzen(d, r.k[0].pfad, 30, false);
  pruef('„Wert des anderen Geräts übernehmen“ setzt genau dieses Feld', d.posten[0].betrag === 30 && d.posten[1].betrag === 2, d.posten);
  pruef('Kollision benennt den Eintrag', ctxVm.window.NACHHOLEN.lesbar(r.k[0].pfad) === 'A · Betrag', ctxVm.window.NACHHOLEN.lesbar(r.k[0].pfad));
}
{ // Reihenfolge: neuer Offline-Eintrag bleibt an seiner Stelle
  const l = kl(B); l.posten.splice(1, 0, { id: 'n', betrag: 0 });
  const r = Z(B, l, kl(B));
  pruef('Neuer Offline-Eintrag an seiner Stelle', JSON.stringify(r.d.posten.map((p) => p.id)) === '["a","n","b","c"]', r.d.posten.map((p) => p.id));
}

/* ---------- 3. Browser ---------- */
(async () => {
  const b = await chromium.launch();
  // Real Cash
  {
    let daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
    daten.posten.push({ id: 'mieteA', richtung: 'Zugang', bezeichnung: 'Mieteinnahme Wohnung A', betrag: 800, art: 'Überweisung', rhythmus: 'monatlich', tag: 3, fixVariabel: '-', kostenSparen: '-', konto: 'Girokonto', verursacher: 'Gemeinschaft', notiz: '' });
    daten.posten.push({ id: 'mieteB', richtung: 'Zugang', bezeichnung: 'Mieteinnahme Wohnung B', betrag: 700, art: 'Überweisung', rhythmus: 'monatlich', tag: 3, fixVariabel: '-', kostenSparen: '-', konto: 'Girokonto', verursacher: 'Gemeinschaft', notiz: '' });
    let etag = 1, netz = true; const sicherungen = [];
    const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      if (!netz) return r.abort('internetdisconnected');
      const u = decodeURIComponent(r.request().url()); const m = r.request().method();
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('vor-nachtrag') && m === 'PUT') { sicherungen.push(JSON.parse(r.request().postData())); return json({ id: 's' }); }
      if (u.includes('realcash-daten.json:/content') && m === 'PUT') {
        if (r.request().headers()['if-match'] && r.request().headers()['if-match'] !== 'e' + etag) return json({}, 412);
        daten = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag });
      }
      if (m === 'PUT') return json({ eTag: 'x', id: 'f' });
      if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e' + etag, lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
      if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
      return json({}, 404);
    });
    await ctx.route('https://login.microsoftonline.com/**', (r) => (netz ? r.fulfill({ status: 400, body: '{}' }) : r.abort('internetdisconnected')));
    await ctx.route('https://dl.test/r', (r) => (netz ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }) : r.abort('internetdisconnected')));
    await ctx.addInitScript(() => { if (sessionStorage.getItem('init')) return; sessionStorage.setItem('init', '1'); const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'rb']) localStorage.setItem(k + '.token', t); });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/realcash/#heute'); await p.waitForTimeout(2200);
    const betrag = (id) => daten.posten.find((x) => x.id === id).betrag;

    // A: offline eintragen, anderes Gerät ändert anderen Posten → beides bleibt
    netz = false;
    const r1 = await p.evaluate(() => aendern((d) => { d.posten.find((x) => x.id === 'mieteA').betrag = 900; d.posten.push({ id: 'neuOff', richtung: 'Abgang', bezeichnung: 'Offline-Posten', betrag: 12, art: 'Lastschrift', rhythmus: 'monatlich', tag: 1, konto: 'Girokonto', verursacher: 'Gemeinschaft' }); }));
    await p.waitForTimeout(300);
    pruef('RC: ohne Netz „gespeichert“ (kein Fehler)', r1 === true);
    pruef('RC: Kopfzeile zeigt wartende Eingabe', /Offline · 1 Eingabe wartet/.test(await p.textContent('#stand')), await p.textContent('#stand'));
    pruef('RC: Anzeige zeigt die Offline-Eingabe sofort', await p.evaluate(() => S.daten.posten.find((x) => x.id === 'mieteA').betrag) === 900);
    pruef('RC: Merkzettel im Gerät', await p.evaluate(() => !!localStorage.getItem('rc.offline')));
    await p.evaluate(() => aendern((d) => { d.posten.find((x) => x.id === 'neuOff').betrag = 15; }));
    pruef('RC: zweite Offline-Eingabe baut auf der ersten auf', await p.evaluate(() => JSON.parse(localStorage.getItem('rc.offline')).anzahl) === 2 && await p.evaluate(() => S.daten.posten.find((x) => x.id === 'neuOff').betrag) === 15);
    // Token abgelaufen + kein Netz: angemeldet bleiben
    await p.evaluate(() => { const t = JSON.parse(localStorage.getItem('rc.token')); t.ablauf = 0; localStorage.setItem('rc.token', JSON.stringify(t)); });
    const tokErg = await p.evaluate(() => AUTH.token().then(() => 'ok', (e) => e.constructor.name));
    pruef('RC: ohne Netz keine Abmeldung (Token bleibt)', tokErg === 'TypeError' && await p.evaluate(() => !!localStorage.getItem('rc.token')), tokErg);
    await p.evaluate(() => { const t = JSON.parse(localStorage.getItem('rc.token')); t.ablauf = Date.now() + 3600e3; localStorage.setItem('rc.token', JSON.stringify(t)); });
    // Neustart der App ohne Netz: Offline-Stand bleibt sichtbar, keine Anmeldung
    await p.reload(); await p.waitForTimeout(1800);
    pruef('RC: Neustart ohne Netz – keine Anmeldeseite', !(await p.$('#btn-login')), await p.textContent('#inhalt').then((t) => t.slice(0, 120)));
    pruef('RC: Neustart ohne Netz – Offline-Eingaben noch da', await p.evaluate(() => S.daten && S.daten.posten.some((x) => x.id === 'neuOff')));
    daten.posten.find((x) => x.id === 'mieteB').betrag = 750; etag++;   // anderes Gerät
    netz = true; await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(2500);
    pruef('RC: nach Online-Gang nachgetragen (eigene Änderungen)', betrag('mieteA') === 900 && daten.posten.find((x) => x.id === 'neuOff')?.betrag === 15, daten.posten.slice(-3));
    pruef('RC: Änderung des anderen Geräts bleibt', betrag('mieteB') === 750);
    pruef('RC: Merkzettel gelöscht, keine Kollision', await p.evaluate(() => !localStorage.getItem('rc.offline') && !localStorage.getItem('rc.offline-kollision')) && !sicherungen.length);
    pruef('RC: Meldung „nachgetragen“', /2 Offline-Eingaben nachgetragen/.test(await p.evaluate(() => document.body.innerText)));

    // B: Kollision im selben Feld
    netz = false;
    await p.evaluate(() => aendern((d) => { d.posten.find((x) => x.id === 'mieteA').betrag = 950; }));
    daten.posten.find((x) => x.id === 'mieteA').betrag = 880; etag++;
    netz = true; await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(2500);
    pruef('RC: Kollision – Offline-Eingabe gilt', betrag('mieteA') === 950);
    pruef('RC: Kollision – Stand des anderen Geräts gesichert', sicherungen.length === 1 && sicherungen[0].posten.find((x) => x.id === 'mieteA').betrag === 880);
    const dlg = await p.$('#nh-dlg[open]');
    const txt = dlg ? await dlg.textContent() : '';
    pruef('RC: Hinweis „Kollision“ mit beiden Werten', /Kollision/.test(txt) && /Mieteinnahme Wohnung A/.test(txt) && /950/.test(txt) && /880/.test(txt), txt.slice(0, 300));
    await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/nachholen-kollision.png' });
    // Hinweis bleibt nach Neustart, bis bestätigt
    await p.reload(); await p.waitForTimeout(2500);
    pruef('RC: Hinweis erscheint nach Neustart wieder', !!(await p.$('#nh-dlg[open]')));
    await p.click('#nh-dlg [data-nh="0"]'); await p.waitForTimeout(1500);
    pruef('RC: „Wert des anderen Geräts übernehmen“ → 880', betrag('mieteA') === 880);
    pruef('RC: Hinweis danach geschlossen und erledigt', !(await p.$('#nh-dlg[open]')) && await p.evaluate(() => !localStorage.getItem('rc.offline-kollision')));
    pruef('RC: keine JS-Fehler', !errs.length, errs);
    await ctx.close();
  }
  // Kalender
  {
    let kal = { version: 1, termine: [{ id: 't1', titel: 'Zahnarzt', datum: '2027-01-05', zeit: '09:00', person: 'Peter' }], aufgaben: [], verlauf: [], export: { monat: new Date().toISOString().slice(0, 7), zeit: new Date().toISOString() } };
    let et = 1, netz = true;
    const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE', timezoneId: 'Europe/Berlin' });
    await ctx.addInitScript(() => { if (sessionStorage.getItem('init')) return; sessionStorage.setItem('init', '1'); const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('ka.export', '"0"'); });
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      if (!netz) return r.abort('internetdisconnected');
      const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('kalender-daten.json?')) return json({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
      if (u.includes('kalender-daten.json:/content') && m === 'PUT') { if (r.request().headers()['if-match'] && r.request().headers()['if-match'] !== 'e' + et) return json({}, 412); kal = JSON.parse(r.request().postData()); et++; return json({ eTag: 'e' + et }); }
      if (m === 'PUT' || m === 'POST') return json({ id: 'f' });
      if (u.includes('/children')) return json({ value: [] });
      if (/Sicherung\?/.test(u)) return json({ id: 's', folder: {} });
      return json({}, 404);
    });
    await ctx.route('https://dl.test/k', (r) => (netz ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }) : r.abort('internetdisconnected')));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForTimeout(2500);
    netz = false;
    const erg = await p.evaluate(() => speichern((d) => { d.aufgaben.push({ id: 'a-off', titel: 'Offline-Aufgabe', person: 'Peter' }); return 'ok'; }).then((x) => x, (e) => 'FEHLER ' + e.message));
    pruef('Kalender: ohne Netz gespeichert', erg === 'ok', erg);
    await p.reload(); await p.waitForTimeout(2500);
    pruef('Kalender: Neustart ohne Netz – keine Anmeldeseite', !(await p.$('#btn-login')));
    pruef('Kalender: Neustart ohne Netz – Offline-Aufgabe sichtbar', await p.evaluate(() => S.daten.aufgaben.some((a) => a.id === 'a-off')));
    pruef('Kalender: Kopfzeile zeigt wartende Eingabe', /Offline · 1 Eingabe wartet/.test(await p.textContent('#stand')), await p.textContent('#stand'));
    kal.termine.push({ id: 't2', titel: 'Friseur', datum: '2027-01-07', zeit: '10:00', person: 'Jana' }); et++;
    netz = true; await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(2500);
    pruef('Kalender: nachgetragen, Termin des anderen Geräts bleibt', kal.aufgaben.some((a) => a.id === 'a-off') && kal.termine.some((t) => t.id === 't2'), kal);
    pruef('Kalender: Merkzettel gelöscht', await p.evaluate(() => !localStorage.getItem('ka.offline')));
    pruef('Kalender: keine JS-Fehler', !errs.length, errs);
    await ctx.close();
  }
  await b.close(); console.log(ok ? '\nNACHHOLEN: BESTANDEN' : '\nNACHHOLEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
