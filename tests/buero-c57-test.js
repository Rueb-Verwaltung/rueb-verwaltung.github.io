// C57: Büro im iPhone-Format – Handy-Texte, leere Zustände, Claude-Stand aus scan-laeufe.json, eingeklappte Anleitung
const { chromium, devices } = require('playwright');
const OUT = '/tmp/claude-0/s/545963958942/scratchpad/c57';
try { require('fs').mkdirSync(OUT, { recursive: true }); } catch (e) {}
let ok = true;
const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('    ', JSON.stringify(i).slice(0, 400)); } };
(async () => {
  const b = await chromium.launch();
  for (const fall of ['leer', 'voll']) {
    const voll = fall === 'voll';
    const status = { version: 1, testmodus: false, mailOrdner: {}, protokoll: [],
      todos: voll ? { t1: { text: 'Grundsteuerbescheid prüfen', frist: '2026-12-18', erledigt: false }, t2: { text: 'Angebot Schreiner vergleichen und Rückmeldung geben bis Freitag, sonst verfällt der Preis', frist: '2026-12-12', erledigt: false }, t3: { text: 'Kfz-Versicherung kündigen', erledigt: true } } : {} };
    const datei = (id, name) => ({ id, name, file: {}, size: 900, webUrl: 'https://x.test/' + id, createdDateTime: '2026-12-14T08:00:00Z' });
    const scans = voll ? [datei('P1', 'scan_001.pdf'), datei('P2', 'scan_002.pdf')] : [];
    const mail = (i, betreff, von, gelesen) => ({ id: 'M' + i, subject: betreff, from: { emailAddress: { name: von, address: 'x@y.test' } }, receivedDateTime: `2026-12-1${i % 5}T0${i}:15:00Z`, hasAttachments: i % 2 === 0, isRead: gelesen, categories: [], bodyPreview: 'Sehr geehrte Damen und Herren, anbei erhalten Sie die Unterlagen zu Ihrem Anliegen vom letzten Monat …' });
    const mails = voll ? [mail(1, 'Ihre Rechnung Dezember 2026', 'Stadtwerke Beispielstadt', false), mail(2, 'Re: Termin Besichtigung Wohnung', 'Max Mustermann', true), mail(3, 'Bescheid über Grundbesitzabgaben 2027 – bitte beachten Sie die geänderten Fälligkeiten', 'Gemeinde Beispielort Steueramt', false), mail(4, 'Newsletter', 'Shop', true)] : [];
    const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, locale: 'de-DE' });
    await ctx.route('https://graph.microsoft.com/**', async (r) => {
      const u = decodeURIComponent(r.request().url()); const m = r.request().method();
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
      if (u.includes('scan-laeufe.json?')) return voll ? json({ eTag: 'l1', '@microsoft.graph.downloadUrl': 'https://dl.test/laeufe' }) : json({}, 404);
      if (u.includes('/mailFolders/inbox/messages')) return json({ value: mails });
      if (u.includes('/mailFolders/sentitems/messages')) return json({ value: [] });
      if (u.includes('/mailFolders')) return json({ value: [] });
      if (/Scans\/_Offen:\/children/.test(u)) return json({ value: voll ? [datei('t1', '2026-12-05 Grundsteuerbescheid - Rüb, Peter.pdf'), datei('t2', '2026-12-01 Angebot Schreiner Küche Erdgeschoss mit Montage - Rüb, Peter.pdf'), datei('t3', '2026-11-20 Kfz.pdf')] : [] });
      if (/root:\/Scans:\/children/.test(u)) return json({ value: scans });
      if (u.includes('/children')) return json({ value: [] });
      if (m !== 'GET') return json({ id: 'x', eTag: 'e' });
      return json({}, 404);
    });
    await ctx.route('https://dl.test/laeufe', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ format: 'rueb-scanlaeufe', laeufe: [{ zeit: new Date(Date.now() - 3 * 36e5).toISOString(), neu: 0, todos: 0 }, { zeit: new Date(Date.now() - 30 * 36e5).toISOString(), neu: 2, todos: 1 }] }) }));
    await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
    await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['se', 'rb', 'sc']) localStorage.setItem(k + '.token', t); localStorage.setItem('rb.person', '"Peter"'); });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    for (const b2 of ['eingang', 'post', 'todos', 'steuer', 'mehr']) {
      await p.goto('http://localhost:8780/scan-eingang/#' + b2); await p.waitForTimeout(2200);
      await p.screenshot({ path: `${OUT}/${fall}-${b2}.png`, fullPage: true });
      const t = await p.innerText('main');
      if (b2 === 'eingang') pr(fall + ': Handy-Text „Datei hinzufügen“ statt „ziehen“', /Datei hinzufügen/.test(t) && !/hierher ziehen/.test(t), t.slice(0, 120));
      if (b2 === 'eingang' && voll) pr('voll: Claude-Stand „Zuletzt nachgesehen um“', /Zuletzt nachgesehen um \d\d:\d\d Uhr/.test(t) && /Sa\/So um 10 und 18 Uhr/.test(t), t.slice(-300));
      if (b2 === 'todos' && !voll) pr('leer: To-Do-Hinweis, woher To-Dos kommen', /To-Dos entstehen/.test(t), t);
      if (b2 === 'mehr') {
        pr(fall + ': Mehr ohne veralteten Satz, Stand sichtbar', voll ? /Zuletzt nachgesehen/.test(t) : /noch nicht gelaufen/.test(t), t.slice(0, 300));
        pr(fall + ': Anleitung eingeklappt', !(await p.isVisible('text=Outlook am PC')));
        await p.click('details.anleitung > summary'); await p.waitForTimeout(200);
        pr(fall + ': Anleitung klappt auf', await p.isVisible('text=Outlook am PC'));
      }
    }
    pr(fall + ': keine JS-Fehler', !errs.length, errs);
    await ctx.close();
  }
  await b.close(); console.log(ok ? '\nC57: BESTANDEN' : '\nC57: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
