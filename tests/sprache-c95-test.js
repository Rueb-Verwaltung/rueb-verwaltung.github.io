// C95: Sprache → passendes Modul öffnen, Eintrag vorausgefüllt, gespeichert erst nach Knopfdruck
const { chromium } = require('playwright');
const iso = (d) => d.toLocaleDateString('sv');
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 500)); } };
  let kal = { version: 1, termine: [], aufgaben: [], verlauf: [], export: { monat: new Date().toISOString().slice(0, 7), zeit: new Date().toISOString() } };
  let fam = { version: 1, listen: [{ id: 'l1', name: 'Einkauf', punkte: [{ id: 'p0', text: 'Salz', erledigt: false }] }], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [], karten: [], angebote: [] };
  const puts = { kal: 0, fam: 0 };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Berlin' });
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb', 'fa', 'rc', 'se']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('fa.ich', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json') && m === 'PUT') { kal = JSON.parse(r.request().postData()); puts.kal++; return json({ eTag: 'k' + (puts.kal + 1) }); }
    if (u.includes('kalender-daten.json')) return json({ eTag: 'k' + (puts.kal + 1), '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('familie-daten.json') && m === 'PUT') { fam = JSON.parse(r.request().postData()); puts.fam++; return json({ eTag: 'f' + (puts.fam + 1) }); }
    if (u.includes('familie-daten.json')) return json({ eTag: 'f' + (puts.fam + 1), '@microsoft.graph.downloadUrl': 'https://dl.test/f' });
    if (m === 'PUT' || m === 'POST') return json({ id: 'x' });
    if (u.includes('/children')) return json({ value: [] });
    return json({ id: 'x', folder: {} }); });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.route('https://dl.test/f', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(fam) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const sag = async (t) => { await p.click('#rb-mikro'); await p.fill('#rb-text', t); await p.dispatchEvent('#rb-text', 'input'); const k = await p.innerText('#rb-ok'); await p.click('#rb-ok'); return k; };

  // 1) Termin von der Startseite
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(1200);
  const knopf = await sag('Termin übermorgen Friseur 17 Uhr');
  pruef('Knopf „Weiter zum Kalender“', knopf === 'Weiter zum Kalender', knopf);
  await p.waitForTimeout(3000);
  pruef('Kalender geöffnet', p.url().includes('/kalender/'), p.url());
  const f = await p.evaluate(() => ({ titel: document.querySelector('#e-titel')?.value, datum: document.querySelector('#e-datum')?.value, zeit: document.querySelector('#e-von')?.value, haken: document.querySelector('#e-haken')?.checked }));
  pruef('Formular: Friseur, übermorgen, 17:00, Termin (ohne Haken)', f.titel === 'Friseur' && f.datum === plus(2) && f.zeit === '17:00' && f.haken === false, f);
  pruef('Noch nichts gespeichert', puts.kal === 0, puts);
  await p.click('#dlg [type="submit"]'); await p.waitForTimeout(1500);
  pruef('Nach „Sichern“ gespeichert als Termin', kal.termine.some((t) => t.titel === 'Friseur' && t.datum === plus(2) && t.zeit === '17:00'), kal);

  // 2) Aufgabe im Kalender selbst
  await sag('Kannst du mir morgen Steuerberater anrufen eintragen'); await p.waitForTimeout(1200);
  const a = await p.evaluate(() => ({ titel: document.querySelector('#e-titel')?.value, datum: document.querySelector('#e-datum')?.value, haken: document.querySelector('#e-haken')?.checked }));
  pruef('Aufgabe: Steuerberater anrufen, morgen, mit Haken', a.titel === 'Steuerberater anrufen' && a.datum === plus(1) && a.haken === true, a);
  await p.click('#dlg [data-zu]'); await p.waitForTimeout(300);

  // 3) Einkauf → Familie, Liste bestätigen
  await sag('Wir brauchen Milch und Eier'); await p.waitForTimeout(3500);
  pruef('Familie geöffnet', p.url().includes('/familie/'), p.url());
  const l = await p.evaluate(() => ({ liste: document.querySelector('#lv-liste')?.selectedOptions[0]?.textContent, punkte: [...document.querySelectorAll('[data-lv-text]')].map((x) => x.value) }));
  pruef('Listen-Blatt: Einkauf, Milch + Eier', l.liste === 'Einkauf' && l.punkte.join() === 'Milch,Eier', l);
  pruef('Noch nichts gespeichert (Familie)', puts.fam === 0, puts);
  await p.click('#lv-form [type="submit"]'); await p.waitForTimeout(1500);
  pruef('Nach „Hinzufügen“ auf der Liste', fam.listen[0].punkte.map((x) => x.text).join() === 'Salz,Milch,Eier', fam.listen[0].punkte);

  // 4) Frist → Aufgabe im Kalender (C253)
  await sag('Frist Steuererklärung bis 31. Juli'); await p.waitForTimeout(1500);
  const fr = await p.evaluate(() => [...document.querySelectorAll('#dlg input')].map((x) => x.value));
  pruef('Frist-Formular vorausgefüllt', fr.includes('Steuererklärung') && fr.some((v) => /-07-31$/.test(v)), fr);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC95: BESTANDEN' : '\nC95: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
