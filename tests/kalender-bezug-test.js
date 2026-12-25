// C119: Aufgaben gebündelt im Kalender – Vorschlag mit Bezug (Datei/Mail) wird sofort übernommen, Zeile zeigt „Datei“, Blatt öffnet die Unterlage
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  let kal = { version: 1, termine: [], verlauf: [], export: null, aufgaben: [], bereiche: [{ name: 'Steuer', farbe: '#a78bfa' }, { name: 'Haus Muster', farbe: '#4cc38a' }] };
  const eingang = { 'v1.json': JSON.stringify({ format: 'rueb-vorschlag', version: 1, sammlung: 'eintraege', von: 'Büro', titel: 'Bescheid prüfen', sofort: true,
    eintraege: [{ mitHaken: true, titel: 'Bescheid prüfen', datum: '2027-01-05', bereich: 'Steuer', bezug: { art: 'datei', id: 'D1', name: '2026-12-01 Steuerbescheid.pdf', ordner: 'Steuer/2025' } },
      { mitHaken: true, titel: 'Antwort an Hausverwaltung', datum: '', bezug: { art: 'mail', id: 'M1', url: 'https://outlook.test/mail/M1', titel: 'Nebenkosten' } }] }) };
  const geholt = [];
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('kalender-daten.json:/content') && m === 'PUT') { kal = JSON.parse(r.request().postData()); return json({ eTag: 'e2' }); }
    if (u.includes('Kalender App/Eingang/') && m === 'DELETE') { delete eingang[u.split('Eingang/')[1]]; return r.fulfill({ status: 204 }); }
    if (u.includes('Kalender App/Eingang:/children')) return json({ value: Object.keys(eingang).map((n) => ({ name: n, file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/e/' + n })) });
    if (u.includes('/items/D1?')) { geholt.push(u); return json({ webUrl: 'https://onedrive.test/D1' }); }
    if (m === 'PUT') return json({ id: 'f' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({ id: 'x', folder: {} });
  });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  await ctx.route('https://dl.test/e/**', (r) => r.fulfill({ contentType: 'application/json', body: eingang[r.request().url().split('/e/')[1]] || '{}' }));
  await ctx.route('https://onedrive.test/**', (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
  await ctx.route('https://outlook.test/**', (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('ka.export', '"0"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(4000);
  const a = kal.aufgaben.find((x) => x.titel === 'Bescheid prüfen'), m = kal.aufgaben.find((x) => x.titel === 'Antwort an Hausverwaltung');
  pruef('Sofort übernommen, Bezug gespeichert', !!a && a.bezug?.id === 'D1' && a.bereich === 'Steuer' && a.faellig === '2027-01-05' && !!m && m.bezug?.art === 'mail', kal.aufgaben);
  pruef('Vorschlagsdatei aufgeräumt', !Object.keys(eingang).length, Object.keys(eingang));
  const zeilen = await p.innerText('main');
  pruef('Zeilen zeigen „Datei“ und „Mail“', /Datei/.test(zeilen) && /Mail/.test(zeilen), zeilen.slice(0, 500));
  await p.click(`[data-aufgabe="${a.id}"]`); await p.waitForTimeout(600);
  const dt = await p.innerText('dialog[open]');
  pruef('Blatt zeigt Unterlage mit Ordner', /Unterlage · Datei/.test(dt) && /Steuerbescheid/.test(dt) && /in Steuer\/2025/.test(dt), dt);
  await p.click('#e-bezug'); await p.waitForSelector('dialog.anz'); 
  const [neu] = await Promise.all([ctx.waitForEvent('page'), p.click('.anz-od')]);   // seit C207 in der App, OneDrive als Ausweg
  await neu.waitForLoadState().catch(() => {}); await p.waitForTimeout(800);
  pruef('Öffnen holt webUrl und öffnet die Datei', geholt.length === 1 && /onedrive\.test\/D1/.test(neu.url()), [geholt, neu.url()]);
  await neu.close(); await p.click('.anz-zu'); await p.waitForTimeout(400);
  // Sichern erhält den Bezug
  await p.click('#la-bearbeiten'); await p.fill('#e-titel', 'Bescheid prüfen und Einspruch erwägen'); await p.click('dialog[open] button[type=submit]'); await p.waitForTimeout(1500);
  const a2 = kal.aufgaben.find((x) => x.id === a.id);
  pruef('Nach Bearbeiten bleibt der Bezug', a2 && a2.titel.startsWith('Bescheid prüfen und') && a2.bezug?.id === 'D1', a2);
  // C121: Bereiche mit Farbe
  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(2500);
  const farbe = await p.evaluate(() => { const c = [...document.querySelectorAll('.chip-bereich')].find((x) => x.textContent === 'Steuer'); return c ? getComputedStyle(c).getPropertyValue('--bf').trim() : null; });
  pruef('Bereich-Chip in der festen Farbe', farbe === '#a78bfa', farbe);
  pruef('Filter listet feste Bereiche zuerst', (await p.$$eval('#f-bereich option', (o) => o.map((x) => x.textContent))).slice(1, 3).join('|') === 'Steuer|Haus Muster');
  await p.goto('http://localhost:8780/kalender/#mehr'); await p.waitForTimeout(2000);
  await p.click('#m-bereiche'); await p.waitForTimeout(500);
  pruef('Editor zeigt 2 Bereiche', (await p.locator('[data-bn]').count()) === 2);
  await p.click('#b-neu'); await p.fill('[data-bn="2"]', 'Eltern'); await p.click('[data-bf="2"][data-f="#e5b84b"]');
  await p.click('#bform [type=submit]'); await p.waitForTimeout(1500);
  pruef('Neuer Bereich mit Farbe gesichert', JSON.stringify(kal.bereiche) === JSON.stringify([{ name: 'Steuer', farbe: '#a78bfa' }, { name: 'Haus Muster', farbe: '#4cc38a' }, { name: 'Eltern', farbe: '#e5b84b' }]), kal.bereiche);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nKALENDER-BEZUG: BESTANDEN' : '\nKALENDER-BEZUG: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
