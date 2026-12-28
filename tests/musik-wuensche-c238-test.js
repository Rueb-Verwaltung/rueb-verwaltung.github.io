// C238: Musikwünsche eintragen, mit nachgestellter Excel-Tabelle im OneDrive. Start: Testserver auf 8780, dann node tests/musik-wuensche-c236-test.js
const { chromium } = require('playwright');
(async () => {
  let ok = true; const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)?.slice(0, 900)); } };
  const APP = 'Rüb-Verwaltung App', B = 'https://graph.microsoft.com/v1.0/me/drive';
  const lied = (titel, interpret) => ({ name: titel + '.mp3', ordner: 'Musik/Fertig', titel, interpret, bild: true });
  const bestand = { format: 'rueb-musik-bestand', version: 1, lieder: { L1: lied('Schon Da', 'Gruppe Eins ft. Gast'), L2: lied('Привет', 'Группа') } };
  const T = { zeilen: [['Lied', 'Interpret'], ['', '']], da: true, status: 0, verschluckt: false }, rufe = [];
  // Excel nimmt „'1999“ als Text und wandelt es ohne Apostroph in eine Zahl um
  const zelle = (w) => (typeof w !== 'string' ? w : w.startsWith("'") ? w.slice(1) : /^\d+$/.test(w) ? +w : w.startsWith('=') ? '#NAME?' : w);
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await ctx.route('https://login.microsoftonline.com/**', (r) => r.fulfill({ json: { access_token: 'schreib', refresh_token: 'y', expires_in: 3600 } }));
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const q = r.request(), m = q.method(), u = decodeURIComponent(q.url()).replace(B, ''), json = (o, s = 200) => r.fulfill({ status: s, json: o });
    if (u.includes('/workbook/')) {
      rufe.push([m, u, q.headers().authorization]); if (T.status) return json({ error: { code: 'x' } }, T.status); if (!T.da) return json({}, 404);
      if (/\/tables\/Musikwuensche\/range\?/.test(u)) return json({ values: T.zeilen });
      const nr = /\/tables\/Musikwuensche\/rows\/(\d+)$/.exec(u), w = q.postData() && JSON.parse(q.postData()).values[0].map(zelle);
      if (m === 'POST' && /\/rows$/.test(u)) { if (!T.verschluckt) T.zeilen.push(w); return json({ index: T.zeilen.length - 2, values: [w] }, 201); }
      if (m === 'PATCH' && nr) { T.zeilen[+nr[1] + 1] = w; return json({ index: +nr[1], values: [w] }); }
      if (m === 'DELETE' && nr) { if (T.zeilen.length === 2) return json({}, 400); T.zeilen.splice(+nr[1] + 1, 1); return r.fulfill({ status: 204 }); }
      return json({}, 400);
    }
    if (u.includes('/Musik/Musikwünsche.xlsx')) return json({ id: 'X1', webUrl: 'https://office.test/x' });
    if (u.includes('/bestand.json')) return json({ id: 'BJ', name: 'bestand.json', eTag: '"1"', file: {} });
    if (u.includes('/items/BJ/content')) return json(bestand);
    if (u.includes('/root:/Musik?')) return json({ id: 'M' });
    if (/\/items\/M\/children/.test(u)) return json({ value: [] });
    return json({}, 404);
  });
  const p = await ctx.newPage(), errs = [], fragen = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { fragen.push(d.message()); d.accept(); });
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'lese', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  await p.goto('http://localhost:8780/#musik'); await p.waitForSelector('[data-w="wuensche"]'); pruef('Öffnen der Musik rührt die Excel nicht an', rufe.length === 0, rufe);
  await p.click('[data-w="wuensche"]'); await p.waitForSelector('[data-liste] h3'); const text = () => p.innerText('.mw'), rein = async (l, i, w = 500) => { await p.fill('[data-wl]', l); await p.fill('[data-wi]', i); await p.click('[data-ein]'); await p.waitForTimeout(w); };
  pruef('Leere Zeile der Excel zählt nicht als Wunsch', (await text()).includes('0 Wünsche') && (await text()).includes('Noch keine Wünsche'), await text());
  await rein('Neues Lied', 'Gruppe Zwei'); pruef('Erster Wunsch füllt die leere Zeile', JSON.stringify(T.zeilen) === JSON.stringify([['Lied', 'Interpret'], ['Neues Lied', 'Gruppe Zwei']]), T.zeilen);
  pruef('Meldung, Felder leer, Cursor im Feld Lied', (await text()).includes('steht jetzt in der Excel') && await p.inputValue('[data-wl]') === '' && await p.inputValue('[data-wi]') === '' && await p.evaluate(() => document.activeElement.matches('[data-wl]')), await text());
  await p.fill('[data-wl]', '1999'); await p.press('[data-wl]', 'Enter'); pruef('Enter springt zum Interpreten', await p.evaluate(() => document.activeElement.matches('[data-wi]'))); await p.fill('[data-wi]', 'Prinz'); await p.press('[data-wi]', 'Enter'); await p.waitForTimeout(500);
  pruef('Titel aus Ziffern bleibt Text, neue Zeile unten', T.zeilen.length === 3 && T.zeilen[2][0] === '1999', T.zeilen);
  await rein('=Summe', ''); pruef('Kein Titel wird zur Formel, Interpret darf fehlen', T.zeilen[3]?.[0] === '=Summe', T.zeilen);
  await rein('neues lied', 'GRUPPE ZWEI'); pruef('Doppelter Wunsch wird nicht noch einmal eingetragen', T.zeilen.length === 4 && (await text()).includes('steht schon auf der Liste'), T.zeilen);
  await rein('Schon da (Remix)', 'Gruppe Eins'); pruef('Schon in der Musik: Rückfrage, nichts geschrieben', T.zeilen.length === 4 && (await text()).includes('Liegt schon in der Musik: Schon Da') && (await p.innerText('[data-ein]')) === 'Trotzdem eintragen', await text());
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-warnung.png' });
  await p.click('[data-ein]'); await p.waitForTimeout(500); pruef('„Trotzdem eintragen“ trägt ein, Liste zeigt den Haken', T.zeilen.length === 5 && (await p.innerText('[data-liste] li:first-child')).includes('liegt schon in der Musik'), T.zeilen);
  await rein('Schon da', 'Ganz Andere'); pruef('Gleicher Titel, anderer Interpret: keine Rückfrage', T.zeilen.length === 6, T.zeilen);
  await rein('привет', ''); pruef('Erkennt auch Kyrillisch', T.zeilen.length === 6 && (await text()).includes('Liegt schon in der Musik'), await text());
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-liste.png' });
  await rein('  ', 'Wer'); pruef('Ohne Lied: Hinweis', (await text()).includes('Bitte ein Lied eingeben') && T.zeilen.length === 6);
  T.status = 423; await rein('Gesperrt', 'Wer'); pruef('Excel gesperrt: Meldung, Eingabe bleibt', (await text()).includes('gerade gesperrt') && await p.inputValue('[data-wl]') === 'Gesperrt' && !await p.isDisabled('[data-ein]'), await text()); T.status = 0;
  T.verschluckt = true; await p.click('[data-ein]'); await p.waitForTimeout(500); pruef('Nicht angekommen: keine Erfolgsmeldung', (await text()).includes('steht noch nicht in der Excel') && await p.inputValue('[data-wl]') === 'Gesperrt', await text()); T.verschluckt = false;
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-w="wuensche"]'); await p.click('[data-w="wuensche"]'); await p.waitForSelector('[data-liste] h3'); pruef('Angefangene Eingabe ist noch da', await p.inputValue('[data-wl]') === 'Gesperrt');
  // Inzwischen in Excel eine Zeile davor eingefügt: entfernt wird trotzdem die richtige
  T.zeilen.splice(1, 0, ['Von Hand', 'Excel']); await p.click('[aria-label="1999 – Prinz entfernen"]'); await p.waitForTimeout(500);
  pruef('Entfernen erst nach Rückfrage, richtige Zeile', fragen.length === 1 && fragen[0].includes('1999') && !T.zeilen.some((z) => z[0] === '1999') && T.zeilen.length === 6 && (await text()).includes('Von Hand'), [fragen, T.zeilen]);
  T.zeilen = [['Interpret', 'Notiz', 'Lied'], ['Wer', 'eigene', 'Allein']]; await p.click('[data-wneu]'); await p.waitForTimeout(400); await rein('Zweites', 'Dritter'); pruef('Spalten getauscht und ergänzt: richtig zugeordnet', JSON.stringify(T.zeilen[2]) === '["Dritter","","Zweites"]' && T.zeilen[1][1] === 'eigene', T.zeilen);
  for (const n of ['Zweites – Dritter', 'Allein – Wer']) { await p.click(`[aria-label="${n} entfernen"]`); await p.waitForTimeout(500); } pruef('Letzter Wunsch: Zeile wird geleert, Tabelle bleibt', T.zeilen.length === 2 && T.zeilen[1].every((x) => x === '') && (await text()).includes('0 Wünsche'), T.zeilen);
  T.da = false; await p.click('[data-wneu]'); await p.waitForTimeout(400); pruef('Tabelle fehlt: klare Meldung', (await text()).includes('fehlt die Tabelle'), await text());
  pruef('Excel nur mit Schreib-Token', rufe.every((x) => x[2] === 'Bearer schreib') && await p.evaluate(() => JSON.parse(localStorage.getItem('rb.token')).access) === 'lese', rufe.slice(0, 3)); pruef('Keine Skriptfehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'ALLES OK' : 'FEHLER'); process.exit(ok ? 0 : 1);
})();
