// C220: „Wer nutzt dieses Gerät?“ mit Handy und Laptop (Starthilfe und Mehr). Testserver auf 8780, Daten erfunden. BILDER=Ordner für Bilder.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 400)); } };
  const seite = async (opt, ls, hash = '#mehr') => {
    const ctx = await b.newContext({ locale: 'de-DE', serviceWorkers: 'block', ...opt }), abos = [], errs = [];
    await ctx.route((u) => u.hostname !== 'localhost', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
    await ctx.route('https://rueb-push.rueb-verwaltung.workers.dev/**', (r) => { if (r.request().url().endsWith('/abo')) abos.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '{"ok":true}' }); });
    await ctx.addInitScript((ls) => { if (sessionStorage.getItem('t')) return; sessionStorage.setItem('t', '1'); for (const k in ls) localStorage.setItem(k, JSON.stringify(ls[k])); }, { 'rb.token': { access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }, ...ls });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8780/' + hash); await p.waitForTimeout(900);
    return { ctx, p, abos, errs };
  };
  const gewaehlt = (p) => p.$$eval('#mehr [data-person][aria-pressed="true"]', (l) => l.map((x) => x.textContent));
  const speicher = (p) => p.evaluate(() => [localStorage.getItem('rb.person'), localStorage.getItem('rb.geraet')]);
  const fertig = { 'rb.starthilfeFertig': true };
  for (const breite of [320, 1280]) {
    const { ctx, p, errs } = await seite({ viewport: { width: breite, height: 800 } }, { ...fertig, 'rb.person': 'Peter' });
    for (const n of ['Peter', 'Jana']) for (const [g, t] of [['handy', 'Handy'], ['laptop', 'Laptop']]) {
      await p.click(`#mehr [data-person="${n}"][data-geraet="${g}"]`);
      const w = await gewaehlt(p), s = await speicher(p);
      pr(`${breite} px: ${n} · ${t}`, w.length === 1 && w[0] === `${n} · ${t}` && s[0] === `"${n}"` && s[1] === `"${g}"`, [w, s]);
    }
    const k = await p.$$eval('#mehr .geraet-wahl button', (l) => l.map((x) => { const r = x.getBoundingClientRect(); return { h: r.height, l: r.left, r: r.right, eng: x.scrollWidth > x.clientWidth, y: r.top }; }));
    pr(`${breite} px: vier Knöpfe in zwei Zeilen, groß genug, nichts abgeschnitten`, k.length === 4 && new Set(k.map((x) => x.y)).size === 2 && k.every((x) => x.h >= 44 && x.l >= 0 && x.r <= breite && !x.eng), k);
    pr(`${breite} px: „Handy“ steht nicht mehr in der Frage`, /Wer nutzt dieses Gerät\?/.test(await p.innerText('#mehr')) && !/dieses Handy/.test(await p.innerText('#mehr')));
    if (process.env.BILDER) await p.screenshot({ path: `${process.env.BILDER}/geraet-${breite}.png` });
    await p.reload(); await p.waitForTimeout(700); pr(`${breite} px: Wahl bleibt nach Neuladen`, (await gewaehlt(p))[0] === 'Jana · Laptop');
    pr(`${breite} px: keine JS-Fehler`, !errs.length, errs); await ctx.close();
  }
  // Altbestand: nur rb.person, Gerätetyp wird erkannt und nichts ungefragt gespeichert
  for (const [name, opt, soll] of [['Android', devices['Pixel 7'], 'Jana · Handy'], ['iPhone', devices['iPhone 13'], 'Jana · Handy'], ['Desktop', { viewport: { width: 1280, height: 800 } }, 'Jana · Laptop']]) {
    const { ctx, p } = await seite(opt, { ...fertig, 'rb.person': 'Jana' }), w = await gewaehlt(p);
    pr(`Altbestand ${name}: ${soll}`, w.length === 1 && w[0] === soll && (await speicher(p))[1] === null, w);
    await p.evaluate(() => personSetzen('Peter')); pr(`Altbestand ${name}: Wechsel aus dem Chat lässt den Gerätetyp`, (await speicher(p))[1] === null); await ctx.close();
  }
  { // Starthilfe
    const { ctx, p, errs } = await seite({ viewport: { width: 375, height: 800 } }, {}, '');
    pr('Starthilfe: vier Knöpfe, keiner vorgewählt', await p.locator('#start-hilfe [data-person]').count() === 4 && await p.locator('#start-hilfe [aria-pressed="true"]').count() === 0);
    if (process.env.BILDER) await p.locator('#start-hilfe').screenshot({ path: `${process.env.BILDER}/geraet-starthilfe.png` });
    await p.click('#start-hilfe [data-person="Jana"][data-geraet="laptop"]'); const s = await speicher(p);
    pr('Starthilfe: Auswahl gespeichert, Begrüßung passt', s[0] === '"Jana"' && s[1] === '"laptop"' && /Willkommen, Jana/.test(await p.innerText('#start-hilfe')), s);
    pr('Starthilfe: keine JS-Fehler', !errs.length, errs); await ctx.close();
  }
  { // Push: Name des Geräts
    const { ctx, p, abos } = await seite({ viewport: { width: 1280, height: 800 } }, { ...fertig, 'rb.person': 'Peter', 'rb.pushPerson': 'Peter' });
    await p.evaluate(() => { navigator.serviceWorker.getRegistration = async () => ({ pushManager: { getSubscription: async () => ({ endpoint: 'https://fcm.test/x', toJSON: () => ({ endpoint: 'https://fcm.test/x', keys: { p256dh: 'a', auth: 'b' } }) }) } }); });
    await p.click('#mehr [data-person="Peter"][data-geraet="laptop"]'); await p.waitForTimeout(1800);
    pr('Push an: Dienst kennt das Gerät als „Laptop“, Person unverändert', abos.length === 1 && abos[0].geraet === 'Laptop' && abos[0].person === 'Peter', abos);
    await ctx.close();
  }
  await b.close(); console.log(ok ? '\nNUTZER-GERÄT: BESTANDEN' : '\nNUTZER-GERÄT: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FEHL Abbruch', e.message); process.exit(1); });
