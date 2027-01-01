// C237: Startseite mit Hinweis statt Tagesliste, Stand in den Kacheln, „Alle Bereiche“, nur eigene Aufgaben zählen.
// Alles gemockt, Daten erfunden. Start: Testserver auf 8780, dann: node tests/startseite-neu-c236-test.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
  const e = (id, n, art, person, mehr = {}) => ({ id, titel: 'Test ' + id, art, datum: tag(n), person, ...mehr });
  let liste = [e('p1', -5, 'aufgabe', 'Peter'), e('p2', -4, 'aufgabe', 'Peter'), e('j1', -3, 'aufgabe', 'Jana'), e('beide', -2, 'aufgabe', 'Peter & Jana'), e('ohne', 0, 'aufgabe', ''),
    e('termin-p', 0, 'termin', 'Peter', { zeit: '23:59' }), e('morgen', 1, 'aufgabe', 'Jana')];
  const modul = (name, eintraege) => ({ format: 'rueb-cockpit', version: 1, modul: name, name, link: '/' + name + '/', stand: new Date().toISOString(), eintraege });
  const seite = async (person, breite = 390) => {
    const ctx = await b.newContext({ viewport: { width: breite, height: 844 }, locale: 'de-DE', serviceWorkers: 'block' });
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (/(Startseite|Rüb Cockpit):\/children/.test(u)) return json({ value: [{ id: 'K', name: 'kalender.json', file: {} }, { id: 'R', name: 'realcash.json', file: {} }] });
      if (/items\/K\/content/.test(u)) return json(modul('kalender', liste));
      if (/items\/R\/content/.test(u)) return json(modul('realcash', [e('z', 3, 'zahlung', '', { betragText: '123,45 €' })]));
      if (/mailFolders\/inbox/.test(u)) return json({ unreadItemCount: 4 });
      return json({}, 404);
    });
    await ctx.addInitScript((p) => {
      const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
      for (const k of ['rb', 'se']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.starthilfeFertig', 'true'); if (p && !localStorage.getItem('rb.person')) localStorage.setItem('rb.person', JSON.stringify(p));
    }, person);
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (x) => p.errs.push(x.message));
    p.start = async () => { await p.goto('http://localhost:8780/?' + Math.random() + '#heute'); await p.waitForTimeout(1500); };
    await p.start(); return p;
  };
  const zahlen = (p) => p.innerText('.h-zahlen');
  const [j, pe, ohne, pc] = await Promise.all([seite('Jana'), seite('Peter'), seite(''), seite('Jana', 1400)]);
  pruef('Jana: nur eigene, gemeinsame und offene Aufgaben zählen', await zahlen(j) === '2 überfällig · 2 heute · 1 morgen', await zahlen(j));
  pruef('Peter: seine Zahlen', await zahlen(pe) === '3 überfällig · 2 heute', await zahlen(pe));
  pruef('Ohne gewählte Person zählt alles', await zahlen(ohne) === '4 überfällig · 2 heute · 1 morgen', await zahlen(ohne));
  pruef('Fenstertitel passt zur Karte', (await j.title()).startsWith('(4)') && (await pe.title()).startsWith('(5)'), [await j.title(), await pe.title()]);
  pruef('Das Nächste: Termin vor Aufgabe, auch der des anderen', await j.innerText('.h-naechstes') === 'Heute 23:59: Test termin-p', await j.innerText('.h-naechstes'));
  pruef('Start zeigt keine Liste', !(await j.isVisible('#tag .eintrag')) && (await j.locator('.hinweis').boundingBox()).height < 90);
  const sicht = await j.evaluate(() => { const u = document.querySelector('#unten').getBoundingClientRect().top; return [...document.querySelectorAll('a.modul')].every((a) => a.getBoundingClientRect().bottom <= u); });
  pruef('Alle Module ohne Scrollen sichtbar (390 × 844)', sicht);
  pruef('Kacheln: ungelesen, Termin, Zahlung ohne Betrag', await j.innerText('#post-info') === '4 ungelesen' && await j.innerText('#kalender-info') === '1 Termin heute' && /^Zahlung \w\w \d\d\.\d\d\.$/.test(await j.innerText('#realcash-info')) && !/123,45/.test(await j.innerText('main')), await j.$$eval('.stand', (l) => l.map((x) => x.textContent)));
  await j.click('.hinweis > summary'); await j.waitForTimeout(200);
  pruef('Aufklappen zeigt die Liste, Aufgaben des anderen als Zeile mit Link', await j.isVisible('text=Test j1') && !(await j.isVisible('text=Test p1')) && /2 Aufgaben nur für Peter/.test(await j.innerText('#tag')), await j.innerText('#tag'));
  liste = [...liste, e('neu', 0, 'aufgabe', 'Jana')]; await j.evaluate(() => { geladenUm = 0; return auffrischen(); }); await j.waitForTimeout(300);
  pruef('Auffrischen lässt sie offen', await j.isVisible('text=Test neu'));
  await j.start(); pruef('Neu geöffnet: wieder zu', !(await j.isVisible('#tag .eintrag')));
  await j.evaluate(() => personSetzen('Peter')); pruef('Person gewechselt: Zahlen folgen sofort', /^3 überfällig/.test(await zahlen(j)), await zahlen(j));
  pruef('Alle Bereiche: Handy und PC zu (C255)', !(await pe.isVisible('#bereiche-liste')) && !(await pc.isVisible('#bereiche-liste')));
  await pe.click('#bereiche summary'); await pe.waitForTimeout(200); pruef('„Alle Bereiche“ klappt auf', await pe.isVisible('#bereiche-liste')); await pe.start(); pruef('Neu geöffnet: wieder zu (C255)', !(await pe.isVisible('#bereiche-liste')));
  await pe.evaluate(() => { document.querySelector('#bereiche').open = true; });
  const ziele = [];
  for (const z of await pe.$$('.b-zeile')) { ziele.push(...await z.$$eval('a', (l) => l.map((a) => ({ u: a.getAttribute('href'), h: a.getBoundingClientRect().height })))); }
  const neben = await pe.$$eval('.b-zeile', (l) => l.map((z) => { const m = z.querySelector('.b-modul').getBoundingClientRect(), a = z.querySelector('.b-ziele a')?.getBoundingClientRect(); return !a || (a.left >= m.right - 1 && a.top < m.bottom); }));
  pruef('Links das Modul, daneben seine Unterbereiche, ohne weiteres Aufklappen', neben.length === 8 && neben.every(Boolean), neben);
  pruef('8 Module und 23 Bereiche, gut antippbar, keine doppelten Ziele', ziele.length === 31 && new Set(ziele.map((z) => z.u)).size === 31 && ziele.every((z) => z.h >= 44), ziele);
  pruef('Nichts breiter als das Display', (await Promise.all([j, pe, pc].map((x) => x.evaluate(() => document.documentElement.scrollWidth <= innerWidth)))).every(Boolean));
  for (const h of ['#ki', '#mehr']) { await pe.evaluate((x) => { location.hash = x; }, h); await pe.waitForTimeout(300); pruef(`${h}: Startseite ausgeblendet`, !(await pe.isVisible('.module')) && !(await pe.isVisible('#bereiche')) && !(await pe.isVisible('#tag'))); }
  liste = [e('spaet', 9, 'aufgabe', 'Jana')]; await pc.start(); pruef('Nichts fällig: ruhige Karte mit Ausblick', /Heute und morgen steht nichts an/.test(await pc.innerText('.h-leer')) && /weitere in den nächsten 14 Tagen/.test(await pc.innerText('.h-leer')), await pc.innerText('#tag'));
  liste = [e('<b>x</b>', 0, 'termin', '')]; await pc.start(); pruef('Titel werden als Text ausgegeben', /<b>x<\/b>/.test(await pc.innerText('.h-naechstes')));
  pruef('Keine Fehler', ![j, pe, ohne, pc].some((x) => x.errs.length), [j, pe, ohne, pc].map((x) => x.errs));
  await b.close(); console.log(ok ? 'STARTSEITE NEU: BESTANDEN' : 'STARTSEITE NEU: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((x) => { console.error(x); process.exit(1); });
