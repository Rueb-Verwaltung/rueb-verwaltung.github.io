// C105: Steuerschlüssel in der EÜR – App trägt nur den Schlüssel ein, Satz und Kennzahlen rechnet Excel. Alle Daten erfunden.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  const j = new Date().getFullYear(), tag = `${j}-01-01`, serial = (iso) => Date.parse(iso + 'T00:00:00Z') / 864e5 + 25569;
  const lauf = async (mitSchl, schlKaputt) => {
    const AUS = ['Belegnummer', 'Belegdatum', 'Zahldatum', 'Lieferant', 'Buchungstext', 'Kostenstelle', 'Kostenart', 'Betrag brutto', ...(mitSchl ? ['Steuerschlüssel'] : []), 'Steuersatz', 'Anteil betrieblich', 'Betriebsausgabe', 'Beleg', 'Bemerkung', ...(mitSchl ? ['Leistungsdatum', 'UStVA-Datum'] : [])];
    const EIN = ['Rechnungsnummer', 'Rechnungsdatum', 'Zahldatum', 'Kunde', 'Buchungstext', 'Kostenstelle', 'Betrag brutto', ...(mitSchl ? ['Steuerschlüssel'] : []), 'Steuersatz', 'Betriebseinnahme', 'Beleg', 'Bemerkung', ...(mitSchl ? ['Leistungsdatum', 'UStVA-Datum'] : [])];
    const zeile = (kopf, w) => kopf.map((k) => k in w ? w[k] : k === 'Steuersatz' && mitSchl ? '=SATZ' : k === 'Betriebsausgabe' || k === 'Betriebseinnahme' ? '=ERG' : k === 'UStVA-Datum' ? '=DAT' : '');
    const T = {
      Tabelle_Ausgaben: { blatt: 'Ausgaben', kopf: AUS, z: [zeile(AUS, { Belegnummer: 'R-1', Belegdatum: serial(tag), Zahldatum: serial(tag), Lieferant: 'Wolke Ltd', Buchungstext: 'Abo', Kostenstelle: 'YouTube', Kostenart: 'KI-Dienste', 'Betrag brutto': 20, 'Anteil betrieblich': 1, ...(mitSchl ? { Steuerschlüssel: 'R19E' } : { Steuersatz: .19 }) })] },
      Tabelle_Einnahmen: { blatt: 'Einnahmen', kopf: EIN, z: [zeile(EIN, {})] },
      Tabelle_Kostenstellen: { blatt: 'Kostenstellen', kopf: ['Kostenstelle', 'Standard-Anteil', 'Einnahmen', 'Ausgaben', 'Ergebnis', 'Notiz'], z: [['YouTube', 1, 0, 0, 0, '']] },
      Tabelle_Kostenarten: { blatt: 'Listen', kopf: ['Kostenart'], z: [['KI-Dienste']] },
      ...(mitSchl && !schlKaputt ? { Tabelle_Steuerschlüssel: { blatt: 'Steuerschlüssel', kopf: ['Schlüssel', 'Für', 'Bezeichnung', 'Satz', 'Steuer im Betrag'], z: [['V19', 'Ausgabe', 'Deutsche Rechnung mit 19 %', .19, 'enthalten'], ['R19E', 'Ausgabe', 'Umkehr der Steuerschuld EU', .19, 'geschuldet'], ['UEU', 'Einnahme', 'Dienstleistung in der EU', 0, 'keine']] } } : {}) };
    const wert = (t, z) => z.map((c, i) => { if (typeof c === 'string' && c.startsWith("'")) return c.slice(1); if (typeof c !== 'string' || !c.startsWith('=')) return c; const k = T[t].kopf[i]; return k === 'Steuersatz' ? .19 : k === 'Anteil betrieblich' ? 1 : +z[T[t].kopf.indexOf('Betrag brutto')] || 0; });
    const schreib = [];
    const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), post = () => JSON.parse(r.request().postData());
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: post().requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      const rest = /items\/X\d{4}\/workbook\/(.*)$/.exec(u)?.[1];
      if (rest) {
        const t = /^tables\/([^/]+)\//.exec(rest)?.[1];
        if (rest.startsWith('worksheets/Übersicht')) return json({ values: [['Kleinunternehmer:', 'ja'], ['Einnahmen:', 0], ['Ausgaben:', 20]] });
        if (t && !T[t]) return json({ error: { message: 'nicht gefunden' } }, 404);
        if (t && m === 'GET') return json({ address: `${T[t].blatt}!A1:${String.fromCharCode(64 + T[t].kopf.length)}${T[t].z.length + 1}`, values: [T[t].kopf, ...T[t].z.map((z) => wert(t, z))], formulas: [T[t].kopf, ...T[t].z] });
        if (t && rest.includes('/rows/add')) { schreib.push(t); T[t].z.push(post().values[0].map((c) => c ?? '')); return json({ index: T[t].z.length - 1 }, 201); }
        const ad = /^worksheets\/([^/]+)\/range\(address='A(\d+):/.exec(rest);
        if (ad && m === 'PATCH') { const n = Object.keys(T).find((k) => T[k].blatt === ad[1]); schreib.push(n); post().values[0].forEach((c, i) => { if (c !== null) T[n].z[+ad[2] - 2][i] = c; }); return json({}); }
      }
      if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
      if (u.includes('Business/Buchhaltung:/children')) return json({ value: [{ name: `${j} Business Buchhaltung.xlsx`, file: {} }] });
      if (/Business Buchhaltung\.xlsx/.test(u)) return json({ id: 'X' + j, name: 'x', file: {}, webUrl: 'https://office.test/x' });
      return u.includes('/children') || u.includes('/messages') ? json({ value: [] }) : json({}, 404);
    });
    await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, testmodus: false, todos: {}, protokoll: [] }) }));
    await ctx.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Test', mail: 't@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/scan-eingang/#euer'); await p.waitForTimeout(2500);
    return { p, T, schreib, errs, sp: (t, z, k) => T[t].z[z][T[t].kopf.indexOf(k)] };
  };
  // Neue Datei mit Steuerschlüssel
  let x = await lauf(true); let p = x.p;
  await p.click('#eu-buchen');
  pruef('Schlüssel statt Steuersatz', await p.isVisible('#eb-schl') && !(await p.isVisible('#eb-satz')));
  pruef('Nur Schlüssel für Ausgaben, keiner vorgewählt', (await p.locator('#eb-schl option').count()) === 3 && (await p.inputValue('#eb-schl')) === '');
  await p.fill('#eb-betrag', '100'); await p.fill('#eb-datum', tag); await p.fill('#eb-zahl', tag); await p.fill('#eb-name', 'Neu GmbH'); await p.fill('#eb-text', 'Test'); await p.selectOption('#eb-kst', 'YouTube'); await p.selectOption('#eb-art', 'KI-Dienste');
  await p.click('#eb-ok'); await p.waitForTimeout(300);
  pruef('Ohne Schlüssel keine Buchung', !x.schreib.length && /Steuerschlüssel wählen/.test(await p.innerText('#dlg .blatt-meldung')));
  await p.selectOption('#eb-schl', 'R19E');
  const h = await p.innerText('#ebform [data-eu-hinweis]');
  pruef('Umkehr der Steuerschuld: 19,00 € genannt', /19,00/.test(h) && /Kleinunternehmer/.test(h), h);
  if (process.env.BILDER) { await p.locator('#eb-schl').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(process.env.BILDER, 'schluessel.png') }); }
  await p.click('#eb-ok'); await p.waitForTimeout(1500);
  pruef('Schlüssel eingetragen, Formeln übernommen', x.sp('Tabelle_Ausgaben', 1, 'Steuerschlüssel') === 'R19E' && x.sp('Tabelle_Ausgaben', 1, 'Steuersatz') === '=SATZ' && x.sp('Tabelle_Ausgaben', 1, 'UStVA-Datum') === '=DAT', x.T.Tabelle_Ausgaben.z);
  await p.click('#eu-buchen'); await p.fill('#eb-name', 'Wolke Ltd');
  pruef('Schlüssel wie zuletzt beim selben Lieferanten', (await p.inputValue('#eb-schl')) === 'R19E');
  await p.click('[data-eu-r="ein"]');
  pruef('Wechsel auf Einnahme leert unpassenden Schlüssel', (await p.inputValue('#eb-schl')) === '' && (await p.locator('#eb-schl option').count()) === 2);
  await p.fill('#eb-betrag', '50'); await p.fill('#eb-datum', tag); await p.fill('#eb-leist', `${j - 1}-12-31`); await p.fill('#eb-name', 'Video Ltd'); await p.fill('#eb-text', 'Werbung'); await p.selectOption('#eb-kst', 'YouTube'); await p.selectOption('#eb-schl', 'UEU'); await p.click('#eb-ok'); await p.waitForTimeout(1500);
  pruef('Einnahme in leerer Startzeile: Schlüssel, Leistungsdatum, Formel bleibt', x.sp('Tabelle_Einnahmen', 0, 'Steuerschlüssel') === 'UEU' && x.sp('Tabelle_Einnahmen', 0, 'Leistungsdatum') === serial(`${j - 1}-12-31`) && x.sp('Tabelle_Einnahmen', 0, 'Steuersatz') === '=SATZ', x.T.Tabelle_Einnahmen.z);
  await p.click('[data-eu-zeile="aus.0"]');
  pruef('Bearbeiten zeigt den Schlüssel', (await p.inputValue('#eb-schl')) === 'R19E');
  await p.selectOption('#eb-schl', 'V19'); await p.click('#eb-ok'); await p.waitForTimeout(1500);
  pruef('Schlüssel geändert, Formel bleibt', x.sp('Tabelle_Ausgaben', 0, 'Steuerschlüssel') === 'V19' && x.sp('Tabelle_Ausgaben', 0, 'Steuersatz') === '=SATZ', x.T.Tabelle_Ausgaben.z[0]);
  pruef('Keine JS-Fehler', !x.errs.length, x.errs);
  // Alte Datei ohne Schlüssel läuft weiter
  x = await lauf(false); p = x.p; await p.click('#eu-buchen');
  pruef('Alte Datei: Steuersatz wie bisher', await p.isVisible('#eb-satz') && !(await p.isVisible('#eb-schl')));
  // Schlüsseltabelle nicht lesbar: nicht still ohne Schlüssel buchen
  x = await lauf(true, true);
  pruef('Schlüsseltabelle fehlt: Meldung statt falscher Buchung', !(await x.p.locator('#eu-buchen').count()) || !(await x.p.isVisible('#eu-buchen')), await x.p.innerText('#inhalt'));
  await b.close(); console.log(ok ? '\nSteuerschlüssel: BESTANDEN' : '\nSteuerschlüssel: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch: ' + e.message); process.exit(1); });
