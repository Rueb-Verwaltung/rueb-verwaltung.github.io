// C250 Gesundheit › Sport: Kraft, Laufen (GPS simuliert), Warteschlange, Speichern (alles gemockt, Daten erfunden). Testserver auf 8780, dann: node tests/sport-c250-test.js
const { chromium, devices } = require('playwright'), S = require('../gesundheit/strecke.js'), BILD = process.env.BILDER;
(async () => {
  let ok = true; const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 600)); } };
  /* ---- Rechnen ---- */
  const g = (m, a = 5, h = null) => ({ latitude: 48 + m / 111195, longitude: 9, accuracy: a, altitude: h, altitudeAccuracy: h == null ? null : 3 }), t0 = 1e12;
  const lauf = (art = 'laufen') => S.neu('a', 'Peter', art, t0);
  let l = lauf(); for (let i = 0; i <= 700; i++) S.punkt(l, g(i * 3), t0 + i * 1000);
  pr('2,1 km in 700 s, zwei Kilometerzeiten', Math.abs(l.meter - 2100) < 15 && l.km.length === 2 && Math.abs(l.km[0] - 333) < 4 && l.luecken === 0, [l.meter, l.km]);
  pr('Tempo und Zeit lesbar', S.tempo(700, 2100) === '5:33' && S.zeitText(3725) === '1:02:05' && S.tempo(5, 10) === '–');
  l = lauf(); for (let i = 0; i < 600; i++) S.punkt(l, g((i * 7) % 4), t0 + i * 1000); pr('Stehen mit GPS-Zittern zählt keine Strecke und keine Lücke', l.meter === 0 && l.luecken === 0, l.meter);
  l = lauf(); S.punkt(l, g(0), t0); pr('Sprung und ungenauer Punkt zählen nicht', !S.punkt(l, g(500), t0 + 2000) && !S.punkt(l, g(10, 80), t0 + 3000) && l.meter === 0);
  l = lauf(); S.punkt(l, g(0), t0); S.punkt(l, g(300), t0 + 100000); pr('Lücke wird gezählt und gemeldet', Math.round(l.meter) === 300 && l.luecken === 100, l);
  l = lauf(); S.punkt(l, g(0), t0); S.punkt(l, g(30), t0 + 10000); S.pause(l, t0 + 10000); pr('In der Pause wird nichts erfasst', !S.punkt(l, g(60), t0 + 20000)); S.weiter(l, t0 + 70000); S.punkt(l, g(500), t0 + 71000); S.punkt(l, g(530), t0 + 81000);
  pr('Pause: Zeit und Weg dazwischen zählen nicht', Math.round(l.meter) === 60 && S.dauer(l, t0 + 81000) === 21 && S.abschnitte(l.punkte).length === 2, [l.meter, S.dauer(l, t0 + 81000)]);
  l = lauf(); S.punkt(l, g(0), t0); S.punkt(l, g(2), t0 + 1800000); pr('Runde mit gesperrtem Handy, zurück am Start: Lücke gemeldet', l.luecken === 1800, l.luecken); S.pause(l, t0 + 1920000); pr('Lücke am Ende vor der Pause gemeldet', l.luecken === 1920, l.luecken);
  l = lauf(); S.pause(l, t0 + 60000); pr('Lücke vor dem ersten Punkt gemeldet', l.luecken === 60);
  pr('Anstieg mit Schwelle, ohne Höhe unbekannt', S.anstieg(Array.from({ length: 40 }, (_, i) => [0, 0, i, 400 + i + (i % 2), 0])) >= 35 && S.anstieg(Array.from({ length: 40 }, (_, i) => [0, 0, i, 400 + i % 3, 0])) === 0 && S.anstieg([[0, 0, 0, null, 0]]) === null);
  /* ---- Oberfläche ---- */
  const b = await chromium.launch(), od = { datei: null, etag: 0, puts: 0, sich: 0, ordner: new Set(), netz: true, konflikt: null, strecken: {}, kacheln: [] };
  const ctx = await b.newContext({ ...devices['Pixel 7'], defaultBrowserType: undefined, serviceWorkers: 'block', locale: 'de-DE', colorScheme: 'dark' });
  const json = (r, o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOsr6//DwAFhQKAt1j2rAAAAABJRU5ErkJggg==', 'base64');
  await ctx.route(/^https:/, async (r) => {
    const q = r.request(), u = decodeURIComponent(q.url()), m = q.method();
    if (u.includes('tile.openstreetmap.org')) { od.kacheln.push(await q.headerValue('referer')); return r.fulfill({ contentType: 'image/png', body: PNG }); }
    if (!od.netz) return r.abort();
    if (u.includes('login.microsoftonline.com')) return json(r, { access_token: 'at', expires_in: 3600 });
    if (u.endsWith('/$batch')) return json(r, { responses: JSON.parse(q.postData()).requests.map((x) => ({ id: x.id, status: 200, body: { id: 'o' + x.id } })) });
    if (u.includes('/Sicherung/sport-')) { od.sich++; return json(r, { id: 's' }); }
    const st = /Strecken\/([\w-]+)\.json/.exec(u); if (st) { if (m === 'DELETE') { delete od.strecken[st[1]]; return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); } if (m === 'PUT') { od.strecken[st[1]] = q.postData(); return json(r, { id: 'st_' + st[1] }); } return od.strecken[st[1]] ? json(r, { id: 'st_' + st[1], eTag: '1' }) : json(r, {}, 404); }
    if (u.includes('/contentStream')) { const x = /st_([\w-]+)/.exec(u); return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: x ? od.strecken[x[1]] : od.datei }); }
    if (u.includes('sport-daten.json')) {
      if (m === 'PUT') { if (od.konflikt) { od.datei = od.konflikt; od.konflikt = null; od.etag++; return json(r, {}, 412); } if (od.datei && q.headers()['if-match'] !== 'e' + od.etag) return json(r, {}, 412); od.datei = q.postData(); od.etag++; od.puts++; return json(r, { id: 't', eTag: 'e' + od.etag }); }
      return od.datei ? json(r, { id: 't', eTag: 'e' + od.etag }) : json(r, {}, 404);
    }
    if (m === 'POST') { od.ordner.add(JSON.parse(q.postData()).name); return json(r, { id: 'n' }, 201); }
    return od.ordner.has(u.replace(/\?.*/, '').split('/').pop()) ? json(r, { id: 'x' }) : json(r, {}, 404);
  });
  await ctx.addInitScript(() => {
    localStorage.setItem('rb.token', JSON.stringify({ access: '', refresh: 'r', ablauf: 0 })); localStorage.setItem('rb.person', '"Peter"');
    window.SPERREN = 0; Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { if (window.KEINE_SPERRE) throw new Error('x'); window.SPERREN++; const e = new EventTarget(); e.release = async () => { window.SPERREN--; e.dispatchEvent(new Event('release')); }; window.LETZTE = e; return e; } } });
    let f = null; Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: (g) => { f = g; window.WACHT = true; return 7; }, clearWatch: () => { f = null; window.WACHT = false; } } });
    window.GPS = (m, a = 5) => f && f({ coords: { latitude: 47.85 + m / 111195, longitude: 9.01 + Math.sin(m / 200) / 400, accuracy: a, altitude: 480, altitudeAccuracy: 4 } });
  });
  const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /Content Security/i.test(m.text())) errs.push(m.text()); });
  const daten = () => JSON.parse(od.datei), bild = async (n) => { if (BILD) { await p.waitForTimeout(250); await p.screenshot({ path: `${BILD}/${n}.png` }); } }, bis = async (f) => { for (let i = 0; i < 60; i++) { if (await f()) return true; await p.waitForTimeout(100); } return false; };
  const URLK = 'http://localhost:8780/gesundheit/';
  await p.goto(URLK); await p.waitForSelector('#neu'); pr('Leerer Start bietet Plan an, schreibt nichts', od.puts === 0);
  await p.click('#neu'); await p.keyboard.type('Dreiersätze'); await p.fill('#t-name', 'Brust und Bauch'); await p.locator('.uebung input').first().fill('Bankdrücken'); await p.locator('.uebung [data-f=kg]').fill('26,25'); await p.locator('.uebung [data-f=wdh]').fill('12');
  await p.selectOption('.uebung select', 'seite'); await p.click('[data-t=uebungNeu]'); await p.keyboard.type('Rudern'); await p.locator('.uebung [data-f=kg]').nth(1).fill('40'); await bild('bearbeiten'); await p.click('#fertig');
  pr('Tabelle: pro Seite angezeigt, fehlende Angabe gefragt', (await p.innerText('.satz')).includes('pro Seite') && (await p.innerText('.satz')).includes('Seite/gesamt?'), await p.innerText('.satz'));
  pr('Plan im OneDrive', await bis(() => od.datei && daten().plaene[0]?.tage[0].uebungen[1]?.kg === '40') && daten().plaene[0].person === 'Peter' && daten().plaene[0].name === 'Dreiersätze', od.datei);
  await p.click('#festhalten'); pr('Training festgehalten', await bis(() => daten().trainings.length === 1) && daten().trainings[0].uebungen[0].kg === '26,25'); await bild('kraft');
  await p.locator('.satz [data-f=kg]').first().fill('27,5'); pr('Gewicht ändern speichert, altes Training bleibt', await bis(() => daten().plaene[0].tage[0].uebungen[0].kg === '27,5') && daten().trainings[0].uebungen[0].kg === '26,25');
  await p.click('#festhalten'); pr('Gleicher Tag wird aktualisiert, nicht doppelt', await bis(() => daten().trainings[0].uebungen[0].kg === '27,5') && daten().trainings.length === 1);
  await p.click('#zurueck'); pr('Rückgängig stellt das alte Training her', await bis(() => daten().trainings[0].uebungen[0].kg === '26,25'));
  // Konflikt und unbekannte Felder
  { const d = daten(); d.fremd = 7; d.trainings.push({ id: 'jana1', person: 'Jana', datum: '2026-01-01', uebungen: [] }); od.konflikt = JSON.stringify(d); }
  await p.locator('.satz [data-f=wdh]').first().fill('10'); pr('Konflikt: Fremdes bleibt erhalten', await bis(() => daten().fremd === 7 && daten().plaene[0].tage[0].uebungen[0].wdh === '10') && daten().trainings.length === 2, od.datei);
  // Anderes Gerät ändert ein Gewicht und die Reihenfolge, hier ist noch der alte Stand: beides muss bleiben
  { const d = daten(), u = d.plaene[0].tage[0].uebungen; u[1].kg = '55'; u.reverse(); od.datei = JSON.stringify(d); od.etag++; }
  await p.locator('.satz [data-f=wdh]').first().fill('11'); pr('Zwei Geräte: Gewicht, Reihenfolge und Wiederholungen bleiben', await bis(() => daten().plaene[0].tage[0].uebungen.find((x) => x.name === 'Bankdrücken').wdh === '11') && daten().plaene[0].tage[0].uebungen.map((x) => x.name + x.kg).join() === 'Rudern55,Bankdrücken27,5', od.datei);
  { const d = daten(); d.plaene[0].tage[0].uebungen.reverse(); od.datei = JSON.stringify(d); od.etag++; } await p.reload(); await p.waitForFunction(() => document.querySelector('.satz b')?.textContent === 'Bankdrücken');
  // Rückgängig holt nur die gelöschte Übung zurück
  await p.click('[data-t=bearbeiten]'); await p.click('[data-t=uebungNeu]'); await p.keyboard.type('Weg'); await p.locator('[data-t=uebungWeg]').last().click(); await p.locator('.uebung [data-f=kg]').nth(1).fill('60'); await p.click('#zurueck');
  pr('Rückgängig behält spätere Eingaben', await bis(() => { const u = daten().plaene[0].tage[0].uebungen; return u.length === 3 && u[1].kg === '60' && u[2].name === 'Weg'; }), od.datei); await p.locator('[data-t=uebungWeg]').last().click(); await p.click('#fertig'); await bis(() => daten().plaene[0].tage[0].uebungen.length === 2);
  pr('Training anderer Person nicht sichtbar', !(await p.content()).includes('01.01.2026')); pr('Tagessicherung geschrieben', od.sich > 0);
  // Ohne Netz
  od.netz = false; await p.locator('.satz [data-f=wdh]').first().fill('8'); pr('Ohne Netz: wartet', await bis(async () => (await p.innerText('#stand')) === 'Wartet auf Netz'), await p.innerText('#stand'));
  await p.reload(); await p.waitForSelector('.satz'); pr('Ohne Netz neu geöffnet: Eingabe noch da', (await p.locator('.satz [data-f=wdh]').first().inputValue()) === '8');
  od.netz = true; await p.evaluate(() => dispatchEvent(new Event('online'))); pr('Mit Netz nachgereicht', await bis(() => daten().plaene[0].tage[0].uebungen[0].wdh === '8'));
  /* ---- Laufen ---- */
  await p.click('.nav [data-b=laufen]'); await p.waitForSelector('#l-vor'); await p.click('#l-vor'); await p.waitForSelector('#l-start'); pr('Start erst mit GPS', await p.isDisabled('#l-start'));
  await p.evaluate(() => GPS(0)); await p.waitForFunction(() => !document.getElementById('l-start').disabled); await p.click('#l-start');
  pr('Bildschirm bleibt an', await bis(() => p.evaluate(() => SPERREN === 1)));
  await p.evaluate(() => LETZTE.release()); pr('Vom System gelöste Bildschirmsperre wird erneuert', await bis(() => p.evaluate(() => SPERREN === 1)));
  // Zeit raffen: Uhr der Seite vorstellen
  await p.evaluate(() => { const echt = Date.now.bind(Date); window.PLUS = 0; Date.now = () => echt() + PLUS; window.LAUF = (von, bis) => { for (let m = von; m <= bis; m += 15) { PLUS += 5000; GPS(m); } }; LAUF(15, 1300); });
  await p.waitForTimeout(1200); pr('Gut 1,3 km gezählt', /^1,[3-6]/.test(await p.innerText('#w-km')), await p.innerText('#w-km')); pr('Karte zeigt Strecke und nennt OpenStreetMap', await p.locator('#map path').count() >= 2 && (await p.innerText('.leaflet-control-attribution')).includes('OpenStreetMap')); await bild('lauf');
  { const r = await p.locator('#map path').first().boundingBox(), k = await p.locator('#map').boundingBox(), sv = await p.locator('#map svg.leaflet-zoom-animated').boundingBox(); pr('Strecke ist auf der Karte wirklich zu sehen', r && r.height > 40 && sv.width >= k.width, [r, k, sv]); }
  pr('Kartenbilder mit Herkunft, ohne Pfad', od.kacheln.length > 0 && od.kacheln.every((x) => x === 'http://localhost:8780/'), od.kacheln.slice(0, 3));
  await p.click('.nav [href="/familie/#gesundheit"]'); pr('Seite verlassen fragt nach', await p.isVisible('#dlg')); await p.click('#dlg .primaer');
  await p.click('#t-an'); pr('Taschenmodus sperrt', await p.isVisible('#tasche')); await bild('tasche'); await p.mouse.click(200, 400); pr('Kurzer Tipp entsperrt nicht', await p.isVisible('#tasche'));
  await p.mouse.move(200, 400); await p.mouse.down(); await p.waitForTimeout(2200); await p.mouse.up(); pr('Zwei Sekunden halten entsperrt', !(await p.isVisible('#tasche')));
  await p.evaluate(() => dispatchEvent(new Event('pagehide'))); p.once('dialog', (d) => d.accept()); await p.reload(); await p.waitForSelector('#l-pause'); pr('Nach Neuladen läuft die Aufzeichnung weiter', await p.evaluate(() => WACHT && SPERREN === 1) && /^1,/.test(await p.innerText('#w-km')));
  await p.click('#l-pause'); pr('Pause wird angezeigt', (await p.innerText('#hinweise')).includes('Pause')); od.netz = false; await p.click('#l-ende'); await p.click('#dlg .primaer'); await p.waitForSelector('#l-zu');
  pr('Lauf ohne Netz gesichert, Bildschirm und GPS frei', await p.evaluate(() => JSON.parse(localStorage['sp.fertig']).length === 1 && !localStorage['sp.lauf'] && SPERREN === 0 && !WACHT));
  od.netz = true; await p.evaluate(() => dispatchEvent(new Event('online'))); pr('Lauf und Strecke nachgereicht', await bis(() => daten().laeufe.length === 1 && Object.keys(od.strecken).length === 1) && await bis(() => p.evaluate(() => !localStorage['sp.fertig'])), od.datei);
  const lf = daten().laeufe[0]; pr('Zusammenfassung ohne Ortsdaten', lf.meter > 1290 && lf.km.length === 1 && !('punkte' in lf) && !JSON.stringify(lf).includes('47.8'), lf);
  await p.reload(); await p.waitForSelector('[data-lauf]'); await bild('laeufe'); await p.click('[data-lauf]'); await p.waitForSelector('#map path', { state: 'attached' }); pr('Gespeicherter Lauf mit Karte und Kilometerzeit', (await p.innerText('main')).includes('km 1')); await bild('lauf-fertig');
  await p.evaluate(() => { window.V = (a, b, c) => zusammen(a, b, c); }); pr('Zusammenführen: hier gelöscht, dort ergänzt', await p.evaluate(() => JSON.stringify(V([{ id: 1, a: 1 }, { id: 2, a: 1 }], [{ id: 2, a: 1 }], [{ id: 1, a: 1 }, { id: 2, a: 5 }, { id: 3, a: 1 }]))) === '[{"id":2,"a":5},{"id":3,"a":1}]');
  await p.click('#l-weg'); pr('Löschen', await bis(() => daten().laeufe.length === 0)); await p.click('#zurueck'); pr('Löschen rückgängig', await bis(() => daten().laeufe.length === 1));
  await p.waitForTimeout(10500); pr('Nach Rückgängig bleibt die Strecke', Object.keys(od.strecken).length === 1); await p.click('[data-lauf]'); await p.click('#l-weg'); await p.waitForTimeout(12000); pr('Gelöschter Lauf: auch die Strecke ist weg', Object.keys(od.strecken).length === 0 && daten().laeufe.length === 0, Object.keys(od.strecken));
  await p.evaluate(() => { KEINE_SPERRE = true; }); await p.click('#l-vor'); await p.waitForSelector('#l-start'); await p.evaluate(() => GPS(0)); await p.waitForTimeout(100); await p.click('#l-start'); pr('Verweigerte Bildschirmsperre wird gemeldet', await bis(async () => (await p.innerText('#hinweise')).includes('Energiesparmodus')));
  await p.click('#l-pause'); await p.click('#l-ende'); pr('Zu kurzer Lauf wird nicht gespeichert', (await p.innerText('#dlg')).includes('Zu kurz')); await p.click('#dlg .gefahr');
  // Beschädigte Datei wird nie überschrieben
  od.datei = '{kaputt'; od.etag++; const vor = od.puts; await p.click('.nav [data-b=kraft]'); await p.locator('.satz [data-f=wdh]').first().fill('9'); await p.waitForTimeout(2500); pr('Beschädigte Datei bleibt unberührt', od.puts === vor && od.datei === '{kaputt');
  await p.setViewportSize({ width: 320, height: 640 }); pr('320 px ohne Querscrollen', await p.evaluate(() => document.documentElement.scrollWidth <= 320), await p.evaluate(() => document.documentElement.scrollWidth));
  pr('Keine Fehler in der Konsole', !errs.length, errs);
  await b.close(); console.log(ok ? 'ALLES OK' : 'FEHLER'); process.exit(ok ? 0 : 1);
})();
