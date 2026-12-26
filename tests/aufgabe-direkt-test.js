// Tippen auf eine Aufgabe unter „Heute“ öffnet ihre Leseansicht im Kalender, nicht nur den Monat (kalender/#aufgabe=<id>).
// Start: Testserver auf 8780 (siehe datenerhalt-test.js), dann: node tests/aufgabe-direkt-test.js. Daten erfunden.
const { chromium } = require('playwright');
const B = 'http://localhost:8780', heute = new Date().toLocaleDateString('sv');
const kal = { version: 1, export: { monat: heute.slice(0, 7), am: heute }, termine: [{ id: 't', titel: 'Mustertermin', datum: heute, person: 'Peter' }], verlauf: [], archiv: [], bereiche: [], aufgaben: [
  { id: 'a b/1', titel: 'Monatsabschluss Muster', faellig: heute, zeit: '', person: 'Peter', bereich: 'Haus', notiz: 'Notiz dazu', anleitung: 'Schritt eins', rhythmus: null, erledigt: null },
  { id: 'Z1', titel: 'Müll rausbringen', faellig: '', person: 'Peter', von: 'Jana', zuruf: true, bereich: '', notiz: '', rhythmus: null, erledigt: null }] };
const LINK = 'https://rueb-verwaltung.github.io/kalender/';
const cockpit = { format: 'rueb-cockpit', version: 1, modul: 'kalender', name: 'Kalender', link: LINK, stand: new Date().toISOString(), tage: 14, zaehler: {}, eintraege: [
  { id: 'a b/1', art: 'aufgabe', titel: 'Monatsabschluss Muster', datum: heute, person: 'Peter', bereich: 'Haus' },
  { id: 't@' + heute, art: 'termin', titel: 'Mustertermin', datum: heute, person: 'Peter' },
  { id: 'wv:x', art: 'aufgabe', titel: 'Wiedervorlage: Akte', datum: heute, link: 'https://onedrive.test/akte' }], zurufe: [{ id: 'Z1', titel: 'Müll rausbringen', an: 'Peter', von: 'Jana' }] };
(async () => {
  const b = await chromium.launch(); let ok = true, puts = 0; const errs = [];
  const pruef = (n, x, i) => { console.log((x ? 'OK   ' : 'FEHL ') + n); if (!x) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i)); } };
  const neu = async () => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await c.addInitScript(() => { if (location.protocol === 'about:') return; const t = JSON.stringify({ access: 't', refresh: 'r', bis: Date.now() + 36e5, ablauf: Date.now() + 36e5 });
      for (const p of ['rb.', 'ka.', 'fa.', 'rc.', 'se.']) localStorage.setItem(p + 'token', t);
      localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); });
    await c.route(/graph\.microsoft\.com|login\.microsoftonline/, (r) => {
      const u = decodeURIComponent(r.request().url());
      if (/login/.test(u)) return r.fulfill({ json: { access_token: 't', refresh_token: 'r', expires_in: 3600 } });
      if (r.request().method() !== 'GET') { if (/kalender-daten/.test(u)) puts++; return r.fulfill({ status: 200, json: { id: 'x', eTag: 'e' } }); }
      if (/kalender-daten\.json/.test(u)) return r.fulfill({ json: /content/.test(u) ? kal : { id: 'K', name: 'kalender-daten.json', eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://graph.microsoft.com/kalender-daten.json/content' } });
      if (/Startseite\/kalender\.json/.test(u)) return r.fulfill({ json: cockpit });
      if (/(Startseite|Rüb Cockpit):?\/children/.test(u)) return r.fulfill({ json: { value: [{ id: 'C', name: 'kalender.json', file: {}, eTag: 'c', '@microsoft.graph.downloadUrl': 'https://graph.microsoft.com/Startseite/kalender.json' }] } });
      if (/items\/C\/content/.test(u)) return r.fulfill({ json: cockpit });
      if (/items\/K\/content/.test(u)) return r.fulfill({ json: kal });
      if (/Wiedervorlage:?\/children/.test(u)) return r.fulfill({ json: { value: [{ name: heute + ' Akte', webUrl: 'https://onedrive.test/akte' }] } });   // seit C221 frisch aus dem Ordner
      return /children|delta/.test(u) ? r.fulfill({ json: { value: [] } }) : r.fulfill({ status: 404, json: {} });
    });
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); return p;
  };
  let p = await neu();
  await p.goto(B + '/'); await p.waitForSelector('#tag .eintrag', { state: 'attached', timeout: 8000 });
  const href = await p.$$eval('#tag a.eintrag', (l) => Object.fromEntries(l.map((a) => [a.querySelector('.e-text').firstChild.textContent, a.getAttribute('href')])));
  pruef('Aufgabe zeigt auf sich selbst', href['Monatsabschluss Muster'] === 'kalender/#aufgabe=a%20b%2F1', href);
  pruef('Zuruf zeigt auf sich selbst', href['Müll rausbringen'] === 'kalender/#aufgabe=Z1', href);
  pruef('Termin und Wiedervorlage behalten ihr Ziel', href['Mustertermin'] === LINK && href['Wiedervorlage: Akte'] === 'https://onedrive.test/akte', href);
  await p.evaluate(() => document.querySelectorAll('#tag details').forEach((d) => { d.open = true; }));
  await p.click('#tag a.eintrag:has-text("Monatsabschluss Muster")');
  const bis = (re) => p.waitForFunction((s) => { const d = document.querySelector('#dlg'); return d?.open && new RegExp(s).test(d.innerText); }, re, { timeout: 15000 }).catch(() => {});
  const liste = () => p.waitForSelector('#inhalt [data-aufgabe]', { timeout: 15000 }).catch(() => {});
  await p.waitForURL('**/kalender/**'); await bis('Notiz dazu');
  const blatt = () => p.evaluate(() => { const d = document.querySelector('#dlg'); return d?.open ? d.innerText : ''; });
  let t = await blatt(); pruef('Klick öffnet die Leseansicht mit Notiz und Anleitung', /Monatsabschluss Muster/.test(t) && /Notiz dazu/.test(t) && /Schritt eins/.test(t), t);
  pruef('Dahinter liegt die Aufgabenliste', await p.evaluate(() => location.hash === '#aufgaben' && document.querySelector('.nav a[aria-current=page]')?.dataset.b === 'aufgaben'));
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(1500);
  pruef('Nach dem Schließen bleibt sie zu', !(await blatt()));
  await p.evaluate(() => { location.hash = '#aufgabe=Z1'; }); await bis('Müll');
  pruef('Auch bei schon offenem Kalender (Mitteilung)', /Müll rausbringen/.test(await blatt()));
  await p.reload(); await liste(); await p.waitForTimeout(1200); pruef('Neu laden öffnet sie nicht erneut', !(await blatt()));
  await p.goto('about:blank'); await p.goto(B + '/kalender/#aufgabe=weg'); await p.waitForFunction(() => /gibt es nicht mehr/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  pruef('Unbekannte Aufgabe: Liste mit Hinweis statt Fehler', !(await blatt()) && await p.evaluate(() => location.hash === '#aufgaben' && /gibt es nicht mehr/.test(document.body.innerText) && !!document.querySelector('#inhalt [data-aufgabe]')));
  await p.goto('about:blank'); await p.goto(B + '/kalender/#aufgabe=%E0%A4%A'); await liste(); await p.waitForTimeout(800); pruef('Kaputte Adresse stört nicht', !(await blatt()));
  const link = await p.evaluate(() => pushPlan({ eintraege: [{ id: 'a b/1', art: 'aufgabe', titel: 'x', datum: '2030-01-01', erinnerung: 'z' }, { id: 't', art: 'termin', titel: 'y', datum: '2030-01-01', erinnerung: 'z' }] }).map((e) => e.link));
  pruef('Mitteilung zur Aufgabe führt zur Aufgabe, zum Termin in den Kalender', link[0] === LINK + '#aufgabe=a%20b%2F1' && link[1] === LINK, link);
  pruef('Nichts gespeichert, keine Fehler', !puts && !errs.length, { puts, errs });
  await b.close(); console.log(ok ? 'ALLES OK' : 'FEHLER'); process.exit(ok ? 0 : 1);
})();
