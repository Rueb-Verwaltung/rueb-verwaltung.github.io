// C60 Sprachsteuerung Stufe 2: Tag vorlesen, Kalender verschieben/löschen (mit Bestätigung), Familie-Routine, Büro „Post … erledigt“
const { chromium, devices } = require('playwright');
const iso = (d) => d.toLocaleDateString('sv');
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const naechster = (wt) => { const d = new Date(); d.setDate(d.getDate() + ((wt - d.getDay() + 7) % 7)); return iso(d); };
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  const tok = () => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'fa', 'rb', 'se', 'rc']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.ich', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true'); };

  // 1. Verstehen
  let ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' }); await ctx.addInitScript(tok);
  await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  let p = await ctx.newPage(); let errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(1200);
  const v = await p.evaluate(() => { const f = (t) => RB_SPRACHE.verstehen(t); return {
    fr: f('Was ist am Freitag?'), dat: f('Was steht am 24. Dezember an?'), ueber: f('Was ist übermorgen?'),
    vs: f('Verschiebe Zahnarzt auf Freitag 10 Uhr'), vs2: f('Elternabend auf morgen um 19:30 verschieben'), vs3: f('Verschiebe den Termin Friseur auf 15 Uhr'),
    l1: f('Lösche Termin Zahnarzt'), l2: f('Termin Elternabend absagen'), l3: f('Sag den Friseur ab'),
    t1: f('Lösche Aufgabe Zahnarzt'), t2: f('Verschiebe die Aufgabe Zahnarzt auf morgen'), t3: f('Sag die Aufgabe Zahnarzt ab'), t4: f('Aufgabe Zahnarzt löschen'), t5: f('Termin Friseur auf morgen verschieben'), t6: f('Lösche den Eintrag Zahnarzt'), t7: f('Verschiebe Terminplan auf morgen'),
    r1: f('Neue Routine jeden Montag Altpapier'), r2: f('Routine abends Zähne putzen'), r3: f('Neue Routine am Monatsanfang Konten prüfen'),
    p1: f('Post von Stadtwerke erledigt'), p2: f('Archiviere die Mail von Telekom'),
    alt: ['Steuer erledigt', 'Was steht morgen an?', 'Sag Jana, Brot holen', 'Morgen 10 Uhr Zahnarzt', 'Hake Müll ab'].map((t) => f(t).art) }; });
  pruef('„Was ist am Freitag?“ → Tag', v.fr.art === 'vorlesen' && v.fr.wann.tag === naechster(5), v.fr);
  pruef('Datum und übermorgen', /-12-24$/.test(v.dat.wann.tag) && v.ueber.wann.tag === plus(2), [v.dat, v.ueber]);
  pruef('Verschieben: Titel, Tag, Uhrzeit', v.vs.art === 'verschieben' && v.vs.titel === 'Zahnarzt' && v.vs.datum === naechster(5) && v.vs.zeit === '10:00', v.vs);
  pruef('Verschieben „… verschieben“ mit 19:30', v.vs2.titel === 'Elternabend' && v.vs2.datum === plus(1) && v.vs2.zeit === '19:30', v.vs2);
  pruef('Verschieben nur Uhrzeit', v.vs3.titel === 'Friseur' && !v.vs3.datum && v.vs3.zeit === '15:00', v.vs3);
  pruef('Löschen in drei Formen', [v.l1, v.l2, v.l3].every((x) => x.art === 'loeschen') && v.l1.titel === 'Zahnarzt' && v.l2.titel === 'Elternabend' && v.l3.titel === 'Friseur', [v.l1, v.l2, v.l3]);
  pruef('C262: gesagter Typ geht mit', v.l1.typ === 'termin' && v.l2.typ === 'termin' && v.t5.typ === 'termin' && v.t5.titel === 'Friseur' && [v.t1, v.t2, v.t3, v.t4].every((x) => x.typ === 'aufgabe' && x.titel === 'Zahnarzt') && /^Aufgabe „Zahnarzt“ löschen/.test(v.t1.text), [v.t1, v.t2, v.t3, v.t4, v.t5]);
  pruef('C262: ohne Angabe kein Typ', [v.l3, v.vs, v.t6, v.t7].every((x) => x.typ === '') && v.t7.titel === 'Terminplan', [v.l3, v.vs, v.t6, v.t7]);
  pruef('Routinen: Wochentag, Tageszeit, Monatsanfang', v.r1.routine === 'Altpapier' && v.r1.wann === 'mo' && v.r2.routine === 'Zähne putzen' && v.r2.zeit === 'abend' && v.r2.wann === 'taeglich' && v.r3.wann === 'monatsanfang' && v.r3.routine === 'Konten prüfen', [v.r1, v.r2, v.r3]);
  pruef('Post erledigt', v.p1.art === 'posterledigt' && v.p1.suche === 'Stadtwerke' && v.p2.suche === 'Telekom', [v.p1, v.p2]);
  pruef('Bisherige Befehle unverändert', v.alt.join() === 'abhaken,vorlesen,zuruf,eintrag,abhaken', v.alt);
  const t = await p.evaluate(([a, c]) => { const d = [{ eintraege: [{ titel: 'Zahnarzt', datum: a, zeit: '09:00', person: 'Peter' }, { titel: 'Yoga', datum: a, person: 'Jana' }] }];
    return [RB_SPRACHE.tagesText(d, 'Peter', null, { tag: a }), RB_SPRACHE.tagesText(d, 'Peter', null, { tag: c })]; }, [plus(3), plus(20)]);
  pruef('Tag vorgelesen, ohne Janas Termin', /^Am \w+, \d\d\.\d\d\. steht eine Sache an\. 9 Uhr: Zahnarzt\.$/.test(t[0]), t[0]);
  pruef('Über 14 Tage: ehrlicher Hinweis', /nur die nächsten 14 Tage/.test(t[1]), t[1]);
  pruef('Startseite ohne Fehler', !errs.length, errs); await ctx.close();

  // 2. Kalender: verschieben öffnet Eintrag mit neuem Datum, speichert erst nach „Sichern“; löschen fragt
  const kal = { version: 1, termine: [{ id: 't1', titel: 'Zahnarzt Dr. Huber', datum: plus(2), zeit: '09:00', person: 'Peter' }], aufgaben: [], verlauf: [], export: { monat: new Date().toISOString().slice(0, 7), zeit: new Date().toISOString() } };
  const kalLauf = async (auftrag) => {
    ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' }); await ctx.addInitScript(tok);
    await ctx.addInitScript((a) => { a.zeit = Date.now(); sessionStorage.setItem('rb.auftrag', JSON.stringify(a)); localStorage.setItem('ka.export', '"0"'); }, auftrag);
    let gespeichert = null, et = 1;
    await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('kalender-daten.json?')) return json({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
      if (u.includes('kalender-daten.json') && m === 'PUT') { gespeichert = JSON.parse(r.request().postData()); et++; return json({ eTag: 'e' + et }); }
      if (m === 'PUT') return json({ id: 'f' });
      if (u.includes('/children')) return json({ value: [] });
      return json({}, 404); });
    await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
    p = await ctx.newPage(); errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(2200);
    return { ctx, p, errs, gesp: () => gespeichert };
  };
  let k = await kalLauf({ modul: 'kalender', art: 'verschieben', titel: 'Zahnarzt', datum: naechster(5) === plus(0) ? plus(7) : naechster(5), uhrzeit: '10:00' });
  const ziel = naechster(5) === plus(0) ? plus(7) : naechster(5);
  pruef('Kalender: Eintrag offen mit neuem Datum/Uhrzeit', await k.p.inputValue('#e-datum') === ziel && await k.p.inputValue('#e-von') === '10:00' && await k.p.inputValue('#e-titel') === 'Zahnarzt Dr. Huber', [await k.p.inputValue('#e-datum').catch(() => '-'), await k.p.inputValue('#e-von').catch(() => '-')]);
  pruef('Kalender: noch nichts gespeichert', !k.gesp() || k.gesp().termine[0].datum === plus(2), k.gesp()?.termine);
  await k.p.click('#dlg button[type=submit]'); await k.p.waitForTimeout(1500);
  pruef('Kalender: nach Sichern verschoben', k.gesp() && k.gesp().termine[0].datum === ziel && k.gesp().termine[0].zeit === '10:00', k.gesp()?.termine);
  pruef('Kalender ohne Fehler', !k.errs.length, k.errs); await k.ctx.close();
  k = await kalLauf({ modul: 'kalender', art: 'loeschen', titel: 'Zahnarzt' });
  pruef('Kalender: Löschen fragt nach (C131: archiviert)', await k.p.isVisible('#dlg2[open]') && /Archivieren\?/.test(await k.p.innerText('#dlg2')), await k.p.innerText('body').catch(() => '').then((x) => x.slice(0, 200)));
  pruef('Kalender: ohne Ja nichts gelöscht', !k.gesp() || k.gesp().termine.length === 1, k.gesp());
  await k.ctx.close();
  k = await kalLauf({ modul: 'kalender', art: 'verschieben', titel: 'Steuerberater', datum: plus(1) });
  pruef('Kalender: nicht gefunden → Hinweis', /nicht gefunden/.test(await k.p.innerText('#meldung').catch(() => '')), await k.p.innerText('#meldung').catch(() => ''));
  await k.ctx.close();

  // 3. Familie: Routine-Formular vorausgefüllt
  ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' }); await ctx.addInitScript(tok);
  await ctx.addInitScript(() => sessionStorage.setItem('rb.auftrag', JSON.stringify({ modul: 'familie', art: 'routine', text: 'Altpapier', wann: 'mo', tageszeit: 'abend', zeit: Date.now() })));
  let fam = { version: 1, listen: [], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [] };
  await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('familie-daten.json') && m === 'GET') return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/f' });
    if (u.includes('familie-daten.json') && m === 'PUT') { fam = JSON.parse(r.request().postData()); return json({ eTag: 'e2' }); }
    if (m === 'PUT') return json({ id: 'x' });
    return json({ value: [] }, u.includes('children') ? 200 : 404); });
  await ctx.route('https://dl.test/f', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(fam) }));
  p = await ctx.newPage(); errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#routinen'); await p.waitForTimeout(2200);
  pruef('Familie: Formular vorausgefüllt', await p.inputValue('#f-text').catch(() => '') === 'Altpapier' && await p.inputValue('#f-wann').catch(() => '') === 'mo' && await p.inputValue('#f-person').catch(() => '') === 'Peter', [await p.inputValue('#f-text').catch(() => '-'), await p.inputValue('#f-wann').catch(() => '-')]);
  pruef('Familie: noch nichts gespeichert', !fam.routinen.length);
  await p.click('dialog[open] button[type=submit]'); await p.waitForTimeout(1500);
  pruef('Familie: nach Sichern angelegt', fam.routinen.length === 1 && fam.routinen[0].wann === 'mo' && fam.routinen[0].zeit === 'abend' && fam.routinen[0].person === 'Peter', fam.routinen);
  pruef('Familie ohne Fehler', !errs.length, errs); await ctx.close();

  // 4. Büro: Post erledigt → Rückfrage → archiviert; mehrere Treffer → gefiltert
  const buero = async (suche) => {
    ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' }); await ctx.addInitScript(tok);
    await ctx.addInitScript((s) => sessionStorage.setItem('rb.auftrag', JSON.stringify({ modul: 'buero', art: 'posterledigt', suche: s, zeit: Date.now() })), suche);
    const calls = [];
    const mails = [{ id: 'M1', subject: 'Rechnung Strom', from: { emailAddress: { name: 'Stadtwerke', address: 'r@stadtwerke.test' } }, receivedDateTime: new Date().toISOString(), isRead: true },
      { id: 'M2', subject: 'Angebot', from: { emailAddress: { name: 'Telekom', address: 'a@telekom.test' } }, receivedDateTime: new Date().toISOString(), isRead: true },
      { id: 'M3', subject: 'Rechnung', from: { emailAddress: { name: 'Telekom', address: 'r@telekom.test' } }, receivedDateTime: new Date().toISOString(), isRead: true }];
    await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('mailFolders/inbox/messages')) return json({ value: mails });
      if (u.includes('/move')) { calls.push(u); return json({ id: 'n' }); }
      return json({ value: [] }, u.includes('?') ? 404 : 200); });
    p = await ctx.newPage(); errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForTimeout(2500);
    return { calls };
  };
  let r1 = await buero('Stadtwerke');
  pruef('Büro: Rückfrage vor dem Archivieren', /E-Mail archivieren\?/.test(await p.innerText('body')) && !r1.calls.length);
  await p.click('dialog[open] button:has-text("Archivieren")'); await p.waitForTimeout(900);
  pruef('Büro: nach Ja archiviert', r1.calls.some((u) => u.includes('M1/move')), r1.calls);
  pruef('Büro ohne Fehler', !errs.length, errs); await ctx.close();
  r1 = await buero('Telekom');
  pruef('Büro: mehrere Treffer → Liste gefiltert, nichts archiviert', await p.inputValue('#rb-suche') === 'Telekom' && (await p.$$eval('.post-liste li[data-such]:not([hidden])', (l) => l.length)) === 2 && !r1.calls.length);
  await ctx.close();
  await b.close(); console.log(ok ? '\nC60: BESTANDEN' : '\nC60: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
