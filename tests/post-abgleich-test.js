// C116: Büro › Post bleibt mit Outlook identisch (ganzer Posteingang, Abgleich jede Minute und beim Zurückkehren).
// Start: Testserver auf 8780, dann node tests/post-abgleich-test.js
const { chromium } = require('playwright');

(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 500)); } };
  const mail = (i, extra = {}) => ({ id: 'M' + i, subject: 'Betreff ' + i, from: { emailAddress: { name: 'Absender ' + i, address: `a${i}@x.test` } }, receivedDateTime: new Date(Date.UTC(2026, 11, 19, 12) - i * 3600e3).toISOString(), isRead: true, hasAttachments: false, categories: [], bodyPreview: 'Text ' + i, ...extra });
  let postfach = Array.from({ length: 150 }, (_, i) => mail(i + 1));
  let abrufe = 0; const schreib = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (m !== 'GET' && !u.includes('/drive/')) schreib.push(m + ' ' + u);   // Postfach: nur lesen
    if (u.includes('/mailFolders/inbox/messages')) {
      const skip = +(/\$skip=(\d+)/.exec(u)?.[1] || 0); if (!skip) abrufe++;
      const seite = postfach.slice(skip, skip + 100);
      return json({ value: seite, ...(skip + 100 < postfach.length ? { '@odata.nextLink': `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=100&$skip=${skip + 100}` } : {}) });
    }
    const js = /\/([\w-]+)\.json\?/.exec(u); if (js && m === 'GET') return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/' + js[1] });
    if (u.includes('/children')) return json({ value: [] });
    if (/root:\/[^?:]+\?/.test(u) && m === 'GET') return json({ id: 'O', name: 'x', folder: {} });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(r.request().url().endsWith('/vorschlaege') ? { version: 1, ordner: [], vorschlaege: [] } : { version: 1, testmodus: false, todos: {} }) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 36000e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); localStorage.setItem('se.postOrdner', JSON.stringify('eingang')); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install();
  await p.goto('http://localhost:8780/scan-eingang/#post'); await p.clock.runFor(4000); await p.waitForTimeout(500);
  const anzahl = () => p.locator('.post-liste li:not(.post-gruppe)').count();
  pruef('Ganzer Posteingang (150 Mails über 2 Seiten)', (await anzahl()) === 150, await anzahl());
  pruef('Stand des Abgleichs sichtbar', /Abgeglichen mit Outlook um/.test(await p.innerText('#post-stand').catch(() => '')));
  // Suche setzen, scrollen
  await p.fill('#post-suche', 'absender 1'); await p.waitForTimeout(100);
  const sichtbarVorher = await p.locator('.post-liste li:not(.post-gruppe):not([hidden])').count();
  // In Outlook: neue Mail, eine gelesen markiert, eine gelöscht
  postfach = [mail(0, { subject: 'Neu aus Outlook', isRead: false, from: { emailAddress: { name: 'Absender 1 neu', address: 'n@x.test' } } }), ...postfach.filter((x) => x.id !== 'M2')];
  postfach[3] = { ...postfach[3], isRead: false };
  const vor = abrufe;
  await p.clock.runFor(61000); await p.waitForTimeout(800);
  pruef('Abgleich nach einer Minute', abrufe === vor + 1, { vor, abrufe });
  pruef('Neue Mail erscheint, gelöschte verschwindet', (await p.locator('[data-mail="M0"]').count()) === 1 && (await p.locator('[data-mail="M2"]').count()) === 0);
  pruef('Gelesen-Status aus Outlook übernommen', (await p.locator(`[data-mail="${postfach[3].id}"].ungelesen`).count()) === 1);
  pruef('Suche bleibt erhalten', (await p.inputValue('#post-suche')) === 'absender 1' && (await p.locator('.post-liste li:not(.post-gruppe):not([hidden])').count()) === sichtbarVorher + 1, sichtbarVorher);
  // Unverändert → kein Neuzeichnen nötig, aber Abruf
  const v2 = abrufe; await p.clock.runFor(61000); await p.waitForTimeout(500);
  pruef('Jede Minute erneut abgeglichen', abrufe === v2 + 1);
  // App im Hintergrund: kein Abruf
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); });
  const v3 = abrufe; await p.clock.runFor(180000); await p.waitForTimeout(300);
  pruef('Im Hintergrund kein Abruf', abrufe === v3, { v3, abrufe });
  // Zurückkehren: sofort abgleichen
  postfach = [mail(-1, { subject: 'Beim Zurückkehren' }), ...postfach];
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.clock.runFor(1000); await p.waitForTimeout(800);
  pruef('Beim Zurückkehren sofort abgeglichen', (await p.locator('[data-mail="M-1"]').count()) === 1);
  pruef('Abgleich verändert im Postfach nichts', schreib.length === 0, schreib);
  pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'POST-ABGLEICH: alles OK' : 'POST-ABGLEICH: FEHLER'); process.exit(ok ? 0 : 1);
})();
