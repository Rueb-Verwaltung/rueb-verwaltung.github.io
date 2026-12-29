// C105 Stufe 1: Büro › EÜR – Excel lesen, buchen, Kostenstellen; ein Posteingang für Privat und Business (EÜR-Felder nur bei Business-Ordner)
// Excel ist nachgestellt (Graph-Workbook), alle Daten erfunden. Bilder nach $BILDER, falls gesetzt.
const { chromium, devices } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  const bild = async (p, n) => { if (process.env.BILDER) await p.screenshot({ path: path.join(process.env.BILDER, n + '.png'), fullPage: false }); };
  const serial = (iso) => Date.parse(iso + 'T00:00:00Z') / 864e5 + 25569;
  const AUS = ['Belegnummer', 'Belegdatum', 'Zahldatum', 'Lieferant', 'Buchungstext', 'Kostenstelle', 'Kostenart', 'Betrag brutto', 'Steuersatz', 'Anteil betrieblich', 'Vorsteuer', 'Betriebsausgabe', 'Beleg', 'Bemerkung'];
  const EIN = ['Rechnungsnummer', 'Rechnungsdatum', 'Zahldatum', 'Kunde', 'Buchungstext', 'Kostenstelle', 'Betrag brutto', 'Steuersatz', 'Umsatzsteuer', 'Betriebseinnahme', 'Beleg', 'Bemerkung'];
  const KST = ['Kostenstelle', 'Standard-Anteil', 'Einnahmen', 'Ausgaben', 'Ergebnis', 'Notiz'];
  const FA = ['', '', '', '', '', '', '', '', '', '', '=VST', '=BA', '', ''], FE = ['', '', '', '', '', '', '', '', '=UST', '=BE', '', ''];
  const mappe = (aus) => ({
    Tabelle_Ausgaben: { blatt: 'Ausgaben', bis: 'N', kopf: AUS, z: aus }, Tabelle_Einnahmen: { blatt: 'Einnahmen', bis: 'L', kopf: EIN, z: [[...FE]] },
    Tabelle_Kostenstellen: { blatt: 'Kostenstellen', bis: 'F', kopf: KST, z: [['YouTube', 1, '=E', '=A', '=R', ''], ['IT & Verwaltung', '', '=E', '=A', '=R', '']] },
    Tabelle_Kostenarten: { blatt: 'Listen', bis: 'A', kopf: ['Kostenart'], z: [['KI-Dienste'], ['Software & Cloud']] } });
  const j = new Date().getFullYear(), alt = j - 1, tag = `${j}-01-01`;
  const M = { [j]: mappe([['R-1', serial(tag), serial(tag), 'Musterwolke GmbH', 'Speicher Januar', 'IT & Verwaltung', 'Software & Cloud', 20, .19, '=SUMIFS(x)', '=VST', '=BA', 'Test/Business/Belege/a.pdf', '']]), [alt]: mappe([[...FA]]) };
  const anteil = (m, z) => { const a = z[9]; return typeof a === 'string' && a.startsWith('=') ? +(m.Tabelle_Kostenstellen.z.find((k) => k[0] === z[5])?.[1] || 0) : +a || 0; };
  const rund = (x) => Math.round(x * 100) / 100;
  const wert = (m, t, z) => z.map((c, i) => { if (typeof c === 'string' && c.startsWith("'")) return c.slice(1); if (typeof c !== 'string' || !c.startsWith('=')) return c;
    if (t === 'Tabelle_Ausgaben') return i === 9 ? anteil(m, z) : i === 10 ? 0 : rund((+z[7] || 0) * anteil(m, z));
    if (t === 'Tabelle_Einnahmen') return i === 8 ? 0 : +z[6] || 0;
    const A = m.Tabelle_Ausgaben.z.filter((x) => x[5] === z[0] && x[2]).reduce((s, x) => s + rund((+x[7] || 0) * anteil(m, x)), 0), E = m.Tabelle_Einnahmen.z.filter((x) => x[5] === z[0] && x[2]).reduce((s, x) => s + (+x[6] || 0), 0);
    return i === 2 ? E : i === 3 ? A : E - A; });
  const uebersicht = (m) => { const a = m.Tabelle_Ausgaben.z, e = m.Tabelle_Einnahmen.z.filter((x) => x[2]).reduce((s, x) => s + (+x[6] || 0), 0), g = a.filter((x) => x[2]).reduce((s, x) => s + rund((+x[7] || 0) * anteil(m, x)), 0);
    return [['Kleinunternehmer:', 'ja'], ['Einnahmen:', e], ['Ausgaben:', g], ['Gewinn (+) / Verlust (-):', e - g], ['Ausgaben ohne Zahldatum, brutto:', a.filter((x) => x[7] && !x[2]).reduce((s, x) => s + x[7], 0)], ['Ausgaben ohne betrieblichen Anteil, brutto:', a.filter((x) => x[7] && !anteil(m, x)).reduce((s, x) => s + x[7], 0)]]; };
  let status = { version: 1, testmodus: false, todos: {}, protokoll: [], mailOrdner: { '@stadtwerke.test': 'Haus/Strom', '@kistimme.test': 'Test/Business/Belege' } };
  const dateien = [], mailCalls = [], schreib = [], verschoben = [];
  const anh = { M1: 'Rechnung-KI.pdf', M2: 'Rechnung-Strom.pdf' };
  const mails = [['M1', 'Rechnung KI Stimme', 'KI Stimme', 'billing@kistimme.test'], ['M2', 'Rechnung Strom', 'Stadtwerke', 'rechnung@stadtwerke.test']].map(([id, subject, name, address]) => ({ id, subject, from: { emailAddress: { name, address } }, receivedDateTime: `${tag}T08:00:00Z`, hasAttachments: true, categories: [], isRead: false, attachments: [{ id: 'A', name: anh[id], contentType: 'application/pdf', isInline: false }], body: { contentType: 'text', content: 'Rechnungsbetrag 12,50 € Bitte überweisen.' } }));
  const scan = { id: 'S1', name: 'scan1.pdf', file: {}, size: 10, createdDateTime: `${tag}T07:00:00Z`, lastModifiedDateTime: `${tag}T07:00:00Z` };
  const vorschlaege = { version: 1, ordner: ['Test/Business/Belege', 'Haus/Strom'], vorschlaege: [{ id: 'S1', datei: 'scan1.pdf', dateiname: 'Musterwolke Februar.pdf', zielordner: 'Test/Business/Belege', absender: 'Musterwolke GmbH', datum: tag, art: 'R', zusammenfassung: 'Speicher Februar', sicherheit: 'hoch' }] };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), post = () => JSON.parse(r.request().postData());
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: post().requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    const wb = /items\/X(\d{4})\/workbook\/(.*)$/.exec(u);
    if (wb) {
      const w = M[wb[1]], rest = wb[2], t = /^tables\/([^/]+)\//.exec(rest)?.[1];
      if (rest.startsWith('worksheets/Übersicht')) return json({ values: uebersicht(w) });
      if (t && !w[t]) return json({ error: { message: 'nicht gefunden' } }, 404); // Datei ohne Steuerschlüssel
      if (t && rest.includes('/range') && m === 'GET') { const x = w[t]; return json({ address: `${x.blatt}!A1:${x.bis}${x.z.length + 1}`, values: [x.kopf, ...x.z.map((z) => wert(w, t, z))], formulas: [x.kopf, ...x.z] }); }
      if (t && rest.includes('/rows/add')) { schreib.push(['add', wb[1], t, post().values[0]]); w[t].z.push(post().values[0].map((c) => c ?? '')); return json({ index: w[t].z.length - 1 }, 201); }
      const ad = /^worksheets\/([^/]+)\/range\(address='A(\d+):([A-Z])\2'\)/.exec(rest);
      if (ad && m === 'PATCH') { const n = Object.keys(w).find((k) => w[k].blatt === ad[1]), z = w[n].z[+ad[2] - 2], neu = post().values[0]; schreib.push(['patch', wb[1], n, neu]); if (neu.length !== w[n].kopf.length || ad[3] !== w[n].bis) return json({ error: { message: 'Größe' } }, 400); neu.forEach((c, i) => { if (c !== null) z[i] = c; }); return json({}); }
      return json({ error: { message: 'unbekannt ' + rest } }, 400);
    }
    if (u.includes('/me/messages') || u.includes('/me/mail')) {
      if (m !== 'GET') mailCalls.push(m + ' ' + u);
      if (u.includes('mailFolders/inbox/messages')) return json({ value: mails });
      const mm = /\/messages\/(M\d)/.exec(u);
      if (mm && u.includes('/attachments?')) return json({ value: [{ '@odata.type': '#microsoft.graph.fileAttachment', id: 'A1', name: anh[mm[1]], contentType: 'application/pdf', isInline: false, size: 2000 }] });
      if (u.endsWith('/$value')) return r.fulfill({ status: 200, contentType: 'application/octet-stream', body: 'DATA' });
      if (mm && u.endsWith('/move')) return json({ id: 'neu' });
      if (mm && m === 'GET') return json(mails.find((x) => x.id === mm[1]));
      return json({ value: [] });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = post(); return json({ eTag: 's2' }); }
    if (u.includes('vorschlaege.json?')) return json({ eTag: 'v1', '@microsoft.graph.downloadUrl': 'https://dl.test/vor' });
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u);
    if (put && m === 'PUT') { dateien.push(put[1] + '/' + put[2]); return json({ id: 'f', name: put[2] }); }
    if (u.includes('Business/Buchhaltung:/children')) return json({ value: [j, alt].map((x) => ({ name: `${x} Business Buchhaltung.xlsx`, file: {} })) });
    const x = /(\d{4}) Business Buchhaltung\.xlsx/.exec(u); if (x) return M[x[1]] ? json({ id: 'X' + x[1], name: 'x', file: {}, webUrl: 'https://office.test/x' }) : json({}, 404);
    if (m === 'PATCH' && u.includes('/items/S1')) { verschoben.push(post()); return json({ id: 'S1', name: post().name }); }
    if (/root:\/Scans:\/children/.test(u)) return json({ value: verschoben.length ? [] : [scan] });
    const el = /root:\/([^?:]+)\?/.exec(u);
    if (el && m === 'GET' && !/\.(json|pdf|xlsx)$/.test(el[1])) return json({ id: 'O-' + el[1], name: el[1].split('/').pop(), folder: {} });
    if (u.includes('/children')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.route('https://dl.test/vor', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(vorschlaege) }));
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Test', mail: 't@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage();  p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const A = () => M[j].Tabelle_Ausgaben.z;
  // 1. Übersicht
  await p.goto('http://localhost:8780/scan-eingang/#euer'); await p.waitForTimeout(2500);
  let t = await p.innerText('#inhalt');
  pruef('Fünf Menüpunkte, EÜR aktiv', (await p.locator('.nav a').count()) === 5 && (await p.innerText('.nav a[aria-current]')) === 'EÜR');
  pruef('Buchung, offener Anteil und Kostenstellen sichtbar', /Musterwolke/.test(t) && /ohne betrieblichen Anteil/.test(t) && /Anteil offen/.test(t) && /YouTube/.test(t), t);
  await bild(p, '1-euer');
  // 2. Anteil der Kostenstelle festlegen wirkt auf vorhandene Buchungen
  await p.click('[data-eu-kst="1"]'); await p.fill('#ek-anteil', '50'); await p.click('#ek-ok'); await p.waitForTimeout(1200);
  t = await p.innerText('#inhalt');
  pruef('Anteil 50 %: Ausgaben 10,00 €, nichts mehr offen', M[j].Tabelle_Kostenstellen.z[1][1] === .5 && /10,00/.test(await p.innerText('.eu-kacheln')) && !/Anteil offen/.test(t), t);
  pruef('Formeln der Kostenstelle unangetastet', M[j].Tabelle_Kostenstellen.z[1][3] === '=A');
  // 3. Kostenstelle hinzufügen, doppelt abgelehnt
  await p.click('#eu-kst-neu'); await p.fill('#ek-name', 'Podcast'); await p.click('#ek-ok'); await p.waitForTimeout(1200);
  pruef('Neue Kostenstelle mit Rechenformeln', JSON.stringify(M[j].Tabelle_Kostenstellen.z[2]) === '["Podcast",1,"=E","=A","=R",""]', M[j].Tabelle_Kostenstellen.z);
  await p.click('#eu-kst-neu'); await p.fill('#ek-name', 'podcast'); await p.click('#ek-ok'); await p.waitForTimeout(700);
  pruef('Doppelte Kostenstelle abgelehnt', M[j].Tabelle_Kostenstellen.z.length === 3 && /gibt es schon/.test(await p.innerText('#dlg .blatt-meldung')));
  await p.click('#dlg [data-zu]');
  // 4. Von Hand: Einnahme in die leere Startzeile, Pflichtfelder
  await p.click('#eu-buchen'); await p.click('#eb-ok'); await p.waitForTimeout(200);
  pruef('Ohne Betrag keine Buchung', /Betrag eintragen/.test(await p.innerText('#dlg .blatt-meldung')) && M[j].Tabelle_Einnahmen.z.length === 1);
  await p.click('[data-eu-r="ein"]');
  pruef('Einnahme: Kunde statt Lieferant, keine Kostenart', /Kunde/.test(await p.innerText('#ebform')) && !(await p.isVisible('#eb-art')));
  await p.fill('#eb-betrag', '1.234,50'); await p.fill('#eb-datum', tag); await p.fill('#eb-zahl', tag); await p.fill('#eb-name', 'Kunde Muster'); await p.fill('#eb-text', '=böse()'); await p.fill('#eb-nr', '0042'); await p.selectOption('#eb-kst', 'YouTube');
  await bild(p, '2-erfassen');
  await p.click('#eb-ok'); await p.waitForTimeout(1500);
  const e0 = M[j].Tabelle_Einnahmen.z[0];
  pruef('Einnahme in der ersten Zeile, Betrag 1234,5, Formeln da, Text nie als Formel', M[j].Tabelle_Einnahmen.z.length === 1 && e0[6] === 1234.5 && e0[9] === '=BE' && e0[4] === "'=böse()" && e0[0] === "'0042" && e0[2] === serial(tag), e0);
  // 5. Mail Business: Felder erscheinen, ein Schritt
  const ja = async () => { for (const e of await p.$$('#aform [data-teil]')) await e.check(); await p.waitForTimeout(1000); };
  const mail = async (id) => { await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForTimeout(1500); await p.click(`[data-mail="${id}"]`); await p.waitForTimeout(900); await p.click('#p-aktion'); await p.click('#p-ablage'); await p.waitForTimeout(700); await ja(); };
  await mail('M2');
  pruef('Private Mail: keine EÜR-Felder', !(await p.isVisible('#dlg2 [data-eu-block]')) && (await p.inputValue('[data-tf="0"]')) === 'Haus/Strom');
  await p.fill('[data-tf="0"]', 'Haus/Businesshaus'); await p.dispatchEvent('[data-tf="0"]', 'change');
  pruef('Ordnername, der nur so ähnlich heißt, zählt nicht', !(await p.isVisible('#dlg2 [data-eu-block]')));
  await p.fill('[data-tf="0"]', 'Haus/Strom'); await p.dispatchEvent('[data-tf="0"]', 'change'); await p.waitForTimeout(600);
  let vor = schreib.length;
  await p.click('#a-ok'); await p.waitForTimeout(2000);
  pruef('Private Mail abgelegt, nichts gebucht', dateien.some((x) => x.startsWith('Haus/Strom/')) && schreib.length === vor, dateien);
  await mail('M1');
  pruef('Business-Mail: EÜR-Block sichtbar, vorgewählt, Betrag erkannt', await p.isVisible('#dlg2 [data-eu-block]') && await p.isChecked('#dlg2 [data-eu-an]') && await p.inputValue('#ae-betrag') === '12,50' && await p.inputValue('#ae-name') === 'KI Stimme', [await p.isVisible('#dlg2 [data-eu-block]'), await p.isChecked('#dlg2 [data-eu-an]'), await p.inputValue('#ae-betrag')]);
  await p.click('#a-ok'); await p.waitForTimeout(400);
  pruef('Ohne Kostenstelle: nichts abgelegt, Hinweis im Fenster', !dateien.some((x) => x.includes('Business')) && /Kostenstelle wählen/.test(await p.innerText('#dlg2 [data-eu-hinweis]')));
  await p.selectOption('#ae-kst', '+'); await p.fill('#ae-neu', 'Hörbuch'); await p.selectOption('#ae-art', 'KI-Dienste'); await p.fill('#ae-zahl', tag);
  await p.locator('#dlg2 [data-eu-block]').scrollIntoViewIfNeeded(); await bild(p, '3-mail');
  await p.click('#a-ok'); await p.waitForTimeout(2500);
  const l = A()[A().length - 1];
  pruef('Abgelegt, gebucht und archiviert in einem Schritt', A().length === 2 && l[7] === 12.5 && l[5] === 'Hörbuch' && /^Test\/Business\/Belege\/.*\.pdf$/.test(l[12]) && l[11] === '=BA' && mailCalls.some((c) => /M1\/move/.test(c)), [l, mailCalls]);
  pruef('Neue Kostenstelle aus dem Posteingang angelegt', M[j].Tabelle_Kostenstellen.z.some((z) => z[0] === 'Hörbuch'));
  // 6. Doppelt: Ablage läuft, zweite Buchung nicht
  await mail('M1'); await p.selectOption('#ae-kst', 'YouTube'); await p.selectOption('#ae-art', 'KI-Dienste'); await p.click('#a-ok'); await p.waitForTimeout(2300);
  pruef('Gleicher Beleg wird nicht doppelt gebucht', A().length === 2 && /schon in der EÜR/.test(await p.textContent('#meldung')), await p.textContent('#meldung'));
  // C155: gelernter Vorschlag für einen Business-Beleg führt in dasselbe Fenster mit EÜR-Feldern
  await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForSelector('[data-lern="M1"]'); await p.click('[data-lern="M1"]'); await p.waitForTimeout(1200); await ja();
  pruef('Gelernter Vorschlag: Business-Ordner und EÜR-Felder vorbelegt', await p.inputValue('[data-tf="0"]') === 'Test/Business/Belege' && await p.isVisible('#dlg2 [data-eu-block]') && await p.isChecked('#dlg2 [data-eu-an]') && await p.inputValue('#ae-betrag') === '12,50', [await p.inputValue('[data-tf="0"]'), await p.inputValue('#ae-betrag')]);
  // 7. Scan: Kostenstelle und Kostenart wie zuletzt beim selben Lieferanten
  await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForTimeout(1500); await p.click('[data-pruefen="S1"]'); await p.click('#az-aktion'); await p.click('#sa-ablegen'); await p.waitForTimeout(1500);
  pruef('Scan: Vorschlag wie zuletzt', await p.inputValue('#pe-kst') === 'IT & Verwaltung' && await p.inputValue('#pe-art') === 'Software & Cloud', [await p.inputValue('#pe-kst'), await p.inputValue('#pe-art')]);
  await p.fill('#pe-betrag', '-5,00'); await p.click('#p-ok'); await p.waitForTimeout(2300);
  const g = A()[2] || [];
  pruef('Gutschrift ohne Zahldatum, Anteil folgt der Kostenstelle', verschoben.length === 1 && g[7] === -5 && g[2] === '' && /^=SUMIFS/.test(g[9]) && g[12] === 'Test/Business/Belege/Musterwolke Februar.pdf', g);
  // 8. Zahldatum nachtragen; anderes Jahr zählt dort
  await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#euer'); await p.waitForTimeout(2200);
  pruef('Offene Buchung markiert', /Zahldatum fehlt/.test(await p.innerText('#inhalt')));
  await p.click('[data-eu-zeile="aus.2"]'); await p.fill('#eb-zahl', tag); await p.click('#eb-ok'); await p.waitForTimeout(1500);
  pruef('Zahldatum nachgetragen, Rest unverändert', A()[2][2] === serial(tag) && A()[2][7] === -5 && A()[2][11] === '=BA' && /^=SUMIFS/.test(A()[2][9]), A()[2]);
  await p.click('[data-eu-zeile="aus.2"]'); await p.fill('#eb-zahl', `${alt}-12-30`); await p.click('#eb-ok'); await p.waitForTimeout(1800);
  const az = M[alt].Tabelle_Ausgaben.z;
  pruef('Gezahlt im anderen Jahr: dort gebucht, hier vermerkt', az.length === 1 && az[0][7] === -5 && az[0][11] === '=BA' && /zählt dort/.test(A()[2][13]), [az, A()[2]]);
  // 9. In Excel zwischenzeitlich geändert → nicht überschreiben
  await p.waitForTimeout(600); await p.click('[data-eu-zeile="aus.0"]'); A()[0][4] = 'In Excel geändert'; await p.fill('#eb-text', 'App'); await p.click('#eb-ok'); await p.waitForTimeout(900);
  pruef('Fremde Änderung wird nicht überschrieben', A()[0][4] === 'In Excel geändert' && /inzwischen in Excel/.test(await p.innerText('#dlg .blatt-meldung')));
  // 10. Testmodus schreibt nichts
  status.testmodus = true; vor = schreib.length; await p.goto('about:blank'); await p.goto('http://localhost:8780/scan-eingang/#euer'); await p.waitForTimeout(2200);
  await p.click('#eu-kst-neu'); await p.fill('#ek-name', 'Test'); await p.click('#ek-ok'); await p.waitForTimeout(500);
  pruef('Testmodus: nichts geschrieben', schreib.length === vor);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nEÜR C105: BESTANDEN' : '\nEÜR C105: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch: ' + e.message); process.exit(1); });
