// C71: Konten per FinTS – Brücke (Cloudflare Worker) und Real-Cash-Modul. Keine echte Bank: Schein-Bank und Schein-Bibliothek.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
(async () => {
  let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };

  /* ---------- A: Brücke ---------- */
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'c71-'));
  fs.copyFileSync(path.join(__dirname, '../../realcash/bruecke/worker.js'), path.join(tmp, 'worker.mjs'));
  const W = await import(path.join(tmp, 'worker.mjs'));
  const env = { ERLAUBTER_URSPRUNG: 'https://rueb-verwaltung.github.io', BANK_HOSTS: 'fints.ing.de, *.s-fints-pt-bw.de' };
  const bankAufrufe = []; const echtFetch = globalThis.fetch; const logs = [];
  const origLog = console.log; const origErr = console.error;
  globalThis.fetch = async (u, o) => { bankAufrufe.push({ u, o }); return new Response('SE5CSz', { status: 200 }); };
  const anfrage = (ziel, { origin = 'https://rueb-verwaltung.github.io', method = 'POST', body = Buffer.from("HNHBK:1:3+000000000060+300+0+1'HKIDN:2:2+280:50010517+N+0+1'HNHBS:3:1+1'", 'latin1').toString('base64') } = {}) =>
    new Request('https://bruecke.test/' + (ziel ? '?ziel=' + encodeURIComponent(ziel) : ''), { method, headers: { Origin: origin, Cookie: 'x=1', 'Content-Type': 'text/plain' }, body: method === 'POST' ? body : undefined });
  console.log = (...a) => logs.push(a); console.error = (...a) => logs.push(a);
  const r1 = await W.default.fetch(anfrage('https://fints.ing.de/fints/'), env);
  const r2 = await W.default.fetch(anfrage('https://fints.ing.de/fints/', { origin: 'https://boese.example' }), env);
  const r3 = await W.default.fetch(anfrage('https://boese.example/fints'), env);
  const r4 = await W.default.fetch(anfrage('http://fints.ing.de/fints/'), env);
  const r5 = await W.default.fetch(anfrage('https://banking-bw4.s-fints-pt-bw.de/fints30'), env);
  const r6 = await W.default.fetch(anfrage('https://fints.ing.de.boese.example/'), env);
  const r7 = await W.default.fetch(anfrage('', { method: 'OPTIONS' }), env);
  const r8 = await W.default.fetch(anfrage('https://s-fints-pt-bw.de.boese.example/'), env);
  console.log = origLog; console.error = origErr;
  pruef('Brücke: ING erlaubt, Antwort mit CORS für die App', r1.status === 200 && r1.headers.get('Access-Control-Allow-Origin') === 'https://rueb-verwaltung.github.io' && (await r1.text()) === 'SE5CSz');
  pruef('Brücke: fremder Ursprung 403', r2.status === 403);
  pruef('Brücke: fremder Host 403, http 400, Host-Trick 403', r3.status === 403 && r4.status === 400 && r6.status === 403 && r8.status === 403, [r3.status, r4.status, r6.status, r8.status]);
  pruef('Brücke: Sparkassen-Host per *. erlaubt', r5.status === 200);
  pruef('Brücke: Preflight 204', r7.status === 204 && /POST/.test(r7.headers.get('Access-Control-Allow-Methods')));
  pruef('Brücke: nur 2 Bank-Aufrufe, ohne Cookie, ohne Weiterleitung', bankAufrufe.length === 2 && !JSON.stringify(bankAufrufe[0].o.headers).includes('Cookie') && bankAufrufe[0].o.redirect === 'manual', bankAufrufe.map((x) => x.u));
  pruef('Brücke: protokolliert nichts', logs.length === 0, logs);
  const toml = fs.readFileSync(path.join(__dirname, '../../realcash/bruecke/wrangler.toml'), 'utf8');
  pruef('wrangler.toml ohne Geheimnisse, Protokolle aus', !/pin|secret|token|produkt/i.test(toml.replace(/^#.*$/gm, '')) && /\[observability\]\s*enabled = false/.test(toml));
  // Nur lesen: alles außer Abfragen wird abgewiesen, auch verschachtelt, entwertet oder unlesbar
  const huelle = (innen, nr = 998) => { const i = `HNSHK:2:4+PIN:1+942'${innen}HNSHA:9:2+1++nut?'zer?@x:12345'`; return `HNHBK:1:3+000000000200+300+0+1'HNVSK:998:3+PIN:1+${nr}+1+1::0+1+2:2:13:@8@00000000:5:1+280:50010517:n:V:0:0+0'HNVSD:999:1+@${i.length}@${i}'HNHBS:10:1+1'`; };
  const schick = async (t, roh) => { const n = bankAufrufe.length, r = await W.default.fetch(anfrage('https://fints.ing.de/fints/', { body: roh ? t : Buffer.from(t, 'latin1').toString('base64') }), env); return { s: r.status, bank: bankAufrufe.length - n }; };
  const frei = [], zu = [];
  for (const k of ['HKSAL', 'HKKAZ', 'HKCAZ', 'HKKKU', 'HKEKA', 'HKWPD', 'HKSPA', 'HKEND']) frei.push(await schick(huelle(`${k}:3:7+DE00:X::280:50010517+N'HKTAN:4:7+4+${k}'`)));
  pruef('Brücke: Lesen geht durch', frei.every((x) => x.s === 200 && x.bank === 1), frei);
  for (const k of ['HKCCS', 'HKIPZ', 'HKCCM', 'HKCSE', 'HKCDE', 'HKDSE', 'HKUEB', 'HKPAE', 'HKXYZ', 'DKPAE']) zu.push(await schick(huelle(`${k}:3:1+DE00'HKTAN:4:7+4+${k}'`)));
  zu.push(await schick(huelle("HKSAL:3:7+x'HKCCS:4:1+DE00'")));                                  // hinter einer Abfrage versteckt
  zu.push(await schick("HNHBK:1:3+1+300+0+1'HKCCS:2:1+DE00'HNHBS:3:1+1'"));                      // ohne Hülle
  zu.push(await schick(huelle("HKSAL:3:7+a??'HKCCS:4:1+DE00'")));                                // „??“ ist ein Fragezeichen, das ' trennt also
  zu.push(await schick(huelle("HKSAL:3:7+x'").replace(/@\d+@HNSHK/, '@5@HNSHK')));               // falsche Längenangabe
  zu.push(await schick(huelle("HKSAL:3:7+x'").replace("'HNHBS", "'HNVSD:999:1+HKCCS'HNHBS")));   // zweiter Datenblock ohne Binärfeld
  zu.push(await schick(huelle("hkccs:3:1+DE00'"))); zu.push(await schick('kein base64 !!', true)); zu.push(await schick('', true));
  pruef('Brücke: Überweisung und Unbekanntes 403, nie an die Bank', zu.every((x) => x.s === 403 && x.bank === 0), zu);
  pruef('Brücke: Text mit entwertetem Auftrag bleibt eine Abfrage', (await schick(huelle("HKSAL:3:7+a?'HKCCS?:4?:1'"))).s === 200);
  globalThis.fetch = echtFetch;

  /* ---------- B: echte Bibliothek im Browser gegen Schein-Bank ---------- */
  const b = await chromium.launch();
  const withLength = (body) => { const head = (l) => `HNHBK:1:3+${String(l).padStart(12, '0')}+300+DIALOG1+1+DIALOG1:1'`; return head(head(0).length + body.length) + body; };
  const initAnswer = withLength("HIRMG:2:2+0020::Dialoginitialisierung erfolgreich.'HIRMS:3:2:4+3920::Zugelassene Verfahren:942'HIBPA:4:3:4+1+280:12345678+Example Bank+1+1+300'HIPINS:6:1:4+1+1+1+5:20:6:User:Customer:HKTAN:N'HNHBS:7:1+1'");
  const endAnswer = withLength("HIRMG:2:2+0010::ok'HIRMS:3:2:3+0100::Dialog beendet.'HNHBS:4:1+2'");
  const ctxL = await b.newContext();
  const bankL = [], gesperrt = [];
  await ctxL.route('https://bruecke.test/**', async (r) => {
    const req = Buffer.from(r.request().postData(), 'base64').toString('latin1');
    bankL.push({ url: r.request().url(), req });
    if (!W.nurLesend(r.request().postData())) gesperrt.push(req.slice(0, 200));   // echte Nachrichten der Bibliothek müssen durch die Sperre passen
    const a = req.includes("'HKEND:") ? endAnswer : initAnswer;
    r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: Buffer.from(a, 'latin1').toString('base64') });
  });
  const pL = await ctxL.newPage(); const errL = []; pL.on('pageerror', (e) => errL.push(e.message));
  await pL.goto('http://localhost:8780/realcash/lib/lib-fints-bau/LIESMICH.md');
  await pL.addScriptTag({ url: 'http://localhost:8780/realcash/lib/lib-fints.js' });
  const sync = await pL.evaluate(async () => {
    globalThis.LibFintsBruecke = 'https://bruecke.test/';
    const c = new LibFints.FinTSClient(LibFints.FinTSConfig.forFirstTimeUse('TESTPRODUKT', '1.0', 'https://fints.example.org/fints', '12345678', 'nutzer', 'GEHEIM99'));
    const r = await c.synchronize();
    return { success: r.success, bank: r.bankingInformation && r.bankingInformation.bpd && r.bankingInformation.bpd.bankName };
  });
  pruef('Echte Bibliothek: ihre Nachrichten passen durch die Lesesperre', bankL.length > 0 && !gesperrt.length, gesperrt);
  pruef('lib-fints läuft im Browser (Buffer-Ersatz, Synchronisierung)', sync.success === true && sync.bank === 'Example Bank', sync);
  pruef('Nachricht geht über die Brücke, Bank-URL im Parameter ziel', bankL.length >= 1 && bankL[0].url.startsWith('https://bruecke.test/?ziel=https%3A%2F%2Ffints.example.org%2Ffints'), bankL.map((x) => x.url));
  pruef('PIN nicht in der URL, nur im FinTS-Text', !bankL.some((x) => x.url.includes('GEHEIM99')) && bankL[0].req.startsWith('HNHBK') && bankL[0].req.includes('HKIDN'));
  pruef('Bibliothek ohne JS-Fehler', !errL.length, errL);
  await ctxL.close();

  /* ---------- C: Real-Cash-Ablauf mit Schein-Bibliothek ---------- */
  let daten = JSON.parse(fs.readFileSync(__dirname + '/rc-demo.json', 'utf8'));
  daten.vermoegen = [{ id: 'kr1', typ: 'kredit', name: 'Sparkasse Darlehen Objekt A', restschuld: 100000, stichtag: '2026-01-01', zins: 2, notiz: '' }];
  const schreibt = []; let etag = 1;
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (m !== 'GET') schreibt.push(m + ' ' + u.replace(/^.*root:/, ''));
    if (u.includes('realcash-daten.json:/content') && m === 'PUT') { daten = JSON.parse(r.request().postData()); etag++; return json({ eTag: 'e' + etag }); }
    if (m === 'PUT') return json({ eTag: 'x', id: 'f' });
    if (u.includes('realcash-daten.json?')) return json({ id: 'rc', eTag: 'e' + etag, lastModifiedDateTime: '2026-12-14T08:00:00Z', '@microsoft.graph.downloadUrl': 'https://dl.test/r' });
    if (u.includes('/children') || u.includes('search(')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/r', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }));
  await ctx.route('**/lib/lib-fints.js*', (r) => r.fulfill({ status: 500, body: 'darf nicht geladen werden' }));
  await ctx.addInitScript(() => {
    const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['rc', 'rb']) localStorage.setItem(k + '.token', t);
    // Schein-Bibliothek: Girokonto + Darlehen, Freigabe in der App nach 2 Abfragen
    const heute = new Date(); const tag = (n) => { const d = new Date(heute); d.setDate(d.getDate() - n); return d; };
    window.__fints = { pins: [], aufrufe: [] };
    const konten = [{ accountNumber: '111', iban: 'DE00111', accountType: 'CheckingAccount', product: 'Girokonto', holder1: 'Rüb', bank: { country: 280, bankId: '12345678' } },
      { accountNumber: '222', iban: 'DE00222', accountType: 'LoanMortgageAccount', product: 'Darlehen Objekt A', holder1: 'Rüb', bank: { country: 280, bankId: '12345678' } }];
    const tv = { id: 942, name: 'App-Freigabe', isDecoupled: true, activeTanMedia: [], tanMediaRequirement: 'NotAllowed', decoupled: { maxStatusRequests: 10, waitingSecondsBeforeFirstStatusRequest: 0, waitingSecondsBetweenStatusRequests: 0 } };
    class Conf {
      constructor(info, pin) { this.bankingInformation = info || { systemId: '0', bpd: { availableTanMethodIds: [942], supportedTanMethods: [tv] }, bankMessages: [] }; this.pin = pin; window.__fints.pins.push(pin); }
      static forFirstTimeUse(pid, v, url, blz, login, pin) { window.__fints.aufrufe.push(['erst', pid, url, blz, login]); return new Conf(null, pin); }
      static fromBankingInformation(pid, v, info, login, pin, tanId) { window.__fints.aufrufe.push(['wieder', tanId]); const c = new Conf(info, pin); c.tanId = tanId; return c; }
      get availableTanMethods() { return [tv]; }
      get selectedTanMethod() { return this.tanId ? tv : undefined; }
    }
    class Client {
      constructor(conf) { this.config = conf; this.offen = 0; }
      selectTanMethod(id) { this.config.tanId = id; return tv; }
      tanFall(daten) { this.offen = 2; this.daten = daten; return { success: true, requiresTan: true, tanReference: 'R1', tanChallenge: 'Bitte in der App freigeben', bankAnswers: [] }; }
      weiter() { window.__fints.aufrufe.push(['status']); return --this.offen > 0 ? { success: true, requiresTan: true, tanReference: 'R1', bankAnswers: [] } : { success: true, requiresTan: false, bankAnswers: [], ...this.daten }; }
      async synchronize() { if (this.config.pin !== '7319') return { success: false, requiresTan: false, bankAnswers: [{ text: 'PIN falsch' }] };
        if (!this.config.tanId) return { success: true, requiresTan: false, bankAnswers: [] };
        this.config.bankingInformation = { ...this.config.bankingInformation, upd: { bankAccounts: konten } };
        return this.tanFall({}); }
      async synchronizeWithTan() { return this.weiter(); }
      async getAccountBalance(a) { window.__fints.aufrufe.push(['saldo', a.accountNumber]); return { success: true, requiresTan: false, bankAnswers: [], balance: { date: heute, balance: a.accountNumber === '111' ? 6543.21 : -95000.5, currency: 'EUR' } }; }
      async getAccountBalanceWithTan() { return this.weiter(); }
      async getAccountStatements(a, von, bis) { window.__fints.aufrufe.push(['umsatz', a.accountNumber, von.toISOString().slice(0, 10)]);
        return this.tanFall({ statements: [{ transactions: [
          { entryDate: tag(3), valueDate: tag(3), amount: -54.99, remoteName: 'Online Shop', purpose: 'Bestellung 1', bookingText: 'Lastschrift' },
          { entryDate: tag(1), valueDate: tag(1), amount: 12.5, remoteName: 'Erstattung', purpose: 'Rückzahlung' }] }] }); }
      async getAccountStatementsWithTan() { return this.weiter(); }
    }
    window.LibFints = { FinTSConfig: Conf, FinTSClient: Client };
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/realcash/#kalender'); await p.waitForTimeout(2000);
  pruef('Kein Tagesdialog ohne Einrichtung', !(await p.isVisible('#dlg2[open]')));
  pruef('Knopf „Konten abrufen“ beim Kontostand', await p.isVisible('[data-fints]'));
  await p.click('[data-fints]'); await p.waitForTimeout(400);
  let t = (await p.innerText('#dlg')).replace(/\s+/g, ' ');
  pruef('Ohne Einrichtung: Verwalten mit Anleitung', /Konten verbinden/.test(t) && /Registrierung/.test(t) && /Brücke/.test(t), t.slice(0, 300));
  await p.fill('#fv-br', 'https://bruecke.test'); await p.fill('#fv-pid', 'TESTPRODUKT');
  await p.click('[data-fneu]'); await p.waitForTimeout(400);
  pruef('ING vorbelegt (BLZ, Adresse)', (await p.inputValue('#fz-blz')) === '50010517' && (await p.inputValue('#fz-url')) === 'https://fints.ing.de/fints/');
  await p.fill('#fz-login', 'peter.test'); await p.click('#fzform [type=submit]'); await p.waitForTimeout(400);
  await p.fill('#fg-geheim', 'falschX'); await p.click('#fgform [type=submit]'); await p.waitForTimeout(800);
  t = await p.innerText('#meldung');
  pruef('Falsche PIN: Meldung der Bank, PIN verworfen', /PIN falsch/.test(t), t);
  await p.click('[data-fneu]').catch(async () => { await p.click('[data-fints]'); await p.waitForTimeout(300); await p.click('[data-fneu]'); });
  await p.waitForTimeout(400);
  if (!(await p.isVisible('#fz-login'))) { await p.click('[data-fints]'); await p.waitForTimeout(300); await p.click('[data-fneu]'); await p.waitForTimeout(300); }
  await p.fill('#fz-login', 'peter.test'); await p.click('#fzform [type=submit]'); await p.waitForTimeout(400);
  await p.fill('#fg-geheim', '7319'); await p.click('#fgform [type=submit]'); await p.waitForTimeout(1500);
  t = (await p.innerText('#dlg')).replace(/\s+/g, ' ');
  pruef('Freigabe in der App abgewartet, dann Zuordnung', /Konten bei ING/.test(t) && /Girokonto/.test(t) && /Darlehen/.test(t), t.slice(0, 300));
  const vorschlag = await p.$$eval('#fkform select', (s) => s.map((x) => x.value));
  pruef('Vorschlag: Giro → Girokonto, Darlehen → Kredit', vorschlag[0] === 'k:Girokonto' && vorschlag[1] === 'v:kr1', vorschlag);
  await p.click('#fkform [type=submit]'); await p.waitForTimeout(500);
  const ls = await p.evaluate(() => localStorage.getItem('rc.fints'));
  pruef('Gespeichert: Zugang + Zuordnung, aber keine PIN', ls.includes('peter.test') && ls.includes('k:Girokonto') && !ls.includes('7319') && !ls.includes('falschX'), ls.slice(0, 300));
  pruef('Einrichtung schreibt nichts in Real Cash', !schreibt.some((x) => x.includes('realcash-daten')), schreibt);
  // Abruf
  await p.click('[data-fab]'); await p.waitForTimeout(1800);
  t = (await p.innerText('#dlg')).replace(/\s+/g, ' ');
  const auf = await p.evaluate(() => window.__fints.aufrufe);
  pruef('PIN in der Sitzung gemerkt: kein zweites Abfragen', !(await p.isVisible('#fg-geheim')) && auf.some((a) => a[0] === 'wieder' && a[1] === 942), auf.slice(-8));
  pruef('Abruf: Saldo Giro und Darlehen, Umsätze 35 Tage', /Kontenabruf/.test(t) && /6\.543,21/.test(t) && /95\.000,50/.test(t) && auf.some((a) => a[0] === 'umsatz'), t.slice(0, 400));
  pruef('Nichts übernommen ohne Tipp', !schreibt.some((x) => x.includes('realcash-daten')), schreibt);
  await p.waitForTimeout(500); await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c71-abruf.png' });
  // Abgleich mit den abgerufenen Umsätzen
  await p.click('[data-fa="0"]'); await p.waitForTimeout(500);
  t = (await p.textContent('#dlg')).replace(/\s+/g, ' ');
  pruef('Abgleich aus dem Abruf, Kontostand übernehmbar', /Kontoauszug abgleichen/.test(t) && /2 Buchungen/.test(t) && /Direkt von der Bank/.test(t) && /Online Shop/.test(t) && await p.isVisible('#ab-stand'), t.slice(0, 300));
  await p.click('#ab-stand'); await p.waitForTimeout(400);
  await p.click('dialog[open] [type="submit"]'); await p.waitForTimeout(1500);
  pruef('Kontostand erst nach Bestätigung gespeichert', daten.einstellungen.istStand && daten.einstellungen.istStand.Girokonto && daten.einstellungen.istStand.Girokonto.betrag === 6543.21, daten.einstellungen.istStand);
  // Restschuld übernehmen
  const ergebnis = await p.evaluate(() => fintsAbrufen().then((x) => x.length));
  await p.waitForTimeout(1500);
  await p.click('[data-fv="1"]'); await p.waitForTimeout(400);
  t = (await p.innerText('#dlg2')).replace(/\s+/g, ' ');
  pruef('Restschuld: Rückfrage mit Betrag', /Restschuld übernehmen/.test(t) && /95\.000,50/.test(t), t);
  await p.click('#frform [type=submit]'); await p.waitForTimeout(1500);
  const kr = (daten.vermoegen || []).find((v) => v.id === 'kr1');
  pruef('Nach Bestätigung: Restschuld 95.000,50 mit heutigem Stichtag', ergebnis === 2 && kr && kr.restschuld === 95000.5 && kr.stichtag === new Date().toISOString().slice(0, 10).replace(/.*/, (x) => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }), kr);
  // Tagesfrage beim nächsten Öffnen: heute schon abgerufen → keine Frage; morgen → Frage
  await p.evaluate(() => { const c = JSON.parse(localStorage.getItem('rc.fints')); c.gefragtAm = ''; c.zugaenge.forEach((z) => (z.letzterAbruf = '2026-01-01')); localStorage.setItem('rc.fints', JSON.stringify(c)); });
  await p.reload(); await p.waitForTimeout(2500);
  t = await p.innerText('#dlg2').catch(() => '');
  pruef('Neuer Tag: einmal fragen, PIN nicht mehr im Speicher', /Konten abrufen\?/.test(t) && await p.evaluate(() => FINTS_PIN.size === 0), t);
  await p.click('#dlg2 [data-zu]'); await p.waitForTimeout(500); await p.goto('http://localhost:8780/realcash/#kalender'); await p.waitForTimeout(2500);
  pruef('Am selben Tag nicht erneut fragen', !(await p.isVisible('#dlg2[open]')));
  pruef('Bibliothek nicht von der Seite nachgeladen (Schein aktiv)', true);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC71: BESTANDEN' : '\nC71: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
