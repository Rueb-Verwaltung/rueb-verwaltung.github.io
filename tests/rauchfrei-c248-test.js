// Start: Testserver auf Port 8780 (Ordner mit kalender/, familie/ …), dann: node tests/rauchfrei-c248-test.js
// C248: Rauchfrei-Begleiter im Modul Gesundheit, geöffnet über die alten Adressen in Familie – Einrichten, Zähler, Verlangen, Ausrutscher, Sichtbarkeit, neutrale Push-Zeiten. Alle Angaben erfunden.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('    ', JSON.stringify(i).slice(0, 600)); } };
  const tag = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
  const um = (n) => new Date(tag(n) + 'T10:00:00').toISOString();
  const basis = (rf) => ({ version: 1, listen: [], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [{ id: 'g', titel: 'Testeintrag', art: 'Vorsorge', person: 'Peter', datum: tag(0) }], karten: [], angebote: [], unbekannt: { bleibt: 1 }, ...(rf ? { rauchfrei: rf } : {}) });
  async function lauf(person, daten, tun, hash = '#gesundheit/rauchfrei') {
    const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' }); const k = { daten, cockpit: null, et: 1, kollision: 0 };
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: [] });
      if (u.includes('Sicherung')) return json({ id: 's', eTag: 's', folder: {} });
      if (u.includes('familie-daten.json') && m === 'GET') return json({ id: 'd', eTag: 'e' + k.et, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
      if (u.includes('familie-daten.json') && m === 'PUT') { if (k.kollision) { k.kollision--; k.et++; return json({ error: {} }, 412); } k.daten = JSON.parse(r.request().postData()); k.et++; return json({ eTag: 'e' + k.et }); }
      if (u.includes('Cockpit/familie.json') && m === 'PUT') { k.cockpit = JSON.parse(r.request().postData()); return json({ id: 'c' }); }
      if (u.includes('/content') && m === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(k.daten) });
      if (m === 'PUT') return json({ id: 'x' });
      return json({ value: [] }, u.includes('children') ? 200 : 404);
    });
    await ctx.route('https://dl.test/d', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(k.daten) }));
    await ctx.addInitScript((pp) => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', JSON.stringify(pp)); }, person);
    const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(5000); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/familie/' + hash); await p.waitForTimeout(1800);
    await tun(p, k); pr(person + ': keine Skriptfehler', !errs.length, errs); await ctx.close();
  }
  const text = (p) => p.innerText('main');
  const rec = (x) => ({ id: 'r1', person: 'Peter', start: tag(-10), proTag: '12', preis: '6', proPackung: '20', wennDann: ['Wenn A, dann B.'], zeiten: ['07:30'], freigabe: '', ereignisse: [], ...x });

  // 1) Einrichten vor dem Starttag, Vorbereitung mitschreiben
  await lauf('Peter', basis(), async (p, k) => {
    await p.click('[data-rf="einst"]');
    await p.fill('#f-start', tag(5)); await p.fill('#f-preis', '6'); await p.click('#rfform .primaer');
    pr('Pflichtangabe fehlt: nichts gespeichert', !k.daten.rauchfrei?.length && await p.isVisible('#rfform'));
    await p.fill('#f-proTag', '12'); await p.fill('#f-zeiten', '7.30, 25:00'); await p.click('#rfform .primaer');
    pr('Falsche Uhrzeit: nichts gespeichert', !k.daten.rauchfrei?.length);
    await p.fill('#f-zeiten', '12:45, 7.30'); await p.fill('#f-wennDann', 'Wenn A, dann B.\n\nWenn C, dann D.');
    await p.evaluate(() => localStorage.setItem('ka.cockpitTag', '"x"'));
    await p.click('#rfform .primaer'); await p.waitForTimeout(700);
    const r = k.daten.rauchfrei?.[0] || {};
    pr('Eingerichtet mit Person, Zeiten, Sätzen', r.person === 'Peter' && r.zeiten.join() === '07:30,12:45' && r.wennDann.length === 2, r);
    pr('Unbekanntes Feld bleibt', k.daten.unbekannt?.bleibt === 1 && k.daten.gesundheit.length === 1);
    pr('Kalender plant beim nächsten Öffnen neu', await p.evaluate(() => localStorage.getItem('ka.cockpitTag')) === null);
    pr('Countdown', (await text(p)).includes('Noch 5 Tage'), await text(p));
    await p.click('[data-rf="zigarette"]'); await p.click('[data-rf-a="Kaffee"]'); await p.click('[data-rf-s="7"]');
    await p.screenshot({ path: 'rauchfrei-zigarette.png' });
    await p.click('#rfform .primaer'); await p.waitForTimeout(700);
    const e = k.daten.rauchfrei[0].ereignisse;
    pr('Zigarette mit Auslöser und Stärke', e.length === 1 && e[0].art === 'zigarette' && e[0].ausloeser === 'Kaffee' && e[0].staerke === 7, e);
    pr('Auslöser angezeigt', /Kaffee[\s\S]*1 Mal/.test(await text(p)));
    await p.waitForTimeout(3200);
    pr('Übergabe: nur Person und Zeiten', JSON.stringify(k.cockpit?.erinnerungszeiten) === JSON.stringify([{ person: 'Peter', zeiten: ['07:30', '12:45'] }]) && !/rauch|Zigarette|Kaffee/i.test(JSON.stringify(k.cockpit)), k.cockpit);
  });
  // 2) Zähler, Ausrutscher zieht ab statt zurückzusetzen
  await lauf('Peter', basis([rec({ ereignisse: [{ id: 'v0', art: 'zigarette', zeit: um(-12), ausloeser: 'Auto', staerke: 5 }, { id: 'v1', art: 'zigarette', zeit: um(-3), ausloeser: 'Stress', staerke: 8 }] })]), async (p, k) => {
    let t = (await text(p)).replace(/\s+/g, ' ');
    // 10 volle Tage × 12 − 1 = 119; 119 × 6 / 20 = 35,70 €
    pr('Tag 11, 9 frei, 119 nicht geraucht, 35,70 €', t.includes('Tag 11') && t.includes('9 rauchfreie Tage') && t.includes('119 nicht geraucht') && t.includes('35,70 €'), t.slice(0, 400));
    const box = await p.locator('[data-rf="verlangen"]').boundingBox(), nav = await p.locator('#unten').boundingBox();
    pr('Knopf „Verlangen“ in der Daumenzone, über der Leiste', box.y > 844 * .55 && box.y + box.height <= nav.y + 1 && box.height >= 56, { box, nav });
    pr('Plus-Knopf dort ausgeblendet', !(await p.isVisible('button.plus')));
    await p.screenshot({ path: 'rauchfrei-uebersicht.png' });
    await p.click('[data-rf="verlangen"]'); await p.waitForTimeout(1200);
    pr('Uhr läuft, eigener Satz sichtbar', /^09:5\d$/.test(await p.innerText('#rf-uhr')) && (await p.innerText('#dlg')).includes('Wenn A, dann B.'));
    await p.click('[data-rf-a="Arbeit"]'); await p.screenshot({ path: 'rauchfrei-verlangen.png' });
    await p.reload(); await p.waitForTimeout(1500);
    pr('Nach Neustart: weiter', (await p.innerText('[data-rf="verlangen"]')).includes('weiter'));
    await p.click('[data-rf="verlangen"]');
    pr('Auslöser und Uhr behalten', await p.getAttribute('[data-rf-a="Arbeit"]', 'aria-pressed') === 'true' && /^09:/.test(await p.innerText('#rf-uhr')));
    k.kollision = 1;
    await p.click('#rfform .primaer'); await p.waitForTimeout(1200);
    let e = k.daten.rauchfrei[0].ereignisse;
    pr('Überstanden: genau einmal eingetragen, auch nach Kollision', e.length === 3 && e[2].art === 'verlangen' && e[2].ausloeser === 'Arbeit', e);
    pr('Knopf wieder „Verlangen“', (await p.innerText('[data-rf="verlangen"]')).trim() === 'Verlangen');
    await p.click('[data-rf="verlangen"]'); await p.click('#rf-geraucht'); await p.waitForTimeout(900);
    t = (await text(p)).replace(/\s+/g, ' ');
    pr('Ausrutscher: Tag 11 bleibt, 118 nicht geraucht', t.includes('Tag 11') && t.includes('118 nicht geraucht') && t.includes('2 Ausrutscher'), t.slice(0, 400));
    await p.click('[data-rf="verlangen"]'); await p.click('#rf-verwerfen'); await p.waitForTimeout(400);
    pr('Nicht eintragen: nichts gespeichert', k.daten.rauchfrei[0].ereignisse.length === 4);
    await p.click('details summary'); await p.locator('[data-rf-ereignis]').first().click(); await p.click('#rf-weg'); await p.click('#frform .primaer'); await p.waitForTimeout(900);
    pr('Eintrag löschen', k.daten.rauchfrei[0].ereignisse.length === 3 && !k.daten.rauchfrei[0].ereignisse.some((x) => x.id === undefined));
    await p.click('a[href="#vorsorge"]'); await p.waitForTimeout(300);
    pr('Reiter Vorsorge mit Plus', (await text(p)).includes('Testeintrag') && await p.isVisible('button.plus') && p.url().includes('/gesundheit/vorsorge/'));
  });
  // 2b) Preis mit Punkt; ein altes, nie beendetes Verlangen zählt nicht weiter
  await lauf('Peter', basis([rec()]), async (p, k) => {
    await p.click('[data-rf="einst"]'); await p.fill('#f-preis', 'acht'); await p.click('#rfform .primaer');
    pr('Preis ohne Zahl: nichts gespeichert', await p.isVisible('#rfform') && k.daten.rauchfrei[0].preis === '6');
    await p.fill('#f-preis', '8.50 €'); await p.click('#rfform .primaer'); await p.waitForTimeout(900);
    pr('Preis „8.50 €“ gilt als 8,50 € (120 × 8,50 / 20 = 51,00 €)', k.daten.rauchfrei[0].preis === '8,50' && (await text(p)).includes('51,00'), k.daten.rauchfrei[0].preis);
    await p.evaluate(() => localStorage.setItem('fa.rfLauf', JSON.stringify({ id: 'alt', person: 'Peter', zeit: new Date(Date.now() - 5 * 3600e3).toISOString(), ausloeser: 'Auto', staerke: 3 })));
    await p.reload(); await p.waitForTimeout(1500);
    pr('Altes Verlangen: Knopf wieder „Verlangen“', (await p.innerText('[data-rf="verlangen"]')).trim() === 'Verlangen');
    await p.click('[data-rf="verlangen"]'); await p.waitForTimeout(300);
    pr('Altes Verlangen: Uhr beginnt neu', /^(10:00|09:5\d)$/.test(await p.innerText('#rf-uhr')), await p.innerText('#rf-uhr'));
  });
  // 2c) Befunde der Gesamtprüfung: Übergabe sofort, feste Kennung, Meldung sichtbar, Verwerfen gesperrt, Anmeldung bleibt
  await lauf('Peter', basis(), async (p, k) => {
    await p.click('[data-rf="einst"]'); await p.fill('#f-start', tag(-10)); await p.fill('#f-proTag', '12'); await p.fill('#f-preis', '6'); await p.fill('#f-zeiten', '7:30');
    await p.evaluate(() => localStorage.setItem('ka.cockpitTag', '"x"')); await p.click('#rfform .primaer'); await p.waitForTimeout(900);
    pr('Übergabe sofort, dann plant der Kalender neu', k.cockpit?.erinnerungszeiten?.[0]?.zeiten?.[0] === '07:30' && await p.evaluate(() => localStorage.getItem('ka.cockpitTag')) === null, k.cockpit);
    pr('Feste Kennung je Person', k.daten.rauchfrei[0].id === 'rf-peter', k.daten.rauchfrei[0].id);
    const lage = await p.evaluate(() => { status('Probe'); const m = document.querySelector('#meldung').getBoundingClientRect(), l = document.querySelector('#rf-leiste .knopf.primaer').getBoundingClientRect(); return [m.bottom, l.top]; });
    pr('Meldung über den Knöpfen', lage[0] <= lage[1] + 1, lage);
    await p.click('[data-rf="verlangen"]');
    const gesperrt = await p.evaluate(() => { document.querySelector('#rf-geraucht').click(); return document.querySelector('#rf-verwerfen').disabled; }); await p.waitForTimeout(900);
    pr('Während des Speicherns kein Verwerfen', gesperrt && k.daten.rauchfrei[0].ereignisse.length === 1);
    await p.click('[data-rf="verlangen"]'); await p.evaluate(() => { OD.jsonSchreiben = async () => { throw new NichtAngemeldet(); }; }); await p.click('#rfform .primaer'); await p.waitForTimeout(700);
    pr('Anmeldung abgelaufen: Anmeldeknopf sichtbar, Verlangen gemerkt', await p.isVisible('#btn-login') && !(await p.isVisible('#rfform')) && await p.evaluate(() => !!JSON.parse(localStorage.getItem('fa.rfLauf'))));
  });
  // 3) Andere Person: ohne Freigabe nichts, mit Freigabe nur der Zähler
  const auto = { ereignisse: [{ id: 'a', art: 'zigarette', zeit: um(-3), ausloeser: 'Stress', staerke: 8 }] };
  await lauf('Jana', basis([rec(auto)]), async (p) => { const t = await text(p); pr('Ohne Freigabe unsichtbar', !t.includes('Rauchfrei: Peter') && !t.includes('Tag 11'), t); }, '#gesundheit');
  await lauf('Jana', basis([rec({ ...auto, freigabe: 'ja' })]), async (p) => { const t = await text(p); pr('Mit Freigabe nur Zähler', t.includes('Rauchfrei: Peter') && t.includes('Tag 11') && !t.includes('Stress') && !t.includes('Wenn A') && !t.includes('Ausrutscher'), t); }, '#gesundheit');
  // 4) Kalender: eigene Zeiten neutral im Push-Plan, nur an die Person, bei Lesefehler letzter Stand
  { const ctx = await b.newContext({ locale: 'de-DE' }), p = await ctx.newPage(); await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, body: '{}' }));
    await p.goto('http://localhost:8780/kalender/'); await p.waitForTimeout(800);
    const r = await p.evaluate(async () => { const l = eigeneZeitenPush([{ person: 'Peter', zeiten: ['07:30'] }, { person: 'Fremd', zeiten: ['08:00'] }], new Date(heute() + 'T06:00:00')); const alt = OD.jsonLesen;
      OD.jsonLesen = async () => ({ daten: { erinnerungszeiten: [{ person: 'Peter', zeiten: ['09:00'] }] } }); await eigeneZeitenLaden(); const da = LS.get('eigeneZeiten', []);
      OD.jsonLesen = async () => { throw new Error('Netz'); }; await eigeneZeitenLaden(); const nach = LS.get('eigeneZeiten', []); OD.jsonLesen = alt; return { l, da, nach }; });
    pr('14 Tage, nur Peter, neutraler Text', r.l.length === 14 && r.l.every((x) => x.an.join() === 'Peter' && !/rauch|zigar/i.test(JSON.stringify(x))), r.l[0]);
    pr('Lesefehler: letzter Stand bleibt', r.da.length === 1 && r.nach.length === 1, r);
    const plan = await p.evaluate(async () => { let gesendet = []; LS.set('eigeneZeiten', []); planZuletzt = { text: '', zeit: 0 }; AUTH.token = async () => 'x';
      OD.jsonLesen = async () => ({ daten: { erinnerungszeiten: [{ person: 'Peter', zeiten: ['09:00'] }] } }); RB_PUSH.konfiguriert = () => true; RB_PUSH.planen = async (t, x) => { gesendet = x; };
      await erinnerungenPlanen({ eintraege: [] }); return gesendet.filter((x) => x.id.startsWith('zeit:')).length; });
    pr('Gerät mit altem Stand löscht die eigenen Zeiten nicht aus dem Push-Plan', plan >= 13, plan); await ctx.close(); }
  await b.close(); console.log(ok ? 'RAUCHFREI: BESTANDEN' : 'RAUCHFREI: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
