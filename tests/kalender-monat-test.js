// C125/C126: Monatsansicht (nur Termine im Gitter, Tagesübersicht getrennt, Art beim Neuanlegen abfragen) mit Titeln in den Zellen, Pfeile unten, Wischen blättert, Peter/Jana deutlich verschieden
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  let kal0 = { version: 1, termine: [], verlauf: [], export: null, aufgaben: [], bereiche: [{ name: 'Steuer', farbe: '#a78bfa' }, { name: 'Haus Muster', farbe: '#4cc38a' }] };
  const eingang0 = { 'v1.json': JSON.stringify({ format: 'rueb-vorschlag', version: 1, sammlung: 'eintraege', von: 'Büro', titel: 'Bescheid prüfen', sofort: true,
    eintraege: [{ mitHaken: true, titel: 'Bescheid prüfen', datum: '2027-01-05', bereich: 'Steuer', bezug: { art: 'datei', id: 'D1', name: '2026-12-01 Steuerbescheid.pdf', ordner: 'Steuer/2025' } },
      { mitHaken: true, titel: 'Antwort an Hausverwaltung', datum: '', bezug: { art: 'mail', id: 'M1', url: 'https://outlook.test/mail/M1', titel: 'Nebenkosten' } }] }) };
  const eingang = {}; const geholt = [];
  const h = new Date(); const iso = (d) => d.toISOString().slice(0, 10); const t0 = iso(new Date(Date.UTC(h.getFullYear(), h.getMonth(), 10)));
  let kal = { version: 1, termine: [{ id: 'T1', titel: 'Zahnarzt Termin', datum: t0, zeit: '09:00', person: 'Peter' }, { id: 'T2', titel: 'Yoga', datum: t0, person: 'Jana' }], verlauf: [], export: null,
    aufgaben: [{ id: 'A1', titel: 'Monatsabschluss Bank', faellig: t0, person: 'Peter', rhythmus: { einheit: 'monat', intervall: 1 } }, { id: 'A2', titel: 'Blumen', faellig: t0, person: 'Jana' }, { id: 'A3', titel: 'Vierter Eintrag', faellig: t0, person: 'Peter' }, { id: 'A4', titel: 'Geschenk zum Geburtstag Jana', faellig: t0, person: 'Peter', erledigt: null }] };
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
  await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForTimeout(3500);
  const zelle = p.locator(`[data-tag="${t0}"]`);
  const chips = await zelle.locator('.kc').allInnerTexts();
  pruef('Zelle zeigt nur Termine mit Titel', chips.length === 2 && chips[0].startsWith('Zahnarzt') && chips[1] === 'Yoga', chips);
  await zelle.click(); await p.waitForTimeout(300);
  const tt = await p.innerText('.k-termine'), ta = await p.innerText('.k-aufgaben');
  pruef('Tagesübersicht: Termine und Aufgaben getrennt', /Zahnarzt/.test(tt) && !/Monatsabschluss/.test(tt) && /Monatsabschluss/.test(ta) && /Blumen/.test(ta) && !/Yoga/.test(ta), [tt, ta]);
  const gebChips = await p.$$eval('.k-aufgaben .chip-person', (c) => c.map((x) => x.textContent));
  pruef('Aufgabe mit „Geburtstag“ im Titel bleibt bei Peter, kein Geburtstag-Etikett', !gebChips.includes('Geburtstag') && gebChips.includes('Peter'), gebChips);
  await p.click('.plus'); await p.waitForTimeout(400);
  pruef('Neuer Eintrag fragt die Art', /Termin oder Aufgabe\?/.test(await p.innerText('dialog[open]')) && (await p.$$eval('#e-art [aria-pressed=true]', (x) => x.length)) === 0);
  await p.fill('#e-titel', 'Testeintrag'); await p.click('dialog[open] button[type=submit]'); await p.waitForTimeout(500);
  pruef('Ohne Wahl wird nicht gesichert', !!(await p.$('dialog[open]')) && !kal.aufgaben.concat(kal.termine).some((x) => x.titel === 'Testeintrag'));
  await p.click('#e-art [data-w=termin]'); await p.click('dialog[open] button[type=submit]'); await p.waitForTimeout(1500);
  pruef('Mit Wahl „Termin“ als Termin gesichert', kal.termine.some((x) => x.titel === 'Testeintrag') && !kal.aufgaben.some((x) => x.titel === 'Testeintrag'), kal.termine.map((x) => x.titel));
  await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForTimeout(2500);
  const g = await p.locator('#k-gitter').boundingBox(), pf = await p.locator('#k-vor').boundingBox();
  pruef('Monatspfeile unter dem Gitter', pf.y > g.y + g.height - 2, [g, pf]);
  const titel0 = await p.innerText('.kal-titel');
  const wisch = (dx) => p.evaluate((dx) => { const el = document.querySelector('#k-gitter'); const r = el.getBoundingClientRect(); const mk = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: r.top + 100 });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [mk(200)], changedTouches: [mk(200)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [mk(200 + dx)], bubbles: true, cancelable: true })); }, dx);
  await wisch(-120); await p.waitForTimeout(400); const titel1 = await p.innerText('.kal-titel');
  await wisch(120); await p.waitForTimeout(400); const titel2 = await p.innerText('.kal-titel');
  pruef('Wischen nach links = nächster Monat, rechts = zurück', titel1 !== titel0 && titel2 === titel0, [titel0, titel1, titel2]);
  await p.click('#k-vor'); await p.waitForTimeout(300); pruef('Pfeil unten blättert', (await p.innerText('.kal-titel')) === titel1);
  const farben = await p.evaluate(() => { const s = getComputedStyle(document.documentElement); return [s.getPropertyValue('--p-peter').trim(), s.getPropertyValue('--p-jana').trim()]; });
  const hue = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
  pruef('Peter (Blau) und Jana (Grün) mind. 110° Farbtonabstand', Math.abs(hue(farben[0]) - hue(farben[1])) >= 110, farben.map(hue));
  await p.click('#k-heute').catch(() => {}); await p.waitForTimeout(300);
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'kal-monat.png') });
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); process.exit(ok ? 0 : 1);
})();
