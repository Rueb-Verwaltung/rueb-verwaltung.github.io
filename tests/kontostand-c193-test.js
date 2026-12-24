// C193: Real Cash übergibt Mindestbestand und Plan-Kontostand je Tag, der Hauptkalender zeigt sie (nur lesend)
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  const daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  let cockpit = null, mitWerten = true; const put = [];
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (m !== 'GET') put.push(u);
    if (u.includes('Rüb Cockpit/realcash.json:/content') && m === 'PUT') { cockpit = JSON.parse(r.request().postData()); return json({ id: 'c', eTag: 'c' }); }
    if (u.includes('Rüb Cockpit/realcash.json?')) return cockpit ? json({ eTag: 'c', '@microsoft.graph.downloadUrl': 'https://dl.test/c' }) : json({}, 404);
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'k1', '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (m === 'PUT') return json({ id: 'f', eTag: 'x' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.route('https://dl.test/c', (r) => { const c = structuredClone(cockpit); if (!mitWerten) delete c.kontoTage; r.fulfill({ contentType: 'application/json', body: JSON.stringify(c) }); });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, termine: [], aufgaben: [], verlauf: [], export: null }) }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'ka', 'rb']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); if (!localStorage.getItem('rc.verbundTag')) localStorage.setItem('rc.verbundTag', JSON.stringify(new Date().toLocaleDateString('sv'))); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));

  await p.goto('http://localhost:8780/realcash/#kalender'); await p.waitForTimeout(2500);
  const kt = cockpit?.kontoTage, heute = new Date().toLocaleDateString('sv');
  pruef('Real Cash schreibt die Tageswerte trotz Übergabe der alten Fassung am selben Tag', !!kt && kt.ab === heute && kt.werte.length === 401, kt && [kt.ab, kt.werte.length]);
  const soll = await p.evaluate(() => [0, 1, 40, 200, 400].map((n) => { const h = heute(), t = new Date(h.getFullYear(), h.getMonth(), h.getDate() + n), k = hauptkonto(), pl = kalender(k, t.getFullYear()).tage.find((x) => +x.datum === +t);
    const mb = (a) => Math.round(mindestbestand(k, a, S.daten, t).betrag); return [n, mb('gesamt'), Math.round(pl.saldo), mb('monat'), mb('jahr')]; }));
  pruef('Werte gleich wie im Real-Cash-Kalender (auch über Jahreswechsel und Sommerzeit)', soll.every(([n, ...w]) => JSON.stringify(kt.werte[n]) === JSON.stringify(w)), [soll, soll.map(([n]) => kt.werte[n])]);
  pruef('Real-Cash-Datendatei nicht beschrieben', !put.some((u) => u.includes('realcash-daten')), put);
  put.length = 0;

  const f = (n) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n).replace('-', '−');
  const flach = (s) => s.replace(/\s+/g, ' ');
  await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForTimeout(3000);
  let t = flach(await p.innerText('.k-konto'));
  pruef('Monat: heute Mindestbestand und Kontostand', t.includes(flach(f(kt.werte[0][0]))) && t.includes(flach(f(kt.werte[0][1]))) && /Mindestens/.test(t) && /laut Plan/.test(t), t);
  await p.screenshot({ path: path.join(os.tmpdir(), 'c193-monat.png') });
  // C199: Sollbeträge neben Monat und Jahr
  const kopf = () => p.evaluate(() => [...document.querySelectorAll('.k-soll span')].map((s) => s.innerText.replace(/\s+/g, ' ')));
  const sollKopf = (n) => [['Gesamt', 1], ['Jahr', 3], ['Monat', 2]].map(([t, i]) => flach(`${t} ${f(kt.werte[n][i])}`));
  pruef('Kopf: Gesamt, Jahr, Monat für heute', JSON.stringify(await kopf()) === JSON.stringify(sollKopf(0)), [await kopf(), sollKopf(0)]);
  await p.evaluate(() => { A.tag = plusTage(heute(), 4); A.monat = A.tag.slice(0, 7); render(); });
  pruef('Kopf folgt dem gewählten Tag', JSON.stringify(await kopf()) === JSON.stringify(sollKopf(4)), [await kopf(), sollKopf(4)]);
  await p.click('#k-vor'); await p.waitForTimeout(300);
  pruef('Anderer Monat ohne gewählten Tag: keine Beträge im Kopf', !(await kopf()).length);
  for (const breite of [390, 360, 320]) {
    await p.setViewportSize({ width: breite, height: 844 });
    const passt = await p.evaluate(() => { const k = LS.get('kontoTage'), m = LS.get('kontoTage'); m.werte = m.werte.map(() => [12345, 23456, 10345, 12000]); LS.set('kontoTage', m); const mo = MONATE.reduce((x, y) => (y.length > x.length ? y : x)); A.tag = heute(); A.monat = A.tag.slice(0, 7); render(); document.querySelector('.kal-titel').textContent = mo + ' 2026';
      const t = document.querySelector('.kal-titel').getBoundingClientRect(), s = document.querySelector('.k-soll').getBoundingClientRect(), c = document.querySelector('.kal').getBoundingClientRect(); LS.set('kontoTage', k); return [t.right <= s.left && s.right <= c.right && document.documentElement.scrollWidth <= innerWidth, t.width, s.width, c.width]; });
    pruef(`Kopf passt bei ${breite} px mit fünfstelligen Beträgen`, passt[0], passt);
    await p.evaluate(() => scrollTo(0, 0)); if (breite !== 390) await p.screenshot({ path: path.join(os.tmpdir(), `c199-${breite}.png`) });
  }
  await p.setViewportSize({ width: 390, height: 664 }); await p.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); render(); scrollTo(0, 0); });
  await p.screenshot({ path: path.join(os.tmpdir(), 'c199-kopf.png') });
  for (const n of [40, 200, 401]) {
    const erg = await p.evaluate((n) => { A.tag = plusTage(heute(), n); A.monat = A.tag.slice(0, 7); render(); return document.querySelector('.k-konto')?.innerText || ''; }, n);
    if (n > 400) pruef('Nach dem Zeitraum: keine Karte', erg === '', erg);
    else pruef(`Tag +${n}: richtiger Wert`, flach(erg).includes(flach(f(kt.werte[n][0]))) && flach(erg).includes(flach(f(kt.werte[n][1]))), [erg, kt.werte[n]]);
  }
  pruef('Vergangener Tag: keine Karte', await p.evaluate(() => { A.tag = plusTage(heute(), -1); A.monat = A.tag.slice(0, 7); render(); return !document.querySelector('.k-konto'); }));
  const wo = await p.evaluate(() => { A.tag = plusTage(heute(), 14); A.ansicht = 'woche'; render(); return document.querySelectorAll('.k-konto-zeile').length; });
  pruef('Woche: eine Zeile je Tag', wo === 7, wo);
  await p.screenshot({ path: path.join(os.tmpdir(), 'c193-woche.png') });
  pruef('Unter der Marke rot', await p.evaluate(() => { const k = LS.get('kontoTage'); k.werte[0] = [500, 100]; /* Format vor C199 */ LS.set('kontoTage', k); A.ansicht = 'monat'; A.tag = heute(); A.monat = A.tag.slice(0, 7); render(); return !!document.querySelector('.k-konto .k-konto-unter'); }));
  pruef('Alte Übergabe ohne Anteile: kein Kopf, kein Fehler', !(await kopf()).length);
  pruef('Kalender schreibt nichts in Real Cash', !put.some((u) => /realcash/i.test(u)), put);

  mitWerten = false; await p.evaluate(() => localStorage.removeItem('ka.kontoTage')); await p.reload(); await p.waitForTimeout(2500);
  pruef('Ohne Tageswerte läuft der Kalender wie bisher', !(await p.$('.k-konto')) && !!(await p.$('.k-termine')));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC193: BESTANDEN' : '\nC193: FEHLER'); process.exit(ok ? 0 : 1);
})();
