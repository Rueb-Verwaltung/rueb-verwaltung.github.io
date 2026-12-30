// C175 Kalender: eigene Uhrzeit-Auswahl statt der Uhr des Geräts – Schnellwahl, Raster, Eintippen, „Bis“, Speichern
const { chromium, devices } = require('playwright');
const iso = (d) => d.toLocaleDateString('sv');
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  for (const geraet of ['Pixel 7', 'iPhone 13']) {
  console.log('--- ' + geraet);
  const kal = { version: 1, termine: [], aufgaben: [], verlauf: [], export: { monat: new Date().toISOString().slice(0, 7), zeit: new Date().toISOString() } };
  const ctx = await b.newContext({ ...devices[geraet], locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 48 * 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('ka.export', '"0"'); });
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
  await p.clock.setFixedTime(new Date(plus(0) + 'T08:53:00+01:00'));
  await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForTimeout(2000);
  const E = await p.evaluate(() => ({ l: ['9', '903', '0903', '9:3', '9.30', '09:03 Uhr', '24:00', '9:75', 'x', ''].map(UHRZEIT.lesen),
    spaet: UHRZEIT.vorschlaege({ jetzt: new Date(2026, 11, 24, 23, 40) }).map((x) => x[1]), bisSpaet: UHRZEIT.vorschlaege({ von: '23:15' }).map((x) => x[1]) }));
  pruef('Eingetippte Zeiten werden verstanden, Unsinn nicht', JSON.stringify(E.l) === JSON.stringify(['09:00', '09:03', '09:03', '09:03', '09:30', '09:03', '', '', '', '']), E.l);
  pruef('Schnellwahl nie über Mitternacht', JSON.stringify(E.spaet) === '["23:55",""]' && JSON.stringify(E.bisSpaet) === '["23:45",""]', E);
  await p.evaluate(() => eintragBlatt(null, false)); await p.waitForTimeout(500);
  const zeigt = (id) => p.$eval(`#${id}`, (x) => x.closest('.feld').querySelector('.de-wert').textContent);
  await p.fill('#e-datum', plus(0)); await p.waitForTimeout(400);
  pruef('Ohne Uhrzeit steht „Ganztägig“', await zeigt('e-von') === 'Ganztägig', await zeigt('e-von'));
  await p.evaluate(() => { window.__nativ = 0; HTMLInputElement.prototype.showPicker = () => { window.__nativ++; }; document.querySelector('#e-von').addEventListener('click', () => window.__nativ++); });
  const box = await p.$eval('#e-von', (x) => { const r = x.closest('.feld').getBoundingClientRect(); return { x: r.right - 25, y: r.top + r.height / 2 }; });
  await p.mouse.click(box.x, box.y); await p.waitForTimeout(400);
  pruef('Antippen öffnet die eigene Auswahl, nicht die Geräte-Uhr', await p.isVisible('#dlg2 #uz-text') && await p.evaluate(() => window.__nativ) === 0);
  pruef('Tastatur springt nicht auf', await p.evaluate(() => document.activeElement.id !== 'uz-text'));
  const s = await p.$$eval('.uz-schnell button', (l) => l.map((x) => [x.textContent, x.dataset.z]));
  pruef('Heute: in 15 Min., 30 Min., 1 Std., ganztägig', JSON.stringify(s) === JSON.stringify([['in 15 Min.', '09:10'], ['in 30 Min.', '09:25'], ['in 1 Std.', '09:55'], ['Ganztägig', '']]), s);
  const m = await p.evaluate(() => { const d = document.querySelector('#dlg2'), i = d.querySelector('.blatt-inhalt'), k = d.querySelector('[type=submit]').getBoundingClientRect(); return { quer: i.scrollWidth - i.clientWidth, hoch: i.scrollHeight - i.clientHeight, rechts: innerWidth - k.right, unten: innerHeight - k.bottom, klein: [...d.querySelectorAll('button')].filter((x) => { const r = x.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length }; });
  pruef('Alles sichtbar ohne Scrollen, Knopf unten nicht abgeschnitten, Tippflächen ab 44 px', m.quer <= 0 && m.hoch <= 0 && m.rechts >= 0 && m.unten >= 0 && m.unten < 60 && !m.klein, m);
  if (process.env.BILD) await p.screenshot({ path: `${process.env.BILD}-${geraet.slice(0, 5)}.png` });
  await p.click('[data-h="14"]'); await p.click('[data-m="35"]');
  pruef('Raster setzt 14:35', await p.inputValue('#uz-text') === '14:35');
  await p.click('#dlg2 [data-zu]'); pruef('Abbrechen ändert nichts', await p.inputValue('#e-von') === '' && await p.evaluate(() => document.querySelector('#dlg').open));
  await p.click('[data-fuer="e-von"]'); await p.fill('#uz-text', '99'); await p.click('#dlg2 [type=submit]');
  pruef('Ungültige Eingabe: Hinweis, Blatt bleibt offen', /9:30/.test(await p.innerText('#uz-fehler')));
  await p.fill('#uz-text', '903'); await p.click('#dlg2 [type=submit]'); await p.waitForTimeout(400);
  pruef('Eintippen „903“ ergibt 09:03, „Bis“ erscheint', await p.inputValue('#e-von') === '09:03' && await zeigt('e-von') === '09:03 Uhr' && await p.isVisible('#e-bis-feld'));
  await p.click('[data-fuer="e-bis"]'); await p.click('.uz-schnell [data-z="10:03"]'); await p.waitForTimeout(400);
  pruef('„Bis“: + 1 Std. ab Beginn', await p.inputValue('#e-bis') === '10:03');
  await p.fill('#e-titel', 'Probe'); await p.click('#dlg [data-w="termin"]'); await p.click('#dlg [type="submit"]'); await p.waitForTimeout(1500);
  const t = gespeichert && gespeichert.termine.find((x) => x.titel === 'Probe');
  pruef('Gespeichert wie bisher (HH:MM)', t && t.zeit === '09:03' && t.zeitEnde === '10:03', t);
  await p.evaluate(() => eintragBlatt(S.daten.termine.find((x) => x.titel === 'Probe'), false)); await p.click('[data-fuer="e-von"]'); await p.click('.uz-schnell [data-z=""]'); await p.waitForTimeout(400);
  pruef('„Ganztägig“ leert die Uhrzeit, „Bis“ verschwindet', await p.inputValue('#e-von') === '' && !(await p.isVisible('#e-bis-feld')));
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300); await p.evaluate(() => eintragBlatt(null, false)); await p.fill('#e-datum', plus(3)); await p.click('[data-fuer="e-von"]');
  pruef('Anderer Tag: übliche Uhrzeiten', (await p.$$eval('.uz-schnell button', (l) => l.map((x) => x.dataset.z))).join() === '08:00,12:00,18:00,');
  pruef('Keine JS-Fehler', !errs.length, errs);
  await ctx.close();
  }
  await b.close(); console.log(ok ? '\nC175: BESTANDEN' : '\nC175: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
