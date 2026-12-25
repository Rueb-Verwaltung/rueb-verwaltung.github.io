// C131: Anleitung je Aufgabe, Archivieren statt Löschen, Abhaken archiviert mit Wer und Wann, Wiederherstellen und erneut anlegen
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  const H = new Date(); const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const heute = iso(H), morgen = iso(new Date(H.getTime() + 864e5));
  let kal = { version: 1, termine: [{ id: 'T1', titel: 'Musterbesprechung', datum: morgen, zeit: '10:00', zeitEnde: '', ort: '', person: 'Peter', bereich: '', notiz: 'mit Unterlagen', rhythmus: null }],
    verlauf: [], export: null, bereiche: [],
    aufgaben: [{ id: 'R1', titel: 'Zähler ablesen', faellig: heute, person: 'Peter', bereich: '', notiz: '', anleitung: 'Keller, Zähler links\nFoto in Ordner Zähler', rhythmus: { einheit: 'monat', intervall: 1 }, erledigt: null },
      { id: 'L1', titel: 'Altfall erledigt', faellig: '2026-01-01', person: '', bereich: '', notiz: '', rhythmus: null, erledigt: '2026-01-02' }] };
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('kalender-daten.json:/content') && m === 'PUT') { kal = JSON.parse(r.request().postData()); return json({ eTag: 'e2' }); }
    if (m === 'PUT') return json({ id: 'f' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({ id: 'x', folder: {} });
  });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('ka.export', '"0"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const laden = async (h) => { await p.goto('http://localhost:8780/kalender/#' + h); await p.waitForTimeout(2500); };
  await laden('aufgaben');

  // 1. Neue Aufgabe mit Anleitung
  await p.click('.plus'); await p.waitForTimeout(400);
  await p.fill('#e-titel', 'Fenstergriffe tauschen'); await p.fill('#e-datum', heute);
  await p.click('#e-art [data-w="aufgabe"]');
  await p.click('#e-anleitung-feld summary'); await p.fill('#e-anleitung', '1. Griffe im Baumarkt\n2. Schraubendreher im Keller');
  await p.click('#eform [type=submit]'); await p.waitForTimeout(1200);
  const a = kal.aufgaben.find((x) => x.titel === 'Fenstergriffe tauschen');
  pruef('Anleitung gespeichert', a && a.anleitung === '1. Griffe im Baumarkt\n2. Schraubendreher im Keller', a);
  pruef('Zeile zeigt Chip „Anleitung“', /Anleitung/.test(await p.innerText('main')));
  await p.click(`[data-aufgabe="${a.id}"]`); await p.waitForTimeout(400); await p.click('#la-bearbeiten');
  pruef('Blatt: Anleitung aufgeklappt, Knopf heißt Archivieren', await p.$eval('#e-anleitung-feld', (d) => d.open) && (await p.innerText('#e-loeschen')) === 'Archivieren');
  await p.click('dialog[open] button[data-zu], #eform [type=submit]'); await p.waitForTimeout(800);

  // 2. Abhaken → Archiv mit Wer und Wann, Liste ohne Eintrag
  await laden('aufgaben');
  await p.click(`[data-erledigt="${a.id}"]`); await p.waitForTimeout(1200);
  let e = (kal.archiv || []).find((x) => x.ref === a.id);
  pruef('Abgehakt: aus der Liste raus', !kal.aufgaben.some((x) => x.id === a.id), kal.aufgaben.map((x) => x.id));
  pruef('Abgehakt: im Archiv mit Wer/Wann/Anleitung', e && e.grund === 'erledigt' && e.wer === 'Peter' && /^\d{4}-\d\d-\d\dT/.test(e.am) && e.eintrag.anleitung.startsWith('1. Griffe') && e.eintrag.erledigt === heute, e);
  pruef('Verlauf weiter geführt', kal.verlauf.some((v) => v.id === a.id && v.wer === 'Peter'));
  // 3. Rückgängig
  await p.click('.meldung-aktion'); await p.waitForTimeout(1200);
  pruef('Rückgängig: wieder in der Liste, Archiveintrag weg', kal.aufgaben.some((x) => x.id === a.id && !x.erledigt) && !(kal.archiv || []).some((x) => x.ref === a.id), [kal.aufgaben.length, kal.archiv]);
  await p.click(`[data-erledigt="${a.id}"]`); await p.waitForTimeout(1200);

  // 4. Wiederkehrend: bleibt, Schnappschuss im Archiv
  await p.click('[data-erledigt="R1"]'); await p.waitForTimeout(1200);
  const r1 = kal.aufgaben.find((x) => x.id === 'R1'), er = kal.archiv.find((x) => x.ref === 'R1');
  pruef('Wiederkehrend: nächste Fälligkeit, Archiv-Schnappschuss', r1 && r1.faellig > heute && er && er.eintrag.faellig === heute && er.eintrag.rhythmus?.einheit === 'monat', [r1, er]);
  await laden('aufgaben');
  await p.click('details.klapp summary'); await p.waitForTimeout(300);
  const fertigText = await p.innerText('details.klapp');
  pruef('Liste „Erledigt“: Archiv mit Wer + Altfall', /Fenstergriffe tauschen/.test(fertigText) && /· Peter/.test(fertigText) && /Altfall erledigt/.test(fertigText), fertigText);

  // 5. Termin archivieren
  await laden('kalender');
  await p.evaluate(() => terminBlatt(S.daten.termine.find((t) => t.id === 'T1'))); await p.waitForTimeout(400);
  await p.click('#e-loeschen'); await p.waitForTimeout(300);
  pruef('Rückfrage nennt Archiv', /Archiv/.test(await p.innerText('#dlg2')));
  await p.click('#fform [type=submit]'); await p.waitForTimeout(1200);
  const et = kal.archiv.find((x) => x.ref === 'T1');
  pruef('Termin archiviert, nicht gelöscht', !kal.termine.length && et && et.grund === 'archiviert' && et.art === 'termin' && et.eintrag.notiz === 'mit Unterlagen', et);

  // 6. Mehr → Archiv → Wiederherstellen
  await laden('mehr');
  pruef('Mehr zeigt Archiv (3)', /Archiv \(3\)/.test(await p.innerText('main')));
  await p.click('#m-archiv'); await p.waitForTimeout(400);
  pruef('Archivliste zeigt 3', (await p.locator('#ar-liste [data-archiv]').count()) === 3);
  await p.click('#ar-filter [data-w="archiviert"]'); await p.waitForTimeout(200);
  pruef('Filter Archiviert: 1', (await p.locator('#ar-liste [data-archiv]').count()) === 1);
  await p.fill('#ar-suche', 'keller'); await p.click('#ar-filter [data-w="alle"]'); await p.waitForTimeout(200);
  pruef('Suche findet Anleitungstext', (await p.locator('#ar-liste [data-archiv]').count()) === 2);
  await p.fill('#ar-suche', ''); await p.click('#ar-filter [data-w="archiviert"]'); await p.waitForTimeout(200);
  await p.click('#ar-liste [data-archiv]'); await p.waitForTimeout(400);
  const dt = await p.innerText('dialog[open]');
  pruef('Detail: Wer, Notiz, Knöpfe', /Archiviert/.test(dt) && /Peter/.test(dt) && /mit Unterlagen/.test(dt) && /Wieder\u00adherstellen/.test(dt) && /Erneut anlegen/.test(dt), dt);
  await p.click('#ar-wieder'); await p.waitForTimeout(1200);
  const et2 = kal.archiv.find((x) => x.ref === 'T1');
  pruef('Wiederhergestellt; Archiv behält Vermerk', kal.termine.some((t) => t.id === 'T1') && et2 && et2.zurueck?.wer === 'Peter', [kal.termine, et2]);

  // 7. Wiederkehrende aktiv → Wiederherstellen gesperrt; erledigte erneut anlegen
  await p.click('#m-archiv'); await p.waitForTimeout(400);
  await p.click(`#ar-liste [data-archiv="${er.id}"]`); await p.waitForTimeout(400);
  pruef('Aktive Aufgabe: Wiederherstellen gesperrt', await p.$eval('#ar-wieder', (x) => x.disabled));
  await p.click('#ar-zurueck'); await p.waitForTimeout(300);
  e = kal.archiv.find((x) => x.ref === a.id);
  await p.click(`#ar-liste [data-archiv="${e.id}"]`); await p.waitForTimeout(400);
  await p.click('#ar-neu'); await p.waitForTimeout(500);
  pruef('Erneut anlegen: Vorlage mit Anleitung', (await p.inputValue('#e-titel')) === 'Fenstergriffe tauschen' && (await p.inputValue('#e-anleitung')).includes('Schraubendreher') && !(await p.$('#e-schnell')));
  await p.click('#eform [type=submit]'); await p.waitForTimeout(1200);
  const neuA = kal.aufgaben.filter((x) => x.titel === 'Fenstergriffe tauschen');
  pruef('Neue Aufgabe mit neuer ID, offen', neuA.length === 1 && neuA[0].id !== a.id && !neuA[0].erledigt && neuA[0].anleitung.includes('Schraubendreher'), neuA);

  // 8. Excel: Anleitung-Spalte, Archiv-Blatt, gelöschte Zeile wird archiviert
  const xl = await p.evaluate(() => { const bl = exportBlaetter(S.daten); return { namen: bl.map((x) => x.name), aKopf: bl[0].spalten.map((s) => s.titel), arch: bl.find((x) => x.name === 'Archiv').zeilen }; });
  pruef('Excel: Blatt Archiv + Spalte Anleitung', xl.namen.includes('Archiv') && xl.aKopf.at(-1) === 'Anleitung' && xl.arch.length === kal.archiv.length && xl.arch.some((z) => z[13].includes('Keller')), xl);
  const fehlt = await p.evaluate(() => { const d = JSON.parse(JSON.stringify(S.daten)); excelAnwenden(d, [{ art: 'termin', typ: 'fehlt', id: 'T1', an: true }]);
    return { termine: d.termine.length, letzt: d.archiv.at(-1) }; });
  pruef('Excel-Löschung archiviert (wer „Excel“)', fehlt.termine === 0 && fehlt.letzt.ref === 'T1' && fehlt.letzt.wer === 'Excel' && fehlt.letzt.grund === 'archiviert', fehlt);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nKALENDER-ARCHIV: BESTANDEN' : '\nKALENDER-ARCHIV: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
