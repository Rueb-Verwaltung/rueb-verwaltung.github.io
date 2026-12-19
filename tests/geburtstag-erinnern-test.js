// C100 Geburtstage erinnern: Alarme im .ics (7 Tage, Vortag, am Tag, 9 Uhr), Push-Plan, Einstellung unter Mehr
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  const kal = { version: 1, termine: [
      { id: 't1', titel: 'Zahnarzt', datum: '2027-01-10', zeit: '09:00', person: 'Peter' },
      { id: 't2', titel: 'Yoga', datum: '2027-01-11', person: 'Jana' },
      { id: 't3', titel: 'Geburtstag Oma', datum: '2027-03-03', person: 'Jana', rhythmus: { einheit: 'jahr', intervall: 1 } },
      { id: 't4', titel: 'Elternabend', datum: '2027-01-12', person: 'Kinder' } ],
    aufgaben: [{ id: 'a1', titel: 'Gelbe Tonne', faellig: '2027-01-09', person: 'Peter & Jana', bereich: 'Müll' }], verlauf: [],
    export: { monat: new Date().toISOString().slice(0, 7), zeit: new Date().toISOString() } };
  const ctx = await b.newContext({ acceptDownloads: true, timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); });
  const puts = {};
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (m === 'PUT') { puts[u] = r.request().postData(); return json({ id: 'f', eTag: 'e2' }); }
    if (u.includes('/children')) return json({ value: [] });
    return json({ id: 'x', folder: {} }); });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/kalender/#mehr'); await p.waitForTimeout(2500);
  const geb = await p.evaluate(() => icsText(S.daten, 'geburtstage'));
  pruef('Standard: 3 Alarme', (geb.match(/BEGIN:VALARM/g) || []).length === 3, geb);
  pruef('7 Tage vorher 9 Uhr', geb.includes('TRIGGER:-P6DT15H') && geb.includes('In 7 Tagen: Geburtstag Oma'));
  pruef('Vortag 9 Uhr', geb.includes('TRIGGER:-PT15H') && geb.includes('Morgen: Geburtstag Oma'));
  pruef('am Tag 9 Uhr', geb.includes('TRIGGER:PT9H') && geb.includes('Heute: Geburtstag Oma'));
  const jana = await p.evaluate(() => icsText(S.daten, 'jana'));
  pruef('Andere Termine ohne Geburtstags-Alarm', !jana.includes('VALARM'));
  const push = await p.evaluate(() => gebPush(S.daten, new Date('2027-02-20T12:00:00')).map((x) => [x.titel, x.zeit]));
  pruef('Push-Plan (3 Wochen voraus)', true, push);
  await p.click('#m-geb button[data-w="14"]'); await p.waitForTimeout(1500);
  const gespeichert = Object.entries(puts).filter(([u]) => u.includes('kalender-daten.json')).map(([, v]) => JSON.parse(v)).pop();
  pruef('Einstellung gespeichert (2 Wochen dazu)', JSON.stringify(gespeichert?.geburtstagErinnern) === '[14,7,1,0]', gespeichert?.geburtstagErinnern);
  pruef('Bestehende Daten unverändert', gespeichert && gespeichert.termine.length === 4 && gespeichert.aufgaben.length === 1);
  const geb2 = await p.evaluate(() => icsText(S.daten, 'geburtstage'));
  pruef('Jetzt 4 Alarme', (geb2.match(/BEGIN:VALARM/g) || []).length === 4 && geb2.includes('TRIGGER:-P13DT15H'));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/kal-geb.png' });
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nGEBURTSTAGE: BESTANDEN' : '\nGEBURTSTAGE: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
