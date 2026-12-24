// C172 Passwörter: verschlüsselter Tresor im KeePass-Format (alles gemockt, Testdaten erfunden). Testserver auf 8780.
// KDBX_AUS=<Datei>: legt den Tresor zusätzlich ab, z. B. um ihn mit einem anderen KeePass-Programm zu öffnen.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const HAUPT = 'k7mp-x2qd-9hvt-r4wz', NEU = 'a3bc-d4ef-g5hj-k6mn', URLS = 'http://localhost:8780/passwoerter/';
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 600)); } };
  const od = { datei: null, etag: 0, sicherungen: {}, puts: [], ordner: new Set(), netz: true, anfragen: [], antwortWeg: false, warten: 0 };
  async function geraet({ anmeldung = true, dabei = true } = {}) {
    const ctx = await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
    const json = (r, o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
    await ctx.route(/^https:/, async (r) => {
      const q = r.request(), u = decodeURIComponent(q.url()), m = q.method(); od.anfragen.push(m + ' ' + u);
      if (!od.netz) return r.abort('internetdisconnected');
      if (u.includes('login.microsoftonline.com')) return json(r, { access_token: 'at', refresh_token: 'neu', expires_in: 3600 });
      if (u.startsWith('https://test.sharepoint.com/')) return r.fulfill({ contentType: 'application/octet-stream', headers: { 'access-control-allow-origin': '*' }, body: od.datei });
      if (u.endsWith('/$batch')) return json(r, { responses: JSON.parse(q.postData()).requests.map((x) => ({ id: x.id, status: dabei ? 200 : 404, body: { id: 'o' + x.id } })) });
      if (u.includes('/Sicherung:/children')) return json(r, { value: Object.keys(od.sicherungen).map((name) => ({ name })) });
      if (u.includes('/Sicherung/Familie-')) { if (od.sicherungen[u]) return json(r, {}, 409); od.sicherungen[u] = q.postDataBuffer(); return json(r, { id: 's' }); }
      if (u.includes('Familie.kdbx')) {
        if (m === 'PUT') {
          if (u.includes('conflictBehavior=fail') && od.datei) return json(r, {}, 409);
          const im = q.headers()['if-match']; if (im && im !== 'e' + od.etag) return json(r, {}, 412);
          if (od.warten) await new Promise((x) => setTimeout(x, od.warten));
          od.datei = q.postDataBuffer(); od.etag++; od.puts.push(od.datei); if (od.antwortWeg) { od.antwortWeg = false; return r.abort('connectionreset'); } return json(r, { eTag: 'e' + od.etag });
        }
        return od.datei ? json(r, { id: 'f', eTag: 'e' + od.etag, '@microsoft.graph.downloadUrl': 'https://test.sharepoint.com/d' }) : json(r, {}, 404);
      }
      if (m === 'POST') { od.ordner.add(JSON.parse(q.postData()).name); return json(r, { id: 'n' }, 201); }
      return od.ordner.has(u.replace(/\?.*/, '').split('/').pop()) ? json(r, { id: 'x' }) : json(r, {}, 404);
    });
    if (anmeldung) await ctx.addInitScript(() => localStorage.setItem('rb.token', JSON.stringify({ access: '', refresh: 'r', ablauf: 0 })));
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = [];
    p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /Content Security|integrity/i.test(m.text())) p.errs.push(m.text()); });
    await p.goto(URLS); return p;
  }
  const auf = async (p, pw = HAUPT) => { await p.waitForSelector('#haupt'); await p.fill('#haupt', pw); await p.click('.tor [type=submit]'); };
  const liste = (p) => p.waitForSelector('.nav');
  const neu = async (p, titel, nutzer, pw) => { await p.click('.plus'); await p.fill('#f-titel', titel); await p.fill('#f-nutzer', nutzer); await p.fill('#f-passwort', pw); await p.click('#dlg [type=submit]'); await p.waitForSelector('#dlg', { state: 'hidden' }); };
  const shot = async (p, n) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${n}.png` }); };

  // Ohne Anmeldung, ohne App-Ordner
  let p = await geraet({ anmeldung: false }); await p.waitForSelector('.tor');
  pr('Ohne Anmeldung: Hinweis zur Startseite', /zuerst anmelden/.test(await p.innerText('main')));
  p = await geraet({ dabei: false }); await p.waitForSelector('.tor');
  pr('App-Ordner nicht gefunden: kein neuer Tresor', /nicht gefunden/.test(await p.innerText('main')) && !(await p.$('#neu1')) && !od.puts.length);

  // Anlegen
  const A = await geraet(); await A.waitForSelector('#neu1'); await shot(A, '1-anlegen');
  await A.click('button:has-text("Vorschlag erzeugen")');
  pr('Vorschlag 4 × 4 Zeichen', /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/.test(await A.innerText('.vorschlag')));
  await A.fill('#neu1', 'kurz'); await A.fill('#neu2', 'kurz'); await A.click('.tor [type=submit]');
  pr('Kurzes Hauptpasswort abgelehnt', /14 Zeichen/.test(await A.innerText('.grund')) && !od.puts.length);
  await A.fill('#neu1', HAUPT); await A.fill('#neu2', HAUPT + 'x'); await A.click('.tor [type=submit]');
  pr('Ungleiche Eingaben abgelehnt', /nicht überein/.test(await A.innerText('.grund')) && !od.puts.length);
  await A.fill('#neu2', HAUPT); const t0 = Date.now(); await A.click('.tor [type=submit]'); await A.waitForSelector('#dlg[open]');
  console.log('     Anlegen inkl. Gegenprüfung: ' + (Date.now() - t0) + ' ms');
  pr('Tresor angelegt, Notfallblatt angeboten', od.puts.length === 1 && /Notfallblatt/.test(await A.innerText('#dlg')));
  pr('Notfallblatt enthält das Hauptpasswort nicht', !(await A.textContent('#druck')).includes(HAUPT));
  await A.click('button:has-text("Später")');

  // Erfassen
  await neu(A, 'Testbank', 'max@example.org', 'Geheim-Eins-4711');
  const roh = od.datei.toString('latin1');
  pr('Datei ist KDBX 4 und enthält keinen Klartext', od.datei.readUInt32LE(0) === 0x9AA2D903 && od.datei.readUInt16LE(10) === 4 && !/Testbank|Geheim|example\.org/.test(roh));
  pr('Tagessicherung vor dem Speichern', Object.keys(od.sicherungen).length === 1);
  pr('Liste ohne Passwort im Dokument', (await A.innerText('main')).includes('Testbank') && !(await A.content()).includes('Geheim-Eins'));
  await A.click('.zeile'); await A.click('[aria-label="Passwort kopieren"]');
  pr('Passwort kopieren', (await A.evaluate(() => navigator.clipboard.readText())) === 'Geheim-Eins-4711');
  pr('Passwort bleibt verdeckt', !(await A.innerText('#dlg')).includes('Geheim-Eins')); await shot(A, '2-eintrag');
  await A.click('[aria-label="Anzeigen oder verbergen"]'); pr('Anzeigen auf Knopfdruck', (await A.innerText('#dlg')).includes('Geheim-Eins-4711'));
  await A.click('#dlg >> text=Bearbeiten'); await A.click('button:has-text("Passwort erzeugen")'); const erz = await A.inputValue('#f-passwort');
  pr('Erzeugtes Passwort: 20 Zeichen, gemischt', erz.length === 20 && /[a-z]/.test(erz) && /[A-Z]/.test(erz) && /\d/.test(erz) && /[^A-Za-z0-9]/.test(erz));
  await A.click('#dlg [type=submit]'); await A.waitForSelector('#dlg', { state: 'hidden' }); await A.click('.zeile');
  pr('Früheres Passwort bleibt abrufbar', /Frühere Passwörter \(1\)/.test(await A.innerText('#dlg'))); await A.click('button:has-text("Schließen")');

  // Zweites Gerät, falsches Passwort, Zusammenführen
  const B = await geraet(); await auf(B, 'falsches-passwort-123'); await B.waitForSelector('.grund:not([hidden])');
  pr('Falsches Hauptpasswort: klare Meldung', /stimmt nicht/.test(await B.innerText('.grund')));
  await auf(B); await liste(B);
  await neu(A, 'Von Gerät A', 'a', 'Passwort-von-A-1'); await neu(B, 'Von Gerät B', 'b', 'Passwort-von-B-1');
  pr('Beide Geräte: Einträge zusammengeführt', (await B.innerText('main')).includes('Von Gerät A') && (await B.innerText('main')).includes('Von Gerät B'), await B.innerText('main'));
  await neu(A, 'Noch einer', 'a', 'Passwort-von-A-2'); pr('Auch zurück auf Gerät A', (await A.innerText('main')).includes('Von Gerät B'));

  // Ohne Netz: nichts Halbes
  od.netz = false; const vor = od.puts.length; await A.click('.plus'); await A.fill('#f-titel', 'Ohne Netz'); await A.click('#dlg [type=submit]'); await A.waitForSelector('#dlg .grund:not([hidden])');
  pr('Ohne Netz: Meldung, Eingabe bleibt stehen', /Unklar, ob gespeichert/.test(await A.innerText('#dlg .grund')) && (await A.inputValue('#f-titel')) === 'Ohne Netz' && od.puts.length === vor);
  od.netz = true; await A.click('#dlg [type=submit]'); await A.waitForSelector('#dlg', { state: 'hidden' });
  pr('Danach gespeichert, nur einmal', (await A.locator('.zeile-titel', { hasText: 'Ohne Netz' }).count()) === 1);

  // Löschen und zurückholen
  await A.click('.zeile:has-text("Ohne Netz")'); await A.click('#dlg >> text=Bearbeiten'); await A.click('#dlg >> text=Löschen');
  pr('Löschen fragt nach', /Wirklich löschen/.test(await A.innerText('#dlg'))); await A.click('button:has-text("Wirklich löschen?")'); await A.waitForSelector('#dlg', { state: 'hidden' });
  pr('Gelöscht aus der Liste', !(await A.innerText('main')).includes('Ohne Netz'));
  await A.click('[data-r=mehr]'); pr('Im Papierkorb', /Papierkorb \(1\)/.test(await A.innerText('main'))); await shot(A, '3-mehr');
  await A.click('.zeile:has-text("Ohne Netz")'); await A.click('#dlg .knopf:has-text("Zurückholen")'); await A.waitForSelector('#dlg', { state: 'hidden' }); pr('Zurückgeholt', /Papierkorb \(0\)/.test(await A.innerText('main')));

  // Tabelle übernehmen (Sonderzeichen, Anführungszeichen, Umbruch, unbekannte Spalte, HTML)
  await A.click('button:has-text("Tabelle übernehmen")');
  await A.fill('#tabelle', 'Dienst\tBenutzername\tKennwort\tInternetadresse\tPIN-Brief\nShop <img src=x onerror=alert(1)>\tmax\t"a;b\'c\\"\tshop.example\tFach 3\nForum\tmax\t=1+2\t\t\nMehrzeilig\t"zwei\nZeilen"\tdoppelt1\t\t\nZwilling\tz\tdoppelt1\tjavascript:alert(1)\t\nTestbank2\tx\t\t\t\n');
  await A.click('#dlg [type=submit]'); await A.waitForSelector('#sp0');
  const zu = await A.$$eval('#dlg select', (s) => s.map((x) => x.value));
  pr('Spalten erkannt', zu.join() === 'titel,nutzer,passwort,url,anhang' && /5 Einträge, davon 1 ohne Passwort/.test(await A.innerText('.vorschau')), [zu, await A.innerText('.vorschau')]);
  pr('Vorschau zeigt keine Passwörter', !/doppelt1|a;b/.test(await A.innerText('#dlg'))); await shot(A, '4-import');
  await A.click('#dlg [type=submit]'); await A.waitForSelector('text=Übernommen'); pr('Hinweis: alte Datei löschen', /5 Einträge übernommen/.test(await A.innerText('#dlg')) && /Klartext/.test(await A.innerText('#dlg'))); await A.click('button:has-text("Fertig")');
  pr('HTML im Namen bleibt Text', (await A.innerText('main')).includes('<img src=x') && !(await A.$('main img')));
  await A.click('.zeile:has-text("Shop")'); await A.click('[aria-label="Passwort kopieren"]'); pr('Sonderzeichen unverändert', (await A.evaluate(() => navigator.clipboard.readText())) === '"a;b\'c\\"');
  pr('Unbekannte Spalte in der Notiz', /PIN-Brief: Fach 3/.test(await A.innerText('#dlg'))); await A.click('button:has-text("Schließen")');
  await A.click('.zeile:has-text("Zwilling")'); pr('javascript:-Adresse nicht anklickbar', !(await A.$('#dlg a'))); await A.click('button:has-text("Schließen")'); await shot(A, '5-liste');
  await A.click('[data-r=pruefen]'); pr('Prüfen: kurz und mehrfach', /kurz, 2-mal benutzt/.test(await A.innerText('main')), await A.innerText('main'));

  // Funde der Sicherheitsprüfung vom 24.12.2026
  const oeffne = async (g, name) => { await g.click(`main .zeile:has(.zeile-titel:text-is("${name}"))`); await g.click('#dlg >> text=Bearbeiten'); };
  const sichern = async (g) => { await g.click('#dlg [type=submit]'); await g.waitForSelector('#dlg', { state: 'hidden' }); };
  const holePw = async (g, name) => { await g.click(`main .zeile:has(.zeile-titel:text-is("${name}"))`); await g.click('[aria-label="Passwort kopieren"]'); const w = await g.evaluate(() => navigator.clipboard.readText()); await g.click('#dlg .knopf:has-text("Schließen")'); return w; };
  await A.click('[data-r=alle]');
  await neu(B, 'Gemeinsam', 'x', 'Altes-Passwort-1'); await neu(A, 'Anstoß', 'x', 'Anstoss-Passwort-1');
  await oeffne(A, 'Gemeinsam'); await A.fill('#f-passwort', 'Neues-Passwort-2'); await sichern(A);
  await oeffne(B, 'Gemeinsam'); await B.fill('#f-notiz', 'nur Notiz'); await sichern(B);
  pr('Veralteter Stand: Notiz von B setzt das neue Passwort von A nicht zurück', (await holePw(B, 'Gemeinsam')) === 'Neues-Passwort-2');
  await oeffne(A, 'Gemeinsam'); await A.fill('#f-passwort', 'Von-A-geaendert-3'); await oeffne(B, 'Gemeinsam'); await B.fill('#f-passwort', 'Von-B-geaendert-3'); await sichern(A);
  await B.click('#dlg [type=submit]'); await B.waitForSelector('#dlg .grund:not([hidden])');
  pr('Beide ändern dasselbe Passwort: angehalten, Eingabe bleibt', /„Passwort“ wurde inzwischen/.test(await B.innerText('#dlg .grund')) && (await B.inputValue('#f-passwort')) === 'Von-B-geaendert-3', await B.innerText('#dlg .grund'));
  await B.click('#dlg .knopf:has-text("Abbrechen")'); pr('Danach gilt der Stand von A', (await holePw(B, 'Gemeinsam')) === 'Von-A-geaendert-3');

  od.antwortWeg = true; const n0 = od.puts.length; await neu(A, 'Antwort verloren', 'x', 'Verlorene-Antwort-1');
  pr('Antwort verloren: als gespeichert erkannt, nicht doppelt', od.puts.length === n0 + 1 && (await A.locator('.zeile-titel:text-is("Antwort verloren")').count()) === 1);

  od.warten = 1500; await oeffne(A, 'Forum'); await A.fill('#f-notiz', 'langsam'); await A.click('#dlg [type=submit]');
  pr('Während des Speicherns ist Abbrechen gesperrt', await A.isDisabled('#dlg .knopf:has-text("Abbrechen")')); await A.keyboard.press('Escape');
  await A.goBack().catch(() => {}); await A.waitForTimeout(300); pr('Escape und Zurück schließen nicht', await A.isVisible('#f-notiz')); await A.waitForSelector('#dlg', { state: 'hidden' }); od.warten = 0;

  await oeffne(A, 'Forum'); pr('Passwortfeld der Einträge: verdeckt, aber kein type=password', (await A.getAttribute('#f-passwort', 'type')) === 'text' && (await A.$eval('#f-passwort', (e) => getComputedStyle(e).webkitTextSecurity)) === 'disc');
  await A.click('#dlg [aria-label="Anzeigen oder verbergen"]');
  const sicht = (h) => A.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); return [getComputedStyle(document.querySelector('#f-passwort')).visibility, document.querySelector('#f-passwort').classList.contains('maske')]; }, h);
  pr('Im Hintergrund auch das offene Blatt verdeckt', (await sicht(true)).join() === 'hidden,true'); pr('Zurück im Vordergrund sichtbar', (await sicht(false))[0] === 'visible'); await A.click('#dlg .knopf:has-text("Abbrechen")');

  const imp = async (t) => { await A.click('[data-r=mehr]'); await A.click('button:has-text("Tabelle übernehmen")'); await A.fill('#tabelle', t); await A.click('#dlg [type=submit]'); await A.waitForSelector('#sp0'); };
  const uebernehmen = async () => { await A.click('#dlg [type=submit]'); await A.waitForSelector('#dlg-titel:text-is("Übernommen")'); const t = await A.innerText('#dlg'); await A.click('#dlg .knopf:has-text("Fertig")'); return t; };
  await imp('Name\tBenutzer\tPasswort\tNotiz\nKarte\tPeter\t1234\tKonto 1\nKarte\tPeter\t1234\tKonto 2\nKarte\tPeter\t1234\tKonto 2\nRand\tx\t Rand-Leerzeichen-1 \t\n');
  pr('Leerzeichen am Rand wird gemeldet', /1 Passwörter mit Leerzeichen/.test(await A.innerText('#dlg'))); let t = await uebernehmen();
  pr('Nur ganz gleiche Zeilen übersprungen, mit Namen', /3 Einträge übernommen, 1 übersprungen.*Karte/.test(t), t); pr('Passwort mit Leerzeichen unverändert', (await holePw(A, 'Rand')) === ' Rand-Leerzeichen-1 ');
  await imp('Eins\tu\t"anfang\tn1\nZwei\tu\tp2\tn2\nDrei\tu\tp3\tende"\n'); pr('Einzelnes Anführungszeichen verschluckt keine Zeilen', /3 Einträge/.test(await A.innerText('.vorschau'))); await uebernehmen(); pr('Anführungszeichen bleibt im Passwort', (await holePw(A, 'Eins')) === '"anfang');
  await imp('Google Konto\tpeter.user\tXy12\nAnderes\tb\tc\n'); pr('Erste Datenzeile nicht als Überschrift gelesen', !(await A.isChecked('#kopfzeile')) && !(await A.innerText('#dlg')).includes('Xy12')); await A.click('#dlg .knopf:has-text("Zurück")'); await A.click('#dlg .knopf:has-text("Abbrechen")');
  await A.click('[data-r=alle]');

  // Entwurf beim automatischen Sperren
  await B.click('.plus'); await B.fill('#f-titel', 'Neuer Dienst'); await B.click('button:has-text("Passwort erzeugen")'); const entw = await B.inputValue('#f-passwort');
  await B.evaluate(() => { const alt = Date.now; Date.now = () => alt() + 6 * 60e3; }); await B.waitForSelector('#haupt', { timeout: 20000 });
  pr('Sperre sichert die offene Eingabe', /Entwurf: Neuer Dienst/.test(await B.innerText('main')), await B.innerText('main')); await auf(B); await liste(B);
  pr('Entwurf mit erzeugtem Passwort im Tresor', (await holePw(B, 'Entwurf: Neuer Dienst')) === entw);

  // Gerät schafft Argon2 nicht: nie „beschädigt“ melden
  const C = await geraet(); await C.waitForSelector('#haupt'); await C.evaluate(() => { hashwasm.argon2id = async () => { throw new Error('memory'); }; }); await auf(C); await C.waitForSelector('.grund:not([hidden])');
  pr('Speichermangel wird nicht als beschädigte Datei gemeldet', /Datei ist davon nicht betroffen/.test(await C.innerText('.grund')));
  // Tresor-Datei verschwunden, Sicherung da
  const da = od.datei; od.datei = null; await C.reload(); await C.waitForSelector('.tor'); pr('Datei fehlt: kein neuer leerer Tresor', /Tresor-Datei fehlt/.test(await C.innerText('main')) && !(await C.$('#neu1'))); od.datei = da;
  if (process.env.KDBX_AUS) fs.writeFileSync(process.env.KDBX_AUS, od.datei);

  // Hauptpasswort ändern
  await A.click('[data-r=mehr]'); await A.click('button:has-text("Hauptpasswort ändern")');
  await A.fill('#alt', 'falsch'); await A.fill('#neu1', NEU); await A.fill('#neu2', NEU); await A.click('#dlg [type=submit]'); await A.waitForSelector('#dlg .grund:not([hidden])');
  pr('Ändern nur mit bisherigem Hauptpasswort', /stimmt nicht/.test(await A.innerText('#dlg .grund')));
  await A.fill('#alt', HAUPT); await A.click('#dlg [type=submit]'); await A.waitForSelector('#dlg', { state: 'hidden' });
  const p1 = od.puts.length; await B.click('.plus'); await B.fill('#f-titel', 'Spät'); await B.click('#dlg [type=submit]'); await B.waitForSelector('#dlg .grund:not([hidden])');
  pr('Anderes Gerät mit altem Hauptpasswort überschreibt nichts', /anderen Gerät geändert/.test(await B.innerText('#dlg .grund')) && od.puts.length === p1, await B.innerText('#dlg .grund'));

  // Sperren
  await A.click('[data-r=sperren]'); await A.waitForSelector('#haupt'); pr('Sperren: Seite ohne Inhalte', !(await A.content()).includes('Testbank'));
  await auf(A, HAUPT); await A.waitForSelector('.grund:not([hidden])'); pr('Altes Hauptpasswort gilt nicht mehr', true);
  await auf(A, NEU); await liste(A); pr('Neues Hauptpasswort öffnet', (await A.innerText('main')).includes('Testbank'));
  await A.evaluate(() => { const alt = Date.now; Date.now = () => alt() + 6 * 60e3; }); await A.waitForSelector('#haupt', { timeout: 15000 });
  pr('Sperrt nach 5 Minuten von selbst', /5 Minuten/.test(await A.innerText('main')));
  const lager = await A.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  pr('Nichts Geheimes im Gerätespeicher', ![HAUPT, NEU, 'Testbank', 'Geheim', 'doppelt1'].some((x) => lager.includes(x)), lager);

  // Beschädigte Datei, fremde Ziele, Fehler
  const gut = od.datei; od.datei = gut.subarray(0, gut.length - 200); await auf(A, NEU); await A.waitForSelector('.grund:not([hidden])');
  pr('Beschädigte Datei: Hinweis auf Sicherung', /beschädigt/.test(await A.innerText('.grund')), await A.innerText('.grund')); od.datei = gut;
  pr('Nur Microsoft als Ziel', od.anfragen.every((x) => /^\w+ https:\/\/(graph\.microsoft\.com|login\.microsoftonline\.com|test\.sharepoint\.com)\//.test(x)), od.anfragen.filter((x) => !/microsoft|sharepoint/.test(x)));
  pr('Keine Geheimnisse in Adressen', !od.anfragen.some((x) => /Geheim|Testbank|k7mp/.test(x)));
  pr('Keine Fehler, keine CSP-Verstöße', !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
  await b.close(); console.log(ok ? 'PASSWÖRTER: BESTANDEN' : 'PASSWÖRTER: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
