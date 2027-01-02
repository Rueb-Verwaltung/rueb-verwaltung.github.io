// C258: Versehentlich angelegte Aufgabe aus der Leseansicht endgültig löschen (Rückfrage, Rückgängig, kein Archiveintrag).
// Start: Testserver auf 8780 (siehe datenerhalt-test.js), dann: node tests/aufgabe-loeschen-c258-test.js
// Bilder: SHOT=/pfad/bild.png (legt bild-<name>.png an). Graph nachgestellt, Daten erfunden.
const { chromium, devices } = require('playwright');
require('./graph-strom.js');
const H = new Date(), heute = `${H.getFullYear()}-${String(H.getMonth() + 1).padStart(2, '0')}-${String(H.getDate()).padStart(2, '0')}`;
const stand = () => ({ version: 1, zukunft: 7, export: null, bereiche: [], termine: [],
  verlauf: [{ id: 'S1', titel: 'Zähler ablesen', faellig: '2026-12-01', am: '2026-12-01', wer: 'Jana' }],
  archiv: [{ id: 'X1', ref: 'S1', art: 'aufgabe', grund: 'erledigt', am: '2026-12-01T10:00:00Z', wer: 'Jana', eintrag: { id: 'S1', titel: 'Zähler ablesen' } }],
  aufgaben: [
    { id: 'V1', titel: 'Versehen <b>eins</b>', faellig: heute, person: 'Peter', bereich: '', notiz: 'Notiz', rhythmus: null, erledigt: null, neuFeld: 'bleibt', bezug: { art: 'datei', id: 'F1', name: 'Plan.pdf' }, kommentare: [{ von: 'Jana', am: '2026-12-02T10:00:00Z', text: 'Hallo' }] },
    { id: 'S1', titel: 'Zähler ablesen', faellig: heute, person: 'Peter', bereich: '', notiz: '', rhythmus: { einheit: 'monat', intervall: 1 }, erledigt: null },
    { id: 'B1', titel: 'Bleibt stehen', faellig: heute, person: 'Peter', bereich: '', notiz: '', rhythmus: null, erledigt: null }] });

(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  const kal = { d: stand() }, geloescht = [], errs = []; let puts = 0, konflikt = null, kaputt = false;
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (m === 'DELETE') { geloescht.push(u); return r.fulfill({ status: 204 }); }
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e' + puts, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('kalender-daten.json:/content') && m === 'PUT') {
      if (kaputt) return json({ error: { message: 'Testfehler' } }, 400);
      if (konflikt) { konflikt(kal.d); konflikt = null; puts++; return json({ error: { message: 'Konflikt' } }, 412); }
      kal.d = JSON.parse(r.request().postData()); puts++; return json({ eTag: 'e' + puts });
    }
    if (m === 'PUT') return json({ id: 'f' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({ id: 'x', folder: {} });
  });
  await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal.d) }));
  await ctx.addInitScript(() => { if (!location.origin.includes('localhost')) return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('ka.wen', '"alle"'); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('ka.export', '"0"'); });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForSelector('[data-aufgabe="V1"]'); await p.waitForTimeout(1500);
  const a = (id) => kal.d.aufgaben.find((x) => x.id === id);
  const auf = async (id) => { await p.locator(`[data-aufgabe="${id}"]`).first().click(); await p.waitForSelector('#laform'); };
  const fragen = async (id) => { await auf(id); await p.click('#la-loeschen'); await p.waitForSelector('#dlg2[open] #fform'); };
  const zu = () => p.waitForFunction(() => !document.querySelector('#dlg').open && !document.querySelector('#dlg2').open, null, { timeout: 5000 });
  const bild = async (n) => { if (process.env.SHOT) { await p.waitForTimeout(500); await p.screenshot({ path: process.env.SHOT.replace('.png', `-${n}.png`) }); } };
  const meldung = (t) => p.waitForFunction((t) => document.querySelector('#meldung').textContent.includes(t), t, { timeout: 5000 }).then(() => true, () => false);

  // 1. Rückfrage und Abbrechen
  const vorher = JSON.stringify(kal.d), putsVorher = puts;
  await auf('V1'); await p.locator('#la-loeschen').scrollIntoViewIfNeeded(); await bild('leseansicht');
  pruef('Knopf „Aufgabe löschen“ mit Tippfläche ab 44 px', await p.innerText('#la-loeschen') === 'Aufgabe löschen' && (await p.locator('#la-loeschen').boundingBox()).height >= 44);
  await p.click('#la-loeschen'); await p.waitForSelector('#dlg2[open] #fform'); await bild('rueckfrage');
  const f = await p.innerText('#dlg2');
  pruef('Rückfrage nennt Titel, endgültig, Dateien bleiben', /Versehen <b>eins<\/b>/.test(f) && /endgültig/.test(f) && /OneDrive/.test(f), f);
  await p.click('#dlg2 [data-zu]'); await p.waitForFunction(() => !document.querySelector('#dlg2').open);
  pruef('Abbrechen: nichts gespeichert, Aufgabe bleibt offen', puts === putsVorher && JSON.stringify(kal.d) === vorher && await p.isVisible('#laform'));

  // 2. Löschen und Rückgängig
  const original = JSON.stringify(a('V1'));
  await p.click('#la-loeschen'); await p.click('#dlg2 [type=submit]'); await zu(); await meldung('Gelöscht'); await bild('geloescht');
  pruef('Gelöscht: weg aus Datei und Liste, kein Archiveintrag', !a('V1') && !kal.d.archiv.some((e) => e.ref === 'V1') && !(await p.locator('[data-aufgabe="V1"]').count()), kal.d.archiv);
  pruef('Übrige Aufgaben und unbekannte Felder bleiben', !!a('B1') && !!a('S1') && kal.d.zukunft === 7);
  pruef('Datei im OneDrive nicht angefasst', !geloescht.length, geloescht);
  await p.click('.meldung-aktion'); await meldung('Rückgängig gemacht');
  pruef('Rückgängig: Aufgabe vollständig zurück', JSON.stringify(a('V1')) === original && await p.locator('[data-aufgabe="V1"]').count() > 0, a('V1'));

  // 3. Serie: Hinweis auf Wiederholungen, frühere Erledigung bleibt
  await fragen('S1'); pruef('Serie: Rückfrage nennt alle Wiederholungen', /mit allen Wiederholungen/.test(await p.innerText('#dlg2')) && !/OneDrive/.test(await p.innerText('#dlg2')));
  await p.click('#dlg2 [type=submit]'); await zu(); await meldung('Gelöscht');
  pruef('Serie gelöscht, Verlauf und Archiv der früheren Erledigung bleiben', !a('S1') && kal.d.verlauf.length === 1 && kal.d.archiv.length === 1);

  // 4. Anderes Gerät speichert gleichzeitig: dessen Änderung bleibt
  await fragen('V1'); konflikt = (d) => d.aufgaben.push({ id: 'J1', titel: 'Von Jana', faellig: heute, person: 'Peter', bereich: '', notiz: '', rhythmus: null, erledigt: null });
  await p.click('#dlg2 [type=submit]'); await zu(); await meldung('Gelöscht');
  pruef('Gleichzeitige Änderung bleibt erhalten', !a('V1') && !!a('J1') && !!a('B1'), kal.d.aufgaben.map((x) => x.id));

  // 5. Inzwischen auf anderem Gerät erledigt oder gelöscht
  await fragen('J1'); konflikt = (d) => { d.aufgaben = d.aufgaben.filter((x) => x.id !== 'J1'); };
  await p.click('#dlg2 [type=submit]'); await zu();
  pruef('Schon weg: Hinweis ohne „Rückgängig“', await meldung('gibt es nicht mehr') && !(await p.locator('.meldung-aktion').count()));

  // 6. Sprachbefehl „Lösche …“: Aufgabe wird nach Rückfrage gelöscht, Termin weiter archiviert
  const sprache = async (titel) => { await p.evaluate((titel) => { sessionStorage.setItem('rb.auftrag', JSON.stringify({ modul: 'kalender', zeit: Date.now(), art: 'loeschen', titel })); document.dispatchEvent(new Event('rb-auftrag')); }, titel); await p.waitForSelector('#dlg2[open] #fform'); };
  kal.d.aufgaben.push({ id: 'W1', titel: 'Regenrinne reinigen', faellig: heute, person: 'Peter', bereich: '', notiz: '', rhythmus: null, erledigt: null });
  kal.d.termine.push({ id: 'T1', titel: 'Musterbesprechung', datum: heute, zeit: '23:50', zeitEnde: '', ort: '', person: 'Peter', bereich: '', notiz: '', rhythmus: null });
  puts++; await p.reload(); await p.waitForSelector('[data-aufgabe="W1"]'); await p.waitForTimeout(1500);
  await sprache('Regenrinne'); pruef('Sprachbefehl Aufgabe: Rückfrage „Aufgabe löschen?“, noch nichts gelöscht', /Aufgabe löschen\?[\s\S]*Regenrinne reinigen/.test(await p.innerText('#dlg2')) && !!a('W1'));
  await p.click('#dlg2 [data-zu]'); await p.waitForFunction(() => !document.querySelector('#dlg2').open); await p.click('.blatt-leiste [data-zu]'); await zu(); pruef('Sprachbefehl abgebrochen: Aufgabe bleibt', !!a('W1'));
  await sprache('Regenrinne'); await p.click('#dlg2 [type=submit]'); await zu(); await meldung('Gelöscht');
  pruef('Sprachbefehl Aufgabe: gelöscht, kein Archiveintrag', !a('W1') && !kal.d.archiv.some((e) => e.ref === 'W1'));
  await p.click('.meldung-aktion'); await meldung('Rückgängig gemacht'); pruef('Sprachbefehl: Rückgängig holt die Aufgabe zurück', !!a('W1'));
  await sprache('Musterbesprechung'); pruef('Sprachbefehl Termin: fragt weiter „Archivieren?“', /Archivieren\?/.test(await p.innerText('#dlg2')));
  await p.click('#dlg2 [type=submit]'); await zu(); await meldung('Archiviert');
  pruef('Sprachbefehl Termin: im Archiv', !kal.d.termine.length && kal.d.archiv.some((e) => e.ref === 'T1' && e.grund === 'archiviert'));

  // 7. Gleicher Titel bei Termin und Aufgabe (C262): der gesagte Typ entscheidet
  const d2 = new Date(H.getTime() + 864e5), morgen = `${d2.getFullYear()}-${String(d2.getMonth() + 1).padStart(2, '0')}-${String(d2.getDate()).padStart(2, '0')}`;
  kal.d.aufgaben.push({ id: 'Z2', titel: 'Zahnarzt', faellig: '', person: 'Peter', bereich: '', notiz: '', rhythmus: null, erledigt: null }, { id: 'N2', titel: 'Nur Aufgabe', faellig: '', person: 'Peter', bereich: '', notiz: '', rhythmus: null, erledigt: null });
  kal.d.termine.push({ id: 'Z1', titel: 'Zahnarzt', datum: morgen, zeit: '', zeitEnde: '', ort: '', person: 'Peter', bereich: '', notiz: '', rhythmus: null });
  puts++; await p.reload(); await p.waitForSelector('[data-aufgabe="Z2"]'); await p.waitForTimeout(1500);
  const auftrag = (a) => p.evaluate((a) => { sessionStorage.setItem('rb.auftrag', JSON.stringify({ modul: 'kalender', zeit: Date.now(), ...a })); document.dispatchEvent(new Event('rb-auftrag')); }, a);
  const schliessen = async () => { await p.click('#dlg2 [data-zu]'); await p.waitForFunction(() => !document.querySelector('#dlg2').open); await p.keyboard.press('Escape'); await zu(); };
  await auftrag({ art: 'loeschen', typ: 'termin', titel: 'Zahnarzt' }); await p.waitForSelector('#dlg2[open] #fform');
  pruef('„Lösche Termin“: nimmt den Termin', /Archivieren\?/.test(await p.innerText('#dlg2'))); await schliessen();
  await auftrag({ art: 'loeschen', typ: 'aufgabe', titel: 'Zahnarzt' }); await p.waitForSelector('#dlg2[open] #fform');
  pruef('„Lösche Aufgabe“: nimmt die Aufgabe, obwohl der Termin früher liegt', /Aufgabe löschen\?/.test(await p.innerText('#dlg2')));
  await p.click('#dlg2 [type=submit]'); await zu(); await meldung('Gelöscht'); pruef('Nur die Aufgabe ist weg', !a('Z2') && kal.d.termine.some((t) => t.id === 'Z1'));
  await auftrag({ art: 'loeschen', typ: 'termin', titel: 'Nur Aufgabe' });
  pruef('Nur anderer Typ vorhanden: Hinweis, nichts geöffnet', await meldung('Kein Termin „Nur Aufgabe“ gefunden, aber die Aufgabe „Nur Aufgabe“') && !(await p.locator('dialog[open]').count()) && !!a('N2'), await p.innerText('#meldung'));
  await auftrag({ art: 'verschieben', typ: 'aufgabe', titel: 'Zahnarzt', datum: morgen });
  pruef('Verschieben beachtet den Typ', await meldung('Keine Aufgabe „Zahnarzt“ gefunden, aber der Termin „Zahnarzt“') && !(await p.locator('dialog[open]').count()), await p.innerText('#meldung'));
  await auftrag({ art: 'loeschen', titel: 'Zahnarzt' }); await p.waitForSelector('#dlg2[open] #fform'); pruef('Ohne Typ: sucht in beidem', /Archivieren\?/.test(await p.innerText('#dlg2'))); await schliessen();

  // 8. Speichern scheitert: Fehler sichtbar, Aufgabe bleibt
  await fragen('B1'); kaputt = true; await p.click('#dlg2 [type=submit]');
  await meldung('Testfehler'); await p.waitForFunction(() => !document.querySelector('#la-loeschen')?.disabled, null, { timeout: 5000 }).catch(() => {});
  pruef('Fehler beim Speichern: Meldung, Aufgabe bleibt, Knöpfe wieder frei', !!a('B1') && await p.isVisible('#laform') && await p.isEnabled('#la-loeschen') && /Testfehler/.test(await p.innerText('#meldung')), await p.innerText('#meldung'));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nAUFGABE LÖSCHEN: BESTANDEN' : '\nAUFGABE LÖSCHEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
