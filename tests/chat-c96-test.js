// C96 Familien-Chat: zwei Geräte an einem nachgestellten OneDrive (ETag, 409, Ordner), Archiv, Suche, Funkloch, Schutz
// Start: Testserver auf 8780, dann: node tests/chat-c96-test.js (BILD=Ordner speichert Bilder)
const { chromium, devices } = require('playwright');
const OBEN = 'Rüb/Rüb-Verwaltung App', DATEN = OBEN + '/Chat/Nachrichten/', ARCHIV = OBEN + '/KI-Gedächtnis/Familien-Chat/';
const berlin = (d) => d.toLocaleDateString('sv', { timeZone: 'Europe/Berlin' });
const MONAT = berlin(new Date()).slice(0, 7);
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 900)); } };
  const dateien = new Map(), ordner = new Set(['Rüb', OBEN, OBEN + '/Startseite', OBEN + '/KI-Gedächtnis']); let nr = 1, puts = [], loeschen = [], vorPut = null;
  const legen = (p, body) => { const x = { id: 'f' + nr, eTag: 'e' + nr++, body }; dateien.set(p, x); return x; };
  const alt = { format: 'rueb-chat', version: 1, monat: '2026-03', zusatz: { bleibt: 1 }, nachrichten: [{ id: 'alt1', zeit: '2026-03-04T17:30:00.000Z', gespeichert: '2026-03-04T17:30:01.000Z', von: 'Jana', text: 'Der Schlüssel liegt beim Nachbarn Beispielmann' }] };
  legen(DATEN + '2026-03.json', JSON.stringify(alt)); ordner.add(OBEN + '/Chat'); ordner.add(OBEN + '/Chat/Nachrichten');
  async function graph(r) {
    const q = r.request(), u = decodeURIComponent(q.url()), m = q.method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    const da = (p) => ordner.has(p) || dateien.has(p);
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(q.postData()).requests.map((x) => { const p = (/root:\/([^?]*)\?/.exec(decodeURIComponent(x.url)) || [])[1]; if (/root\/children/.test(x.url)) return { id: x.id, status: 200, body: { value: [{ name: 'Rüb' }] } }; return da(p) ? { id: x.id, status: 200, body: { id: 'o-' + p } } : { id: x.id, status: 404, body: {} }; }) });
    if (/\/search\(|\/me\/messages|mailFolders/.test(u)) return json({ value: [] });
    const it = /\/items\/([^/]+)\/content/.exec(u);
    if (it) { const f = [...dateien.values()].find((x) => x.id === it[1]); return f ? r.fulfill({ contentType: 'application/json', body: f.body }) : json({}, 404); }
    const t = /root:\/(.*?)(:\/(content|children))?(\?.*)?$/.exec(u); if (!t) return json({}, 404);
    const p = t[1], art = t[3];
    if (m === 'DELETE') { loeschen.push(p); return json({}, 204); }
    if (m !== 'GET' && q.headers().authorization !== 'Bearer SCHREIB') return json({}, 403);
    if (art === 'children' && m === 'POST') { const n = JSON.parse(q.postData()).name; if (!ordner.has(p)) return json({}, 404); if (ordner.has(p + '/' + n)) return json({}, 409); ordner.add(p + '/' + n); return json({ id: 'neu' }); }
    if (art === 'children') return ordner.has(p) ? json({ value: [...dateien].filter(([k]) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map(([k, f]) => ({ id: f.id, eTag: f.eTag, name: k.split('/').pop(), file: {} })) }) : json({}, 404);
    if (m === 'PUT') {
      if (vorPut && p.startsWith(DATEN)) { const f = vorPut; vorPut = null; f(); }
      const x = dateien.get(p), wenn = q.headers()['if-match'];
      if (!ordner.has(p.split('/').slice(0, -1).join('/'))) return json({}, 404);
      if (wenn && x?.eTag !== wenn) return json({}, 412);
      if (/conflictBehavior=fail/.test(u) && x) return json({}, 409);
      puts.push(p); const n = legen(p, q.postData()); if (x) n.id = x.id; return json({ id: n.id, eTag: n.eTag });
    }
    if (dateien.has(p)) return json({ id: dateien.get(p).id, eTag: dateien.get(p).eTag, name: p.split('/').pop() });
    return ordner.has(p) ? json({ id: 'o', folder: {} }) : json({}, 404);
  }
  const errs = [];
  async function geraet(wer, geraetName) {
    const ctx = await b.newContext({ ...devices[geraetName], locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
    await ctx.route('https://graph.microsoft.com/**', graph);
    // Push-Dienst erreichbar, aber kein Gerät angemeldet: dann muss die Meldungsdatei für Power Automate kommen
    await ctx.route('https://rueb-push.*.workers.dev/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify({ ok: 0, geraete: 0 }) }));
    await ctx.route('https://login.microsoftonline.com/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ access_token: /Files\.ReadWrite/.test(decodeURIComponent(r.request().postData())) ? 'SCHREIB' : 'LESEN', refresh_token: 'NEU', expires_in: 3600 }) }));
    await ctx.addInitScript((w) => { if (localStorage.getItem('rb.token')) return; localStorage.setItem('rb.starthilfeFertig', 'true'); if (w) localStorage.setItem('rb.person', JSON.stringify(w)); localStorage.setItem('rb.token', JSON.stringify({ access: 'LESEN', refresh: 'ALT', ablauf: Date.now() + 3600e3 })); }, wer);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.push('Dialog ' + d.message()); d.dismiss(); });
    return { ctx, p };
  }
  const senden = async (p, t) => { await p.fill('.chat .chat-feld', t); await p.click('.chat [type=submit]'); };
  const monat = () => JSON.parse(dateien.get(DATEN + MONAT + '.json')?.body || '{"nachrichten":[]}');
  const bis = async (f, ms = 8000) => { const e = Date.now() + ms; while (Date.now() < e) { if (await f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

  const A = await geraet('Peter', 'Pixel 7'), J = await geraet('Jana', 'iPhone 13');
  await A.p.goto('http://localhost:8780/'); await J.p.goto('http://localhost:8780/');
  pr('Kachel „Chat“ auf der Startseite', await A.p.isVisible('a.modul[href="#chat"]'));
  await A.p.click('a.modul[href="#chat"]'); await A.p.waitForSelector('.chat-n');
  pr('Alter Monat wird geladen', /Beispielmann/.test(await A.p.innerText('.chat')));
  await senden(A.p, 'Zahnarzt ist am 14. um 9:30\nBitte Karte mitnehmen <b>x</b> https://beispiel.test/a?b=1.');
  pr('Nachricht im OneDrive, neuer Monat angelegt', await bis(() => monat().nachrichten.length === 1), [...dateien.keys()]);
  const n1 = monat().nachrichten[0] || {};
  pr('Felder: id, zeit, von, text, gespeichert', n1.id && n1.zeit && n1.von === 'Peter' && /Zahnarzt/.test(n1.text) && n1.gespeichert, n1);
  pr('Kein HTML aus Nachrichten, Link ohne Satzpunkt', await A.p.locator('.chat-text b').count() === 0 && await A.p.getAttribute('.chat-text a', 'href') === 'https://beispiel.test/a?b=1');
  const md = ARCHIV + MONAT + ' - Familien-Chat.md';
  pr('Archivtext im KI-Gedächtnis', await bis(() => /\*\*Peter:\*\* Zahnarzt ist am 14\. um 9:30\n  Bitte Karte/.test(dateien.get(md)?.body || '')), dateien.get(md));
  pr('Archivtext nach Tagen gegliedert', new RegExp(`^## .+ \\(${berlin(new Date())}\\)$`, 'm').test(dateien.get(md)?.body || ''));
  pr('Index für Claude angelegt', /nur die Monatsdatei öffnen/.test(dateien.get(ARCHIV + '00 Index.md')?.body || ''));
  await bis(() => [...dateien.keys()].some((k) => k.includes('/Meldungen/')));
  const meld = [...dateien].filter(([k]) => k.includes('/Meldungen/'));
  pr('Mitteilung nur für Jana', meld.length === 1 && JSON.parse(meld[0][1].body).an === 'Jana', meld);

  // Jana: Hinweis auf der Startseite, öffnen, antworten
  await J.p.reload();
  pr('Jana sieht „1 neu“ in der Kachel (C237)', await bis(async () => /^1 neu$/.test(await J.p.innerText('#chat-info').catch(() => ''))), await J.p.innerText('#chat-info'));
  await J.p.click('a.modul[href="#chat"]'); await J.p.waitForSelector('.chat-n');
  if (process.env.BILD) await J.p.screenshot({ path: process.env.BILD + '/chat-jana.png' });
  // Gleichzeitig: beide senden
  await Promise.all([senden(J.p, 'Ja, mache ich'), senden(A.p, 'Danke dir')]);
  pr('Gleichzeitig gesendet: beide Nachrichten da', await bis(() => monat().nachrichten.length === 3), monat());
  // Konflikt genau zwischen Lesen und Schreiben
  vorPut = () => { const d = monat(); d.nachrichten.push({ id: 'fremd', zeit: new Date().toISOString(), gespeichert: new Date().toISOString(), von: 'Jana', text: 'Dazwischen' }); legen(DATEN + MONAT + '.json', JSON.stringify(d)); };
  await senden(A.p, 'Nach dem Konflikt');
  pr('Konflikt: fremde und eigene Nachricht bleiben', await bis(() => { const t = monat().nachrichten.map((x) => x.text); return t.includes('Dazwischen') && t.includes('Nach dem Konflikt'); }), monat());
  pr('Keine doppelten Nachrichten', new Set(monat().nachrichten.map((x) => x.id)).size === monat().nachrichten.length);
  pr('Archivtext enthält am Ende alles', await bis(() => monat().nachrichten.every((x) => (dateien.get(md)?.body || '').includes(x.text.split('\n')[0]))), dateien.get(md));
  pr('Peter sieht Janas Antwort (Abgleich)', await bis(async () => /Ja, mache ich/.test(await A.p.innerText('.chat')), 14000));

  // Funkloch
  await A.ctx.setOffline(true); await A.ctx.unroute('https://graph.microsoft.com/**'); await A.ctx.route('https://graph.microsoft.com/**', (r) => r.abort());
  await senden(A.p, 'Aus dem Tunnel');
  pr('Ohne Netz: Nachricht wartet sichtbar', await bis(async () => /wartet · /.test(await A.p.innerText('.chat')) && /1 Nachricht wartet auf diesem Gerät/.test(await A.p.innerText('.chat-meldung'))), await A.p.innerText('.chat'));
  await A.ctx.unroute('https://graph.microsoft.com/**'); await A.ctx.route('https://graph.microsoft.com/**', graph); await A.ctx.setOffline(false);
  pr('Wieder Netz: nachgetragen, genau einmal', await bis(() => monat().nachrichten.filter((x) => x.text === 'Aus dem Tunnel').length === 1, 14000));
  pr('Ausgang leer', await bis(async () => (await A.p.evaluate(() => localStorage.getItem('rb.chatAusgang'))) === '[]'));

  // Suche im Chat über alle Monate
  await A.p.click('[data-suche]'); await A.p.fill('.chat input[type=search]', 'schlüssel nachbar');
  pr('Chat-Suche findet alten Monat', await bis(async () => /1 Treffer/.test(await A.p.innerText('.chat-innen')) && /04\.03\.2026/.test(await A.p.innerText('.chat-innen'))), await A.p.innerText('.chat-innen'));
  if (process.env.BILD) await A.p.screenshot({ path: process.env.BILD + '/chat-suche.png' });
  await A.p.click('.chat-treffer');
  pr('Treffer springt zur Nachricht', await bis(async () => /Beispielmann/.test(await A.p.innerText('.chat-n.ziel').catch(() => ''))));
  if (process.env.BILD) await A.p.screenshot({ path: process.env.BILD + '/chat-peter.png' });
  await A.p.click('.chat [data-zu]'); await A.p.waitForTimeout(500);
  pr('Zurück schließt den Chat', await A.p.locator('.chat').count() === 0 && !/#chat/.test(A.p.url()), A.p.url());
  // Globale Suche der Startseite
  await A.p.fill('#suche', 'Beispielmann');
  pr('Startseiten-Suche findet Chat', await bis(async () => /Chat · 1/i.test(await A.p.innerText('#treffer'))), await A.p.innerText('#treffer'));
  await A.p.click('#treffer a[href^="./#chat/"]');
  pr('Treffer öffnet den Chat an der Stelle', await bis(async () => /Beispielmann/.test(await A.p.innerText('.chat-n.ziel').catch(() => ''))));

  // Schutz: neuere Datei, beschädigte Datei
  pr('Alter Monat unverändert', dateien.get(DATEN + '2026-03.json').body === JSON.stringify(alt));
  pr('Tagessicherung angelegt', [...dateien.keys()].some((k) => k.startsWith(OBEN + '/Chat/Sicherung/' + MONAT)));
  const neu = monat(); neu.version = 2; legen(DATEN + MONAT + '.json', JSON.stringify(neu)); let vor = dateien.get(DATEN + MONAT + '.json').body;
  await senden(A.p, 'Alte App');
  pr('Neuere Datenversion wird nicht überschrieben', await bis(async () => /neueren App-Version/.test(await A.p.innerText('.chat-meldung'))) && dateien.get(DATEN + MONAT + '.json').body === vor);
  legen(DATEN + MONAT + '.json', '{"kaputt":true}');
  await senden(A.p, 'Noch eine');
  pr('Beschädigte Datei wird nicht überschrieben', await bis(async () => /beschädigt/.test(await A.p.innerText('.chat-meldung'))) && dateien.get(DATEN + MONAT + '.json').body === '{"kaputt":true}');
  legen(DATEN + MONAT + '.json', JSON.stringify({ ...neu, version: 1, zusatz: { bleibt: 1 } }));
  pr('Danach gehen beide wartenden Nachrichten raus', await bis(() => ['Alte App', 'Noch eine'].every((t) => monat().nachrichten.some((x) => x.text === t)), 14000));
  pr('Zusatzfelder bleiben', monat().zusatz?.bleibt === 1 && monat().nachrichten.length > neu.nachrichten.length);

  // Push: jede Nachricht einzeln, keine Pause; die Pause gilt nur für den Ersatzweg über Power Automate
  const meldungen = () => [...dateien].filter(([k]) => k.includes('/Meldungen/')).map(([, f]) => JSON.parse(f.body));
  pr('Ersatzweg: trotz mehrerer Nachrichten nur eine Meldungsdatei je Absender', meldungen().filter((m) => m.von === 'Peter').length === 1 && meldungen().length <= 2, meldungen());
  const G = await geraet('Peter', 'Pixel 7'), pushes = [], dateienVor = meldungen().length;
  await G.ctx.route('https://rueb-push.*.workers.dev/**', (r) => {
    const q = r.request(); if (q.method() === 'POST' && /\/senden$/.test(q.url())) pushes.push(JSON.parse(q.postData()));
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify({ an: ['Jana'], ok: 1, geraete: 1, stumm: [] }) });
  });
  await G.p.goto('http://localhost:8780/#chat'); await G.p.waitForSelector('.chat .chat-feld');
  for (const t of ['Push eins', 'Push zwei', 'Push drei']) { await senden(G.p, t); await bis(() => monat().nachrichten.some((x) => x.text === t)); await bis(() => pushes.some((x) => x.text === t), 4000); }
  pr('Drei Nachrichten hintereinander: drei Pushes', pushes.map((x) => x.text).join('|') === 'Push eins|Push zwei|Push drei', pushes);
  pr('Push nur an die andere Person, Titel ohne Zusatz', pushes.length === 3 && pushes.every((x) => x.an.join() === 'Jana' && x.art === 'chat.nachricht' && x.titel === 'Chat von Peter'), pushes);
  pr('Push angekommen: keine zusätzliche Meldungsdatei', meldungen().length === dateienVor, meldungen());
  pushes.length = 0; await G.ctx.unroute('https://graph.microsoft.com/**'); await G.ctx.route('https://graph.microsoft.com/**', (r) => r.abort());
  await senden(G.p, 'Stapel eins'); await senden(G.p, 'Stapel zwei'); await G.p.waitForTimeout(500);
  await G.ctx.unroute('https://graph.microsoft.com/**'); await G.ctx.route('https://graph.microsoft.com/**', graph);
  await bis(() => pushes.length > 0, 14000); await G.p.waitForTimeout(500);
  pr('Zusammen nachgetragen: ein Push mit Anzahl im Titel', pushes.length === 1 && pushes[0].titel === 'Chat von Peter (2 neue Nachrichten)' && pushes[0].text === 'Stapel zwei', pushes);
  await G.ctx.close();

  // Gerät ohne gewählte Person
  const O = await geraet('', 'Pixel 7'); await O.p.goto('http://localhost:8780/#chat');
  pr('Ohne Person: erst wählen, wer schreibt', await bis(async () => /Wer schreibt auf diesem Gerät/.test(await O.p.innerText('.chat'))));
  await O.p.click('[data-ich="Jana"]'); pr('Wahl gilt für das Gerät', (await O.p.evaluate(() => localStorage.getItem('rb.person'))) === '"Jana"');
  // App-Ordner nicht auffindbar: nichts anlegen
  const vorher = dateien.size, ord = new Set(ordner); ordner.clear(); ordner.add('Rüb');
  const X = await geraet('Peter', 'Pixel 7'); await X.p.goto('http://localhost:8780/#chat'); await X.p.waitForSelector('.chat .chat-feld'); await senden(X.p, 'Wohin?'); await X.p.waitForTimeout(1500);
  pr('App-Ordner fehlt: nichts angelegt, Nachricht wartet', ordner.size === 1 && dateien.size === vorher && /nicht gefunden/.test(await X.p.innerText('.chat-meldung')), await X.p.innerText('.chat-meldung'));
  ord.forEach((o) => ordner.add(o));
  pr('Seite nicht breiter als das Display', await A.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  pr('Nichts gelöscht', !loeschen.length, loeschen); pr('Anmeldung der Startseite unverändert (kein Schreibtoken gespeichert)', !(await A.p.evaluate(() => Object.values(localStorage).some((v) => v.includes('SCHREIB')))));
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC96 CHAT: BESTANDEN' : '\nC96 CHAT: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
