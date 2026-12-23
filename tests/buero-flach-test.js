// Büro (C119): To-Do beim Scan = ablegen + Aufgabe im Kalender mit Bezug auf die Datei; alte To-Dos erscheinen unter „Noch abzulegen“
// (Mocks aus dem Regeln-Test) Büro: Regeln ohne Claude – bekannte Absender (PDF-Text, E-Mail) bekommen sofort Ordner, Name und Handlungsempfehlung;
// nichts wird bewegt, bevor bestätigt ist; Claudes Vorschlag geht vor; Protokoll merkt den Absender
const { chromium, devices } = require('playwright');
function pdf(text) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const strom = 'BT /F1 12 Tf 50 780 Td ' + text.split('\n').map((z) => '(' + z + ') Tj 0 -16 Td').join(' ') + ' ET';
  objs[3] = `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`;
  let s = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  s += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(s, 'latin1');
}
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 700)); } };
  let status = { version: 1, testmodus: false, todos: { T1: { text: 'Frist beachten', frist: '2027-01-10', dateiname: '2026-12-01 Alt.pdf', zielordner: 'Haus' } }, mailOrdner: { '@stadtwerke.test': 'Haus/Stadtwerke' },
    protokoll: [{ zeit: '2026-11-03T10:00:00Z', id: 'alt1', von: 'scan1.pdf', nach: '2026-11-02 R Abfallgebuehr - Rüb, Peter.pdf', ordner: 'Haus/Gebuehren', todo: false, absender: 'Abfallwirtschaft Beispielkreis' }] };
  const vorschlaege = { version: 1, ordner: [], vorschlaege: [{ id: 'C1', datei: 'c1.pdf', dateiname: '2026-12-01 Steuerbescheid.pdf', zielordner: 'Steuer/2025', todo: { text: 'Bescheid prüfen', frist: '2027-01-05' }, sicherheit: 'hoch' }] };
  const datei = (id, name) => ({ id, name, file: {}, size: 900, webUrl: 'https://x.test/' + id, createdDateTime: '2026-12-14T08:00:00Z' });
  const eingang = [datei('T1', '2026-12-01 Alt.pdf'), datei('P1', 'scan_001.pdf'), datei('E1', 'mail.eml'), datei('U1', 'scan_002.pdf'), datei('C1', 'c1.pdf')];
  const inhalte = {
    P1: pdf('Abfallwirtschaft Beispielkreis\nGebuehrenbescheid vom 05.12.2026\nBetrag 120,00 EUR'),
    U1: pdf('Unbekannte Firma GmbH\nAngebot vom 01.12.2026'),
    E1: Buffer.from('From: Stadtwerke <rechnung@stadtwerke.test>\r\nSubject: Abschlag 2027\r\nDate: Wed, 09 Dec 2026 10:00:00 +0100\r\n\r\nIhr neuer Abschlag.'),
  };
  const aenderungen = [], alle = [];
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (m !== 'GET' || /_Offen/.test(u)) alle.push(m + ' ' + u + ' ' + (r.request().postData() || ''));
    if (m !== 'GET' && !u.includes('status.json') && !u.includes('Cockpit') && !u.includes('Startseite')) aenderungen.push(m + ' ' + u.replace(/^.*\/drive/, ''));
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    if (u.includes('vorschlaege.json?')) return json({ eTag: 'v1', '@microsoft.graph.downloadUrl': 'https://dl.test/vorschlaege' });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'k1', '@microsoft.graph.downloadUrl': 'https://dl.test/kal' });
    const it = /\/items\/([A-Z]\d)\?select/.exec(u);
    if (it) return json({ id: it[1], '@microsoft.graph.downloadUrl': 'https://dl.test/datei/' + it[1] });
    if (/root:\/Scans:\/children/.test(u)) return json({ value: eingang });
    if (u.includes('/children')) return json({ value: [] });
    const el = /root:\/([^?:]+)\?/.exec(u);
    if (el && m === 'GET') return json({ id: 'O-' + el[1], name: el[1], folder: {} });
    if (m === 'PATCH') return json({ id: 'x' });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => {
    const u = r.request().url();
    if (u.endsWith('/status')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) });
    if (u.endsWith('/kal')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, aufgaben: [], termine: [], bereiche: [{ name: 'Privat', farbe: '#5b9cf5' }, { name: 'Steuer', farbe: '#a78bfa' }] }) });
    if (u.endsWith('/vorschlaege')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(vorschlaege) });
    const id = u.split('/').pop();
    return r.fulfill({ contentType: id === 'E1' ? 'message/rfc822' : 'application/pdf', body: inhalte[id] || '' });
  });
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); localStorage.setItem('se.design', JSON.stringify(window.__hell ? 'hell' : 'dunkel')); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#eingang'); await p.waitForTimeout(4500);
  const ids = await p.evaluate(() => ({ e: S.eingang.map((d) => d.id), o: S.offen.map((d) => d.id) }));
  pruef('Altes To-Do T1: nicht im Eingang, aber in S.offen', !ids.e.includes('T1') && JSON.stringify(ids.o) === '["T1"]', ids);
  const txt = await p.innerText('main');
  pruef('Eingang zeigt „Noch abzulegen“ mit Hinweis Kalender', /Noch abzulegen/.test(txt) && /Aufgabe im Kalender/.test(txt), txt.slice(0, 600));
  pruef('Kein To-Dos-Reiter mehr', !(await p.$('.nav a[data-b="todos"]')), null);
  await p.click('[data-pruefen="C1"]'); await p.click('#az-aktion'); await p.click('#sa-ablegen'); await p.waitForTimeout(800);
  const dt = await p.innerText('#dlg');
  pruef('Prüfen: Aufgabe kommt in den Kalender', /Aufgabe kommt in den Kalender/.test(dt) && /Ablegen \+ Aufgabe/.test(dt), dt);
  await p.click('#p-ok'); await p.waitForTimeout(2000);
  const patch = alle.find((x) => /^PATCH .*\/items\/C1/.test(x)) || '';
  pruef('C1 abgelegt in Steuer/2025', /"parentReference":\{"id":"O-Steuer\/2025"\}/.test(patch) && /2026-12-01 Steuerbescheid\.pdf/.test(patch), patch);
  const vs = alle.find((x) => /^PUT .*Kalender App\/Eingang\/.*\.json/.test(x)) || '';
  let v = null; try { v = JSON.parse(vs.slice(vs.indexOf('{'))); } catch (e) {}
  const e0 = v && v.eintraege && v.eintraege[0];
  pruef('Kalender-Vorschlag sofort, mit Bezug auf die Datei', !!e0 && v.sofort === true && e0.titel === 'Bescheid prüfen' && e0.datum === '2027-01-05' && e0.bezug && e0.bezug.art === 'datei' && e0.bezug.id === 'C1' && e0.bereich === 'Steuer', vs);
  pruef('Status merkt kein neues To-Do, Protokoll: kalender', !status.todos.C1 && status.protokoll.some((x) => x.id === 'C1' && x.kalender === true), status);
  await p.click('[data-todo="T1"]'); await p.waitForTimeout(600);
  const dt2 = await p.innerText('#dlg');
  pruef('Altes To-Do: Blatt „Ablegen“ zeigt Aufgabe im Kalender', /Aufgabe im Kalender: Frist beachten/.test(dt2) && !/Erledigt · ablegen/.test(dt2), dt2);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nSCANS-FLACH: BESTANDEN' : '\nSCANS-FLACH: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
