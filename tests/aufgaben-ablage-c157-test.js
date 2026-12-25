// C157: Abgehakte Aufgaben mit Aufgabenblatt (PDF) und allen Unterlagen im OneDrive ablegen (Graph nachgestellt, erfundene Daten)
// Start: Testserver auf 8780, dann: node tests/aufgaben-ablage-c157-test.js (AUSGABE=Ordner speichert PDF und Bilder)
const { chromium, devices } = require('playwright');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  const heute = new Date().toLocaleDateString('sv'), jahr = heute.slice(0, 4);
  // Kleines OneDrive im Speicher
  let nr = 0, etag = 1, kopieHaengt = false; const el = new Map();
  const neu = (eltern, name, art, inhalt = '') => { const id = 'i' + (++nr); el.set(id, { id, name, eltern, art, inhalt }); return id; };
  const root = neu(null, 'root', 'ordner');
  const kinder = (id) => [...el.values()].filter((x) => x.eltern === id);
  const kind = (id, name) => kinder(id).find((x) => x.name.toLowerCase() === name.toLowerCase());
  const pfad = (x) => (x.eltern ? `${pfad(el.get(x.eltern))}/${x.name}` : '').replace(/^\/+/, '');
  const finde = (ab, p) => p.split('/').filter(Boolean).reduce((x, n) => x && kind(x.id, n), el.get(ab));
  const ordner = (p) => p.split('/').reduce((id, n) => kind(id, n)?.id || neu(id, n, 'ordner'), root);
  const zeig = (x) => ({ id: x.id, name: x.name, eTag: 'e' + etag, webUrl: `https://od.test/${x.id}`, parentReference: { id: x.eltern, driveId: 'D', path: `/drive/root:/${encodeURI(pfad(el.get(x.eltern || root)))}` },
    ...(x.art === 'ordner' ? { folder: { childCount: kinder(x.id).length } } : { file: {} }), '@microsoft.graph.downloadUrl': `https://dl.test/${x.id}` });
  const frei = (eltern, name) => { let n = name; for (let i = 1; kind(eltern, n); i++) n = name.replace(/(\.[^.]*)?$/, ` ${i}$1`); return n; };
  const anh = ordner('Kalender App/Anhänge'), belege = ordner('Haus/Belege');
  const mail = neu(anh, 'Angebot Muster.eml', 'datei', 'MAIL'), rech = neu(belege, 'Rechnung.pdf', 'datei', 'RECHNUNG'), rech2 = neu(anh, 'Rechnung.pdf', 'datei', 'ZWEITE'), serie = neu(anh, 'Ablesekarte.pdf', 'datei', 'KARTE');
  const g = { person: 'Peter', bereich: 'Haus', notiz: '', rhythmus: null, erledigt: null, faellig: heute };
  const kalId = neu(ordner('Kalender App'), 'kalender-daten.json', 'datei', JSON.stringify({ version: 1, termine: [], verlauf: [], export: null, bereiche: [], fremdesFeld: 7,
    archiv: [{ id: 'ALT', ref: 'x', art: 'aufgabe', grund: 'erledigt', am: '2026-01-05T08:00:00Z', wer: 'Peter', eintrag: { id: 'x', titel: 'Alte Sache' } }],
    aufgaben: [
      { ...g, id: 'A1', titel: 'Angebot prüfen: Dach/Süd', notiz: 'Größe „120 m²“ → 4.500 € – bitte klären 🙂\n' + 'Langer Text zum Umbrechen mit vielen Wörtern. '.repeat(120), anleitung: '1. Anrufen\n2. Bestätigen', kommentare: [{ von: 'Jana', am: '2026-12-01T10:00:00Z', text: 'Bitte bis Freitag.' }],
        bezug: { art: 'mail', id: mail, name: 'Angebot Muster.eml', ordner: 'Kalender App/Anhänge' }, anlagen: [{ art: 'datei', id: rech, name: 'Rechnung.pdf', ordner: 'Haus/Belege' }, { art: 'datei', id: rech2, name: 'Rechnung.pdf' }, { art: 'datei', id: 'weg', name: 'Verschwunden.pdf' }, { art: 'mail', url: 'https://outlook.test/1', titel: 'Nur Link' }] },
      { ...g, id: 'A2', titel: 'Lampe tauschen' }, { ...g, id: 'A3', titel: 'Versehen' }, { ...g, id: 'A5', titel: 'Haengt', bezug: { art: 'datei', id: rech, name: 'Rechnung.pdf' } },
      { ...g, id: 'M1', titel: 'Restmüll rausstellen', quelle: 'abfallkalender' },
      { ...g, id: 'R1', titel: 'Zähler ablesen', rhythmus: { einheit: 'monat', intervall: 1 }, bezug: { art: 'datei', id: serie, name: 'Ablesekarte.pdf' } }] }));
  const kal = () => JSON.parse(el.get(kalId).inhalt);
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const q = r.request(), m = q.method(), url = new URL(q.url());
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (url.pathname.endsWith('/$batch')) return json({ responses: q.postDataJSON().requests.map((x) => ({ id: x.id, status: 404, body: {} })) });
    let p = decodeURIComponent(url.pathname.replace('/v1.0/me/drive', '')), x, rest = '', name = '', eltern;
    const t = /^\/(?:root|items\/([^/:]+))(?::\/(.*?)(?::(\/.*)?)?$|(\/.*)?$)/.exec(p);
    if (!t) return json({ value: [] });
    const ab = t[1] || root; if (!el.has(ab)) return json({ error: { message: 'itemNotFound' } }, 404);
    if (t[2]) { x = finde(ab, t[2]); rest = t[3] || ''; const teile = t[2].split('/'); name = teile.pop(); eltern = finde(ab, teile.join('/')); } else { x = el.get(ab); rest = t[4] || ''; }
    if (rest === '/content' && m === 'PUT') {
      const c = url.searchParams.get('@microsoft.graph.conflictBehavior');
      if (x && x.id === kalId) { if (q.headers()['if-match'] !== 'e' + etag) return json({}, 412); etag++; }
      if (x && c === 'fail') return json({ error: { message: 'nameAlreadyExists' } }, 409);
      if (x && c !== 'rename') { x.inhalt = q.postDataBuffer().toString('latin1'); if (x.id === kalId) x.inhalt = q.postDataBuffer().toString('utf8'); return json(zeig(x)); }
      if (!eltern) return json({ error: { message: 'Elternordner fehlt' } }, 409);
      return json(zeig(el.get(neu(eltern.id, frei(eltern.id, name), 'datei', q.postDataBuffer()?.toString('latin1') || ''))), 201);
    }
    if (!x) return json({ error: { message: 'itemNotFound' } }, 404);
    if (rest === '/children' && m === 'POST') { const d = q.postDataJSON(); if (kind(x.id, d.name) && d['@microsoft.graph.conflictBehavior'] === 'fail') return json({ error: { message: 'nameAlreadyExists' } }, 409); return json(zeig(el.get(neu(x.id, frei(x.id, d.name), 'ordner'))), 201); }
    if (rest === '/children') return json({ value: kinder(x.id).map(zeig) });
    if (rest === '/copy') { const d = q.postDataJSON(); if (!kopieHaengt) setTimeout(() => neu(d.parentReference.id, d.name, 'datei', x.inhalt), 900); return r.fulfill({ status: 202, body: '' }); }
    if (m === 'PATCH') { const d = q.postDataJSON(); x.eltern = d.parentReference.id; x.name = d.name || x.name; return json(zeig(x)); }
    if (m === 'DELETE') { el.delete(x.id); return r.fulfill({ status: 204 }); }
    return json(zeig(x));
  });
  await ctx.route('https://dl.test/**', (r) => { const x = el.get(r.request().url().split('/').pop()); return r.fulfill({ contentType: 'application/json', body: x?.inhalt || '{}' }); });
  await ctx.route('https://openholidaysapi.org/**', (r) => r.abort());
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const laden = async (h) => { await p.goto('about:blank'); await p.goto('http://localhost:8780/kalender/#' + h); await p.waitForTimeout(2500); };
  const bis = async (f, ms = 30000) => { for (let i = 0; i < ms / 250; i++) { if (f()) return true; await p.waitForTimeout(250); } return false; };
  const arch = (ref) => (kal().archiv || []).find((e) => e.ref === ref);
  const inhalt = (o) => { const x = finde(root, o); return x ? kinder(x.id).map((k) => k.name).sort() : null; };
  const bild = async (n) => { if (process.env.AUSGABE) await p.screenshot({ path: `${process.env.AUSGABE}/${n}.png` }); };

  // 1. Ohne gewählten Ordner passiert nichts
  await laden('mehr');
  pruef('Ohne Wahl: keine Ablage, Hinweis unter Mehr', /Noch kein Ordner gewählt/.test(await p.innerText('#m-ablage')) && !finde(root, 'Kalender App/Erledigte Aufgaben'));
  // 2. Ordner im Baum wählen, neuen Unterordner nach Rückfrage anlegen
  await p.click('#m-ablage'); await p.waitForTimeout(900);
  pruef('Baum zeigt Ordner aus dem OneDrive', /Haus/.test(await p.innerText('.ob-baum')));
  await p.click('.ob-name[data-ob="Haus"]'); await p.waitForTimeout(500);
  pruef('Antippen setzt das Feld', (await p.inputValue('#ab-ordner')) === 'Haus');
  await p.fill('#ab-ordner', 'Haus/Erledigt'); await p.waitForTimeout(800); await bild('1-ablageort');
  await p.click('#abform [type=submit]'); await p.waitForTimeout(500);
  pruef('Fehlender Ordner: Rückfrage', /noch nicht/.test(await p.innerText('#dlg2')));
  await p.click('#fform [type=submit]'); await p.waitForTimeout(1500);
  pruef('Ort mit Kennung gespeichert, fremde Felder bleiben', kal().aufgabenAblage?.ordner === 'Haus/Erledigt' && kal().aufgabenAblage.id === finde(root, 'Haus/Erledigt')?.id && kal().fremdesFeld === 7, kal().aufgabenAblage);

  // 3. Formular: Datei anhängen, vorhandene Unterlagen sichtbar
  await laden('aufgaben');
  await p.click('[data-aufgabe="A2"]'); await p.waitForTimeout(400); await p.click('#la-bearbeiten');
  await p.setInputFiles('#e-anlage-datei', { name: 'Foto: Lampe.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('FOTO') }); await p.waitForTimeout(200);
  pruef('Neue Datei wartet aufs Sichern', /Wird beim Sichern angehängt/.test(await p.innerText('#e-unterlagen')) && !kind(anh, 'Foto Lampe.jpg'));
  await p.click('#eform [type=submit]'); await p.waitForTimeout(1500);
  pruef('Datei hochgeladen und an der Aufgabe', kal().aufgaben.find((a) => a.id === 'A2').bezug?.id === kind(anh, 'Foto Lampe.jpg')?.id, kal().aufgaben.find((a) => a.id === 'A2'));
  await p.click('[data-aufgabe="A1"]'); await p.waitForTimeout(400); await p.click('#la-bearbeiten');
  pruef('Alle fünf Unterlagen im Formular', (await p.locator('#e-unterlagen .bezug').count()) === 5);
  await p.locator('#e-anlage').scrollIntoViewIfNeeded(); await bild('2-aufgabe');
  await p.click('#eform [type=submit]'); await p.waitForTimeout(1200);
  pruef('Sichern ohne Änderung behält Unterlagen', kal().aufgaben.find((a) => a.id === 'A1').anlagen.length === 4 && kal().aufgaben.find((a) => a.id === 'A1').bezug.id === mail);

  // 4. Abhaken: Ordner mit PDF und Unterlagen
  await p.click('[data-erledigt="A1"]'); await p.waitForTimeout(1500);
  pruef('Frist für Rückgängig: noch nichts abgelegt', !finde(root, `Haus/Erledigt/${jahr}`));
  pruef('A1 abgelegt', await bis(() => arch('A1')?.ablage?.fertig), arch('A1'));
  const o1 = `Haus/Erledigt/${jahr}/${heute} Angebot prüfen Dach Süd`;
  pruef('Ordner enthält PDF und alle Dateien, gleiche Namen getrennt', JSON.stringify(inhalt(o1)) === JSON.stringify(['Angebot Muster.eml', 'Aufgabenblatt.pdf', 'Rechnung (2).pdf', 'Rechnung.pdf']), inhalt(o1));
  pruef('Inhalte richtig zugeordnet', finde(root, o1 + '/Rechnung.pdf')?.inhalt === 'RECHNUNG' && finde(root, o1 + '/Rechnung (2).pdf')?.inhalt === 'ZWEITE');
  pruef('Mail aus „Anhänge“ verschoben (kein Doppel), abgelegtes Original bleibt', el.get(mail).eltern === finde(root, o1).id && el.get(rech).eltern === belege);
  pruef('Fehlende Unterlagen vermerkt', JSON.stringify(arch('A1').ablage.fehlt) === JSON.stringify(['Verschwunden.pdf', 'Nur Link']), arch('A1').ablage);
  const pdf1 = finde(root, o1 + '/Aufgabenblatt.pdf').inhalt;
  pruef('PDF gültig aufgebaut', pdf1.startsWith('%PDF-1.4') && pdf1.trimEnd().endsWith('%%EOF') && +/startxref\n(\d+)/.exec(pdf1)[1] === pdf1.indexOf('xref\n0'));
  if (process.env.AUSGABE) fs.writeFileSync(`${process.env.AUSGABE}/Aufgabenblatt.pdf`, Buffer.from(pdf1, 'latin1'));

  // 5. Rückgängig: nichts abgelegt; Müll-Erinnerung: kein Blatt; Wiederholung: Kopie, Original bleibt für nächstes Mal
  await laden('aufgaben');
  await p.click('[data-erledigt="A3"]'); await p.waitForTimeout(900); await p.click('.meldung-aktion'); await p.waitForTimeout(900);
  await p.click('[data-erledigt="M1"]'); await p.waitForTimeout(900);
  await p.click('[data-erledigt="R1"]');
  pruef('R1 abgelegt', await bis(() => arch('R1')?.ablage?.fertig), arch('R1'));
  pruef('Wiederholung: Kopie im Ordner, Original bleibt', el.get(serie).eltern === anh && inhalt(`Haus/Erledigt/${jahr}/${heute} Zähler ablesen`)?.includes('Ablesekarte.pdf'));
  pruef('Rückgängig und Müll: nichts abgelegt', !inhalt(`Haus/Erledigt/${jahr}`).some((n) => /Versehen|Restmüll/.test(n)) && kal().aufgaben.some((a) => a.id === 'A3'), inhalt(`Haus/Erledigt/${jahr}`));

  // 6. App sofort geschlossen: wird beim nächsten Öffnen nachgeholt; Ablageordner inzwischen verschoben; eigener Ordner je Aufgabe
  await p.click('[data-aufgabe="A3"]'); await p.waitForTimeout(400); await p.click('#la-bearbeiten');
  await p.click('#e-ablage-feld summary'); await p.waitForTimeout(700);
  await p.fill('#e-ablage', 'Haus/Belege'); await p.click('#eform [type=submit]'); await p.waitForTimeout(1300);
  pruef('Eigener Ordner gespeichert', kal().aufgaben.find((a) => a.id === 'A3').ablageOrdner?.id === belege, kal().aufgaben.find((a) => a.id === 'A3'));
  await p.click('[data-erledigt="A3"]'); await p.waitForTimeout(700); await p.click('[data-erledigt="A2"]'); await p.waitForTimeout(700);
  await p.goto('about:blank'); await new Promise((r) => setTimeout(r, 10500));
  finde(root, 'Haus/Erledigt').eltern = root;
  await laden('mehr');
  pruef('Nachgeholt nach Neustart', await bis(() => arch('A2')?.ablage?.fertig && arch('A3')?.ablage?.fertig), [arch('A2'), arch('A3')]);
  pruef('Verschobener Ordner gefunden, Ort nachgeführt', !!finde(root, `Erledigt/${jahr}/${heute} Lampe tauschen/Foto Lampe.jpg`) && kal().aufgabenAblage.ordner === 'Erledigt' && !finde(root, 'Haus/Erledigt'), kal().aufgabenAblage);
  pruef('Eigener Ordner: PDF ohne Unterlagen direkt dort', !!finde(root, `Haus/Belege/${heute} Versehen.pdf`), inhalt('Haus/Belege'));

  // 7. Kopie bleibt hängen: nicht als fertig gemeldet, Wiederholung ohne Doppel
  await laden('aufgaben'); kopieHaengt = true;
  await p.click('[data-erledigt="A5"]'); await p.waitForTimeout(20000);
  pruef('Hängende Kopie: nicht fertig', arch('A5')?.ablage?.ordnerId && !arch('A5').ablage.fertig, arch('A5'));
  kopieHaengt = false; await laden('mehr');
  pruef('Danach fertig, genau ein Ordner', await bis(() => arch('A5')?.ablage?.fertig) && inhalt(`Erledigt/${jahr}`).filter((n) => /Haengt/.test(n)).length === 1 && inhalt(`Erledigt/${jahr}/${heute} Haengt`).length === 2, inhalt(`Erledigt/${jahr}`));

  // 8. Archiv zeigt den Ort; ältere nur auf Wunsch; gelöschter Ordner wird nie still neu angelegt
  pruef('Ältere erledigte nicht ungefragt abgelegt', !kal().archiv.find((e) => e.id === 'ALT').ablage);
  await p.click('#m-archiv'); await p.waitForTimeout(400); await p.fill('#ar-suche', 'Lampe'); await p.click('#ar-liste [data-archiv]'); await p.waitForTimeout(400);
  pruef('Archiv nennt Ablageort mit Öffnen', /Ablage im OneDrive/i.test(await p.innerText('#ardform')) && !!(await p.$('#ar-ablage'))); await bild('3-archiv');
  await laden('mehr'); await p.click('#m-ablage'); await p.waitForTimeout(700); await p.check('#ab-alt'); await p.click('#abform [type=submit]');
  pruef('Ältere auf Wunsch abgelegt, Jahr des Abhakens', await bis(() => kal().archiv.find((e) => e.id === 'ALT').ablage?.fertig) && !!finde(root, 'Erledigt/2026/2026-01-05 Alte Sache.pdf'));
  const weg = finde(root, 'Erledigt'); el.delete(weg.id);
  await laden('aufgaben'); await p.click('[data-erledigt="R1"]'); await p.waitForTimeout(14000);
  pruef('Gelöschter Ablageordner: Meldung, nichts neu angelegt', !finde(root, 'Erledigt') && !finde(root, 'Haus/Erledigt') && /nicht gefunden/.test(await p.innerText('#meldung')), await p.innerText('#meldung'));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nAUFGABEN-ABLAGE: BESTANDEN' : '\nAUFGABEN-ABLAGE: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
