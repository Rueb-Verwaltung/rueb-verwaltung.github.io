// C21 Kalender: Datum/Uhrzeit im Formular immer deutsch lesbar – auch auf englisch eingestellten Geräten; gespeichert bleibt ISO
const { chromium, devices } = require('playwright');
const iso = (d) => d.toLocaleDateString('sv');
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const de = (s) => { const [j, m, t] = s.split('-'); return `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(+j, +m - 1, +t).getDay()]}, ${t}.${m}.${j}`; };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  const kal = { version: 1, termine: [{ id: 't1', titel: 'Zahnarzt Dr. Huber', datum: plus(2), zeit: '09:00', person: 'Peter' }], aufgaben: [], verlauf: [], export: { monat: new Date().toISOString().slice(0, 7), zeit: new Date().toISOString() } };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'en-US', timezoneId: 'Europe/Berlin' });
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('ka.export', '"0"'); });
  let gespeichert = null, et = 1;
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('kalender-daten.json') && m === 'PUT') { gespeichert = JSON.parse(r.request().postData()); et++; return json({ eTag: 'e' + et }); }
    if (m === 'PUT') return json({ id: 'f' });
    if (u.includes('/children')) return json({ value: [] });
    return json({}, 404); });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  // Verschieben per Sprachauftrag setzt Datum/Uhrzeit per Code (ohne Ereignis) – Anzeige muss trotzdem stimmen
  await ctx.addInitScript((a) => { if (!sessionStorage.getItem('c21')) { sessionStorage.setItem('c21', '1'); sessionStorage.setItem('rb.auftrag', JSON.stringify({ ...a, zeit: Date.now() })); } }, { modul: 'kalender', art: 'verschieben', titel: 'Zahnarzt', datum: plus(5), uhrzeit: '14:30' });
  await p.goto('http://localhost:8780/kalender/#termine'); await p.waitForTimeout(2600);
  const anz = await p.$$eval('#dlg .de-wert', (l) => l.map((x) => x.textContent));
  pruef('Datum deutsch mit Wochentag', anz.includes(de(plus(5))), anz);
  pruef('Uhrzeit 24 h deutsch', anz.includes('14:30 Uhr'), anz);
  await p.fill('#e-von', '18:05'); await p.waitForTimeout(400);
  pruef('Anzeige folgt der Eingabe', (await p.$$eval('#dlg .de-wert', (l) => l.map((x) => x.textContent))).includes('18:05 Uhr'));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c21-formular.png' });
  await p.click('#dlg [type="submit"]'); await p.waitForTimeout(1500);
  const t = gespeichert && gespeichert.termine.find((x) => x.id === 't1');
  pruef('Gespeichert bleibt ISO', t && t.datum === plus(5) && t.zeit === '18:05', t);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC21: BESTANDEN' : '\nC21: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
