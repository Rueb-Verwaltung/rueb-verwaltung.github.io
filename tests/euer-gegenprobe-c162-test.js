// C162: Nach dem Buchen entscheidet, was wirklich in der Excel steht. Microsoft-Fehler nachgestellt, alle Daten erfunden.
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
    const schreib = [], stoer = { art: '', nach: 0 };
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
        if (t && m === 'GET' && t === 'Tabelle_Ausgaben' && stoer.nach > 0 && schreib.length) {
          stoer.nach--;
          if (stoer.art === 'unlesbar') return json({ error: { message: 'Zeitüberschreitung' } }, 504);
          if (stoer.art === 'rechnet') { const v = T[t].z.map((z) => wert(t, z)); v[v.length - 1][T[t].kopf.indexOf('Betriebsausgabe')] = '#BUSY!'; return json({ address: `${T[t].blatt}!A1:${String.fromCharCode(64 + T[t].kopf.length)}${T[t].z.length + 1}`, values: [T[t].kopf, ...v], formulas: [T[t].kopf, ...T[t].z] }); }
        }
        if (t && rest.includes('/rows/add') && stoer.art === 'nichtgeschrieben') { schreib.push(t); return json({ error: { message: 'Dienst nicht verfügbar' } }, 503); }
        if (t && rest.includes('/rows/add') && stoer.art === 'antwortfehlt') { schreib.push(t); T[t].z.push(post().values[0].map((c) => c ?? '')); return json({ error: { message: 'Zeitüberschreitung' } }, 504); }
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
    return { p, T, schreib, stoer, errs, sp: (t, z, k) => T[t].z[z][T[t].kopf.indexOf(k)] };
  };
  const x = await lauf(true), p = x.p;
  let n = 0;
  const buchen = async (art, nach) => {
    x.stoer.art = art; x.stoer.nach = nach; x.schreib.length = 0; n++;
    const vor = x.T.Tabelle_Ausgaben.z.length;
    const erg = await p.evaluate(([tag, n]) => euerNachAblage({ richtung: 'aus', betrag: 10 + n, datum: tag, zahl: '', name: 'KI Dienst Inc.', text: 'Beleg ' + n, nr: '', kst: 'YouTube', neueKst: false, art: 'KI-Dienste', schl: 'V19', leist: '', anteil: null }, 'Business/Belege/x.eml'), [tag, n]);
    x.stoer.art = ''; x.stoer.nach = 0;
    return { ...erg, neu: x.T.Tabelle_Ausgaben.z.length - vor };
  };
  let e = await buchen('', 0);
  pruef('Normalfall: eingetragen, keine Meldung', e.neu === 1 && /eingetragen/.test(e.text) && !e.fehler, e);
  e = await buchen('antwortfehlt', 0);
  pruef('Microsoft meldet Fehler, Zeile steht aber da: gilt als eingetragen', e.neu === 1 && /eingetragen/.test(e.text) && !e.fehler, e);
  e = await buchen('rechnet', 1);
  pruef('Excel rechnet noch: zweites Lesen genügt, keine Meldung', e.neu === 1 && !e.fehler, e);
  e = await buchen('rechnet', 9);
  pruef('Ergebnis bleibt aus: eingetragen mit Hinweis, kein „nachtragen“', e.neu === 1 && /eingetragen/.test(e.fehler) && !/nachtragen/.test(e.fehler), e);
  e = await buchen('unlesbar', 1);
  pruef('Einmal nicht lesbar: danach eingetragen', e.neu === 1 && !e.fehler, e);
  e = await buchen('unlesbar', 9);
  pruef('Gar nicht prüfbar: erst nachsehen, nicht nachtragen', e.neu === 1 && /zuerst unter EÜR nachsehen/.test(e.fehler) && !/nachtragen/.test(e.fehler), e);
  e = await buchen('nichtgeschrieben', 0);
  pruef('Wirklich nicht geschrieben: Aufforderung zum Nachtragen mit Grund', e.neu === 0 && /nicht in der EÜR: Dienst nicht verfügbar/.test(e.fehler) && /nachtragen/.test(e.fehler), e);
  n--; n--; e = await buchen('', 0);
  pruef('Schon eingetragen: nicht doppelt', e.neu === 0 && /schon in der EÜR/.test(e.fehler), e);
  pruef('Keine JS-Fehler', !x.errs.length, x.errs);
  await b.close(); console.log(ok ? '\nC162: BESTANDEN' : '\nC162: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch: ' + e.message); process.exit(1); });
