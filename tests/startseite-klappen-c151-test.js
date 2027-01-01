// C151: Überfällig, Heute und Morgen sind einzeln klappbar, starten offen; der Stand gilt nur bis zum Verlassen (C254, Graph gemockt). Testserver auf 8780
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const e = (id, n, art = 'aufgabe') => ({ id, titel: 'Test ' + id, art, datum: tag(n) });
  let liste = [e('alt', -3), e('jetzt', 0), e('termin-jetzt', 0, 'termin'), e('morgen', 1), e('uebermorgen', 2), e('termin-woche', 5, 'termin'), e('spaet', 12)];
  await ctx.route('https://graph.microsoft.com/**', (r) => {
    const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/(Startseite|Rüb Cockpit):\/children/.test(u)) return json({ value: [{ id: 'X', name: 'kalender.json', file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/k.json' }] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ format: 'rueb-cockpit', version: 1, modul: 'kalender', name: 'Kalender', link: 'http://localhost:8780/kalender/', stand: new Date().toISOString(), eintraege: liste }) }));
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const start = async () => { await p.goto('http://localhost:8780/?' + Math.random() + '#heute'); await p.waitForTimeout(1500); await p.evaluate(() => { const h = document.querySelector('.hinweis'); if (h) h.open = true; }); return p.innerText('#tag'); };   // Liste liegt seit C237 hinter dem Hinweis
  const S = process.env.SHOT_DIR || require('os').tmpdir(), offen = () => p.$$eval('#tag .tag-gruppe', (l) => l.map((d) => d.open ? 1 : 0).join(''));
  liste.push(...Array.from({ length: 7 }, (_, i) => e('alt' + i, -4)));
  await start(); pruef('Alle drei Gruppen starten offen', await offen() === '111', await offen());
  pruef('Offen: kein Zusatz in der Überschrift', !/davon/.test(await p.innerText('.g-heute summary')));
  await p.screenshot({ path: S + '/c151-offen.png' });
  await p.click('.g-ueber summary'); await p.click('.g-heute summary'); await p.waitForTimeout(200);
  pruef('Einzeln zuklappen, Morgen bleibt offen', await offen() === '001' && !(await p.isVisible('text=Test alt0')) && await p.isVisible('text=Test morgen'), await offen());
  const kopf = [await p.innerText('.g-ueber summary'), await p.innerText('.g-heute summary')];
  pruef('Zugeklappt bleiben Anzahl und Termine sichtbar', /8/.test(kopf[0]) && /2/.test(kopf[1]) && /davon 1 Termin/.test(kopf[1]), kopf);
  pruef('Überschrift gut antippbar (44 px)', (await p.locator('.g-ueber summary').boundingBox()).height >= 44);
  await p.evaluate(() => render(gezeigt)); pruef('Neuzeichnen lässt den Stand, wie er ist', await offen() === '001', await offen());
  await p.screenshot({ path: S + '/c151-zu.png' });
  await p.click('.g-ueber summary'); await p.click('#alle-ueber'); await p.waitForTimeout(200);
  pruef('„Alle zeigen“ ändert den Klappstand nicht', await offen() === '101' && await p.isVisible('text=Test alt6'), await offen());
  await p.focus('.g-heute summary'); await p.keyboard.press('Enter'); await p.waitForTimeout(150); pruef('Mit Tastatur bedienbar', await offen() === '111', await offen());
  await p.click('.g-heute summary'); await start(); pruef('Neu geöffnet: alle Gruppen wieder im Ausgangszustand (C254)', await offen() === '111', await offen());
  pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'AUFGABEN KLAPPEN: BESTANDEN' : 'AUFGABEN KLAPPEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
