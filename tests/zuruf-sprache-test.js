// Start: Testseite auf Port 8780 wie bei ordner-test.js, dann: node tests/zuruf-sprache-test.js
// C56: Zuruf per Sprache (Jana) → Kalender übernimmt → Startseite (Peter) zeigt Pinnwand und hakt ab
const { chromium, devices } = require('playwright');
const tag = new Date().toLocaleDateString('sv');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', info); } };
  let kal = { version: 1, termine: [], verlauf: [], export: null, aufgaben: [] }, etag = 0;
  const eingang = {}; const meldungen = []; let cockpit = null;
  const mk = async (person) => {
    const ctx = await b.newContext({ ...devices['iPhone 13'] });
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      const u = decodeURIComponent(r.request().url()); const m = r.request().method();
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('kalender-daten.json?')) return json({ eTag: 'e' + etag, '@microsoft.graph.downloadUrl': 'https://dl.test/k' });
      if (u.includes('kalender-daten.json:/content') && m === 'PUT') { kal = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
      if (u.includes('Kalender App/Eingang/') && m === 'PUT') { eingang[u.split('Eingang/')[1].split(':')[0]] = r.request().postData(); return json({ id: 'v' }); }
      if (u.includes('Kalender App/Eingang/') && m === 'DELETE') { delete eingang[u.split('Eingang/')[1]]; return r.fulfill({ status: 204 }); }
      if (u.includes('Kalender App/Eingang:/children')) return json({ value: Object.keys(eingang).map((n) => ({ name: n, file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/e/' + encodeURIComponent(n) })) });
      if (u.includes('Meldungen/') && m === 'PUT') { meldungen.push(JSON.parse(r.request().postData())); return json({ id: 'm' }); }
      if (u.includes('Cockpit/kalender.json') && m === 'PUT') { cockpit = JSON.parse(r.request().postData()); return json({ id: 'c' }); }
      if (u.includes('Rüb Cockpit:/children')) return json({ value: cockpit ? [{ name: 'kalender.json', file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/c' }] : [] });
      if (m === 'PUT') return json({ id: 'f' });
      if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
      return json({ id: 'x', folder: {} });
    });
    await ctx.route('https://dl.test/k', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(kal) }));
    await ctx.route('https://dl.test/c', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(cockpit) }));
    await ctx.route('https://dl.test/e/**', (r) => r.fulfill({ contentType: 'application/json', body: eingang[decodeURIComponent(r.request().url().split('/e/')[1])] || '{}' }));
    await ctx.addInitScript((person) => {
      const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 });
      for (const k of ['ka', 'fa', 'rb', 'se']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.person', JSON.stringify(person)); localStorage.setItem('rb.starthilfeFertig', 'true');
      localStorage.setItem('ka.export', '"0"');
    }, person);
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); return p;
  };

  // Jana spricht auf der Startseite
  const j = await mk('Jana');
  await j.goto('http://localhost:8780/'); await j.waitForTimeout(1500);
  const v = await j.evaluate(() => ['Sag Peter, bitte Müll rausbringen', 'sag jana sie soll morgen das Paket holen', 'Zuruf an Peter: Reifen wechseln', 'Morgen 10 Uhr Zahnarzt für Jana', 'Milch auf die Einkaufsliste'].map((t) => RB_SPRACHE.verstehen(t)));
  pruef('Verstehen „Sag Peter, …“', v[0].art === 'zuruf' && v[0].an === 'Peter' && v[0].sprache === 'Müll rausbringen', v[0]);
  pruef('Verstehen „sag jana sie soll morgen …“', v[1].art === 'zuruf' && v[1].an === 'Jana' && /^Morgen das Paket holen$/i.test(v[1].sprache), v[1]);
  pruef('Verstehen „Zuruf an Peter: …“', v[2].art === 'zuruf' && v[2].sprache === 'Reifen wechseln', v[2]);
  pruef('Andere Befehle unverändert', v[3].art === 'eintrag' && v[4].art === 'liste');
  await j.click('#rb-mikro'); await j.fill('#rb-text', 'Sag Peter, bitte Müll rausbringen'); await j.dispatchEvent('#rb-text', 'input'); await j.click('#rb-ok'); await j.waitForTimeout(1200);
  pruef('Mitteilung an Peter sofort beim Sprechen', meldungen.length === 1 && meldungen[0].an === 'Peter' && meldungen[0].von === 'Jana', meldungen);
  const datei = Object.values(eingang)[0]; const vor = datei && JSON.parse(datei);
  pruef('Vorschlag im Kalender-Eingang mit von=Jana', vor?.eintraege?.[0]?.zuruf === true && vor.eintraege[0].von === 'Jana' && vor.eintraege[0].person === 'Peter', vor);
  // Jana öffnet den Kalender: wird übernommen
  await j.goto('http://localhost:8780/kalender/#aufgaben'); await j.waitForTimeout(3000);
  const z = kal.aufgaben.find((a) => a.zuruf);
  pruef('Kalender: Zuruf-Aufgabe angelegt', z && z.titel === 'Müll rausbringen' && z.person === 'Peter' && z.von === 'Jana', kal.aufgaben);
  pruef('Kalender: keine zweite Mitteilung', meldungen.length === 1 && /Zuruf von Jana: Müll rausbringen/.test(meldungen[0].text), meldungen);
  pruef('Kalender: erscheint bei Jana unter „Meine Zurufe“', /Müll rausbringen/.test(await j.innerText('body')));
  pruef('Eingang geleert', Object.keys(eingang).length === 0, Object.keys(eingang));
  await j.waitForTimeout(5000);
  pruef('Cockpit-Übergabe enthält Zuruf', cockpit?.zurufe?.some((x) => x.titel === 'Müll rausbringen' && x.an === 'Peter' && x.von === 'Jana'), cockpit?.zurufe);

  // Peter auf der Startseite
  const pe = await mk('Peter');
  await pe.goto('http://localhost:8780/'); await pe.waitForTimeout(2000);
  pruef('Zuruf steht im Hinweis, ohne aufzuklappen (C237)', /1 Zuruf/.test(await pe.innerText('.h-zahlen')) && /Zuruf von Jana: Müll rausbringen/.test(await pe.innerText('.h-naechstes')));
  await pe.click('.hinweis > summary'); await pe.waitForTimeout(200);
  const pin = await pe.innerText('.g-pinnwand').catch(() => '');
  pruef('Startseite Peter: Pinnwand „Zurufe an dich“', /Zurufe an dich/i.test(pin) && /Müll rausbringen/.test(pin) && /von Jana/.test(pin), pin);
  await pe.screenshot({ path: '/tmp/c56-pinnwand.png' });
  await pe.click('.g-pinnwand [data-ab]'); await pe.waitForTimeout(1500);
  // C39: der Kalender übernimmt den Haken im Hintergrund; der Eingang ist nur noch Zwischenstation
  for (let i = 0; i < 100 && (kal.aufgaben.some((a) => a.id === z?.id) || Object.keys(eingang).length); i++) await pe.waitForTimeout(100);
  pruef('Abhaken auf der Startseite → im Kalender erledigt, Eingang leer', !!z && !kal.aufgaben.some((a) => a.id === z.id) && kal.archiv?.some((x) => x.ref === z.id && x.grund === 'erledigt') && !Object.keys(eingang).length, [kal.aufgaben, Object.keys(eingang)]);
  const j2 = await mk('Jana');
  pruef('Startseite Jana: keine Pinnwand (Zuruf ging an Peter)', !(await (async () => { await j2.goto('http://localhost:8780/'); await j2.waitForTimeout(1500); return j2.isVisible('.g-pinnwand'); })()));
  pruef('Keine JS-Fehler', !j.errs.length && !pe.errs.length && !j2.errs.length, [j.errs, pe.errs, j2.errs]);
  await b.close(); console.log(ok ? '\nC56: BESTANDEN' : '\nC56: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
