// C111/C112: Excel-Register + Inhalt in beide Richtungen (Graph gemockt). Start: Testserver auf 8780, dann node tests/excel-inhalt-test.js
const { chromium } = require('playwright');

(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  // Arbeitsmappe im Speicher: Blatt "Mieten" ab B2
  const blatt = { start: [1, 1], f: [['Monat', 'Miete', 'Summe'], ['Jan', 500, '=C3'], ['Feb', 510, '=C3+C4']] };
  const txt = (v) => (typeof v === 'number' ? v.toLocaleString('de-DE', { minimumFractionDigits: 2 }) + ' €' : String(v));
  const zellwert = (r, c) => { const z = r - blatt.start[0], s = c - blatt.start[1]; return blatt.f[z]?.[s] ?? ''; };
  const col = (L) => [...L].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const parse = (a) => { const m = /([A-Z]+)(\d+)/.exec(a); return [+m[2] - 1, col(m[1])]; };
  let reg = { format: 'rueb-excel-register', version: 1, stand: '', dateien: { X1: { pfad: 'Dokumente/Finanzen/1 Objekt/Mieten.xlsx', name: 'Mieten.xlsx', modul: 'Immobilien', rolle: 'fuehrend', status: 'zugeordnet' } } };
  const patches = []; let offline = false; let regPuts = 0;
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (offline && u.includes('/workbook/')) return r.abort('internetdisconnected');
    if (u.includes('excel-register.json') && m === 'PUT') { reg = JSON.parse(r.request().postData()); regPuts++; return json({ eTag: 'r' + regPuts }); }
    if (u.includes('excel-register.json')) return json({ id: 'R', eTag: 'r0', '@microsoft.graph.downloadUrl': 'https://dl.test/reg' });
    if (u.includes("search(q='xls')")) return json({ value: [{ id: 'X1', name: 'Mieten.xlsx', file: {} }, { id: 'X2', name: 'Neu Objekt.xlsx', file: {} }, { id: 'X3', name: 'Alt.xlsx', file: {} }] });
    if (/\/items\/X2\?/.test(u)) return json({ id: 'X2', name: 'Neu Objekt.xlsx', parentReference: { path: '/drive/root:/Dokumente/Finanzen/2 Objekt' } });
    if (/\/items\/X3\?/.test(u)) return json({ id: 'X3', name: 'Alt.xlsx', parentReference: { path: '/drive/root:/0 Sicherung vor KI 2026-12-15/Dokumente' } });
    if (/\/items\/X1\?\$select=webUrl/.test(u)) return json({ webUrl: 'https://excel.test/X1' });
    if (u.includes('/workbook/worksheets?')) return json({ value: [{ id: 'w1', name: 'Mieten', visibility: 'Visible', position: 0 }, { id: 'w2', name: 'Geheim', visibility: 'Hidden', position: 1 }] });
    if (u.includes('usedRange')) return json({ address: 'Mieten!B2:D' + (blatt.f.length + 1), rowCount: blatt.f.length, columnCount: 3 });
    const ra = /range\(address='([A-Z]+\d+)(?::([A-Z]+\d+))?'\)/.exec(u);
    if (ra) {
      const [r1, c1] = parse(ra[1]); const [r2, c2] = ra[2] ? parse(ra[2]) : [r1, c1];
      if (m === 'PATCH') {
        const body = JSON.parse(r.request().postData()); patches.push({ adr: ra[1], body });
        const z = r1 - blatt.start[0], s = c1 - blatt.start[1];
        while (blatt.f.length <= z) blatt.f.push(['', '', '']);
        blatt.f[z][s] = body.formulas ? body.formulas[0][0] : body.values[0][0];
      }
      const formulas = [], text = [];
      for (let rr = r1; rr <= r2; rr++) { const fz = [], tz = []; for (let cc = c1; cc <= c2; cc++) { const v = zellwert(rr, cc); fz.push(v); tz.push(String(v).startsWith('=') ? '#' : txt(v)); } formulas.push(fz); text.push(tz); }
      return json({ formulas, text });
    }
    return json({}, 404);
  });
  await ctx.route('https://dl.test/reg', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(reg) }));
  await p.addInitScript(() => {
    localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }));
    localStorage.setItem('rb.starthilfeFertig', 'true');
  });
  await p.goto('http://localhost:8780/#mehr'); await p.waitForTimeout(2500);
  const karte = (await p.innerText('#m-excel').catch(() => '')).replace(/\s+/g, ' ');
  pruef('Karte Excel-Dateien sichtbar', /Excel-Dateien/.test(karte), karte);
  pruef('Neue Excel erkannt (1)', /1 neue Excel/.test(karte), karte);
  pruef('Sicherungsordner ausgenommen', !reg.dateien.X3 && !!reg.dateien.X2, Object.keys(reg.dateien));
  pruef('Neue Excel als Immobilien vorgeschlagen', reg.dateien.X2?.modul === 'Immobilien', reg.dateien.X2);
  await p.click('#xls-ok'); await p.waitForTimeout(800);
  pruef('Zuordnung bestätigt', reg.dateien.X2?.status === 'zugeordnet');

  // Öffnen, lesen
  await p.click('#m-excel summary'); await p.click('[data-oeffne="X1"]'); await p.waitForTimeout(1200);
  const netz = await p.innerText('.xls-netz');
  pruef('Blatt gelesen (Wert aus Excel)', netz.includes('510,00 €') && netz.includes('Feb'), netz);
  pruef('Verstecktes Blatt nicht als Tab', !(await p.innerText('.xls-tabs')).includes('Geheim'));
  // App → Excel: Wert ändern
  await p.click('td.c[data-z="2"][data-s="1"]');
  pruef('Bearbeiten zeigt Wert', (await p.inputValue('#xls-wert')).includes('510'));
  await p.fill('#xls-wert', '1.234,50'); await p.click('[data-ok]'); await p.waitForTimeout(800);
  pruef('Zahl deutsch → Excel-Zahl, nur diese Zelle', patches.length === 1 && patches[0].adr === 'C4' && patches[0].body.values[0][0] === 1234.5, patches);
  pruef('Formel daneben unberührt', blatt.f[2][2] === '=C3+C4');
  // Formel bleibt Formel
  await p.click('td.c[data-z="1"][data-s="2"]');
  pruef('Formelzelle zeigt Formel', (await p.inputValue('#xls-wert')) === '=C3');
  await p.fill('#xls-wert', '=C3*2'); await p.click('[data-ok]'); await p.waitForTimeout(800);
  pruef('Formel als Formel geschrieben', patches[1]?.body.formulas?.[0][0] === '=C3*2', patches[1]);
  // Datum
  await p.click('td.c[data-z="1"][data-s="0"]'); await p.fill('#xls-wert', '19.12.2026'); await p.click('[data-ok]'); await p.waitForTimeout(800);
  pruef('Datum → Excel-Datumszahl', patches[2]?.body.values[0][0] === 46375, patches[2]);
  // Excel → App: in Excel geändert, App zeigt nach Neu-Laden
  blatt.f[1][1] = 777; await p.click('[data-neu]'); await p.waitForTimeout(800);
  pruef('Änderung aus Excel kommt in der App an', (await p.innerText('.xls-netz')).includes('777,00 €'));
  // Konflikt: App hat alten Stand, Excel ändert inzwischen
  await p.click('td.c[data-z="1"][data-s="1"]'); blatt.f[1][1] = 888;
  let dialog = ''; p.once('dialog', (d) => { dialog = d.message(); d.dismiss(); });
  await p.fill('#xls-wert', '600'); await p.click('[data-ok]'); await p.waitForTimeout(800);
  pruef('Konflikt erkannt, nicht überschrieben', /inzwischen in Excel geändert/.test(dialog) && blatt.f[1][1] === 888, { dialog, w: blatt.f[1][1] });
  // Neue Zeile
  const zeilen = blatt.f.length;
  await p.click(`td.c[data-z="${zeilen}"][data-s="0"]`); await p.fill('#xls-wert', 'Mär'); await p.click('[data-ok]'); await p.waitForTimeout(800);
  pruef('Neue Zeile unten angefügt', blatt.f.length === zeilen + 1 && blatt.f[zeilen][0] === 'Mär', blatt.f);
  // Ohne Netz: wartet, dann nachschreiben
  offline = true;
  await p.click('td.c[data-z="2"][data-s="0"]'); await p.fill('#xls-wert', 'Februar'); await p.click('[data-ok]'); await p.waitForTimeout(800);
  const w = await p.evaluate(() => RB_XLS.warte().length);
  pruef('Ohne Netz: Änderung wartet', w === 1 && blatt.f[2][0] === 'Feb', w);
  offline = false; const n = await p.evaluate(() => RB_XLS.nachschreiben());
  pruef('Mit Netz nachgeschrieben', n.geschrieben === 1 && blatt.f[2][0] === 'Februar', n);
  // .xls nur Hinweis
  await p.evaluate(() => { document.querySelector('.xls')?.remove(); return RB_XLS.oeffnen('X9', { name: 'Uralt.xls' }); }); await p.waitForTimeout(300);
  pruef('.xls: Hinweis statt Bearbeiten', /als \.xlsx speichern/.test(await p.innerText('.xls-info')));
  pruef('eingabeWert Text bleibt Text', await p.evaluate(() => RB_XLS.eingabeWert('Hauptmieter').wert === 'Hauptmieter' && RB_XLS.eingabeWert('12%').wert === 0.12));
  if (process.env.SHOT) { await p.evaluate(() => document.querySelector('.xls')?.remove()); await p.click('[data-oeffne="X1"]'); await p.waitForTimeout(900); await p.click('td.c[data-z="2"][data-s="1"]'); await p.screenshot({ path: process.env.SHOT }); }
  pruef('keine Fehler', !errs.length, errs);
  await b.close();
  console.log(ok ? 'EXCEL-INHALT: alles OK' : 'EXCEL-INHALT: FEHLER'); process.exit(ok ? 0 : 1);
})();
