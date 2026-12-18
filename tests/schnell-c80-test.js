// C80: Schnellzugriff – eigene Symbole je Bereich (Manifest, Symbol, Titel), Einkaufsliste direkt, Karte unter Mehr, Kurzbefehle
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('    ', JSON.stringify(i).slice(0, 600)); } };
  const daten = { version: 1, listen: [{ id: 'l1', name: 'Einkauf', punkte: [{ id: 'p1', text: 'Milch' }] }, { id: 'l2', name: 'Packliste Urlaub', punkte: [{ id: 'p2', text: 'Pässe' }] }], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], maengel: [] };
  const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8780' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData() || '{"requests":[]}').requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('familie-daten.json') && m === 'GET') return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
    if (m === 'PUT') return json({ id: 'x', eTag: 'x' });
    return json({ value: [] }, u.includes('children') ? 200 : 404);
  });
  await ctx.route('https://dl.test/d', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rb', 'ka', 'fa', 'se', 'rc']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('rb.starthilfeFertig', 'true');
    window.SpeechRecognition = class { start() { window.__mikro = true; } stop() { this.onend?.(); } }; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));

  // 1. Jeder Schnellzugriff: eigenes Manifest, Symbol, Titel; Manifest gültig (start_url im scope, Symbole vorhanden)
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(800);
  const liste = await p.evaluate(() => window.RB_SCHNELL);
  pr('Sechs Schnellzugriffe definiert', liste.length === 6 && liste.map((x) => x.id).join() === 'einkauf,aufgaben,kalender,sprechen,post,realcash', liste.map((x) => x.id));
  for (const s of liste) {
    await p.goto('http://localhost:8780' + s.url); await p.waitForTimeout(1200);
    const k = await p.evaluate(() => ({ man: document.querySelector('link[rel=manifest]').getAttribute('href'), apple: document.querySelector('link[rel=apple-touch-icon]').getAttribute('href'), titel: document.title, meta: document.querySelector('meta[name=apple-mobile-web-app-title]')?.content, hash: location.hash, such: location.search, mikro: !!window.__mikro }));
    const man = JSON.parse(fs.readFileSync(__dirname + '/../s/' + s.id + '.webmanifest', 'utf8'));
    const bilder = man.icons.every((i) => fs.existsSync(__dirname + '/..' + i.src)) && fs.existsSync(__dirname + '/../s/' + s.id + '-180.png');
    pr(`${s.name}: eigenes Symbol, Titel, Manifest (Start im Bereich ${s.hash})`, k.man === '/s/' + s.id + '.webmanifest' && k.apple === '/s/' + s.id + '-180.png' && k.titel === s.name && k.meta === s.name
      && (s.id === 'sprechen' ? k.hash === '' && k.such === '?app=sprechen' && k.mikro : k.hash === s.hash) && man.start_url === s.url && man.start_url.startsWith(man.scope) && man.id === '/s/' + s.id && bilder, { k, man });
  }
  // 2. Ohne ?app bleibt alles wie bisher
  await p.goto('http://localhost:8780/kalender/#aufgaben'); await p.waitForTimeout(1000);
  pr('Ohne Schnellzugriff: normales Kalender-Manifest', (await p.getAttribute('link[rel=manifest]', 'href')) === 'manifest.webmanifest');
  // 3. Einkaufsliste direkt
  await p.goto('http://localhost:8780/familie/?app=einkauf#listen/Einkauf'); await p.waitForTimeout(2500);
  let t = await p.innerText('main');
  pr('Einkauf öffnet nur die Einkaufsliste, mit Weg zu allen Listen', /Einkauf/.test(t) && /Milch/.test(t) && !/Pässe/.test(t) && /Alle Listen/.test(t), t.slice(0, 300));
  await p.fill('form[data-neu-punkt="l1"] input', 'Brot'); await p.press('form[data-neu-punkt="l1"] input', 'Enter'); await p.waitForTimeout(1200);
  pr('Hinzufügen in der Einkaufsliste funktioniert', /Brot/.test(await p.innerText('main')));
  await p.click('.karten-link'); await p.waitForTimeout(800);
  t = await p.innerText('main');
  pr('„Alle Listen“ zeigt wieder alle Listen', /Pässe/.test(t) && /Milch/.test(t), t.slice(0, 300));
  await p.goto('http://localhost:8780/familie/#listen/Baumarkt'); await p.waitForTimeout(2000);
  pr('Unbekannte Liste: Hinweis statt leerer Seite', /Liste „Baumarkt“ gibt es noch nicht/.test(await p.innerText('main')));
  // 4. Karte unter Mehr (Android)
  await p.goto('http://localhost:8780/#mehr'); await p.waitForTimeout(1500);
  const karte = await p.innerText('#m-schnell');
  pr('Mehr: Karte mit 6 Symbolen und Android-Anleitung (lange drücken)', (await p.$$('#m-schnell li img')).length === 6 && /lange drücken/.test(karte), karte);
  await p.click('[data-schnell-kopie="/familie/?app=einkauf#listen/Einkauf"]'); await p.waitForTimeout(300);
  const kopiert = await p.evaluate(() => navigator.clipboard.readText());
  pr('„Link kopieren“ legt die volle Adresse ab', kopiert === 'http://localhost:8780/familie/?app=einkauf#listen/Einkauf', kopiert);
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c80-mehr.png', fullPage: false });
  await p.evaluate(() => document.querySelector('#m-schnell').scrollIntoView()); await p.waitForTimeout(200);
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c80-karte.png' });
  // 5. Kurzbefehle der Haupt-App (Android lange drücken): die sechs zuerst, mit eigenen Symbolen
  const m = JSON.parse(fs.readFileSync(__dirname + '/../manifest.webmanifest', 'utf8'));
  pr('Kurzbefehle: Einkauf, Aufgaben, Kalender, Sprechen zuerst, je eigenes Symbol', m.shortcuts.slice(0, 4).map((x) => x.short_name).join() === 'Einkauf,Aufgaben,Kalender,Sprechen' && m.shortcuts.length <= 10 && m.shortcuts.slice(0, 6).every((x) => /^s\//.test(x.icons[0].src)), m.shortcuts.map((x) => x.short_name));
  pr('Keine JS-Fehler', !errs.length, errs);
  await ctx.close();
  // 6. iPhone (installiert): Anleitung über Safari
  const ic = await b.newContext({ ...devices['iPhone 13'] });
  await ic.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { get: () => true }); localStorage.setItem('rb.starthilfeFertig', 'true'); });
  const ip = await ic.newPage(); await ip.goto('http://localhost:8780/#mehr'); await ip.waitForTimeout(1200);
  pr('iPhone-App: Anleitung „Link kopieren → Safari → Zum Home-Bildschirm“', /Safari öffnen.*Zum Home-Bildschirm/.test(await ip.innerText('#m-schnell')));
  await ic.close(); await b.close();
  console.log(ok ? '\nALLE OK' : '\nFEHLER'); process.exit(ok ? 0 : 1);
})();
