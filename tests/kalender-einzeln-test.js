// C92 Kalender: jeder Kalender (Person, Geburtstage, Abfall) einzeln als .ics – in der App und im OneDrive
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
  pruef('Menüpunkt „Einzelne Kalender exportieren“', await p.$('#m-kalender') !== null);
  await p.click('#m-kalender'); await p.waitForTimeout(400);
  const zeilen = await p.$$eval('#dlg [data-kal]', (l) => l.map((x) => [x.dataset.kal, x.disabled, x.textContent.trim()]));
  pruef('Alle Kalender in der Auswahl', ['peter', 'jana', 'gemeinsam', 'kinder', 'familie', 'geburtstage', 'abfall', 'allgemein', ''].every((k) => zeilen.some((z) => z[0] === k)), zeilen);
  pruef('Leere Kalender gesperrt', zeilen.find((z) => z[0] === 'familie')[1] === true);
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/kal-einzeln.png' });
  const lade = async (k) => { const [dl] = await Promise.all([p.waitForEvent('download'), p.click(`#dlg [data-kal="${k}"]`)]); return [dl.suggestedFilename(), fs.readFileSync(await dl.path(), 'utf8')]; };
  const [nJ, jana] = await lade('jana');
  pruef('Dateiname Jana', nJ === 'Rueb Jana.ics', nJ);
  pruef('Jana: Name im Gerät', jana.includes('X-WR-CALNAME:Rüb – Jana') && jana.includes('X-APPLE-CALENDAR-COLOR:#4cc38a'));
  pruef('Jana: nur Yoga (Geburtstag geht in Geburtstage)', jana.includes('Yoga') && !jana.includes('Geburtstag') && !jana.includes('Zahnarzt'));
  const [, geb] = await lade('geburtstage');
  pruef('Geburtstage: jährlich', geb.includes('Geburtstag Oma') && geb.includes('FREQ=YEARLY') && !geb.includes('Yoga'));
  const [, abf] = await lade('abfall');
  pruef('Abfall: Tonne', abf.includes('Gelbe Tonne') && !abf.includes('Zahnarzt'));
  const [nA, alle] = await lade('');
  pruef('Alle zusammen', nA === 'Rueb Kalender.ics' && ['Zahnarzt', 'Yoga', 'Oma', 'Elternabend', 'Gelbe Tonne'].every((t) => alle.includes(t)));
  await p.click('#dlg [data-zu]'); await p.waitForTimeout(200);
  await p.click('#m-export'); await p.waitForTimeout(2500);
  const einzeln = Object.keys(puts).filter((u) => u.includes('Einzelne Kalender/'));
  pruef('OneDrive: 8 Einzeldateien', einzeln.length === 8, Object.keys(puts));
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nEINZELN: BESTANDEN' : '\nEINZELN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
