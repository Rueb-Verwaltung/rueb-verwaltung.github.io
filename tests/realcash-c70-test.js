// C70: Kontoauszug-Abgleich auch gegen unbestätigte (vorerfasste) Zeilen im Excel-Register – Bestätigen nur per Tipp
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  daten.vermoegen = [{ id: 'imm1', typ: 'immobilie', name: 'Wohnung A', nutzung: 'vermietet', wert: 200000, notiz: '', register: { id: 'R1', pfad: 'x', name: 'Register.xlsx', blatt: 'Buchungen' } }];
  const serial = (iso) => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5;
  // Register: Zeile 0 Heizöl vorerfasst (passt), Zeile 1 Hausgeld bestätigt, Zeile 2 Reparatur vorerfasst (anderer Betrag)
  const kopf = ['Datum', 'Buchungstext', 'Zu/Ab', 'Betrag'];
  const zeilen = [['2026-11-20', 'Heizöl Lieferung', 'Ab', 812.4], ['2026-11-03', 'Hausgeld', 'Ab', 310], ['2026-11-10', 'Reparatur Therme', 'Ab', 199]];
  const gelb = new Set([0, 2]); const schreibt = []; const geloescht = [];
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => { const mm = /address='A(\d+)'/.exec(q.url); if (!mm) return { id: q.id, status: 404, body: {} }; const z = +mm[1] - 2; return { id: q.id, status: 200, body: { color: gelb.has(z) ? '#FFFF00' : '#FFFFFF' } }; }) });
    if (u.includes('/format/fill/clear')) { geloescht.push(u.replace(/^.*range/, 'range')); return r.fulfill({ status: 204, body: '' }); }
    if (m !== 'GET') schreibt.push(m + ' ' + u);
    if (u.includes('/items/R1/workbook/worksheets/Buchungen/tables?')) return json({ value: [{ name: 'T1' }] });
    if (u.includes('/tables/T1/range')) return json({ address: 'Buchungen!A1:D4', text: [kopf, ...zeilen.map((z) => [new Date(z[0]).toLocaleDateString('de-DE'), z[1], z[2], z[3].toLocaleString('de-DE', { minimumFractionDigits: 2 })])],
      values: [kopf, ...zeilen.map((z) => [serial(z[0]), z[1], z[2], z[3]])], formulas: [kopf, ...zeilen.map((z) => [serial(z[0]), z[1], z[2], z[3]])] });
    if (u.includes("range(address='A1')/format/fill")) return json({ color: '#FFFF00' });
    if (u.includes("range(address='A1')")) return json({ text: [['gelb = vorerfasst']] });
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e1', lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'rb']) localStorage.setItem(k + '.token', t); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/realcash/#kalender'); await p.waitForTimeout(2000);
  const csv = ['Buchung;Auftraggeber/Empfänger;Verwendungszweck;Saldo;Betrag',
    '23.11.2026;Brennstoffhandel;Rechnung 4711;5.000,00;-812,40',
    '12.11.2026;Heizungsbau;Therme;5.812,40;-250,00',
    '05.11.2026;Online Shop;Bestellung;6.062,40;-54,99'].join('\n');
  const r = await p.evaluate(async (t) => { const e = kontoauszugZeigen('Girokonto', kontoauszugLesen(t), 'x.csv'); const reg = await e.register; return reg.map((x) => ({ titel: x.titel, betrag: x.b.betrag, i: x.i })); }, csv);
  pruef('Heizöl (vorerfasst, gleicher Betrag) erkannt', r.length === 1 && r[0].titel === 'Heizöl Lieferung' && r[0].betrag === -812.4, r);
  pruef('Bestätigte Zeile und abweichender Betrag nicht vorgeschlagen', !r.some((x) => /Hausgeld|Therme/.test(x.titel)), r);
  const t = (await p.innerText('#dlg')).replace(/\s+/g, ' ');
  pruef('Block „Im Excel-Register vorerfasst“ mit Knopf', /Im Excel-Register vorerfasst/.test(t) && await p.isVisible('[data-rg-ok]'), t.slice(0, 600));
  pruef('Vor dem Tipp nichts in Excel geändert', !geloescht.length && !schreibt.some((x) => x.includes('/workbook')), { geloescht, schreibt });
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c70-abgleich.png' });
  await p.click('[data-rg-ok]'); await p.waitForTimeout(800);
  pruef('Nach „Zahlung passt“: Markierung der Zeile 2 (A2:D2) entfernt', geloescht.length === 1 && /A2:D2/.test(geloescht[0]), geloescht);
  pruef('Anzeige „In Excel bestätigt“', /In Excel bestätigt/.test(await p.innerText('#dlg')));
  pruef('Real-Cash-Datendatei unberührt', !schreibt.some((x) => x.includes('realcash-daten')), schreibt);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC70: BESTANDEN' : '\nC70: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
