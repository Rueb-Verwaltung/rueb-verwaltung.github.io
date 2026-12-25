// Sprachsteuerung als Befehlszentrale: Verstehen, Öffnen, Vorlesen aus allen Modulen, Real Cash per Auftrag
const { chromium, devices } = require('playwright');
const fs = require('fs');
const tag = new Date().toLocaleDateString('sv');
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  let rc = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8')), rcEtag = 1;
  const fam = { version: 1, listen: [{ id: 'l1', name: 'Einkauf', punkte: [{ id: 'p1', text: 'Milch' }, { id: 'p2', text: 'Brot', erledigt: true }, { id: 'p3', text: 'Batterien' }] }], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [] };
  const cockpit = {
    'kalender.json': { eintraege: [{ id: 'a', titel: 'Zahnarzt', datum: plus(1), zeit: '09:00', person: 'Peter' }, { id: 'b', titel: 'Elternabend', datum: plus(3), zeit: '19:30', person: 'Peter & Jana' }, { id: 'c', titel: 'Yoga', datum: plus(1), person: 'Jana' }] },
    'familie.json': { eintraege: [] },
    'realcash.json': { eintraege: [{ id: 'r', titel: 'Kfz-Versicherung', datum: plus(2), betragText: '480,00 €', person: '' }], kennzahlen: { konto: 'Girokonto', marke: 4128, stand: 18919, abstand: 14791, einmal: 4000 } },
    'scan-eingang.json': { eintraege: [{ titel: 'Brief Finanzamt' }, { titel: 'Rechnung Schreiner' }] },
  };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.addInitScript(() => {
    window.__gesagt = [];
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, getVoices() { return [{ lang: 'de-DE', name: 'Anna' }]; }, speak(u) { window.__gesagt.push(u.text); } } });
    const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
    for (const k of ['ka', 'fa', 'rb', 'se', 'rc']) localStorage.setItem(k + '.token', t);
    localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true');
  });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    for (const f of Object.keys(cockpit)) { if (u.includes('Rüb Cockpit/' + f + '?') && m === 'GET') return json({ id: 'c-' + f }); if (u.endsWith('/items/c-' + f + '/contentStream')) return json(cockpit[f]); }
    if (u.includes('familie-daten.json?$select=id,') && m === 'GET') return json({ id: 'fam' }); if (u.endsWith('/items/fam/contentStream')) return json(fam);
    if (u.includes('realcash-daten.json:/content') && m === 'PUT') { rc = JSON.parse(r.request().postData()); rcEtag++; return json({ eTag: 'e' + rcEtag }); }
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e' + rcEtag, lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (m === 'PUT') return json({ id: 'f', eTag: 'x' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(rc) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(1500);
  const v = await p.evaluate(() => {
    const f = (t) => { const x = RB_SPRACHE.verstehen(t); return x && { art: x.art, ziel: x.ziel, was: x.was, wann: x.wann, liste: x.liste, bez: x.bezeichnung, betrag: x.betrag, richtung: x.richtung, datum: x.datum, konto: x.konto }; };
    return {
      oe: ['Öffne Real Cash', 'Zeig mir die Einkaufsliste', 'Geh zu den Verträgen', 'öffne das Büro', 'Zeige die Aufgaben', 'Öffne Steuer'].map(f),
      fr: ['Wie viel muss heute aufs Konto?', 'Wie steht es um unsere Finanzen', 'Was liegt im Büro?', 'Was steht auf der Einkaufsliste?', 'Was steht morgen an?', 'Was steht diese Woche an?', 'Hilfe'].map(f),
      ez: ['Einmalzahlung Einbehalt Küche 500 Euro', 'Einmalzahlung PV-Restrechnung 3.500 € im März', 'Eingang Tantieme 10.000 Euro am 30. April', 'Kontostand Giro 3.450 Euro'].map(f),
      alt: ['Morgen 10 Uhr Zahnarzt', 'Milch auf die Einkaufsliste', 'Sag Jana, Brot holen', 'Steuer erledigt', 'Frist Steuer bis 31. Juli', 'Zählerstand Strom 123', 'Was steht heute an?'].map((t) => f(t).art),
      unklar: f('Blumen für Oma'),
    };
  });
  pruef('Öffnen: 6 Ziele', v.oe.map((x) => x.ziel).join('|') === 'realcash/#heute|familie/#listen|scan-eingang/#vertraege|scan-eingang/#eingang|kalender/#aufgaben|scan-eingang/#steuer', v.oe);
  pruef('Fragen erkannt', v.fr.map((x) => x.art + ':' + (x.was || x.wann || '')).join('|') === 'frage:realcash|frage:realcash|frage:buero|frage:liste|vorlesen:morgen|vorlesen:woche|hilfe:', v.fr);
  const [e1, e2, e3, k1] = v.ez;
  pruef('Einmalzahlung ohne Termin', e1.art === 'einmalzahlung' && e1.bez === 'Einbehalt Küche' && e1.betrag === 500 && e1.richtung === 'Abgang' && !e1.datum, e1);
  pruef('Einmalzahlung „im März“ = 1. März', e2.bez === 'PV-Restrechnung' && e2.betrag === 3500 && /-03-01$/.test(e2.datum), e2);
  pruef('Eingang Tantieme am 30. April', e3.richtung === 'Zugang' && e3.bez === 'Tantieme' && e3.betrag === 10000 && /-04-30$/.test(e3.datum), e3);
  pruef('Kontostand Giro 3.450', k1.art === 'kontostand' && k1.konto === 'Giro' && k1.betrag === 3450, k1);
  pruef('Bisherige Befehle unverändert', v.alt.join() === 'eintrag,liste,zuruf,abhaken,frist,zaehlerstand,vorlesen', v.alt);
  pruef('Unklares wird nicht still zum Termin', v.unklar.art === 'unklar', v.unklar);
  const sag = async (t) => { await p.click('#rb-mikro'); await p.fill('#rb-text', t); await p.dispatchEvent('#rb-text', 'input'); const k = await p.innerText('#rb-ok'); await p.click('#rb-ok'); await p.waitForTimeout(900); return k; };
  const zuletzt = () => p.evaluate(() => window.__gesagt[window.__gesagt.length - 1] || '');
  let k = await sag('Wie viel muss heute aufs Konto?');
  pruef('Real Cash vorgelesen', k === 'Vorlesen' && /Heute mindestens 4\.128 Euro auf Girokonto\. Laut Plan 18\.919 Euro, also 14\.791 Euro über der Marke\. Davon Einmalzahlungen 4\.000 Euro\./.test(await zuletzt()), await zuletzt());
  await p.click('#rb-zu'); await sag('Was liegt im Büro?');
  pruef('Büro vorgelesen', /Im Büro liegen 2 Sachen\. Brief Finanzamt\. Rechnung Schreiner\./.test(await zuletzt()), await zuletzt());
  await p.click('#rb-zu'); await sag('Was steht auf der Einkaufsliste?');
  pruef('Einkaufsliste vorgelesen (nur offene)', /Auf der Liste Einkauf: Milch, Batterien\./.test(await zuletzt()), await zuletzt());
  await p.click('#rb-zu'); await sag('Was steht diese Woche an?');
  const w = await zuletzt();
  pruef('Woche vorgelesen mit Wochentagen, Real-Cash-Zahlung, ohne Jana-Termin', /stehen 3 Sachen an/.test(w) && /9 Uhr: Zahnarzt/.test(w) && /Kfz-Versicherung, 480,00 €/.test(w) && /19 Uhr 30: Elternabend/.test(w) && !/Yoga/.test(w), w);
  await p.click('#rb-zu'); k = await sag('Hilfe');
  pruef('Hilfe zeigt Befehle', k === 'Anzeigen' && /Seiten öffnen/.test(await p.innerText('#rb-vers')));
  await p.click('#rb-zu');
  k = await sag('Öffne die Einkaufsliste'); await p.waitForURL(/\/familie\/#listen$/, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(1200);
  pruef('Öffnen wechselt die Seite', k === 'Öffnen' && /\/familie\/#listen$/.test(p.url()), [k, p.url(), await p.evaluate(() => (window.__gesagt || []).slice(-2))]);
  // Real Cash: Einmalzahlung per Sprache von der Familie-Seite aus
  k = await sag('Einmalzahlung Einbehalt Küche 500 Euro'); await p.waitForURL(/\/realcash\//, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(1500);
  pruef('Wechsel zu Real Cash', k === 'Weiter zu Real Cash' && /\/realcash\//.test(p.url()), p.url());
  pruef('Formular vorausgefüllt (einmalig, 500, Termin offen)', await p.inputValue('#f-bez') === 'Einbehalt Küche' && /500/.test(await p.inputValue('#f-betrag')) && await p.isVisible('#f-datum') && /Termin offen/.test(await p.innerText('#vorschau')), [await p.inputValue('#f-bez'), await p.inputValue('#f-betrag')]);
  const vorher = rc.posten.length;
  pruef('Nichts gespeichert vor Bestätigung', rc.posten.length === vorher && !rc.posten.some((x) => x.bezeichnung === 'Einbehalt Küche'));
  await p.click('#fform [type="submit"]'); await p.waitForTimeout(1800);
  const ek = rc.posten.find((x) => x.bezeichnung === 'Einbehalt Küche');
  pruef('Nach Bestätigung gespeichert', ek && ek.rhythmus === 'einmalig' && ek.betrag === 500 && ek.richtung === 'Abgang' && ek.notiz === 'per Sprache', ek);
  // Kontostand direkt auf der Real-Cash-Seite
  k = await sag('Kontostand Giro 3.450 Euro'); await p.waitForTimeout(1500);
  pruef('Kontostand-Eingabe vorausgefüllt', /3\.450,00/.test(await p.inputValue('#eg-wert').catch(() => '')), await p.inputValue('#eg-wert').catch(() => 'kein Feld'));
  await p.click('#egform [type="submit"]'); await p.waitForTimeout(1500);
  const ist = Object.values(rc.einstellungen.istStand || {})[0];
  pruef('Kontostand gespeichert', ist && ist.betrag === 3450 && ist.datum === tag, rc.einstellungen.istStand);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nBEFEHLE: BESTANDEN' : '\nBEFEHLE: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
