// Start: Testseite auf Port 8780 wie bei ordner-test.js, dann: node tests/push-c174-test.js
// C174: Schieberegler je Modul und Unterpunkt – Startseite, Kennungen aus dem Kalender, kein Ersatz über Power Automate, Zuruf per Sprache
const { chromium, devices } = require('playwright');
const http = 'http://localhost:8780/';
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  async function kontext(geraet, ich, { thema } = {}) {
    const ctx = await b.newContext({ ...devices[geraet], locale: 'de-DE' });
    const k = { ctx, anfragen: [], dateien: [], errs: [], sendeAntwort: { ok: 1, geraete: 1, stumm: [] }, kaputt: false };
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method();
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (m === 'PUT') { k.dateien.push(u); return json({ eTag: 'x', id: 'f' }); }
      if (u.endsWith('/$batch')) return json({ responses: [] });
      if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
      return json({ error: { code: 'itemNotFound' } }, 404);
    });
    await ctx.route('https://rueb-push.*.workers.dev/**', (r) => {
      const kopf = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: kopf });
      const pfad = new URL(r.request().url()).pathname, body = JSON.parse(r.request().postData() || 'null');
      if (k.kaputt) return r.abort();
      k.anfragen.push({ pfad, body, zeit: Date.now() });
      r.fulfill({ status: 200, contentType: 'application/json', headers: kopf, body: JSON.stringify(pfad === '/senden' ? k.sendeAntwort : { ok: true }) });
    });
    await ctx.addInitScript(({ ich, thema }) => {
      const t = JSON.stringify({ access: 'tok', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const x of ['rb', 'ka', 'fa']) localStorage.setItem(x + '.token', t);
      localStorage.setItem('rb.person', JSON.stringify(ich)); localStorage.setItem('ka.ich', JSON.stringify(ich)); localStorage.setItem('rb.starthilfeFertig', 'true'); localStorage.setItem('rb.pushPerson', JSON.stringify(ich));
      Object.defineProperty(navigator, 'standalone', { get: () => true });
      window.Notification = class { static permission = 'granted'; static requestPermission() { return Promise.resolve('granted'); } };
      window.PushManager = window.PushManager || class {};
      const abo = { endpoint: 'https://fcm.test/x', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'p', auth: 'a' } }; }, unsubscribe() { return Promise.resolve(true); } };
      PushManager.prototype.getSubscription = () => Promise.resolve(abo);
    }, { ich, thema });
    k.p = await ctx.newPage(); if (thema) await k.p.emulateMedia({ colorScheme: thema });
    k.p.on('pageerror', (e) => k.errs.push(e.message));
    k.abos = () => k.anfragen.filter((a) => a.pfad === '/abo');
    k.warte = async (f, ms = 5000) => { const e = Date.now() + ms; while (!f() && Date.now() < e) await k.p.waitForTimeout(50); return f(); };
    return k;
  }
  const S = (k) => `[data-push="${k}"]`;

  // 1. Startseite
  let k = await kontext('Pixel 7', 'Peter'), p = k.p;
  await p.goto(http + '#mehr'); await p.waitForSelector(S('meldung'));
  const an = () => p.$$eval('[data-push]', (l) => l.map((x) => x.checked));
  pruef('Drei Hauptschalter, neun Unterpunkte, alle an, eingeklappt', (await an()).length === 12 && (await an()).every(Boolean) && !(await p.isVisible(S('meldung.zuruf'))), await an());
  pruef('Als Schalter vorgelesen (role=switch) mit Namen', await p.getByRole('switch', { name: 'Kalender-Erinnerungen', exact: true }).count() === 1);
  await p.click('[data-push-auf="meldung"]'); await p.click('[data-push-auf="erinnerung"]');
  await p.click(S('meldung.zuruf')); await p.click(S('erinnerung.muell')); await p.click(S('meldung.erledigt'));
  pruef('Zähler: 3 von 5 an', /3 von 5 an/.test(await p.textContent('[data-push-stand="meldung"]')));
  await p.waitForFunction(() => /Gespeichert/.test(document.querySelector('.push-info')?.textContent || ''), null, { timeout: 8000 });
  const letzte = k.abos().at(-1);
  pruef('Gespeichert beim Push-Dienst, je Person und Gerät', letzte.body.person === 'Peter' && letzte.body.abo.endpoint === 'https://fcm.test/x' && [...letzte.body.aus].sort().join() === 'erinnerung.muell,meldung.erledigt,meldung.zuruf', letzte);
  pruef('Schnelles Tippen gebündelt, Abstand mindestens 1 Sekunde', k.abos().length <= 2 && k.abos().every((a, i, l) => !i || a.zeit - l[i - 1].zeit >= 1000), k.abos().map((a) => a.zeit));
  const breite = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); pruef('Kein seitliches Überlaufen', breite[0] <= breite[1], breite);
  if (process.env.BILD) await (await p.$('#m-push')).screenshot({ path: process.env.BILD });
  await p.click(S('meldung'));
  pruef('Hauptschalter aus: Unterpunkte gesperrt, Stand „Aus“', await p.isDisabled(S('meldung.kommentar')) && (await p.textContent('[data-push-stand="meldung"]')) === 'Aus');
  await p.click(S('meldung'));
  pruef('Hauptschalter wieder an: Auswahl darunter bleibt', !(await p.isChecked(S('meldung.zuruf'))) && await p.isChecked(S('meldung.kommentar')));
  for (const x of ['aufgabe', 'termin', 'kommentar']) await p.click(S('meldung.' + x));
  const leer = await p.isChecked(S('meldung')); await p.click(S('meldung'));
  pruef('Alle Unterpunkte aus = Hauptschalter aus; wieder an schaltet alle an', !leer && (await p.textContent('[data-push-stand="meldung"]')) === 'Alle an');
  await k.warte(() => k.abos().at(-1).body.aus.join() === 'erinnerung.muell');
  k.kaputt = true; await p.click(S('chat'));
  await p.waitForFunction(() => /Noch nicht gespeichert/.test(document.querySelector('.push-info')?.textContent || ''), null, { timeout: 8000 });
  k.kaputt = false; k.anfragen.length = 0; await p.goto(http); await p.reload(); await k.warte(() => k.abos().length);
  pruef('Ohne Netz geändert: beim nächsten Öffnen nachgeholt', k.abos().at(-1)?.body.aus.includes('chat'), k.abos());
  await p.goto(http + '#mehr'); await p.reload(); await p.waitForSelector(S('chat'));
  pruef('Einstellung nach Neustart sichtbar', !(await p.isChecked(S('chat'))) && !(await p.isChecked(S('erinnerung.muell'))));
  await p.click('#m-push-test'); await k.warte(() => k.anfragen.some((a) => a.pfad === '/senden'));
  pruef('Testnachricht ohne Kennung, kommt also immer', !k.anfragen.find((a) => a.pfad === '/senden').body.art);

  // 2. Kalender: Kennungen, kein Ersatz über Power Automate, Hinweis beim Zuruf
  await p.goto(http + 'kalender/#aufgaben'); await p.waitForSelector('#zuruf-neu', { timeout: 10000 });
  // alle Hinweise mitschreiben: Beim ersten Öffnen im Monat ersetzt „Monatliche Sicherung“ sonst zufällig den geprüften Text
  await p.evaluate(() => { window.__hinweise = []; new MutationObserver(() => __hinweise.push(document.querySelector('#meldung').textContent)).observe(document.querySelector('#meldung'), { childList: true, characterData: true, subtree: true }); });
  const hinweise = () => p.evaluate(() => __hinweise.join(' | '));
  const meldungsdateien = () => k.dateien.filter((u) => /Meldungen\//.test(u)).length;
  const zuruf = async (text) => { k.anfragen.length = 0; await p.evaluate(() => { __hinweise.length = 0; }); await p.click('#zuruf-neu'); await p.fill('#z-text', text); await p.click('#zform button[type=submit]'); await k.warte(() => k.anfragen.some((a) => a.pfad === '/senden')); await p.waitForTimeout(300); return k.anfragen.find((a) => a.pfad === '/senden')?.body; };
  let z = await zuruf('Paket abholen');
  pruef('Zuruf trägt die Kennung, normaler Hinweis', z?.art === 'meldung.zuruf' && z.an.join() === 'Jana' && /Zuruf an Jana gesendet/.test(await hinweise()), { z, m: await hinweise() });
  k.sendeAntwort = { ok: 0, geraete: 0, stumm: ['Jana'] }; await zuruf('Brot mitbringen');
  pruef('Jana hat Zurufe abgeschaltet: Absender sieht es, keine Datei für Power Automate', /Jana hat Zuruf-Mitteilungen/.test(await hinweise()) && !meldungsdateien(), await hinweise());
  k.sendeAntwort = { ok: 0, geraete: 0, stumm: [] }; await zuruf('Ohne Gerät'); await k.warte(meldungsdateien, 2000);
  pruef('Kein Gerät angemeldet: weiter über Power Automate', meldungsdateien() === 1, k.dateien.slice(-3));
  const arten = await p.evaluate(() => {
    const e = (id, art, titel, bereich) => ({ id, art, titel, bereich, datum: '2026-12-28', zeit: '10:00', erinnerung: '2026-12-28T08:30:00Z', person: 'Peter' });
    return pushPlan({ eintraege: [e('a', 'termin', 'Zahnarzt'), e('b', 'aufgabe', 'Rechnung'), e('c', 'aufgabe', 'Restmüll rausstellen', 'Müll'), e('d', 'termin', 'Geburtstag Oma')] }).map((x) => x.art);
  });
  pruef('Erinnerungen: Termin, Aufgabe, Müll, Geburtstag getrennt', arten.join() === 'erinnerung.termin,erinnerung.aufgabe,erinnerung.muell,erinnerung.geburtstag', arten);
  const bekannt = await p.evaluate(() => RB_PUSH.arten.flatMap((g) => g.punkte.map(([x]) => x)));
  const quellen = await Promise.all(['kalender/app.js', 'kalender/kern.js', 'chat.js', 'sprachbefehl.js'].map(async (f) => (await (await fetch(http + f)).text()).match(/"(meldung|erinnerung|chat)\.[a-z]+"/g) || []));
  const benutzt = [...new Set([...quellen.flat().map((x) => x.slice(1, -1)), ...arten])];
  pruef('Jede verschickte Art hat einen Schalter und umgekehrt', benutzt.every((x) => bekannt.includes(x)) && bekannt.every((x) => benutzt.includes(x)), { benutzt, bekannt });
  pruef('Keine JS-Fehler', !k.errs.length, k.errs); await k.ctx.close();

  // 3. Zuruf per Sprache aus einem Modul ohne eigenes push.js (Familie)
  k = await kontext('iPhone 13', 'Jana', { thema: 'light' }); p = k.p;
  const sprich = async (text) => { k.anfragen.length = 0; k.dateien.length = 0; await p.click('#rb-mikro'); await p.fill('#rb-text', text); await p.waitForTimeout(500); await p.click('#rb-ok'); await k.warte(() => k.dateien.some((u) => /Eingang\//.test(u))); await p.waitForTimeout(300); return p.evaluate(() => document.body.innerText); };
  await p.goto(http + 'familie/#listen'); await p.waitForTimeout(1200);
  k.sendeAntwort = { ok: 1, geraete: 1, stumm: [] }; await sprich('sag Peter er soll Milch kaufen');
  z = k.anfragen.find((a) => a.pfad === '/senden')?.body;
  pruef('Sprach-Zuruf geht über den Push-Dienst nur an Peter, ohne Datei für Power Automate', z?.art === 'meldung.zuruf' && z.an.join() === 'Peter' && !meldungsdateien(), { z, d: k.dateien });
  k.sendeAntwort = { ok: 0, geraete: 0, stumm: ['Peter'] };
  pruef('Sprach-Zuruf: Hinweis, wenn Peter ihn abgeschaltet hat', /Peter hat Zuruf-Mitteilungen abgeschaltet/.test(await sprich('sag Peter er soll Brot kaufen')) && !meldungsdateien());
  await p.goto(http + '#mehr'); await p.waitForSelector(S('meldung')); await p.click('[data-push-auf="erinnerung"]'); await p.click(S('erinnerung.geburtstag'));
  if (process.env.BILD) await (await p.$('#m-push')).screenshot({ path: process.env.BILD.replace('.png', '-iphone.png') });
  pruef('iPhone: keine JS-Fehler', !k.errs.length, k.errs);
  await b.close();
  console.log(ok ? '\nALLE OK' : '\nFEHLER');
  process.exit(ok ? 0 : 1);
})();
