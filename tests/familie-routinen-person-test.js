const { chromium, devices } = require('playwright'); const fs = require('fs');
(async () => { const b = await chromium.launch(); let ok = true; const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; console.log('   ', i); } };
  const vs = JSON.stringify({ format: 'rueb-vorschlag', version: 1, sammlung: 'routinen', von: 'Test', titel: 'Test', eintraege: [{ text: 'Fasten', wann: 'mo', zeit: 'tag' }, { text: 'Schwarzkümmelöl', wann: 'taeglich', zeit: 'morgen' }] });
  let daten = { version: 1, listen: [], routinen: [{ id: 'j1', text: 'Yoga', wann: 'taeglich', zeit: 'morgen', person: 'Jana' }, { id: 'g1', text: 'Müll raus', wann: 'taeglich', zeit: 'abend', person: 'Familie' }], vertraege: [], darlehen: [], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], gesundheit: [] };
  async function lauf(person, schritte) { const ctx = await b.newContext({ ...devices['iPhone 13'] }); let et = 1, vorschlag = true;
    await ctx.route('https://graph.microsoft.com/**', async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('Eingang') && u.includes('children')) return json({ value: vorschlag ? [{ name: 'v.json', file: {}, '@microsoft.graph.downloadUrl': 'https://dl.test/v' }] : [] });
      if (u.includes('familie-daten.json') && m === 'GET') return json({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
      if (u.includes('familie-daten.json') && m === 'PUT') { daten = JSON.parse(r.request().postData()); et++; return json({ eTag: 'e' + et }); }
      if (m === 'DELETE') { vorschlag = false; return r.fulfill({ status: 204 }); }
      if (m === 'PUT') return json({ id: 'x' });
      return json({ value: [] }, u.includes('children') ? 200 : 404); });
    await ctx.route('https://dl.test/v', (r) => r.fulfill({ contentType: 'application/json', body: vs }));
    await ctx.route('https://dl.test/d', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
    await ctx.addInitScript((pp) => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', JSON.stringify(pp)); }, person);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/familie/#routinen'); await p.waitForTimeout(2500); const r = await schritte(p); pr(person + ' keine Fehler', !errs.length, errs); await ctx.close(); return r; }
  await lauf('Peter', async (p) => {
    const vor = await p.innerText('main'); pr('Peter sieht Janas Yoga nicht', !vor.includes('Yoga') && vor.includes('Müll raus'), vor.slice(0, 200));
    pr('Kein „(Arbeit)“ im Vorschlag', !vor.includes('(Arbeit)'));
    await p.click('.vorschlag button:has-text("bernehmen")'); await p.waitForTimeout(2000);
    pr('2 übernommen, alle Peter', daten.routinen.filter((x) => x.person === 'Peter').length === 2, daten.routinen.map((x) => x.person));
    await p.click('[data-routinen-ansicht="alle"]'); await p.waitForTimeout(300);
    pr('„Alle“ zeigt Yoga', (await p.innerText('main')).includes('Yoga'));
    await p.click('[data-routinen-ansicht="meine"]');
    await p.click('button.plus'); await p.waitForTimeout(500);
    pr('Neue Routine: Person vorbelegt Peter', (await p.$eval('dialog[open] #f-person', (e) => e.value).catch(() => '?')) === 'Peter');
    await p.keyboard.press('Escape');
    await p.screenshot({ path: 'routinen-peter.png' });
  });
  await lauf('Jana', async (p) => { const t = (await p.innerText('main')).split('Verwerfen').pop(); pr('Jana sieht Yoga, nicht Peters Fasten', t.includes('Yoga') && !t.includes('Schwarzkümmel'), t.slice(0, 200)); });
  await b.close(); console.log(ok ? 'ROUTINEN: BESTANDEN' : 'ROUTINEN: FEHLGESCHLAGEN'); })();
