// C206: Tippen auf eine Aufgabe öffnet die Leseansicht (Notiz, Anleitung, Unterlagen, Kommentare); „Bearbeiten“ führt ins Formular.
// Start: Testserver auf 8780 (siehe datenerhalt-test.js), dann: node tests/aufgabe-leseansicht-c206-test.js
// Bilder: SHOT=/pfad/bild.png (legt bild-<name>.png an). Graph nachgestellt, Daten erfunden.
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const clip = fs.readFileSync(path.join(__dirname, 'medien-clip.webm'));
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#6a8"/></svg>');
const wav = (() => { const n = 8000 * 20, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; })();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return iso(d); };
const heute = plus(0), de = (i) => `${i.slice(8)}.${i.slice(5, 7)}.${i.slice(0, 4)}`;
const notiz = [...Array.from({ length: 60 }, (_, i) => `Zeile ${i + 1}: Fenster im Musterzimmer prüfen und Ergebnis notieren.`), '', 'Aktenzeichen' + 'X'.repeat(180), 'https://beispiel.test/seite?a=1&b=2', '<img src=x onerror="window.__boese=1"> <b>fett</b>', 'ENDE DER NOTIZ'].join('\n');
const anlagen = [{ art: 'datei', id: 'V1', name: 'Heizung.webm' }, { art: 'datei', id: 'T1', name: 'Sprachnachricht.wav' }, { art: 'datei', id: 'P1', name: 'Angebot.pdf' }, { art: 'mail', id: 'E1', name: 'Anfrage.eml' },
  { art: 'mail', url: 'https://outlook.test/mail/1', titel: 'Alte Mail' }, ...Array.from({ length: 8 }, (_, i) => ({ art: 'datei', id: 'D' + i, name: `Protokoll ${i + 1}.pdf` }))];
const stand = () => ({ version: 1, zukunft: 7, export: null, bereiche: [], archiv: [], verlauf: [{ id: 'S1', titel: 'Zähler ablesen', faellig: plus(-30), am: plus(-30), wer: 'Jana' }],
  termine: [{ id: 'T9', titel: 'Musterbesprechung', datum: heute, zeit: '10:00', zeitEnde: '', ort: '', person: 'Peter', bereich: '', notiz: 'Terminnotiz', rhythmus: null }],
  aufgaben: [
    { id: 'L1', titel: 'Fenster prüfen', faellig: heute, zeit: '14:30', zeitEnde: '15:00', ort: 'Musterstraße 1', person: 'Peter', bereich: 'Haus', notiz, anleitung: '1. Leiter holen\n2. Griffe prüfen', rhythmus: null, erledigt: null, von: 'Jana', angelegt: '2026-12-01T10:00:00Z', neuFeld: 'bleibt',
      bezug: { art: 'datei', id: 'F1', name: 'Fenster.svg', ordner: 'Haus/Bilder' }, anlagen, kommentare: [{ von: 'Jana', am: '2026-12-02T10:00:00Z', text: 'Bitte bald' }] },
    { id: 'N1', titel: 'Nur ein Titel', faellig: '', person: '', bereich: '', notiz: '', rhythmus: null, erledigt: null },
    { id: 'S1', titel: 'Zähler ablesen', faellig: heute, person: 'Peter', bereich: '', notiz: 'Keller', rhythmus: { einheit: 'monat', intervall: 1 }, erledigt: null },
    { id: 'A1', titel: 'Altfall fertig', faellig: '2026-01-01', person: '', bereich: '', notiz: 'alt', rhythmus: null, erledigt: '2026-01-02' },
    { id: 'Z1', titel: 'Müll rausbringen', faellig: '', person: 'Jana', von: 'Peter', zuruf: true, bereich: '', notiz: '', rhythmus: null, erledigt: null, angelegt: new Date().toISOString() }] });

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  const errs = []; let kal, puts = 0;
  const seite = async ({ hash = 'aufgaben', auftrag = null, geraet = devices['iPhone 13'], hell = false } = {}) => {
    kal = stand(); puts = 0;
    const ctx = await b.newContext({ ...geraet });
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method();
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('kalender-daten.json?')) return json({ eTag: 'e' + puts, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
      if (u.includes('kalender-daten.json:/content') && m === 'PUT') { kal = JSON.parse(r.request().postData()); puts++; return json({ eTag: 'e' + puts }); }
      if (m === 'PUT') return json({ id: 'f' });
      if (u.includes('/thumbnails/')) return json({ url: 'https://dl.test/bild' });
      const i = /\/items\/(\w+)(\?|$)/.exec(u); if (i && m === 'GET') return json({ id: i[1], webUrl: 'https://od.test/' + i[1], '@microsoft.graph.downloadUrl': 'https://dl.test/' + ({ V1: 'clip', T1: 'ton' }[i[1]] || 'bild') });
      if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
      return json({ id: 'x', folder: {} });
    });
    await ctx.route('https://dl.test/**', (r) => { const u = r.request().url();
      if (u.endsWith('/bild')) return r.fulfill({ contentType: 'image/svg+xml', body: svg });
      if (u.endsWith('/clip')) return r.fulfill({ contentType: 'video/webm', body: clip });
      if (u.endsWith('/ton')) return r.fulfill({ contentType: 'audio/wav', body: wav });
      r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }); });
    for (const h of ['https://od.test/**', 'https://outlook.test/**']) await ctx.route(h, (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
    await ctx.addInitScript(({ auftrag, hell }) => { if (!location.origin.includes('localhost')) return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('ka.wen', '"alle"'); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('ka.export', '"0"'); localStorage.setItem('rb.design', hell ? '"hell"' : '"dunkel"');
      if (auftrag && !sessionStorage.getItem('c206')) { sessionStorage.setItem('c206', '1'); sessionStorage.setItem('rb.auftrag', JSON.stringify({ modul: 'kalender', zeit: Date.now(), ...auftrag })); } }, { auftrag, hell });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/kalender/#' + hash); await p.waitForSelector(hash === 'kalender' ? '[data-termin], dialog[open]' : '[data-aufgabe], dialog[open]'); await p.waitForTimeout(1500);
    return p;
  };
  const auf = async (p, id) => { await p.locator(`[data-aufgabe="${id}"]`).first().click(); await p.waitForSelector('#laform'); await p.waitForTimeout(350); };
  const zu = (p) => p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 5000 }).then(() => p.waitForTimeout(500));
  const bild = async (p, n) => { if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', `-${n}.png`) }); };
  const da = (p, sel) => p.waitForSelector(sel, { timeout: 8000 }).then(() => true, () => false);
  const laeuft = (p, art) => p.waitForFunction((a) => (document.querySelector('.med-gross ' + a)?.currentTime || 0) > 0.2, art, { timeout: 8000 }).then(() => true, () => false);
  const a = (id) => kal.aufgaben.find((x) => x.id === id);

  // 1. Inhalt und Reihenfolge
  let p = await seite(); const vorher = JSON.stringify(kal), putsVorher = puts;
  await auf(p, 'L1'); await bild(p, 'lesen-oben');
  const t = await p.innerText('#laform');
  pruef('Titel, Fälligkeit mit Uhrzeit, Person, Bereich, Ort', ['Fenster prüfen', `${de(heute)}, 14:30–15:00 Uhr`, 'Peter', 'Haus', 'Musterstraße 1'].every((x) => t.includes(x)), t.slice(0, 300));
  pruef('Leere Angaben fehlen (keine Wiederholung)', !/Wiederholung/.test(t));
  const pos = ['Fenster prüfen', 'Fällig', 'Zeile 1:', 'ENDE DER NOTIZ', '1. Leiter holen', 'Fenster.svg', 'Bitte bald'].map((x) => t.indexOf(x));
  pruef('Reihenfolge: Titel, Angaben, Notiz, Anleitung, Unterlagen, Kommentare', pos.every((x, i) => x >= 0 && (!i || x > pos[i - 1])), pos);
  const n = await p.$eval('#laform .ar-text', (e) => ({ text: e.textContent, h: e.scrollHeight - e.clientHeight, w: e.scrollWidth - e.clientWidth, zeilen: e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight) }));
  pruef('Notiz vollständig, Umbrüche erhalten, nichts abgeschnitten', n.text === notiz && n.h <= 1 && n.w <= 0 && n.zeilen >= 64, { ...n, text: n.text.length });
  pruef('Kein HTML aus der Notiz, keine Links', !(await p.evaluate(() => window.__boese)) && await p.locator('#laform .ar-text *').count() === 0);
  pruef('Kein Querlauf im Blatt', await p.$eval('.blatt-inhalt', (e) => e.scrollWidth <= e.clientWidth));
  pruef('Öffnet oben, Tastatur bleibt zu', await p.evaluate(() => document.querySelector('.blatt-inhalt').scrollTop === 0 && !/TEXTAREA|INPUT/.test(document.activeElement.tagName)));
  pruef('Leiste: Schließen, Bearbeiten, Erledigt', (await p.locator('.blatt-leiste button').allInnerTexts()).join('|') === 'Schließen|Bearbeiten|Erledigt');

  // 2. Unterlagen
  pruef('Alle 14 Unterlagen mit Knopf', await p.locator('#laform [data-bezug]').count() === 14 && !(await p.locator('#laform [data-bezug-weg]').count()));
  await p.locator('[data-bezug="3"]').scrollIntoViewIfNeeded(); await bild(p, 'lesen-unterlagen');
  await p.click('[data-bezug="0"]'); pruef('Foto öffnet in der App', await da(p, '.med-gross img')); await p.click('.med-gross [data-zu]'); await p.waitForTimeout(400);
  await p.click('[data-bezug="1"]'); pruef('Video spielt in der App', await laeuft(p, 'video')); await p.goBack(); await p.waitForTimeout(500);
  pruef('Zurück schließt nur das Video, Aufgabe bleibt offen', await p.locator('.med-gross').count() === 0 && await p.isVisible('#laform'));
  await p.click('[data-bezug="2"]'); pruef('Ton spielt in der App', await laeuft(p, 'audio')); await p.click('.med-gross [data-zu]'); await p.waitForTimeout(400);
  for (const [i, name, ziel] of [[3, 'PDF', 'https://od.test/P1'], [4, 'Abgelegte Mail', 'https://od.test/E1'], [5, 'Alter Eintrag nur mit Link', 'https://outlook.test/mail/1'], [13, 'Letzte Unterlage', 'https://od.test/D7']]) {
    const app = i !== 5; if (app) { await p.click(`[data-bezug="${i}"]`); await p.waitForSelector('dialog.anz'); }   // seit C207 in der App, OneDrive als Ausweg
    const [f] = await Promise.all([p.context().waitForEvent('page'), p.click(app ? '.anz-od' : `[data-bezug="${i}"]`)]); await f.waitForURL(ziel, { timeout: 5000 }).catch(() => {});
    pruef(`${name} öffnet ${new URL(ziel).host}`, f.url() === ziel, f.url()); await f.close(); if (app) { await p.click('.anz-zu'); await p.waitForTimeout(400); }
  }
  pruef('Knopf heißt bei altem Eintrag „In Outlook öffnen“', (await p.innerText('[data-bezug="5"]')) === 'In Outlook öffnen');

  // 3. Schließen auf drei Wegen, nichts gespeichert
  await p.click('.blatt-leiste [data-zu]'); await zu(p);
  await auf(p, 'L1'); await p.goBack(); await zu(p); pruef('Zurück-Geste schließt das Blatt, Kalender bleibt', /\/kalender\//.test(p.url()) && await p.isVisible('[data-aufgabe="L1"]'));
  await auf(p, 'L1'); await p.keyboard.press('Escape'); await zu(p);
  pruef('Öffnen und Schließen speichert nichts', puts === putsVorher && JSON.stringify(kal) === vorher, [putsVorher, puts]);

  // 4. Ohne Notiz und Unterlagen
  await auf(p, 'N1'); const tn = await p.innerText('#laform'); await bild(p, 'lesen-leer');
  pruef('Leere Aufgabe: nur Titel und Kommentare', /Nur ein Titel/.test(tn) && !/Notiz|Anleitung|Unterlage|Fällig|Person|Bereich|Ort\b/.test(tn), tn);
  pruef('Leere Aufgabe: Tastatur bleibt zu', await p.evaluate(() => document.activeElement.tagName !== 'TEXTAREA'));

  // 5. Kommentar
  await p.fill('#k-text', 'Erster <b>Kommentar</b>'); await p.click('#k-senden'); await p.waitForTimeout(900);
  pruef('Kommentar gespeichert und sichtbar, Blatt bleibt offen', a('N1').kommentare?.[0]?.text === 'Erster <b>Kommentar</b>' && a('N1').kommentare[0].von === 'Peter' && /Erster <b>Kommentar<\/b>/.test(await p.innerText('.kommentare')) && await p.isVisible('#laform'), a('N1'));
  await p.fill('#k-text', 'Zweiter'); await p.click('#k-senden'); await p.waitForTimeout(900);
  pruef('Zweiter Kommentar kommt dazu', a('N1').kommentare.length === 2);

  // 6. Bearbeiten und Sichern (mit angefangenem Kommentar)
  await p.fill('#k-text', 'angefangen'); await p.click('#la-bearbeiten'); await p.waitForSelector('#eform');
  pruef('Bearbeiten: Formular mit Kommentaren, Angefangenes bleibt', await p.inputValue('#e-titel') === 'Nur ein Titel' && await p.locator('.kommentar').count() === 2 && await p.inputValue('#k-text') === 'angefangen');
  await p.fill('#e-titel', 'Neuer Titel'); await p.click('#eform [type=submit]'); await zu(p); await p.waitForTimeout(500);
  pruef('Sichern: Titel neu, Kommentare bleiben', a('N1').titel === 'Neuer Titel' && a('N1').kommentare.length === 2, a('N1'));
  await auf(p, 'L1'); await p.click('#la-bearbeiten'); await p.waitForSelector('#eform');
  pruef('Formular vollständig: Notiz, 14 Unterlagen, Archivieren', await p.inputValue('#e-notiz') === notiz && await p.locator('#e-unterlagen .bezug').count() === 14 && await p.innerText('#e-loeschen') === 'Archivieren');
  await p.goBack(); await zu(p); pruef('Zurück-Geste schließt auch das Formular mit einem Schritt', /\/kalender\//.test(p.url()));
  await auf(p, 'L1'); await p.click('#la-bearbeiten'); await p.click('#eform [type=submit]'); await zu(p); await p.waitForTimeout(500);
  pruef('Sichern ohne Änderung erhält alles', a('L1').notiz === notiz && a('L1').neuFeld === 'bleibt' && a('L1').bezug.id === 'F1' && a('L1').anlagen.length === 13 && kal.zukunft === 7, a('L1'));

  // 7. Erledigt und Rückgängig, Serie, bereits erledigte Aufgabe
  await auf(p, 'L1'); await p.click('#la-status'); await zu(p); await p.waitForTimeout(500);
  const ar = kal.archiv.find((e) => e.ref === 'L1');
  pruef('Erledigt: im Archiv mit Wer, aus der Liste', !a('L1') && ar?.grund === 'erledigt' && ar.wer === 'Peter' && ar.eintrag.notiz === notiz && kal.verlauf.some((v) => v.id === 'L1'));
  await p.click('.meldung-aktion'); await p.waitForTimeout(1200);
  pruef('Rückgängig: Aufgabe wieder da, Archiv leer', a('L1') && !a('L1').erledigt && a('L1').anlagen.length === 13 && !kal.archiv.some((e) => e.ref === 'L1') && !kal.verlauf.some((v) => v.id === 'L1'));
  await auf(p, 'S1'); pruef('Serie: Wiederholung steht im Blatt', /Wiederholung/.test(await p.innerText('#laform')));
  await p.click('#la-bearbeiten'); pruef('Verlauf bleibt im Formular', /Zuletzt erledigt/.test(await p.innerText('#eform'))); await p.keyboard.press('Escape'); await zu(p);
  await auf(p, 'S1'); await p.click('#la-status'); await zu(p); await p.waitForTimeout(500);
  pruef('Serie: nächste Fälligkeit, Kopie im Archiv', a('S1')?.faellig > heute && !a('S1').erledigt && kal.archiv.some((e) => e.ref === 'S1'), a('S1'));
  await p.click('details.klapp summary'); await auf(p, 'A1'); await bild(p, 'lesen-erledigt');
  pruef('Erledigte Aufgabe: „Wieder öffnen“ und Datum', await p.innerText('#la-status') === 'Wieder öffnen' && /Erledigt\s+02\.01\.2026/.test(await p.innerText('#laform')));
  await p.click('#la-status'); await zu(p); await p.waitForTimeout(500);
  pruef('Wieder öffnen: offen, übrige Angaben unverändert', a('A1')?.erledigt === null && a('A1').notiz === 'alt' && a('A1').faellig === '2026-01-01', a('A1'));

  // 8. Zuruf: Leseansicht, Datum setzen geht weiter über Bearbeiten
  await auf(p, 'Z1'); await p.click('#la-bearbeiten'); await p.fill('#e-datum', plus(3)); await p.click('#eform [type=submit]'); await zu(p); await p.waitForTimeout(500);
  pruef('Zuruf: Datum gesetzt, Zuruf bleibt, Stand „geplant“', a('Z1').faellig === plus(3) && a('Z1').zuruf === true && a('Z1').von === 'Peter' && /geplant/.test(await p.innerText('main')), a('Z1'));

  // 9. Inzwischen anderswo entfernt
  await auf(p, 'N1'); await p.evaluate(() => { S.daten.aufgaben = S.daten.aufgaben.filter((x) => x.id !== 'N1'); }); await p.click('#la-bearbeiten'); await zu(p);
  pruef('Aufgabe inzwischen weg: Hinweis statt leerem Formular', /gibt es nicht mehr/.test(await p.innerText('#meldung')));

  // 10. Archiv zeigt weiter dieselben Angaben
  await p.click('details.klapp summary').catch(() => {}); await p.locator('[data-archiv]').first().click(); await p.waitForSelector('#ardform');
  pruef('Archiv unverändert: Was, Erledigt, Notiz', /Was[\s\S]*Erledigt[\s\S]*Notiz/.test(await p.innerText('#ardform')));
  await p.context().close();

  // 11. Kalender: Aufgabe zum Lesen, Termin wie bisher, neuer Eintrag wie bisher
  p = await seite({ hash: 'kalender' });
  await auf(p, 'L1'); pruef('Kalender: Aufgabe öffnet die Leseansicht', /ENDE DER NOTIZ/.test(await p.innerText('#laform'))); await p.click('.blatt-leiste [data-zu]'); await zu(p);
  await p.locator('[data-termin="T9"]').first().click(); await p.waitForSelector('dialog[open]');
  pruef('Termin öffnet weiter direkt das Formular', await p.locator('#eform').count() === 1 && await p.inputValue('#e-titel') === 'Musterbesprechung'); await p.keyboard.press('Escape'); await zu(p);
  await p.click('.plus'); pruef('Neuer Eintrag wie bisher', await da(p, '#e-schnell')); await p.context().close();

  // 12. Sprachbefehle gehen direkt ins Formular
  p = await seite({ auftrag: { art: 'verschieben', titel: 'Zähler ablesen', datum: plus(5), uhrzeit: '10:00' } }); await da(p, '#eform');
  pruef('Sprachbefehl „verschieben“: Formular mit neuem Datum', await p.inputValue('#e-datum') === plus(5) && await p.inputValue('#e-von') === '10:00' && a('S1').faellig === heute); await p.context().close();
  p = await seite({ auftrag: { art: 'loeschen', titel: 'Zähler ablesen' } });
  pruef('Sprachbefehl „löschen“: fragt nach', await da(p, '#dlg2[open]') && /Aufgabe löschen\?/.test(await p.innerText('#dlg2')) && !!a('S1')); await p.context().close();

  // 13. Schmales Handy, hell und dunkel: Tippflächen und nichts läuft über
  for (const hell of [false, true]) {
    p = await seite({ hell, geraet: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } });
    for (const id of ['L1', 'A1']) {
      if (id === 'A1') await p.click('details.klapp summary');
      await auf(p, id); await bild(p, `320-${hell ? 'hell' : 'dunkel'}-${id}`);
      const m = await p.evaluate(() => { const r = (e) => e.getBoundingClientRect(); const k = [...document.querySelectorAll('#laform .blatt-leiste button, #laform [data-bezug], #k-senden')];
        return { thema: document.documentElement.dataset.theme, feld: r(document.querySelector('#k-text')).width, klein: k.filter((e) => r(e).height < 44 || r(e).width < 44).map((e) => e.textContent), ueber: k.filter((e) => e.scrollWidth > e.clientWidth || r(e).right > innerWidth).map((e) => e.textContent), quer: document.querySelector('.blatt-inhalt').scrollWidth - document.querySelector('.blatt-inhalt').clientWidth, unten: Math.max(...[...document.querySelectorAll('.blatt-leiste button')].map((e) => r(e).bottom)) <= innerHeight }; });
      pruef(`320 px ${hell ? 'hell' : 'dunkel'} ${id}: Tippflächen ab 44 px, nichts abgeschnitten`, m.thema === (hell ? 'light' : 'dark') && m.feld > 200 && !m.klein.length && !m.ueber.length && m.quer <= 0 && m.unten, m);
      if (id === 'L1') { await p.locator('#k-text').scrollIntoViewIfNeeded(); await bild(p, `320-${hell ? 'hell' : 'dunkel'}-unten`); }
      await p.click('.blatt-leiste [data-zu]'); await zu(p);
    }
    await p.context().close();
  }
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nLESEANSICHT: BESTANDEN' : '\nLESEANSICHT: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
