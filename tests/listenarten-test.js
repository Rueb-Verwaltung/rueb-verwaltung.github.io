// C138: Einkaufsliste (Kacheln), Leihliste, Packliste, einfache Liste. Start: Testserver auf 8780.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('     ', JSON.stringify(i ?? null)?.slice(0, 500)); } };
  let fam = { version: 1, zukunft: 1, listen: [
    { id: 'l1', name: 'Einkauf', neuFeld: 'bleibt', punkte: [{ id: 'a', text: 'Milch', erledigt: false, von: 'Peter' }, { id: 'b', text: 'Brot', erledigt: true }, { id: 'c', text: 'Butter', erledigt: true, extra: 7 }, { id: 'd', text: 'Tomaten', erledigt: false }, { id: 'e', text: 'Spülmaschinentabs', erledigt: false }] },
    { id: 'l2', name: 'Leihliste', punkte: [{ id: 'f', text: 'Leiter', erledigt: false, person: 'Max', seit: '2026-01-02', bis: '2026-02-01' }] },
    { id: 'l3', name: 'Packliste Urlaub', punkte: [{ id: 'g', text: 'Pässe', erledigt: true }, { id: 'h', text: 'Kamera', erledigt: false }] },
    { id: 'l4', name: 'Sonstiges', punkte: [{ id: 'i', text: 'Garage', erledigt: true }] }] };
  const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE', serviceWorkers: 'block' });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }; let etag = 1;
  await ctx.route('https://daten.test/**', (r) => r.fulfill({ headers: cors, json: fam }));
  await ctx.route('https://graph.microsoft.com/**', (r) => {
    const q = r.request(), u = decodeURIComponent(q.url());
    if (q.method() === 'OPTIONS') return r.fulfill({ headers: cors });
    if (q.method() === 'PUT') { if (/familie-daten\.json:\/content/.test(u)) fam = JSON.parse(q.postData()); return r.fulfill({ headers: cors, json: { id: 'x', eTag: 'e' + ++etag } }); }
    if (/familie-daten\.json/.test(u)) return r.fulfill({ headers: cors, json: { id: 'x', eTag: 'e' + etag, '@microsoft.graph.downloadUrl': 'https://daten.test/f' } });
    if (/\/Sicherung(\?|$)/.test(u)) return r.fulfill({ headers: cors, json: { id: 'si', folder: {} } });   // Ordner der Tagessicherung (C245)
    return r.fulfill({ status: 404, headers: cors, json: {} });
  });
  await ctx.addInitScript(() => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#listen'); await p.waitForSelector('.einkauf');
  const L = (i) => fam.listen[i], P = (i, id) => L(i).punkte.find((x) => x.id === id), warte = () => p.waitForTimeout(500);
  const farbe = (s) => p.locator(s).first().evaluate((e) => getComputedStyle(e).backgroundColor);
  pr('Einkauf: offen grün, alt rot', await farbe('.kachel.offen') === 'rgb(31, 122, 67)' && await farbe('.kachel.alt') === 'rgb(163, 51, 46)');
  pr('Einkauf: 3 offen, 2 alt', await p.locator('.kachel.offen').count() === 3 && await p.locator('.kachel.alt').count() === 2);
  if (process.env.BILD) await p.screenshot({ path: process.env.BILD + '/listen.png', fullPage: true });
  await p.click('[data-punkt="l1|b"]'); await warte();
  pr('Alten Artikel antippen → wieder zu kaufen', P(0, 'b').erledigt === false, L(0));
  await p.click('[data-punkt="l1|a"]'); await warte();
  pr('Offenen antippen → alt, mit Zeitpunkt, steht vorne', P(0, 'a').erledigt && !!P(0, 'a').gekauft && await p.locator('.kachel.alt b').first().innerText() === 'Milch', L(0));
  const ein = p.locator('[data-neu-punkt="l1"] input');
  await ein.fill('bu'); pr('Tippen filtert Kacheln', await p.locator('.einkauf .kachel:visible').count() === 1);
  await ein.fill('500 g butter'); await ein.press('Enter'); await warte();
  pr('Bekannter Artikel: kein Doppel, Menge übernommen', L(0).punkte.length === 5 && !P(0, 'c').erledigt && P(0, 'c').menge === '500 g', L(0));
  await p.locator('[data-neu-punkt="l1"] input').fill('3 Äpfel'); await p.keyboard.press('Enter'); await warte();
  pr('Neuer Artikel mit Menge', L(0).punkte.length === 6 && L(0).punkte[5].text === 'Äpfel' && L(0).punkte[5].menge === '3', L(0));
  await p.click('[data-punkt-bearb="l1|e"]'); await p.fill('#f-menge', '1 Pck'); await p.click('#pkform [type=submit]'); await warte();
  pr('Artikel bearbeiten', P(0, 'e').menge === '1 Pck', P(0, 'e'));
  await p.click('[data-liste="l1"]'); await p.selectOption('#f-sortierung', 'abteilung'); await p.click('#fform [type=submit]'); await warte();
  const abt = await p.locator('.k-abt').allInnerTexts();
  pr('Nach Abteilung', abt.join('|') === 'Obst & Gemüse|Brot & Backwaren|Kühlregal|Haushalt & Drogerie', abt);
  if (process.env.BILD) await p.locator('.einkauf').screenshot({ path: process.env.BILD + '/einkauf-abteilung.png' });
  await p.click('[data-liste="l1"]'); await p.selectOption('#f-erledigte', 'aus'); await p.click('#fform [type=submit]'); await warte();
  pr('Alte ausblenden, Daten bleiben', await p.locator('.kachel.alt').count() === 0 && L(0).punkte.length === 6);
  pr('Leihliste: überfällig sichtbar', /an Max/.test(await p.innerText('[data-punkt-bearb="l2|f"]')) && /überfällig seit 01\.02\./.test(await p.innerText('[data-punkt-bearb="l2|f"]')), await p.innerText('[data-punkt-bearb="l2|f"]'));
  await p.locator('[data-neu-punkt="l2"] input').fill('Bohrer'); await p.keyboard.press('Enter'); await p.waitForSelector('#pkform');
  await p.fill('#f-person', 'Eva'); await p.click('#pkform [type=submit]'); await warte();
  pr('Leihliste: Person gleich eintragen', L(1).punkte[1].person === 'Eva' && L(1).punkte[1].richtung === 'verliehen', L(1));
  await p.click('[data-neu-packen="l3"]'); await warte();
  pr('Packliste: neu packen', L(2).punkte.every((x) => !x.erledigt) && L(2).punkte.length === 2, L(2));
  pr('Einfache Liste wie bisher', await p.isVisible('[data-aufraeumen="l4"]'));
  await p.click('[data-punkt-bearb="l1|d"]'); await p.click('#pk-weg'); await p.click('#frform [type=submit]'); await warte();
  pr('Artikel löschen nach Rückfrage', L(0).punkte.length === 5 && !P(0, 'd'));
  pr('Unbekannte Felder bleiben', fam.zukunft === 1 && L(0).neuFeld === 'bleibt' && P(0, 'c').extra === 7);
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'LISTENARTEN: BESTANDEN' : 'LISTENARTEN: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
