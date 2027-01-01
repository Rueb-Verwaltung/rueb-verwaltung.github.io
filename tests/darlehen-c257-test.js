// C257 (ersetzt C26): Finanzen › Darlehen führt alle Darlehen: Kredite der Banken und private. Private Buchungen kommen aus der
// Familie-Datei (nur lesen) und werden ohne Doppelzählung in die eigene Datei übernommen. Alle Daten erfunden.
// Start: Testserver auf 8780, dann: node tests/darlehen-c257-test.js   (Bilder nach $BILDER)
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  const heute = new Date().toLocaleDateString('sv');
  const familie = { version: 1, listen: [], routinen: [], vertraege: [], darlehen: [
    { id: 'd1', richtung: 'geliehen', person: 'Oma', betrag: 20000, datum: '2026-03-01', bemerkung: 'Start' }, { id: 'd2', richtung: 'geliehen', person: 'Oma', betrag: '-5000', datum: '2026-09-01', bemerkung: 'Rückzahlung' },
    { id: 'd3', richtung: 'verliehen', person: 'Tom', betrag: 150.5, datum: '2026-11-01' }] };
  const grund = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  grund.vermoegen = [{ id: 'i1', typ: 'immobilie', name: 'Haus A', wert: 300000, nutzung: 'selbst' }, { id: 'k1', typ: 'kredit', name: 'Haus A - Kredit 1', restschuld: 100000, zins: 3, stichtag: heute, objekt: 'i1' },
    { id: 'k2', typ: 'kredit', name: 'Autokredit', restschuld: 8000, zins: 5, stichtag: heute }, { id: 't1', typ: 'depot', name: 'Tagesgeld', wert: 5000, stichtag: heute }];
  delete grund.darlehen;
  const neu = async (geraet = 'Pixel 7', { kaputt = false, rc = structuredClone(grund), fam = familie, eingang = [] } = {}) => {
    const z = { rc, put: [], kaputt }; let v = 1;
    const ctx = await b.newContext({ ...devices[geraet], locale: 'de-DE', serviceWorkers: 'block' });
    await ctx.addInitScript(() => { if (origin === 'null') return; const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'rb', 'fa']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); });
    await ctx.route((u) => u.hostname !== 'localhost', async (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u === 'https://dl.test/r') return json(z.rc); if (u === 'https://dl.test/f') return json(fam);
      if (u.startsWith('https://dl.test/v')) return json(eingang[Number(u.slice(17))]);
      if (/Familie App\/Eingang/.test(u) && m === 'GET') return json({ value: eingang.map((_, i) => ({ id: 'v' + i, name: `v${i}.json`, file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/v' + i })) });
      if (m !== 'GET') z.put.push(u.replace(/^.*root:/, ''));
      if (/realcash-daten\.json:\/content/.test(u) && m === 'PUT') { z.rc = JSON.parse(r.request().postData()); return json({ eTag: 'e' + (++v) }); }
      if (m === 'PUT') return json({ eTag: 'x', id: 'x' });
      if (/realcash-daten\.json/.test(u)) return json({ id: 'rc', eTag: 'e' + v, '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
      if (/familie-daten\.json/.test(u)) return z.kaputt ? json({}, 503) : json({ id: 'f', eTag: 'f1', '@microsoft.graph.downloadUrl': 'https://dl.test/f' });
      return json({ value: [] }, /children|search/.test(u) ? 200 : 404);
    });
    const p = await ctx.newPage(); z.errs = []; p.on('pageerror', (e) => z.errs.push(e.message));
    p.auf = async (h) => { await p.goto('about:blank'); await p.goto('http://localhost:8780/' + h); await p.waitForTimeout(1800); };
    p.text = async () => (await p.innerText('main')).replace(/\s+/g, ' '); return [p, z];
  };
  const netto = (p) => p.evaluate(() => Math.round(__rc.vermoegenSumme().netto * 100) / 100);
  const bild = (p, n) => process.env.BILDER && p.screenshot({ path: `${process.env.BILDER}/c257-${n}.png`, fullPage: true });

  const [p, z] = await neu(); await p.auf('realcash/#darlehen'); let t = await p.text();
  pruef('Titel und Reiter „Darlehen“', await p.innerText('#titel') === 'Darlehen' && await p.innerText('.nav a[aria-current="page"]') === 'Darlehen');
  pruef('Alle Darlehen: beide Kredite, geliehen und verliehen', ['Haus A', 'Kredit 1', 'Autokredit', 'Geliehen von Oma', 'Verliehen an Tom'].every((x) => t.includes(x)), t);
  pruef('Restschuld 123.000 = Banken 108.000 + privat 15.000', /Restschuld heute 123\.000/i.test(t) && /Banken \(2\) 108\.000/.test(t) && /Privat geliehen 15\.000/.test(t), t);
  pruef('Verliehenes ist Forderung, nicht Schuld', /verliehen \(Forderung\) 151/.test(t), t);
  pruef('Nettovermögen zählt Privates einmal mit', await netto(p) === 300000 + 5000 - 108000 - 15000 + 150.5, await netto(p));
  pruef('Ansehen schreibt keine Darlehensdaten', !z.put.some((x) => /-daten/.test(x)), z.put); await bild(p, 'darlehen');
  const vorher = await netto(p); await p.click('[data-pd-uebernehmen]'); await p.waitForTimeout(900);
  pruef('Übernommen: drei Buchungen mit Zahl und Kennung', z.rc.darlehen?.length === 3 && z.rc.darlehen[1].betrag === -5000 && z.rc.einstellungen.darlehenAusFamilie.join() === 'd1,d2,d3', z.rc.darlehen);
  pruef('Danach gleiche Summe, kein Hinweis mehr, Familie-Datei unberührt', await netto(p) === vorher && !/Aus Familie übernehmen/.test(await p.text()) && !z.put.some((x) => /familie/i.test(x)), z.put);
  pruef('Übriger Inhalt der Datei unverändert', JSON.stringify(z.rc.posten.map((x) => x.id)) === JSON.stringify((await p.evaluate(() => S.daten.posten.map((x) => x.id)))) && z.rc.vermoegen.length === 4);
  // Rückzahlung buchen
  await p.click('#plus'); await p.click('[data-dl="privat"]'); await p.fill('#pd-person', 'Oma'); await p.fill('#pd-betrag', '-5'); await p.click('#pdform [type=submit]'); await p.waitForTimeout(200);
  pruef('Betrag mit Minus wird abgelehnt', await p.isVisible('#pdform') && z.rc.darlehen.length === 3);
  await p.click('[data-pd-art="weniger"]'); await p.fill('#pd-betrag', '1.000,50'); await bild(p, 'formular'); await p.click('#pdform [type=submit]'); await p.waitForTimeout(900);
  pruef('Rückzahlung mindert die Schuld', z.rc.darlehen.length === 4 && z.rc.darlehen[3].betrag === -1000.5 && await netto(p) === vorher + 1000.5, z.rc.darlehen);
  // Übernommenes löschen: kommt aus Familie nicht zurück
  await p.click('[data-pd="d3"]'); await p.click('[data-pd-loeschen]'); await p.click('#frform [type=submit]'); await p.waitForTimeout(900); await p.auf('realcash/#darlehen');
  pruef('Gelöschtes kommt nach Neustart nicht zurück', !/Tom/.test(await p.text()) && z.rc.darlehen.length === 3, await p.text());
  await p.click('[data-pd="d1"]'); pruef('Bearbeiten zeigt Auszahlung und Betrag ohne Vorzeichen', await p.inputValue('#pd-betrag') === '20.000' && await p.getAttribute('[data-pd-art="mehr"]', 'aria-pressed') === 'true', await p.inputValue('#pd-betrag')); await p.click('#dlg [data-zu]'); await p.waitForTimeout(400);
  await p.click('[data-v-edit="k2"]'); pruef('Kredit öffnet sein Formular', await p.inputValue('#v-name') === 'Autokredit'); await p.click('#dlg [data-zu]'); await p.waitForTimeout(400);
  await p.click('.nav a[href="#vermoegen"]'); await p.waitForTimeout(400); t = await p.text(); pruef('Vermögen: privat geliehen in der Aufstellung, Weg zu allen Darlehen', /Privat geliehen −14\.000/.test(t) && await p.isVisible('[data-zu-darlehen]'), t); await bild(p, 'vermoegen');
  const sa = await p.evaluate(() => { return { schuld: saRechnung().passivaSumme }; }).catch((e) => String(e));
  pruef('Selbstauskunft enthält das private Darlehen', sa && sa.schuld === 108000 + 13999.5, sa);
  const xl = await p.evaluate(() => vermoegenBlatt(S.daten, { T: (r, f, x) => `<c r="${r}">${x}</c>`, N: (r, f, x) => `<c r="${r}">${x}</c>`, F: (r, f, x) => `<c r="${r}">=${x}</c>` }));
  pruef('Excel: Zeile „Privat-Darlehen“ bei den Restschulden', /<c r="A17">Privat-Darlehen<\/c><c r="B17">Geliehen von Oma<\/c><c r="C17"><\/c><c r="E17">13999\.5<\/c>/.test(xl), xl.slice(-500));
  // Suche und Startseite
  await p.auf('#heute'); await p.fill('#suche', 'Oma'); await p.waitForTimeout(1500); let s = await p.$$eval('#treffer a', (l) => l.map((a) => a.getAttribute('href')));
  pruef('Suche: jede Buchung einmal, führt zu Finanzen › Darlehen', s.filter((x) => /realcash\/#darlehen/.test(x)).length === 3, s);
  pruef('Kachel heißt „Finanzen“', (await p.$$eval('.module .name', (l) => l.map((x) => x.textContent))).includes('Finanzen'));
  await p.auf('familie/#geld'); pruef('Alte Adresse in Familie führt hierher', /\/realcash\/#darlehen$/.test(p.url()), p.url());
  pruef('Keine JS-Fehler', !z.errs.length, z.errs);

  // Erste Änderung ohne Knopf übernimmt nur diese Buchung; die übrigen zählen weiter mit
  const [q, y] = await neu('iPhone 13'); await q.auf('realcash/#darlehen'); await q.click('[data-pd="d2"]'); await q.fill('#pd-betrag', '4000'); await q.click('#pdform [type=submit]'); await q.waitForTimeout(900);
  pruef('Ändern vor dem Übernehmen: nichts doppelt, nichts verloren, nur die eine kopiert', y.rc.darlehen?.length === 1 && y.rc.darlehen[0].betrag === -4000 && y.rc.einstellungen.darlehenAusFamilie.join() === 'd2' && /Geliehen von Oma 16\.000/.test(await q.text()), y.rc.darlehen);
  // Familie nicht lesbar
  const [f, w] = await neu('iPhone 13', { kaputt: true }); await f.auf('realcash/#darlehen'); pruef('Familie nicht lesbar: deutlicher Hinweis statt stiller Lücke', /nicht lesbar/.test(await f.text()), await f.text());
  w.kaputt = false; await f.auf('realcash/#darlehen'); w.kaputt = true; await f.auf('realcash/#darlehen'); pruef('Später gestört: letzter Stand gilt', /Geliehen von Oma 15\.000/.test(await f.text()), await f.text());
  // Lücken überall sichtbar, Monats-Excel wartet
  const [g, v] = await neu('Pixel 7', { kaputt: true }); await g.auf('realcash/#vermoegen');
  pruef('Familie nicht lesbar: auch Vermögen und Selbstauskunft sagen es', /nicht lesbar/.test(await g.text()) && (await g.evaluate(() => saRechnung().fehlt.join())).includes('nicht lesbar'), await g.text());
  pruef('Monats-Excel wird ohne private Darlehen nicht geschrieben', !v.put.some((x) => /xlsx/.test(x)), v.put);
  v.kaputt = false; await g.auf('realcash/#vermoegen'); await g.waitForTimeout(1200); pruef('Danach wird sie nachgeholt', v.put.some((x) => /xlsx/.test(x)), v.put);
  // Freier Text als Betrag, nur private Darlehen, frischer Stand beim Übernehmen, Doppelzählung in der Selbstauskunft
  const text = { ...familie, darlehen: [{ id: 't1', richtung: 'geliehen', person: 'Oma', betrag: '5000 Euro', datum: '2026-01-01' }, { id: 't2', richtung: 'geliehen', person: 'Oma', betrag: '20.000,-', datum: '2026-02-01' }, { id: 't3', richtung: 'geliehen', person: 'Oma', betrag: '-1.234,50', datum: '2026-03-01' }] };
  const nurPrivat = structuredClone(grund); nurPrivat.vermoegen = [];
  const [h, x] = await neu('Pixel 7', { fam: text, rc: nurPrivat }); await h.auf('realcash/#vermoegen');
  pruef('Textbeträge zählen, Vermögen auch nur mit privaten Darlehen', /Nettovermögen heute −23\.766/i.test(await h.text()), await h.text());
  const sf = await h.evaluate(() => { S.daten.selbstauskunft = { sonstSchulden: [{ text: 'Privatdarlehen Oma', betrag: 1 }, { text: 'Leasing', betrag: 2 }] }; const r = [...saRechnung().fehlt]; delete S.daten.selbstauskunft; return r.join(); });
  pruef('Selbstauskunft warnt vor doppeltem Privatdarlehen', /zählt es doppelt/.test(sf) && !/Leasing/.test(sf), sf);
  await h.auf('#heute'); await h.fill('#suche', 'Oma'); await h.waitForTimeout(1500); const st = await h.innerText('#treffer');
  pruef('Suche zeigt Textbeträge richtig', /-1\.234,50 €/.test(st) && /5000 Euro/.test(st) && !/NaN/.test(st), st);
  await h.auf('realcash/#darlehen'); text.darlehen[0].betrag = 6000; text.darlehen.push({ id: 't4', richtung: 'geliehen', person: 'Oma', betrag: 'offen', datum: '2026-04-01' });
  await h.click('[data-pd-uebernehmen]'); await h.waitForTimeout(1200);
  pruef('Übernehmen liest frisch', x.rc.darlehen?.length === 4 && x.rc.darlehen[0].betrag === 6000 && x.rc.einstellungen.darlehenVollstaendig === true, x.rc.darlehen);
  pruef('Unlesbarer Betrag bleibt erhalten und wird gemeldet', x.rc.darlehen[3]?.betrag === 'offen' && /Betrag nicht lesbar/.test(await h.text()), await h.text());
  // Offline geändert, während das andere Handy übernimmt, löscht und ändert
  const zus = await h.evaluate(() => { const f = S.familieDarlehen; S.familieDarlehen = { liste: [1, 2, 3].map((i) => ({ id: 'd' + i, richtung: 'geliehen', person: 'P', datum: '', betrag: i * 100, bemerkung: '' })) };
    const basis = { einstellungen: {} }, lokal = structuredClone(basis); privatUebernehmen(lokal, 'd1'); lokal.darlehen[0].betrag = 111;
    const fern = { darlehen: [{ ...S.familieDarlehen.liste[0] }, { ...S.familieDarlehen.liste[1], betrag: 222 }], einstellungen: { darlehenAusFamilie: ['d1', 'd2', 'd3'], darlehenVollstaendig: true } };
    const r = NACHHOLEN.zusammen(basis, lokal, fern, [], []); S.familieDarlehen = f; return r.darlehen.map((e) => e.id + e.betrag).join() + '|' + r.einstellungen.darlehenAusFamilie.length; });
  pruef('Offline-Änderung holt nichts Gelöschtes zurück und überschreibt nichts Fremdes', zus === 'd1111,d2222|3', zus);
  // Vorschläge und alte Verträge in Familie
  const [e, ez] = await neu('Pixel 7', { eingang: [{ format: 'rueb-vorschlag', version: 1, sammlung: 'vertraege', titel: 'V', eintraege: [{ name: 'Strom' }] }, { format: 'rueb-vorschlag', version: 1, sammlung: 'darlehen', titel: 'D', eintraege: [{ person: 'Oma', bemerkung: 'Rate' }] }] });
  await e.auf('familie/#listen'); pruef('Darlehensvorschlag verweist auf Finanzen, statt ins Leere zu schreiben', await e.isVisible('.vorschlag a[href="/realcash/#darlehen"]') && !(await e.$('[data-vs-ok="v1.json"]')));
  await e.click('a[href="#geld"]'); await e.waitForTimeout(500); pruef('Vertragsvorschlag bleibt erreichbar', /\/familie\/#geld$/.test(e.url()) && await e.isVisible('[data-vs-ok="v0.json"]'), e.url());
  pruef('Keine JS-Fehler (3)', ![v, x, ez].some((a) => a.errs.length), [v.errs, x.errs, ez.errs]);
  // Schmales Handy
  await f.setViewportSize({ width: 320, height: 700 }); await f.waitForTimeout(200);
  pruef('320 px: sechs Reiter passen, nichts läuft über', await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.nav a')].every((a) => { const r = document.createRange(); r.selectNodeContents(a.querySelector('span')); return r.getBoundingClientRect().width <= a.getBoundingClientRect().width; })));
  pruef('Keine JS-Fehler (2)', !y.errs.length && !w.errs.length, [y.errs, w.errs]);
  await b.close(); console.log(ok ? '\nC257: BESTANDEN' : '\nC257: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
