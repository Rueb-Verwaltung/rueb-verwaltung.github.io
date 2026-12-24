// C79: Push pro Person – Startseite (Gerät anmelden, iPhone-Hinweis, nicht eingerichtet) und Kalender (Meldung, Erinnerungsplan)
const { chromium, devices } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  const pushJs = fs.readFileSync(__dirname + '/../push.js', 'utf8');
  const konfiguriert = pushJs.replace(/url: "[^"]*",/, 'url: "https://push.worker.test",').replace(/vapid: "[^"]*",/, 'vapid: "BAAA",');
  const leer = pushJs.replace(/url: "[^"]*",/, 'url: "",').replace(/vapid: "[^"]*",/, 'vapid: "",');

  async function kontext(geraet, { eingerichtet = true, standalone = false } = {}) {
    const ctx = await b.newContext({ ...devices[geraet], locale: 'de-DE' });
    const anfragen = [], dateien = [];
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method();
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (m === 'PUT') { dateien.push(u); return json({ eTag: 'x', id: 'f' }); }
      if (u.endsWith('/$batch')) return json({ responses: [] });
      if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
      return json({ error: { code: 'itemNotFound' } }, 404);
    });
    await ctx.route('**/push.js*', (r) => r.fulfill({ contentType: 'application/javascript', body: eingerichtet ? konfiguriert : leer }));
    await ctx.route('https://push.worker.test/**', (r) => {
      anfragen.push({ pfad: new URL(r.request().url()).pathname, body: JSON.parse(r.request().postData() || 'null'), auth: r.request().headers().authorization });
      const pfad = new URL(r.request().url()).pathname;
      r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(pfad === '/senden' ? { ok: 1, geraete: 1 } : { ok: true }) });
    });
    await ctx.addInitScript(({ standalone }) => {
      const t = JSON.stringify({ access: 'tok', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rb', 'ka']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('rb.person', JSON.stringify('Jana')); localStorage.setItem('ka.ich', JSON.stringify('Jana')); localStorage.setItem('rb.starthilfeFertig', 'true');
      if (standalone) { Object.defineProperty(navigator, 'standalone', { get: () => true }); }
      let abo = null;
      window.Notification = class { static permission = 'default'; static requestPermission() { window.Notification.permission = 'granted'; return Promise.resolve('granted'); } };
      window.PushManager = window.PushManager || class {};
      PushManager.prototype.getSubscription = function () { return Promise.resolve(abo); };
      PushManager.prototype.subscribe = function (o) { window.__vapid = o.applicationServerKey && o.applicationServerKey.length; abo = { endpoint: 'https://fcm.test/x', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'p', auth: 'a' } }; }, unsubscribe() { abo = null; return Promise.resolve(true); } }; return Promise.resolve(abo); };
    }, { standalone });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    return { ctx, p, anfragen, dateien, errs };
  }
  const karte = (p) => p.$eval('#m-push', (x) => x.innerText).catch(() => '');

  // 1. Android: einschalten, Test, ausschalten
  let k = await kontext('Pixel 7');
  await k.p.goto('http://localhost:8780/#mehr'); await k.p.waitForTimeout(1500);
  pruef('Android: Karte bietet „Einschalten“ für Jana an', /Nachrichten für Jana/.test(await karte(k.p)) && !!(await k.p.$('#m-push-an')), await karte(k.p));
  await k.p.click('#m-push-an'); await k.p.waitForTimeout(800);
  const abo = k.anfragen.find((a) => a.pfad === '/abo');
  pruef('Gerät wird beim Push-Dienst für Jana angemeldet (mit Anmeldung)', abo && abo.body.person === 'Jana' && abo.body.abo.endpoint === 'https://fcm.test/x' && abo.auth === 'Bearer tok' && abo.body.geraet === 'Android', abo);
  pruef('Karte zeigt „An“ und Status', /An: Nachrichten für Jana/.test(await karte(k.p)) && /Push ist an/.test(await karte(k.p)), await karte(k.p));
  await k.p.click('#m-push-test'); await k.p.waitForTimeout(500);
  const test = k.anfragen.find((a) => a.pfad === '/senden');
  pruef('Testnachricht geht nur an Jana', test && JSON.stringify(test.body.an) === '["Jana"]' && /Testnachricht gesendet/.test(await karte(k.p)), { test, t: await karte(k.p) });
  await k.p.click('#m-push-aus'); await k.p.waitForTimeout(500);
  pruef('Ausschalten meldet das Gerät ab', k.anfragen.some((a) => a.pfad === '/abo/weg') && !!(await k.p.$('#m-push-an')));
  await k.p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c79-android.png' });
  pruef('Startseite: keine JS-Fehler', !k.errs.length, k.errs);

  // 2. Kalender: Meldung an Peter gezielt per Push, ohne Datei für Power Automate; Erinnerungsplan
  await k.p.goto('http://localhost:8780/kalender/#heute'); await k.p.waitForTimeout(2000);
  k.anfragen.length = 0; k.dateien.length = 0;
  await k.p.evaluate(() => melden(['Peter'], 'Bitte Paket abholen')); await k.p.waitForTimeout(500);
  const m = k.anfragen.find((a) => a.pfad === '/senden');
  pruef('Kalender: Meldung geht per Push an Peter, von Jana', m && JSON.stringify(m.body.an) === '["Peter"]' && m.body.titel === 'Bitte Paket abholen' && m.body.text === 'von Jana', m);
  pruef('Kalender: keine Meldungsdatei, wenn Push zugestellt', !k.dateien.some((u) => /Meldungen/.test(u)), k.dateien);
  const plan = await k.p.evaluate(() => pushPlan({ eintraege: [
    { id: 'a', art: 'termin', titel: 'Zahnarzt', datum: '2026-12-18', zeit: '10:00', ort: 'Praxis', erinnerung: '2026-12-18T08:30:00Z', person: 'Jana' },
    { id: 'b', art: 'aufgabe', titel: 'Müll', zeit: '19:00', erinnerung: '2026-12-18T18:00:00Z', person: 'Peter & Jana' },
    { id: 'c', art: 'termin', titel: 'ohne Uhrzeit', person: 'Peter' }] }));
  pruef('Erinnerungsplan: Person des Eintrags, „Peter & Jana“ an beide, ohne Uhrzeit nichts', plan.length === 2 && JSON.stringify(plan[0].an) === '["Jana"]' && plan[0].titel === '10:00 · Zahnarzt · Praxis' && plan[1].an.length === 2 && plan[0].beginn === new Date(2026, 11, 18, 10).toISOString() && plan[1].beginn === undefined, plan);
  k.anfragen.length = 0;
  await k.p.evaluate(() => { planZuletzt = { text: '', zeit: 0 }; exportBald(); }); await k.p.waitForTimeout(1500);
  pruef('Nach dem Sichern: Erinnerungen in gut einer Sekunde gemeldet, vor den Dateien', k.anfragen.filter((a) => a.pfad === '/plan').length === 1, k.anfragen);
  await k.p.evaluate(() => erinnerungenPlanen(cockpitDaten())); await k.p.waitForTimeout(300);
  pruef('Unveränderter Plan wird nicht doppelt gemeldet', k.anfragen.filter((a) => a.pfad === '/plan').length === 1, k.anfragen);
  pruef('Kalender: keine JS-Fehler', !k.errs.length, k.errs);
  await k.ctx.close();

  // 3. iPhone im Browser (nicht vom Home-Bildschirm): Hinweis statt Knopf
  k = await kontext('iPhone 13');
  await k.p.goto('http://localhost:8780/#mehr'); await k.p.waitForTimeout(1500);
  pruef('iPhone in Safari: Hinweis „Zum Home-Bildschirm“', /Home-Bildschirm/.test(await karte(k.p)) && !(await k.p.$('#m-push-an')), await karte(k.p));
  await k.ctx.close();
  // 4. iPhone vom Home-Bildschirm: Einschalten möglich, Gerät = iPhone
  k = await kontext('iPhone 13', { standalone: true });
  await k.p.goto('http://localhost:8780/#mehr'); await k.p.waitForTimeout(1500);
  await k.p.click('#m-push-an'); await k.p.waitForTimeout(800);
  const ia = k.anfragen.find((a) => a.pfad === '/abo');
  pruef('iPhone (Home-Bildschirm): Anmeldung als iPhone', ia && ia.body.geraet === 'iPhone', ia);
  await k.p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c79-iphone.png' });
  await k.ctx.close();

  // 5. Noch nicht eingerichtet: Hinweis, Kalender schreibt weiter die Datei für Power Automate
  k = await kontext('Pixel 7', { eingerichtet: false });
  await k.p.goto('http://localhost:8780/#mehr'); await k.p.waitForTimeout(1500);
  pruef('Nicht eingerichtet: Hinweis auf Power Automate', /Power Automate/.test(await karte(k.p)), await karte(k.p));
  await k.p.goto('http://localhost:8780/kalender/#heute'); await k.p.waitForTimeout(2000);
  k.dateien.length = 0;
  await k.p.evaluate(() => melden(['Peter'], 'Test')); await k.p.waitForTimeout(500);
  pruef('Nicht eingerichtet: Meldungsdatei wie bisher, kein Push-Aufruf', k.dateien.some((u) => /Meldungen/.test(u)) && !k.anfragen.length, { d: k.dateien, a: k.anfragen });
  await k.ctx.close();

  await b.close();
  console.log(ok ? '\nALLE OK' : '\nFEHLER');
  process.exit(ok ? 0 : 1);
})();
