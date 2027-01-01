// C197: Ausbauplan zeigt immer den aktuellen Stand (Graph gemockt). Start: Testserver auf 8780, dann node tests/ausbau-aktuell-c197-test.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const tag = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  let fassung = 1, geladen = 0, stoerung = 0, kaputt = false;
  const plan = () => ({ format: 'rueb-ausbau', stand: '2020-01-01T10:00:00Z', naechste: 'Alter Freitext', punkte: [
    { id: 'A', titel: 'Punkt Fassung ' + fassung, wer: 'Peter', status: 'in Arbeit', wiedervorlage: tag(3) },
    { id: 'B', titel: 'Punkt spaeter', wer: 'Claude', status: 'offen', wiedervorlage: tag(9) },
    { id: 'C', titel: 'Punkt geparkt', wer: 'Claude', status: 'zurückgestellt', wiedervorlage: tag(2) }] });
  const kalender = { format: 'rueb-cockpit', modul: 'kalender', name: 'Kalender', link: 'kalender/', stand: new Date().toISOString(),
    eintraege: Array.from({ length: 8 }, (_, i) => ({ id: 'k' + i, art: 'aufgabe', titel: 'Alt ' + i, datum: tag(-3) })) };
  const datei = () => ({ id: 'X', name: 'ausbau.json', file: {}, eTag: 'e' + fassung, lastModifiedDateTime: new Date(Date.UTC(2026, 0, 1, 0, fassung)).toISOString(), '@microsoft.graph.downloadUrl': 'https://dl.test/a.json' });
  await ctx.route('https://graph.microsoft.com/**', (r) => {
    const u = decodeURIComponent(r.request().url()), json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/(Startseite|Rüb Cockpit):\/children/.test(u)) return json({ value: [datei(), { id: 'K', name: 'kalender.json', file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/k.json' }] });
    if (/ausbau\.json\?/.test(u)) return stoerung ? json({}, stoerung) : json(datei());
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => { const k = /k\.json/.test(r.request().url()); if (!k) geladen++;
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: k ? JSON.stringify(kalender) : kaputt ? '{"format":' : JSON.stringify(plan()) }); });
  await p.clock.install();
  await p.addInitScript(() => { localStorage.setItem('rb.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 36000e3 })); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  // Seit C254 ist nach jedem Öffnen von „KI“ alles zu; beim Auffrischen muss der aufgeklappte Plan dagegen offen bleiben
  const auf = () => p.evaluate(() => document.querySelectorAll('#ki-plan details[data-klapp^="ausbau"]').forEach((d) => { d.open = true; }));
  const text = () => p.innerText('#ki-plan'), warte = async (ms = 0) => { if (ms) await p.clock.runFor(ms); await p.waitForTimeout(400); };
  await p.goto('http://localhost:8780/?' + Math.random() + '#heute'); await warte(1500);
  // „Alle zeigen“ zeichnet mit gefilterter Liste neu: der Plan darf dabei nicht verschwinden
  stoerung = 503; await p.evaluate(() => { document.querySelector('.hinweis').open = true; }); await p.click('#alle-ueber'); await p.evaluate(() => { location.hash = '#ki'; }); await warte(200); await auf(); await warte(); let t = await text();
  pruef('Plan bleibt nach „Alle zeigen“ erhalten', t.includes('Punkt Fassung 1'), t);
  pruef('Störung wird genannt, mit Knopf', /Nicht aktualisiert.*503/.test(t) && /Erneut laden/.test(t), t);
  stoerung = 0; await p.click('#plan-neu'); await warte(); t = await text();
  pruef('Erneut laden: Abgleich mit Uhrzeit', /Mit OneDrive abgeglichen heute \d\d:\d\d/.test(t), t);
  pruef('Als Nächstes aus Wiedervorlagen, ohne Zurückgestelltes und alten Freitext', /Als Nächstes[^\n]*Punkt Fassung 1/.test(t) && !/Als Nächstes[^\n]*geparkt/.test(t) && !t.includes('Alter Freitext'), t);
  pruef('Status sichtbar', t.includes('in Arbeit') && t.includes('zurückgestellt'), t);
  const vorher = geladen; await warte(61e3);
  pruef('Unverändert: Datei wird nicht erneut geladen', geladen === vorher, [vorher, geladen]);
  fassung = 2; await warte(61e3); t = await text();
  pruef('Geändert: erscheint ohne Zutun binnen einer Minute', t.includes('Punkt Fassung 2') && !t.includes('Fassung 1'), t);
  await p.evaluate(() => { location.hash = '#heute'; }); await warte(100); fassung = 3;
  await p.evaluate(() => { location.hash = '#ki'; }); await warte(100);
  pruef('Nach erneutem Öffnen zugeklappt', await p.evaluate(() => !document.querySelector('#ki-plan details[open]')));
  await auf(); await warte(); t = await text();
  pruef('Öffnen von „KI“ lädt sofort neu', t.includes('Punkt Fassung 3'), t);
  fassung = 4; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await warte(100); t = await text();
  pruef('Zurückkehren lädt sofort neu', t.includes('Punkt Fassung 4'), t);
  fassung = 5; kaputt = true; await warte(61e3); t = await text();
  pruef('Unlesbare Datei: letzter Stand bleibt, Hinweis', t.includes('Punkt Fassung 4') && /nicht lesbar/.test(t), t);
  kaputt = false; await warte(61e3); t = await text(); pruef('Danach wieder aktuell', t.includes('Punkt Fassung 5') && !/Nicht aktualisiert/.test(t), t);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + 'plan.png' });
  pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'AUSBAU AKTUELL: BESTANDEN' : 'AUSBAU AKTUELL: FEHLER'); process.exit(ok ? 0 : 1);
})();
