// C40 Startseite: globale Suche auch in Mails (Server-Suche, nur lesen) und Real Cash (Posten, Vermögen); nichts wird geschrieben
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('    ', JSON.stringify(i).slice(0, 500)); } };
  const familie = { version: 1, listen: [{ id: 'l', name: 'Einkauf', punkte: [{ id: 'a', text: 'Batterien Stadtwerke-Zähler', erledigt: false }] }], vertraege: [], karten: [{ id: 'k', name: 'Drogerie Karte', nummer: '1234' }] };
  const realcash = { posten: [{ id: 'p1', bezeichnung: 'Stadtwerke Abschlag', betrag: 92, richtung: 'Abgang', rhythmus: 'monatlich', konto: 'Girokonto' }, { id: 'p2', bezeichnung: 'Gehalt', betrag: 3900, richtung: 'Zugang' }],
    vermoegen: [{ id: 'v', typ: 'kredit', name: 'Darlehen Objekt A' }] };
  const schreibt = [], tokenAnfragen = [], mailSuchen = [];
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://login.microsoftonline.com/**', async (r) => {
    tokenAnfragen.push(Object.fromEntries(new URLSearchParams(r.request().postData())));
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ access_token: 'MAILTOKEN', refresh_token: 'NEU', expires_in: 3600 }) });
  });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (m !== 'GET' && !u.endsWith('/$batch')) schreibt.push(m + ' ' + u);
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages?')) { mailSuchen.push({ u, auth: r.request().headers().authorization });
      return json({ value: [{ subject: 'Ihre Rechnung Dezember', from: { emailAddress: { name: 'Stadtwerke Beispielstadt' } }, receivedDateTime: '2026-12-10T08:00:00Z', webLink: 'https://outlook.test/m1', bodyPreview: 'Abschlag 92 Euro' }] }); }
    if (u.includes('familie-daten.json')) return json({ name: 'f', '@microsoft.graph.downloadUrl': 'https://dl.test/familie' });
    if (u.includes('geheim/rc.json')) return json({ name: 'r', '@microsoft.graph.downloadUrl': 'https://dl.test/rc' });
    if (u.includes('/search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/familie', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(familie) }));
  await ctx.route('https://dl.test/rc', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(realcash) }));
  await ctx.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'ALT', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); if (!sessionStorage.getItem('ohnePfad')) localStorage.setItem('rc.dateipfad', '"geheim/rc.json"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(1800);
  await p.click('#suche-auf'); await p.fill('#suche', 'Stadtwerke'); await p.waitForTimeout(2500);
  const t = (await p.textContent('#treffer')).replace(/\s+/g, ' ');
  pr('Mails gefunden (Server-Suche)', /Mails · 1/.test(t) && /Ihre Rechnung Dezember/.test(t) && /Stadtwerke Beispielstadt/.test(t), t);
  pr('Real Cash gefunden', /Real Cash · 1/.test(t) && /Stadtwerke Abschlag/.test(t) && /−92,00 €/.test(t), t);
  pr('Listen weiter gefunden', /Batterien Stadtwerke-Zähler/.test(t), t);
  const reihe = [...t.matchAll(/(Aufgaben|Termine|Mails|Real Cash|Listen) · \d/g)].map((x) => x[1]);
  pr('Reihenfolge: Mails und Real Cash vor Listen', reihe.indexOf('Mails') < reihe.indexOf('Listen') && reihe.indexOf('Real Cash') < reihe.indexOf('Listen'), reihe);
  pr('Mail öffnet Outlook (extern)', await p.getAttribute('#treffer a[href="https://outlook.test/m1"]', 'target') === '_blank');
  pr('Mail-Token mit Büro-Berechtigung, Suche damit', tokenAnfragen.some((x) => /Mail\.ReadWrite/.test(x.scope) && x.refresh_token === 'ALT') && mailSuchen[0] && mailSuchen[0].auth === 'Bearer MAILTOKEN' && /\$search="Stadtwerke"/.test(mailSuchen[0].u), [tokenAnfragen, mailSuchen]);
  const lsTok = await p.evaluate(() => JSON.parse(localStorage.getItem('rb.token')));
  pr('Mail-Token nicht gespeichert, Anmeldung der Startseite unverändert', lsTok.refresh === 'ALT' && !(await p.evaluate(() => Object.values(localStorage).some((v) => v.includes('MAILTOKEN')))), lsTok);
  pr('Nichts geschrieben', !schreibt.length, schreibt);
  await p.fill('#suche', 'Objekt A'); await p.waitForTimeout(2000);
  pr('Vermögen (Kredit) gefunden, Markierung heil bei kurzem Wort', /Darlehen Objekt A/.test(await p.textContent('#treffer')), await p.textContent('#treffer'));
  pr('Markierung: <mark>Objekt</mark>, kein kaputtes Tag', (await p.innerHTML('#treffer')).includes('<mark>Objekt</mark>') && !(await p.textContent('#treffer')).includes('ark>'));
  await p.fill('#suche', 'Drogerie'); await p.waitForTimeout(2000);
  pr('Kundenkarten gefunden', /Kundenkarten · 1/.test((await p.textContent('#treffer')).replace(/\s+/g, ' ')));
  // ohne Pfad: letzter Stand aus Real Cash auf dem Gerät
  await p.evaluate(() => { sessionStorage.setItem('ohnePfad', '1'); localStorage.removeItem('rc.dateipfad'); localStorage.setItem('rc.cache', JSON.stringify({ daten: { posten: [{ bezeichnung: 'Hundesteuer', betrag: 120, richtung: 'Abgang' }] } })); });
  await p.reload(); await p.waitForTimeout(1500); await p.click('#suche-auf'); await p.fill('#suche', 'Hundesteuer'); await p.waitForTimeout(2000);
  pr('Ohne Pfad: Real Cash aus dem Gerätespeicher', /Hundesteuer/.test(await p.textContent('#treffer')), await p.textContent('#treffer'));
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c40-suche.png' });
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC40: BESTANDEN' : '\nC40: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
