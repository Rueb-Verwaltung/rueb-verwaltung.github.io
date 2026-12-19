// Livebetrieb: Datenwächter stoppt Speichern, das nach Datenverlust aussieht (Kalender im Browser + Regeln direkt)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 500)); } };
  const aufg = Array.from({ length: 40 }, (_, i) => ({ id: 'a' + i, titel: 'Aufgabe ' + i, faellig: '2027-02-0' + (i % 9 + 1), person: 'Peter' }));
  const kal = { version: 1, termine: [{ id: 't1', titel: 'Zahnarzt', datum: '2027-01-10' }], aufgaben: aufg, verlauf: [], eigenesFeld: { x: 1 }, export: { monat: new Date().toISOString().slice(0, 7) } };
  const ctx = await b.newContext({ timezoneId: 'Europe/Berlin' });
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); });
  let puts = 0;
  await ctx.route('https://graph.microsoft.com/**', (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
    if (u.includes('kalender-daten.json') && m === 'PUT') { puts++; return json({ eTag: 'e' + (puts + 1) }); }
    if (m === 'PUT') return json({ id: 'f' });
    if (u.includes('/children')) return json({ value: [] });
    return json({ id: 'x', folder: {} }); });
  await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/kalender/#kalender'); await p.waitForTimeout(2500);
  // normale Änderung: eine Aufgabe löschen, eine neu
  let r = await p.evaluate(async () => { try { await speichern((d) => { d.aufgaben.splice(0, 1); d.aufgaben.push({ id: 'n1', titel: 'Neu' }); }); return 'ok'; } catch (e) { return e.message; } });
  pruef('Normale Änderung wird gespeichert', r === 'ok' && puts === 1, [r, puts]);
  // Fehler 1: Programmfehler leert die Aufgaben
  r = await p.evaluate(async () => { try { await speichern((d) => { d.aufgaben = []; }); return 'ok'; } catch (e) { return e.message; } });
  pruef('Leeren der Aufgaben gestoppt', r.startsWith('Schutz') && puts === 1, [r, puts]);
  pruef('Versuch auf dem Gerät aufgehoben', await p.evaluate(() => !!JSON.parse(localStorage.getItem('rb.gestoppt') || 'null')?.gruende?.length));
  // Fehler 2: Bereich fällt weg (z. B. neues Feld einer neueren Version)
  r = await p.evaluate(async () => { try { await speichern((d) => { delete d.eigenesFeld; }); return 'ok'; } catch (e) { return e.message; } });
  pruef('Wegfallender Bereich gestoppt', r.startsWith('Schutz') && puts === 1, r);
  // gewollte Großlöschung
  r = await p.evaluate(async () => { try { await DATENWAECHTER.erlauben(() => speichern((d) => { d.aufgaben = []; })); return 'ok'; } catch (e) { return e.message; } });
  pruef('Gewollte Großlöschung mit Freigabe', r === 'ok' && puts === 2, [r, puts]);
  // Regeln direkt
  const P = (a, n) => p.evaluate(([a, n]) => DATENWAECHTER.pruefen(a, n), [a, n]);
  pruef('Kleine Liste (2) darf leer werden', !(await P({ l: [1, 2] }, { l: [] })).length);
  pruef('Neue Felder sind ok', !(await P({ a: [1] }, { a: [1], b: 2 })).length);
  pruef('Leerer alter Bereich darf fehlen', !(await P({ a: [], b: [1] }, { b: [1] })).length);
  pruef('Verschachtelt: 30 von 40 weg gestoppt', (await P({ l: [{ e: Array(40).fill({ t: 1 }) }] }, { l: [{ e: Array(10).fill({ t: 1 }) }] })).length > 0);
  pruef('Einkauf: 12 erledigte von 20 entfernen erlaubt', !(await P({ l: [{ e: Array(20).fill({ t: 1 }) }] }, { l: [{ e: Array(8).fill({ t: 1 }) }] })).length);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nDATENWÄCHTER: BESTANDEN' : '\nDATENWÄCHTER: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
