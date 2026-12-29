// Start: Testseite auf Port 8780 wie bei ordner-test.js, dann: node tests/sofort-uebernehmen-c39-test.js
// C39: Haken und Zurufe übernimmt der Kalender sofort im Hintergrund, ohne geöffnet zu werden; nie doppelt, nichts geht verloren
const { chromium, devices } = require('playwright');
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const BASIS = 'http://localhost:8780/';
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  const auf = (id, titel, mehr = {}) => ({ id, titel, faellig: plus(0), zeit: '', person: 'Jana', von: 'Jana', erledigt: null, rhythmus: null, angelegt: '2026-01-01T08:00:00Z', ...mehr });
  const welt = () => ({ etag: 1, eingang: {}, meldungen: [], konflikte: 0, stoerung: false, langsam: 0, loeschenGeht: true,
    kal: { version: 1, termine: [], verlauf: [], archiv: [], export: { monat: plus(0).slice(0, 7) }, aufgaben: [auf('a1', 'Fenster putzen'), auf('a2', 'Blumen gießen', { rhythmus: { einheit: 'woche', intervall: 1 } }), auf('a3', 'Keller aufräumen')] } });
  const geraet = async (w, person = 'Jana', mehr = {}) => {
    const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method();
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) }).catch(() => {});
      const strom = /\/items\/(.+)\/contentStream/.exec(u);   // laden.js (C208): Kennung = Name
      if (strom) return r.fulfill({ contentType: 'application/json', body: strom[1] === 'k' ? JSON.stringify(w.kal) : w.eingang[strom[1]] || '{}' }).catch(() => {});
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('kalender-daten.json:/content') && m === 'PUT') {
        if (w.stoerung) return json({ error: { message: 'Störung' } }, 500);
        const passt = r.request().headers()['if-match'];
        if (w.langsam) await new Promise((f) => setTimeout(f, w.langsam));
        if (passt && passt !== 'e' + w.etag) { w.konflikte++; return json({}, 412); }
        w.kal = JSON.parse(r.request().postData()); w.etag++; return json({ eTag: 'e' + w.etag });
      }
      if (u.includes('kalender-daten.json?')) return json({ id: 'k', eTag: 'e' + w.etag, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
      if (u.includes('Kalender App/Eingang/') && m === 'PUT') { w.eingang[u.split('Eingang/')[1].split(':/content')[0]] = r.request().postData(); return json({ id: 'v' }); }
      if (u.includes('Kalender App/Eingang/') && m === 'DELETE') { if (w.loeschenGeht) delete w.eingang[u.split('Eingang/')[1]]; return w.loeschenGeht ? r.fulfill({ status: 204 }).catch(() => {}) : json({}, 500); }
      if (u.includes('Kalender App/Eingang:/children')) return json({ value: Object.keys(w.eingang).map((n) => ({ id: n, name: n, file: {}, lastModifiedDateTime: w.alt || new Date().toISOString(), '@microsoft.graph.downloadUrl': 'https://dl.test/e/' + encodeURIComponent(n) })) });
      if (u.includes('Meldungen/') && m === 'PUT') { w.meldungen.push(JSON.parse(r.request().postData())); return json({ id: 'm' }); }
      if (m === 'PUT') return json({ id: 'f', eTag: 'x' });
      if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
      return json({ id: 'x', folder: {} });
    });
    await ctx.route(/workers\.dev|openholidaysapi|login\.microsoftonline/, (r) => r.abort());   // nie echte Mitteilungen aus einem Test
    await ctx.addInitScript(([person, mehr]) => {
      const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
      for (const k of ['ka', 'fa', 'rb', 'se']) localStorage.setItem(k + '.token', t);
      if (person) localStorage.setItem('rb.person', JSON.stringify(person));
      localStorage.setItem('rb.starthilfeFertig', 'true');
      for (const k in mehr) localStorage.setItem(k, mehr[k]);
    }, [person, mehr]);
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
    p.start = async () => { await p.goto(BASIS); await p.waitForTimeout(1500); await p.evaluate(() => { const h = document.querySelector('.hinweis'); if (h) h.open = true; }); };
    p.bis = async (f, ms = 15000) => { for (let i = 0; i < ms / 100; i++) { if (await f()) return true; await p.waitForTimeout(100); } return false; };
    p.rahmen = () => p.locator('iframe[name=rb-still]').count();
    return p;
  };
  const teile = [];
  const leer = (w) => !Object.keys(w.eingang).length;

  teile.push(async () => { // 1. Haken auf der Startseite
    const w = welt(), p = await geraet(w); await p.start();
    const verlauf = await p.evaluate(() => history.length), adresse = p.url();
    await p.click('[data-ab=a1]');
    pruef('Haken: Aufgabe ist im Kalender erledigt, ohne ihn zu öffnen', await p.bis(() => !w.kal.aufgaben.some((a) => a.id === 'a1')), w.kal.aufgaben);
    pruef('Haken: steht im Archiv und im Verlauf', w.kal.archiv.some((x) => x.ref === 'a1' && x.grund === 'erledigt') && w.kal.verlauf.filter((v) => v.id === 'a1').length === 1);
    pruef('Haken: Eingang ist leer', await p.bis(() => leer(w)), Object.keys(w.eingang));
    pruef('Haken: Rahmen verschwindet wieder', await p.bis(async () => !(await p.rahmen())));
    pruef('Haken: Startseite bleibt stehen, „Zurück“ unverändert', p.url() === adresse && await p.evaluate(() => history.length) === verlauf, [p.url(), verlauf, await p.evaluate(() => history.length)]);
    pruef('Haken: andere Aufgaben unberührt', w.kal.aufgaben.length === 2 && w.kal.aufgaben.find((a) => a.id === 'a2').faellig === plus(0));
    pruef('Haken: Startseite vergisst ihren Merker', await p.bis(() => p.evaluate(() => !JSON.parse(localStorage.getItem('rb.erledigtHier') || '[]').length), 6000));
    // Mehrere hintereinander
    await p.click('[data-ab=a2]'); await p.waitForTimeout(300); await p.click('[data-ab=a3]');
    pruef('Zwei Haken schnell hintereinander: beide übernommen', await p.bis(() => leer(w) && !w.kal.aufgaben.some((a) => a.id === 'a3') && w.kal.aufgaben.find((a) => a.id === 'a2').faellig === plus(7)), w.kal.aufgaben);
    pruef('Keine Fehler', !p.errs.length, p.errs); await p.context().close();
  });
  teile.push(async () => { // 2. Zwei Geräte gleichzeitig, Wiederholung: nur einen Termin weiter
    const w = welt(); w.langsam = 500; const p = await geraet(w), q = await geraet(w, 'Peter'); await p.start(); await q.start();
    const name = new Date().toISOString().replace(/[:.]/g, '-') + ' Sprache.json';
    w.eingang[name] = JSON.stringify({ format: 'rueb-vorschlag', version: 1, von: 'Jana', sofort: true, titel: 'x', sammlung: 'abhaken', eintraege: [{ id: 'a2', titel: 'Blumen gießen' }] });
    w.eingang['2 ' + name] = JSON.stringify({ format: 'rueb-vorschlag', version: 1, von: 'Jana', sofort: true, titel: 'Zuruf', sammlung: 'eintraege', eintraege: [{ sprache: 'Paket holen', person: 'Peter', von: 'Jana', zuruf: true, gemeldet: true }] });
    await Promise.all([p, q].map((x) => x.evaluate(() => RB_SPRACHE.uebernehmen())));
    await p.bis(() => leer(w)); await p.bis(async () => !(await p.rahmen()) && !(await q.rahmen()));
    pruef('Zwei Geräte: Es gab wirklich einen Konflikt', w.konflikte > 0, w.konflikte);
    pruef('Zwei Geräte: Wiederholung rückt nur einmal weiter', w.kal.aufgaben.find((a) => a.id === 'a2').faellig === plus(7) && w.kal.verlauf.length === 1, [w.kal.aufgaben, w.kal.verlauf]);
    pruef('Zwei Geräte: Zuruf nur einmal angelegt', w.kal.aufgaben.filter((a) => a.titel === 'Paket holen').length === 1, w.kal.aufgaben);
    await p.context().close(); await q.context().close();
  });
  teile.push(async () => { // 3. Zuruf sprechen; Eingangsdatei lässt sich nicht löschen
    const w = welt(); w.loeschenGeht = false; const p = await geraet(w); await p.start();
    await p.click('#rb-mikro'); await p.fill('#rb-text', 'Sag Peter, bitte Müll rausbringen'); await p.dispatchEvent('#rb-text', 'input'); await p.click('#rb-ok');
    const da = () => w.kal.aufgaben.filter((a) => a.titel === 'Müll rausbringen');
    pruef('Zuruf: Aufgabe entsteht sofort', await p.bis(() => da().length === 1) && da()[0].person === 'Peter' && da()[0].zuruf === true, w.kal.aufgaben);
    pruef('Zuruf: genau eine Mitteilung', w.meldungen.length === 1, w.meldungen);
    await p.bis(async () => !(await p.rahmen())); await p.evaluate(() => RB_SPRACHE.uebernehmen()); await p.waitForTimeout(1500); await p.bis(async () => !(await p.rahmen()));
    pruef('Datei bleibt liegen: zweiter Durchgang legt nichts doppelt an', da().length === 1 && !leer(w), w.kal.aufgaben);
    await p.context().close();
  });
  teile.push(async () => { // 4. Störung: nichts verloren, der Kalender holt es später
    const w = welt(); w.stoerung = true; const p = await geraet(w); await p.start(); const vorher = JSON.stringify(w.kal);
    await p.click('[data-ab=a1]'); await p.waitForTimeout(1500); await p.bis(async () => !(await p.rahmen()));
    pruef('Störung: Daten unverändert, Haken wartet im Eingang', JSON.stringify(w.kal) === vorher && !leer(w), Object.keys(w.eingang));
    w.stoerung = false; await p.goto(BASIS + 'kalender/#aufgaben');
    pruef('Danach übernimmt ihn der geöffnete Kalender', await p.bis(() => leer(w) && !w.kal.aufgaben.some((a) => a.id === 'a1')), w.kal.aufgaben);
    await p.context().close();
  });
  teile.push(async () => { // 5. Im Büro gesprochen (Datei liegt schon): Startseite lässt übernehmen; ältere als 24 Stunden bleiben zur Prüfung
    const datei = (min) => new Date(Date.now() - min * 60e3).toISOString().replace(/[:.]/g, '-') + ' Sprache.json';
    const haken = JSON.stringify({ format: 'rueb-vorschlag', version: 1, von: 'Jana', sofort: true, titel: 'x', sammlung: 'abhaken', eintraege: [{ id: 'a1', titel: 'Fenster putzen' }] });
    const w = welt(); w.eingang[datei(5)] = haken; const p = await geraet(w); await p.start();
    pruef('Liegengeblieben: wird beim Öffnen der Startseite übernommen', await p.bis(() => leer(w) && !w.kal.aufgaben.some((a) => a.id === 'a1')), w.eingang);
    await p.context().close();
    const v = welt(); v.alt = new Date(Date.now() - 26 * 3600e3).toISOString(); v.eingang[datei(26 * 60)] = haken; const q = await geraet(v); await q.start(); await q.waitForTimeout(3000);
    pruef('Älter als 24 Stunden: bleibt zur Prüfung liegen', !leer(v) && v.kal.aufgaben.length === 3 && !(await q.rahmen()));
    await q.context().close();
  });
  teile.push(async () => { // 6. Gerät ohne Person: keine Frage im Verborgenen, Datei wartet
    const w = welt(), p = await geraet(w, ''); await p.start(); await p.evaluate(() => RB_SPRACHE.abhaken('a1', 'Fenster putzen')); await p.waitForTimeout(2500); await p.bis(async () => !(await p.rahmen()));
    pruef('Ohne gewählte Person: nichts übernommen, Datei wartet', !leer(w) && w.kal.aufgaben.length === 3); await p.context().close();
  });
  teile.push(async () => { // 7. Im Kalender selbst gesprochen
    const w = welt(), p = await geraet(w); await p.goto(BASIS + 'kalender/#aufgaben'); await p.waitForTimeout(2000);
    await p.click('#rb-mikro'); await p.fill('#rb-text', 'Zuruf an Peter: Reifen wechseln'); await p.dispatchEvent('#rb-text', 'input'); await p.click('#rb-ok');
    pruef('Im Kalender gesprochen: gleich da, ohne Neuladen und ohne Rahmen', await p.bis(() => leer(w) && w.kal.aufgaben.some((a) => a.titel === 'Reifen wechseln'), 6000) && !(await p.rahmen()), w.kal.aufgaben);
    pruef('Keine Fehler im Kalender', !p.errs.length, p.errs); await p.context().close();
  });
  await Promise.all(teile.map((f) => f().catch((e) => pruef('Ablauf: ' + String(e.message).split('\n')[0], false))));   // jeder Teil hat eigene Daten und eigenes Gerät
  await b.close(); console.log(ok ? 'ALLE BESTANDEN' : 'NICHT BESTANDEN'); process.exit(ok ? 0 : 1);
})();
