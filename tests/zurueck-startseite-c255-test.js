// C255: Aufgeklapptes gilt nur, solange man in der Ansicht ist; Zurück führt immer eine Ebene höher, der Hinweis zum Schließen kommt nur auf „Start“.
// Alles gemockt, Daten erfunden. Start: Testserver auf 8780, dann: node tests/zurueck-startseite-c255-test.js   (Bilder nach $BILDER)
const { chromium, devices } = require('playwright');
const B = process.env.SEITE || 'http://localhost:8780/';
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('     ', JSON.stringify(i ?? null)); } };
  const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
  const eintraege = [['alt', -3], ['heute', 0], ['morgen', 1]].map(([id, n]) => ({ id, titel: 'Test ' + id, art: 'aufgabe', datum: tag(n), person: 'Peter' }));
  const familie = { version: 1, listen: [], routinen: [], vertraege: [], darlehen: [], gesundheit: [], karten: [], wiki: [{ id: 'w1', titel: 'Testseite', text: 'Inhalt der Seite' }] };
  const errs = [];
  const neu = async (geraet = 'Pixel 7', adresse = '') => {
    const ctx = await b.newContext({ ...devices[geraet], locale: 'de-DE', serviceWorkers: 'block' });
    await ctx.route((u) => u.hostname !== 'localhost', (r) => {
      const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
      if (/(Startseite|Rüb Cockpit):\/children/.test(u)) return json({ value: [{ id: 'K', name: 'kalender.json', file: {} }] });
      if (/items\/K\/content/.test(u)) return json({ format: 'rueb-cockpit', version: 1, modul: 'kalender', name: 'Kalender', link: '/kalender/', stand: new Date().toISOString(), eintraege });
      if (/familie-daten\.json:\/content|items\/F\/content/.test(u)) return json(familie);
      if (/familie-daten\.json/.test(u)) return json({ id: 'F', eTag: 'e1', name: 'familie-daten.json', file: {} });
      return json({}, 404);
    });
    await ctx.addInitScript(() => {
      if (origin === 'null') return;   // Vorschau beim Wischen: abgeschotteter Rahmen ohne Speicher
      const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb', 'fa', 'rc', 'se']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true');
    });
    // Wie beim Start vom Symbol: Vor der App liegt keine Seite im Verlauf (page.goto hätte about:blank davor)
    const leer = await ctx.newPage(); await leer.goto(B + 'manifest.webmanifest');
    const [p] = await Promise.all([ctx.waitForEvent('page'), leer.evaluate((u) => { window.open(u, '_blank', 'noopener'); }, B + adresse)]);
    p.on('pageerror', (e) => errs.push(new URL(p.url()).pathname + ' ' + e.message)); await p.waitForTimeout(1300); return p;
  };
  const wo = (p) => { const u = new URL(p.url()); return u.pathname + u.hash; };
  const daheim = (p) => ['/', '/#heute'].includes(wo(p));
  const hinweis = (p) => p.evaluate(() => { const h = document.querySelector('#rb-oben'); return h && !h.hidden ? h.querySelector('span').textContent : ''; });
  const zurueck = async (p, ms = 900) => { await p.evaluate(() => { const h = document.querySelector('#rb-oben'); if (h) h.hidden = true; setTimeout(() => history.back(), 0); }); await p.waitForTimeout(ms); };
  const offen = (p) => p.$$eval('main details[open]', (l) => l.filter((d) => d.checkVisibility()).map((d) => d.className));
  const auf = async (p) => { await p.click('.hinweis > summary'); await p.click('#bereiche > summary'); await p.click('.b-zeile:nth-child(4) > summary'); await p.waitForTimeout(150); };
  const ende = (p) => p.context().close();

  await Promise.all([
    (async () => {   // Klappen
      const p = await neu(); pr('Start: alles zu', !(await offen(p)).length, await offen(p));
      await auf(p); pr('Familie aufgeklappt zeigt ihre Ziele', await p.isVisible('#bereiche a[href="familie/#wiki"]') && !(await p.isVisible('#bereiche a[href="realcash/#plan"]')));
      await p.evaluate(() => { geladenUm = 0; return auffrischen(); }); pr('Auffrischen lässt Aufgeklapptes offen', (await offen(p)).includes('hinweis') && (await offen(p)).includes('bereiche'), await offen(p));
      await p.click('.b-zeile:nth-child(3) > summary'); await p.waitForTimeout(150); pr('Immer nur ein Modul offen', await p.$$eval('.b-zeile[open]', (l) => l.length) === 1);
      if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/c255-offen.png' });
      for (const h of ['ki', 'mehr']) { await p.click(`.reiter a[href="#${h}"]`); await p.waitForTimeout(300); await zurueck(p); pr(`${h}: Zurück führt auf Start, ohne Hinweis, alles zu`, daheim(p) && !(await hinweis(p)) && await p.isVisible('.module') && !(await offen(p)).length, [wo(p), await hinweis(p), await offen(p)]); await auf(p); }
      await p.click('a.modul[href="#chat"]'); await p.waitForTimeout(500); await zurueck(p); pr('Chat: Zurück führt auf Start, alles zu', daheim(p) && !(await hinweis(p)) && !(await offen(p)).length, [wo(p), await offen(p)]);
      await p.click('.reiter a[href="#ki"]'); await p.waitForTimeout(300); await p.click('.reiter a[href="#heute"]'); await p.waitForTimeout(300); pr('Reiter Start: alles zu', !(await offen(p)).length); await ende(p);
    })(),
    (async () => {   // Module, Verlauf wächst nicht
      const p = await neu();
      for (const [name, weg] of [['Geste', (q) => zurueck(q, 1500)], ['←-Taste', async (q) => { await q.click('.logo-link'); await q.waitForTimeout(1500); }]]) for (const ziel of ['familie/#wiki', 'realcash/#plan']) {
        await auf(p); if (ziel.startsWith('real')) { await p.click('.b-zeile:nth-child(3) > summary'); await p.waitForTimeout(150); }
        await p.click(`#bereiche a[href="${ziel}"]`); await p.waitForTimeout(1500); await weg(p);
        const i = await p.evaluate(() => navigation.currentEntry.index);
        pr(`${ziel}, ${name}: auf Start, ohne Hinweis, alles zu, Verlauf nicht gewachsen`, daheim(p) && !(await hinweis(p)) && !(await offen(p)).length && i === 1, [wo(p), await hinweis(p), await offen(p), i]);
      }
      await zurueck(p, 300); pr('Start: Zurück kündigt das Schließen an', /Noch einmal zurück schließt/.test(await hinweis(p)) && await p.evaluate(() => navigation.currentEntry.index) === 0, await hinweis(p));
      await p.waitForTimeout(3300); pr('Ohne zweites Zurück ist die Ebene Start wieder da', await p.evaluate(() => navigation.currentEntry.index) === 1);
      await zurueck(p, 300); await p.click('a.modul[href="familie/"]'); await p.waitForTimeout(1500); await zurueck(p, 1500);
      pr('Modul direkt nach dem Hinweis geöffnet: Zurück führt ohne Hinweis auf Start', daheim(p) && !(await hinweis(p)), [wo(p), await hinweis(p)]); await ende(p);
    })(),
    (async () => {   // Unterseite im Wiki
      const p = await neu(); await p.click('#bereiche > summary'); await p.click('.b-zeile:nth-child(4) > summary'); await p.click('#bereiche a[href="familie/#wiki"]'); await p.waitForTimeout(1500);
      await p.click('[data-seite="w1"]'); await p.waitForTimeout(200); pr('Wiki-Seite offen', await p.isVisible('#w-zurueck'));
      await p.click('[data-wiki="w1"]'); await p.waitForTimeout(300); await zurueck(p); pr('Zurück schließt zuerst das Blatt', !(await p.$('dialog[open]')) && await p.isVisible('#w-zurueck'));
      await zurueck(p); pr('Zurück führt zur Liste der Seiten', wo(p) === '/familie/#wiki' && await p.isVisible('[data-seite="w1"]'), wo(p));
      await p.click('[data-seite="w1"]'); await p.waitForTimeout(200); await p.click('#w-zurueck'); await p.waitForTimeout(400); pr('„Alle Seiten“ führt zur Liste', await p.isVisible('[data-seite="w1"]'));
      await zurueck(p, 1500); pr('Danach auf Start', daheim(p) && !(await hinweis(p)), wo(p)); await ende(p);
    })(),
    (async () => {   // Suche, direkter Start, iPhone, Gesundheit
      const p = await neu(); await p.fill('#suche', 'Test'); await p.waitForTimeout(500); await zurueck(p); pr('Suche: Zurück beendet sie, ohne Hinweis', !(await p.inputValue('#suche')) && await p.isVisible('.module') && !(await hinweis(p)), await hinweis(p));
      await p.click('a.modul[href="gesundheit/"]'); await p.waitForTimeout(1200); await p.click('.nav a >> nth=0'); await p.waitForTimeout(1200); await p.click('.nav a >> nth=2'); await p.waitForTimeout(1200); await zurueck(p, 1500);
      pr('Gesundheit, Bereiche gewechselt: Zurück führt auf Start', daheim(p) && !(await hinweis(p)), [wo(p), await hinweis(p)]); await ende(p);
      const d = await neu('Pixel 7', '#ki'); await zurueck(d); pr('Direkt mit KI gestartet: Zurück führt auf Start', daheim(d) && await d.isVisible('.module') && !(await hinweis(d)), [wo(d), await hinweis(d)]); await ende(d);
      const i = await neu('iPhone 13'); for (let n = 0; n < 2; n++) { await zurueck(i, 400); pr('iPhone: bleibt auf Start, verspricht kein Schließen', daheim(i) && /schon auf der Startseite/.test(await hinweis(i)), await hinweis(i)); } await ende(i);
    })(),
    (async () => {   // Modul im Rahmen (Playlist läuft): kein Hinweis, solange das Modul offen ist
      const p = await neu(); await p.evaluate(() => { RB_MUSIK.stand = () => ({ i: 0 }); RB_MUSIK.zeigen = () => {}; RB_MANTEL.oeffnen('familie/'); }); await p.waitForTimeout(1500);
      pr('Rahmen offen', await p.evaluate(() => RB_MANTEL.offen())); await p.evaluate(() => dispatchEvent(new PopStateEvent('popstate', { state: { rbEbene: 'wurzel' } }))); await p.waitForTimeout(400);
      pr('Rahmen: Zurück schließt das Modul, ohne Hinweis', !(await p.evaluate(() => RB_MANTEL.offen())) && !(await hinweis(p)), await hinweis(p));
      await p.evaluate(() => RB_MANTEL.oeffnen('familie/')); await p.waitForTimeout(1500); await zurueck(p, 1500);
      pr('Rahmen, echter Verlauf: Zurück führt auf Start, ohne Hinweis', !(await p.evaluate(() => RB_MANTEL.offen())) && !(await hinweis(p)) && daheim(p), [wo(p), await hinweis(p)]); await ende(p);
    })(),
    (async () => {   // Funde der Gesamtprüfung
      const p = await neu(); await p.click('#bereiche > summary'); await p.click('.b-zeile:nth-child(4) > summary'); await p.click('#bereiche a[href="familie/#wiki"]'); await p.waitForTimeout(1500);
      await p.evaluate(() => { window.speichern = speichern = async (f) => { f(S.daten); }; F.wiki(); }); await p.waitForTimeout(300); await p.fill('#f-titel', 'Neue Seite Test'); await p.click('#fform button[type="submit"]'); await p.waitForTimeout(900);
      pr('Neue Wiki-Seite bleibt nach dem Sichern offen', await p.isVisible('#w-zurueck') && /Neue Seite Test/.test(await p.innerText('main')), (await p.innerText('main')).slice(0, 80));
      await zurueck(p); pr('Neue Wiki-Seite: Zurück führt zur Liste', wo(p) === '/familie/#wiki' && await p.isVisible('[data-seite="w1"]'), wo(p));
      await p.click('[data-seite="w1"]'); await p.waitForTimeout(300); await p.click('.nav a[href="#listen"]'); await p.waitForTimeout(900); pr('Aus der Wiki-Seite zu Listen', wo(p) === '/familie/#listen' && !(await p.isVisible('#w-zurueck')), wo(p));
      await zurueck(p, 1500); pr('Danach genügt ein Zurück bis Start', daheim(p) && !(await hinweis(p)), wo(p));
      await p.fill('#suche', 'Test'); await p.waitForTimeout(500); await p.evaluate(() => { location.href = 'familie/'; }); await p.waitForTimeout(1500); await p.click('.logo-link'); await p.waitForTimeout(1500);
      pr('←-Taste nach einer Suche: Hauptmenü statt alter Treffer', daheim(p) && !(await p.inputValue('#suche')) && await p.isVisible('.module'), [wo(p), await p.inputValue('#suche')]); await ende(p);
    })(),
    (async () => {
      const p = await neu(); await p.evaluate(() => { document.querySelector('#tag').insertAdjacentHTML('afterbegin', '<p class="fehler tag-meldung">Störung</p><button class="tag-meldung" id="anmelden">Erneut anmelden</button>'); document.querySelector('#anmelden').onclick = () => { window.geklickt = 1; }; });
      for (const h of ['ki', 'heute']) { await p.click(`.reiter a[href="#${h}"]`); await p.waitForTimeout(300); }
      await p.click('#anmelden', { timeout: 1500 }).catch(() => {}); pr('Störung und „Erneut anmelden“ überstehen den Wechsel', await p.evaluate(() => window.geklickt === 1 && !!document.querySelector('#tag .hinweis')));
      // Neu laden in einem Unterordner: alte Einträge passen nicht mehr, ← muss trotzdem sofort schließen
      await p.evaluate(() => { history.pushState(null, '', '#ki'); history.pushState({ rbTiefe: 2 }, ''); history.pushState({ rbTiefe: 3 }, ''); }); await p.reload(); await p.waitForTimeout(1300);
      pr('Nach Neuladen im Unterordner: Verlauf neu aufgesetzt', await p.evaluate(() => history.state?.rbEbene) === 'start', await p.evaluate(() => history.state)); await ende(p);
      // Android ohne vorheriges Antippen: Chrome übergeht „wurzel“, der CloseWatcher (hier Esc) fängt die Geste ab
      const q = await neu(); for (let n = 1; n < 3; n++) { await q.keyboard.press('Escape'); await q.waitForTimeout(500); pr('Android-Geste auf Start kündigt das Schließen an (' + n + ')', /Noch einmal zurück schließt/.test(await hinweis(q)), await hinweis(q)); await q.waitForTimeout(3400); }
      await q.click('.reiter a[href="#ki"]'); await q.waitForTimeout(300); await q.keyboard.press('Escape'); await q.waitForTimeout(500); pr('In KI ist der Wächter aus', wo(q) === '/#ki' && !(await hinweis(q)), wo(q)); await ende(q);
    })(),
  ]);
  pr('Keine JS-Fehler', !errs.filter((e) => !/Failed to fetch|NichtAngemeldet|ViewTransition opt-in disabled/.test(e)).length, errs);
  await b.close(); console.log(ok ? 'C255 ZURÜCK UND KLAPPEN: BESTANDEN' : 'C255 ZURÜCK UND KLAPPEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
