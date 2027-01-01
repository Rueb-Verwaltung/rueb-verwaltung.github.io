// C221: Startseite und Vorlesen rechnen Kalender und Familie direkt aus den Moduldaten; Übergabedatei nur als Rückfall.
// Alles gemockt, Daten erfunden. Start: Testseite auf Port 8780 wie bei ordner-test.js, dann: node tests/startseite-frisch-c221-test.js
const { chromium } = require('playwright');
const iso = (d) => d.toLocaleDateString('sv'), plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  // Ein kleines OneDrive: Pfad → { inhalt, etag }; „stoerung“ = Pfade, die mit 503 antworten
  const welt = () => ({ dateien: {}, stoerung: [], haengt: [], schreib: [], geladen: [], n: 0 });
  const legen = (w, pfad, inhalt) => { w.dateien[pfad] = { inhalt, etag: 'e' + ++w.n }; };
  const kontext = async (w, { person = "Peter" } = {}) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method();
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      const pfad = (/\/root:\/(.+?)(?::\/|\?|$)/.exec(u) || [])[1] || '';
      if (w.stoerung.some((s) => pfad === s)) return json({ error: {} }, 503);
      if (w.haengt.some((s) => pfad === s)) return;   // antwortet nie
      const strom = /\/items\/(.+)\/contentStream$/.exec(u);   // laden.js (C208): Kennung = Pfad
      if (strom) { w.geladen.push(strom[1]); if (w.stoerung.includes(strom[1])) return json({ error: {} }, 500); return w.dateien[strom[1]] ? r.fulfill({ contentType: 'application/json', body: text(w, strom[1]) }) : json({}, 404); }
      const meta = (p) => ({ id: p, name: p.split('/').pop(), file: {}, eTag: w.dateien[p].etag, webUrl: 'https://od.test/' + encodeURIComponent(p), lastModifiedDateTime: new Date().toISOString(), '@microsoft.graph.downloadUrl': 'https://dl.test/' + encodeURIComponent(p) });
      if (m === 'PUT') { w.schreib.push(pfad); legen(w, pfad, r.request().postData()); return json({ id: pfad, eTag: w.dateien[pfad].etag }); }
      if (m === 'DELETE') { delete w.dateien[pfad]; return r.fulfill({ status: 204 }); }
      if (/:\/children/.test(u)) { const l = Object.keys(w.dateien).filter((p) => p.startsWith(pfad + '/') && !p.slice(pfad.length + 1).includes('/')); return l.length || w.leer?.includes(pfad) ? json({ value: l.map(meta) }) : json({}, 404); }
      if (m === 'POST') return json({ id: 'ordner', folder: {} }, 201);
      if (!w.dateien[pfad]) return /\.\w+$/.test(pfad) ? json({}, 404) : json({ id: 'ordner', folder: {} });
      if (/:\/content/.test(u)) { w.geladen.push(pfad); return r.fulfill({ contentType: 'application/json', body: text(w, pfad) }); }
      return json(meta(pfad));
    });
    const text = (w2, p) => { const i = w2.dateien[p].inhalt; return typeof i === 'string' ? i : JSON.stringify(i); };
    await ctx.route('https://dl.test/**', (r) => { const p = decodeURIComponent(r.request().url().split('dl.test/')[1]); w.geladen.push(p); return w.dateien[p] ? r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: text(w, p) }) : r.fulfill({ status: 404, body: '' }); });
    await ctx.route('https://openholidaysapi.org/**', (r) => r.abort());
    await ctx.addInitScript(([person, tag]) => {
      const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
      for (const k of ['rb', 'ka', 'fa', 'se']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.person', JSON.stringify(person)); localStorage.setItem('rb.starthilfeFertig', 'true');
      localStorage.setItem('ka.ich', JSON.stringify(person)); localStorage.setItem('ka.cockpitTag', JSON.stringify(tag));
    }, [person, plus(0)]);
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
    p.start = async (warte = 1300) => { await p.goto('http://localhost:8780/?' + Math.random() + '#heute'); await p.waitForTimeout(warte); await p.evaluate(() => { const h = document.querySelector('.hinweis'); if (h) h.open = true; }); return p.innerText('#tag'); };   // Liste liegt seit C237 hinter dem Hinweis
    return { ctx, p };
  };
  const KAL = 'Kalender App/kalender-daten.json', KJ = 'Rüb Cockpit/kalender.json', FAM = 'Familie App/familie-daten.json', FJ = 'Rüb Cockpit/familie.json', EIN = 'Kalender App/Eingang';
  const uebergabe = (eintraege, stand = '2026-01-01T08:00:00Z', mehr = {}) => ({ format: 'rueb-cockpit', version: 1, modul: 'kalender', name: 'Kalender', link: 'http://localhost:8780/kalender/', stand, eintraege, zurufe: [], ...mehr });
  const auf = (id, titel, faellig, mehr = {}) => ({ id, titel, faellig, person: 'Peter', erledigt: null, angelegt: '2026-01-01T08:00:00Z', ...mehr });
  const e = (id, titel, datum, mehr = {}) => ({ id, art: 'aufgabe', titel, datum, person: 'Peter', ueberfaellig: datum < plus(0), ...mehr });
  const kalender = () => ({ version: 1, verlauf: [], export: { monat: plus(0).slice(0, 7), zeit: new Date().toISOString() }, kinder: [{ name: 'Testkind', farbe: 2 }],
    aufgaben: [auf('a1', 'Abgehakte Aufgabe', plus(0), { erledigt: new Date().toISOString() }), auf('a2', 'Neue Aufgabe', plus(0)), auf('a3', 'Alte offene Aufgabe', plus(-2)),
      auf('a4', 'Heft kaufen', plus(1), { person: 'Testkind' }), auf('a5', 'Serie gießen', plus(0), { rhythmus: { einheit: 'woche', intervall: 1 } }), auf('z1', 'Paket holen', '', { zuruf: true, von: 'Jana' })],
    termine: [{ id: 't1', titel: 'Wochentermin', datum: plus(-14), zeit: '18:00', person: 'Peter & Jana', rhythmus: { einheit: 'woche', intervall: 1 } }, { id: 't2', titel: 'Geburtstag Testkind', datum: plus(1), person: 'Testkind' }] });

  { // (a) Übergabe veraltet, Moduldaten neu
    const w = welt(); legen(w, KAL, kalender());
    legen(w, KJ, uebergabe([e('a1', 'Abgehakte Aufgabe', plus(0)), e('wv:alt', 'Wiedervorlage: Zähler ablesen', plus(0), { bereich: 'Wiedervorlage' })]));
    const { ctx, p } = await kontext(w); const t = await p.start();
    pruef('(a) Abgehakte Aufgabe ist weg', !/Abgehakte Aufgabe/.test(t), t);
    pruef('(a) Neue Aufgabe, Serie, Kind und Termin sind da', /Neue Aufgabe/.test(t) && /Serie gießen/.test(t) && /Testkind: Heft kaufen/.test(t) && /Wochentermin/.test(t), t);
    pruef('(a) Zuruf kommt aus den frischen Daten', /Paket holen/.test(await p.innerText('.g-pinnwand').catch(() => '')));
    pruef('(a) Wiedervorlage aus der Übergabedatei bleibt, wenn der Ordner nicht lesbar ist', /Zähler ablesen/.test(t), t);
    const feste = await p.evaluate(() => RB_TAGE.feiertageZwischen(RB_TAGE.heute(), RB_TAGE.heute()).length + RB_TAGE.uebersicht({ aufgaben: [], termine: [] }).eintraege.filter((x) => x.datum === RB_TAGE.heute() && x.bereich !== 'Feiertag').length);
    const z = await p.evaluate(() => ({ heute: +document.querySelector('.g-heute h2 span').textContent, ueber: +document.querySelector('.g-ueber h2 span').textContent, titel: document.title }));
    pruef('(a) Zähler richtig: Überfällig 1, Heute 4 plus feste Tage, Fenstertitel gleich', z.ueber === 1 && z.heute === 4 + feste && z.titel.startsWith(`(${5 + feste})`), { z, feste });
    // Wiedervorlage-Ordner lesbar: der gilt
    legen(w, 'Wiedervorlage/' + plus(0) + ' Vertrag prüfen Peter.pdf', 'x');
    const t2 = await p.start(); pruef('(a) Wiedervorlage frisch aus dem Ordner', /Vertrag prüfen Peter/.test(t2) && !/Zähler ablesen/.test(t2), t2);
    pruef('(a) Startseite schreibt nichts in Moduldaten', !w.schreib.length, w.schreib);
    pruef('(a) Keine Fehler', !p.errs.length, p.errs); await ctx.close();
  }
  { // Zurückkehren: geänderte Daten erscheinen, unveränderte werden nicht noch einmal geladen
    const w = welt(); legen(w, KAL, kalender()); const { ctx, p } = await kontext(w); await p.start();
    const zurueck = async () => { await p.evaluate(() => { geladenUm = 0; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(700); return p.innerText('#tag'); };
    const zahl = () => w.geladen.filter((x) => x === KAL).length, vor = zahl();
    await zurueck(); pruef('Unverändert: nur die Kennung geprüft, Datei nicht neu geladen', zahl() === vor, { vor, nach: zahl() });
    const k = kalender(); k.aufgaben.push(auf('neu', 'Von Claude ergänzt', plus(0))); legen(w, KAL, k);
    pruef('Beim Zurückkehren erscheint, was ein anderer geändert hat', /Von Claude ergänzt/.test(await zurueck()));
    // Offen liegen lassen: Ohne Änderung bleibt die Liste unberührt, eine Änderung erscheint von selbst
    await p.evaluate(async () => { geladenUm = 0; await auffrischen(); document.querySelector('#tag .eintrag').dataset.merk = '1'; geladenUm = 0; await auffrischen(); });
    pruef('Nichts geändert: Liste wird nicht neu gezeichnet', await p.evaluate(() => !!document.querySelector('#tag [data-merk]')));
    k.aufgaben = k.aufgaben.map((a) => (a.id === 'a3' ? { ...a, faellig: plus(31) } : a)); legen(w, KAL, k);
    pruef('Vorher steht die überfällige Aufgabe da', /Alte offene Aufgabe/.test(await p.innerText('#tag')));
    await p.waitForTimeout(62000);
    pruef('Seite bleibt offen: auf den nächsten Monat gerückte Aufgabe verschwindet binnen einer Minute von selbst', !/Alte offene Aufgabe/.test(await p.innerText('#tag')), await p.innerText('#tag'));
    await ctx.close();
  }
  { // (b) Rückfall
    const w = welt(); w.stoerung = [KAL]; legen(w, KAL, kalender()); legen(w, KJ, uebergabe([e('x', 'Aus der Übergabe', plus(0))], new Date(Date.now() - 3600e3).toISOString()));
    const { ctx, p } = await kontext(w); let t = await p.start();
    pruef('(b) Kalenderdaten nicht lesbar: kalender.json gilt, mit Hinweis', /Aus der Übergabe/.test(t) && /gerade nicht lesbar/.test(t), t);
    w.stoerung = []; for (const [n, inhalt] of [['kaputtes JSON', '{"aufgaben": ['], ['falscher Aufbau', { version: 1 }], ['unbrauchbarer Eintrag', { aufgaben: [], termine: [{ id: 'q', titel: 'ohne Datum' }] }]]) {
      legen(w, KAL, inhalt); await p.evaluate(() => localStorage.removeItem('rb.cache')); t = await p.start(); pruef(`(b) ${n}: Rückfall greift`, /Aus der Übergabe/.test(t), t);
    }
    legen(w, KAL, kalender()); t = await p.start(); pruef('(b) Wieder lesbar: frische Daten, kein Hinweis', /Neue Aufgabe/.test(t) && !/nicht lesbar/.test(t) && !/Aus der Übergabe/.test(t), t);
    w.stoerung = [KAL]; t = await p.start(); pruef('(b) Danach gestört: der neuere Stand dieses Geräts schlägt die ältere Übergabe', /Neue Aufgabe/.test(t) && !/Aus der Übergabe/.test(t) && /nicht lesbar/.test(t), t);
    w.stoerung = [KAL, KJ, 'Rüb Cockpit']; t = await p.start(); pruef('(b) Ganzes OneDrive gestört: letzter Stand bleibt stehen', /Neue Aufgabe/.test(t) && /nicht aktualisiert/.test(t), t);
    pruef('(b) Keine Fehler', !p.errs.length, p.errs); await ctx.close();
  }
  { // OneDrive antwortet für die Moduldaten nie: gespeicherter Stand sofort, Rückfall nach 10 s
    const w = welt(); w.haengt = [KAL]; legen(w, KAL, kalender()); legen(w, KJ, uebergabe([e('x', 'Aus der Übergabe', plus(0))]));
    const { ctx, p } = await kontext(w); const t = await p.start(11500); pruef('Keine Antwort: nach 10 Sekunden gilt der Rückfall', /Aus der Übergabe/.test(t), t); await ctx.close();
  }
  { // (c) ohne Netz
    const w = welt(); legen(w, KAL, kalender()); const { ctx, p } = await kontext(w); await p.start();
    await ctx.unroute('https://graph.microsoft.com/**'); await ctx.route('https://graph.microsoft.com/**', (r) => r.abort('internetdisconnected'));
    const t = await p.start(); pruef('(c) Ohne Netz: gespeicherter Stand mit Hinweis', /Neue Aufgabe/.test(t) && /Offline/.test(t) && !/Abgehakte Aufgabe/.test(t), t);
    pruef('(c) Keine Fehler', !p.errs.length, p.errs); await ctx.close();
  }
  { // (d) gleiche Daten, gleiches Ergebnis wie im Modul
    const w = welt(); legen(w, KAL, kalender()); legen(w, FAM, { version: 1, listen: [], vertraege: [], darlehen: [{ person: 'Testperson', richtung: 'geliehen', betrag: '100,50' }], gesundheit: [{ id: 'g1', titel: 'Kontrolle', art: 'Vorsorge', naechste: plus(1), person: 'Peter' }], fristen: [{ id: 'f1', titel: 'Frist neu', datum: plus(0) }, { id: 'f2', titel: 'Frist erledigt', datum: plus(0), erledigt: true }] });
    legen(w, FJ, { format: 'rueb-cockpit', version: 1, modul: 'familie', name: 'Familie', link: 'x', stand: '2026-01-01T08:00:00Z', eintraege: [e('f:f2', 'Frist erledigt', plus(0))] });
    legen(w, 'Wiedervorlage/' + plus(1) + ' Unterlagen Jana', 'x');
    const { ctx, p } = await kontext(w); const t = await p.start();
    pruef('(d) Familie: keine Fristen mehr aus der Familie (C253), Vorsorge da', !/Frist neu|Frist erledigt/.test(t) && /Vorsorge: Kontrolle/.test(t), t);
    const start = await p.evaluate(() => Object.fromEntries(LS.get('cache', []).map((m) => [m.modul, m])));
    const ohne = ({ stand, _direkt, ...m }) => JSON.stringify(m);
    const k = await ctx.newPage(); await k.goto('http://localhost:8780/kalender/#kalender'); await k.waitForTimeout(2000);
    const kd = JSON.parse(await k.evaluate(() => JSON.stringify(cockpitDaten())));
    pruef('(d) Kalender: Startseite und cockpitDaten() identisch', ohne(start.kalender) === ohne(kd) && kd.eintraege.length > 6, { start: start.kalender, modul: kd });
    pruef('(d) Kinderfarbe und Wiedervorlage enthalten', kd.eintraege.some((x) => x.id === 'a4' && x.farbe === '#2fb5a0' && x.person === 'Kinder') && kd.eintraege.some((x) => /^Wiedervorlage: Unterlagen Jana/.test(x.titel)), kd.eintraege);
    await k.goto('http://localhost:8780/familie/#listen'); await k.waitForTimeout(1800);
    const fd = JSON.parse(await k.evaluate(() => JSON.stringify(cockpitDaten())));
    pruef('(d) Familie: Startseite und cockpitDaten() identisch', ohne(start.familie) === ohne(fd) && fd.kennzahlen.darlehen[0].saldo === 100.5, { start: start.familie, modul: fd });
    // Der Kalender schreibt kalender.json weiter
    await k.goto('http://localhost:8780/kalender/#kalender'); await k.waitForTimeout(1500); await k.evaluate(() => cockpitSchreiben());
    pruef('(d) kalender.json wird weiter geschrieben', ohne(JSON.parse(w.dateien[KJ].inhalt)) === ohne(kd));
    await ctx.close();
  }
  { // (e) Abhaken
    const w = welt(); legen(w, KAL, kalender()); legen(w, KJ, uebergabe([])); const { ctx, p } = await kontext(w);
    // Seit C39 übernimmt der Kalender Haken sofort im Hintergrund (sofort-uebernehmen-c39-test.js). Hier der Fall, dass das nicht klappt.
    await ctx.route('**/kalender/**', (r) => (r.request().isNavigationRequest() && r.request().frame().parentFrame() ? r.fulfill({ contentType: 'text/html', body: '' }) : r.fallback()));
    await p.start();
    const titelVor = await p.title(), haken = async (id) => { await p.click(`#tag [data-ab="${id}"]`); await p.waitForTimeout(1200); };
    await haken('a2'); await haken('a5'); await haken('z1');
    const eingang = () => Object.keys(w.dateien).filter((x) => x.startsWith(EIN + '/'));
    pruef('(e) Drei Haken liegen im Kalender-Eingang, sonst nichts geschrieben', eingang().length === 3 && w.schreib.every((x) => x.startsWith(EIN + '/')), w.schreib);
    const t0 = await p.innerText('#tag'), zahl = (t) => +(/\((\d+)\)/.exec(t)?.[1] || 0);
    pruef('(e) Sofort weg, Zahl im Titel sinkt mit', !/Neue Aufgabe|Serie gießen|Paket holen/.test(t0) && zahl(await p.title()) === zahl(titelVor) - 2, { t0, titelVor, jetzt: await p.title() });
    let t = await p.start(); pruef('(e) Neu geladen, Kalender noch nicht geöffnet: springt nicht zurück', !/Neue Aufgabe|Serie gießen|Paket holen/.test(t), t);
    legen(w, KJ, uebergabe([e('a2', 'Neue Aufgabe', plus(0))], new Date(Date.now() + 5000).toISOString()));
    const k1 = kalender(); k1.aufgaben.push(auf('n', 'Fremde Änderung', plus(0))); legen(w, KAL, k1);
    t = await p.start(); pruef('(e) Anderes Gerät speichert dazwischen: bleibt weg, Fremdes erscheint', !/Neue Aufgabe|Serie gießen|Paket holen/.test(t) && /Fremde Änderung/.test(t), t);
    // Kalender öffnen: übernimmt die Haken
    const k = await ctx.newPage(); await k.goto('http://localhost:8780/kalender/#aufgaben'); await k.waitForTimeout(4000); await k.close();
    const d = JSON.parse(w.dateien[KAL].inhalt), serie = d.aufgaben.find((a) => a.id === 'a5');
    pruef('(e) Kalender hat übernommen: Eingang leer, Serie eine Woche weiter', !eingang().length && serie?.faellig === plus(7), { eingang: eingang(), serie });
    t = await p.start(); pruef('(e) Danach weiter weg, Merkliste geleert', !/Neue Aufgabe|Serie gießen|Paket holen/.test(t) && (await p.evaluate(() => ERLEDIGT_HIER.size)) === 0, { t, rest: await p.evaluate(() => [...ERLEDIGT_HIER.values()]) });
    // Wieder geöffnet: erscheint wieder
    const a2 = d.aufgaben.find((a) => a.id === 'a2'); if (a2) a2.erledigt = null; else d.aufgaben.push(auf('a2', 'Neue Aufgabe', plus(0))); legen(w, KAL, d);
    pruef('(e) Im Kalender wieder geöffnet: erscheint wieder', /Neue Aufgabe/.test(await p.start()));
    // Haken im Eingang verworfen (älter als eine Minute): Aufgabe kommt zurück
    await haken('a2'); for (const x of eingang()) delete w.dateien[x]; w.leer = [EIN];
    pruef('(e) Gerade erst abgehakt: Liste des Eingangs darf hinterherhinken', !/Neue Aufgabe/.test(await p.start()));
    await p.evaluate(() => localStorage.setItem('rb.erledigtHier', JSON.stringify(JSON.parse(localStorage.getItem('rb.erledigtHier')).map((x) => ({ ...x, zeit: x.zeit - 120000 })))));
    pruef('(e) Haken verworfen: Aufgabe kommt zurück', /Neue Aufgabe/.test(await p.start()));
    // Merkliste aus der Zeit vor C221 (nur Kennungen)
    await p.evaluate(() => { localStorage.setItem('rb.erledigtHier', '["a2"]'); localStorage.setItem('rb.erledigtHierZeit', String(Date.now() + 60000)); });
    pruef('(e) Alte Merkliste wird verstanden', !/Neue Aufgabe/.test(await p.start()));
    pruef('(e) Keine Fehler', !p.errs.length, p.errs); await ctx.close();
  }
  { // Vorlesen: auf der Startseite und in einem Modul ohne die Bausteine
    const w = welt(); legen(w, KAL, kalender()); legen(w, KJ, uebergabe([e('a1', 'Abgehakte Aufgabe', plus(0)), e('wv:alt', 'Wiedervorlage: Zähler ablesen', plus(0))])); legen(w, FAM, { version: 1, listen: [], gesundheit: [{ id: 'g1', titel: 'Kontrolle neu', art: 'Vorsorge', naechste: plus(0) }] });
    const { ctx, p } = await kontext(w);
    const lies = async (seite, warte = 1500) => {
      await p.goto('http://localhost:8780/' + seite); await p.waitForTimeout(1800);
      await p.click('#rb-mikro'); await p.fill('#rb-text', 'Was steht heute an?'); await p.dispatchEvent('#rb-text', 'input'); await p.click('#rb-ok'); await p.waitForTimeout(warte);
      return p.innerText('body');
    };
    for (const s of ['#heute', 'scan-eingang/#post']) { const t = await lies(s); const v = (/Hallo Peter[^\n]*/.exec(t) || [''])[0];
      pruef(`Vorlesen frisch (${s})`, /Neue Aufgabe/.test(v) && !/Abgehakte/.test(v) && /Zähler ablesen/.test(v) && /Kontrolle neu/.test(v), v || t.slice(0, 400)); }
    w.stoerung = [KAL]; const v = (/Hallo Peter[^\n]*/.exec(await lies('#heute', 5500)) || [''])[0]; pruef('Vorlesen: Rückfall auf kalender.json', /Abgehakte Aufgabe/.test(v), v);
    await ctx.close();
  }
  await b.close(); console.log(ok ? '\nC221 STARTSEITE FRISCH: BESTANDEN' : '\nC221 STARTSEITE FRISCH: FEHLER'); process.exit(ok ? 0 : 1);
})();
