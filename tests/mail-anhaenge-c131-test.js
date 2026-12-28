// Post (C131): Beim Antworten Pflichtwahl „Anhänge der Original-Mail mitschicken?“ (nichts vorgewählt, einzeln abwählbar);
// gewählte Anhänge werden in den Antwort-Entwurf kopiert (bis 3 MB direkt, größer per Upload-Sitzung), dann gesendet. Auch bei „Als Entwurf“.
// Testserver: python3 -m http.server 8780 im Ordner, der die Repos wie die Webadresse verlinkt (WIEDERHERSTELLEN.md)
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 900)); } };
  const status = { version: 1, testmodus: false, todos: {}, protokoll: [], mailOrdner: {} };
  const calls = [], uploads = [];
  const anh = [
    { '@odata.type': '#microsoft.graph.fileAttachment', id: 'A1', name: 'Angebot.pdf', contentType: 'application/pdf', isInline: false, size: 2000 },
    { '@odata.type': '#microsoft.graph.fileAttachment', id: 'A2', name: 'Plan gross.pdf', contentType: 'application/pdf', isInline: false, size: 5000000 },
    { '@odata.type': '#microsoft.graph.fileAttachment', id: 'A3', name: 'logo.png', contentType: 'image/png', isInline: true, size: 300 }];
  const inbox = [
    { id: 'M1', subject: 'Angebot Dach', from: { emailAddress: { name: 'Handwerker', address: 'info@dach.test' } }, receivedDateTime: '2026-12-19T08:12:00Z', hasAttachments: true, categories: [], isRead: true, body: { content: 'Anbei das Angebot' } },
    { id: 'M2', subject: 'Ohne Anhang', from: { emailAddress: { name: 'X', address: 'x@y.test' } }, receivedDateTime: '2026-12-18T08:12:00Z', hasAttachments: false, categories: [], isRead: true, body: { content: 'Hallo' } }];
  let entwurfNr = 0;
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://upload.test/**', async (r) => { uploads.push(r.request().url() + ' ' + r.request().headers()['content-range'] + ' auth=' + !!r.request().headers()['authorization']); r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()); const m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages') || u.includes('/me/mail')) {
      const pfad = u.replace(/^.*?\/me\//, '/').replace(/\?.*$/, '');
      if (m !== 'GET') { const pd = r.request().postData() || ''; calls.push(m + ' ' + pfad + ' ' + (pd.length > 200 ? pd.slice(0, 200) + '…' : pd)); }
      else if (/\/attachments\/A\d/.test(pfad)) calls.push('GET ' + pfad);
      if (u.includes('mailFolders/inbox/messages')) return json({ value: inbox });
      if (u.includes('mailFolders/')) return json({ value: [] });
      if (/\/createReply(All)?$/.test(pfad)) { entwurfNr++; return json({ id: 'E' + entwurfNr, subject: 'AW: Angebot Dach', internetMessageId: '<e@test>', body: { contentType: 'html', content: '<html><body><div id="divRplyFwdMsg">Von: Handwerker</div></body></html>' } }, 201); }
      if (/\/attachments\/createUploadSession$/.test(pfad)) return json({ uploadUrl: 'https://upload.test/sitzung' }, 201);
      if (/\/messages\/E\d\/attachments$/.test(pfad) && m === 'POST') return json({ id: 'neu' }, 201);
      if (/\/(send|reply|replyAll)$/.test(pfad)) return r.fulfill({ status: 202, body: '' });
      const a = /\/messages\/M1\/attachments\/(A\d)(\/\$value)?$/.exec(pfad);
      if (a && a[2]) return r.fulfill({ status: 200, contentType: 'application/pdf', body: Buffer.alloc(anh.find((x) => x.id === a[1]).size, 1) });
      if (a) return json({ ...anh.find((x) => x.id === a[1]), contentBytes: 'QUJD' });
      if (/\/messages\/M\d\/attachments$/.test(pfad)) return json({ value: pfad.includes('M1') ? anh : [] });
      const mm = /\/messages\/(M\d)$/.exec(pfad);
      if (mm && m === 'GET') return json(inbox.find((x) => x.id === mm[1]));
      if (m === 'PATCH') return json({});
      return json({ value: [] });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') return json({ eTag: 's2' });
    if (u.includes('kalender-daten.json?')) return json({ eTag: 'k1', '@microsoft.graph.downloadUrl': 'https://dl.test/kal' });
    if (u.includes('/children')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/kal', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, aufgaben: [], termine: [], bereiche: [] }) }));
  await ctx.route('https://dl.test/status', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(status) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForTimeout(2500);
  const gesendet = () => calls.filter((c) => /\/(send|reply|replyAll) /.test(c));

  // 1. Mail mit Anhängen: Hinweis, Frage im Popup, nichts vorgewählt
  await p.click('[data-mail="M1"]'); await p.waitForTimeout(1000);
  pruef('Hinweis unter „Antworten“', /fragt die App, ob die Anhänge/.test(await p.textContent('#dlg .l-antwort')));
  await p.click('#p-aktion'); await p.click('#p-antworten'); await p.waitForTimeout(400); await p.fill('#p-text', 'Danke, passt.'); await p.click('#pform button[type=submit]'); await p.waitForTimeout(500);
  pruef('Popup: Frage „Anhänge mitschicken?“ mit 2 Anhängen (eingebettetes Bild nicht), nichts vorgewählt',
    await p.isVisible('#dlg2 #an') && /2 Anhänge/.test(await p.innerText('#dlg2 #an')) && (await p.locator('#dlg2 [data-an]').count()) === 2 && (await p.locator('#dlg2 [aria-pressed=true]').count()) === 0 && !/logo\.png/.test(await p.innerText('#dlg2')));
  pruef('Anhang-Frage steht vor Aufgabe und Ablage', await p.evaluate(() => { const f = [...document.querySelectorAll('#dlg2 .aw')].map((x) => x.id); return f.join(',') === 'an,aw,ab'; }));
  await p.click('#dlg2 [data-aw="keine"]'); await p.click('#dlg2 [data-ab="nein"]'); await p.click('#sf-senden'); await p.waitForTimeout(300);
  pruef('Ohne Anhang-Wahl: nicht gesendet, Frage markiert', gesendet().length === 0 && (await p.locator('#dlg2 #an.fehlt').count()) === 1);
  await p.click('#dlg2 [data-an="ja"]');
  pruef('„Mitschicken“: beide Anhänge angehakt sichtbar', (await p.locator('#dlg2 [data-an-i]:checked').count()) === 2 && await p.isVisible('#an-liste'));
  await p.uncheck('#dlg2 [data-an-i="0"]'); await p.uncheck('#dlg2 [data-an-i="1"]'); await p.click('#sf-senden'); await p.waitForTimeout(300);
  pruef('Alle abgehakt: nicht gesendet', gesendet().length === 0 && (await p.locator('#dlg2 #an.fehlt').count()) === 1);
  await p.check('#dlg2 [data-an-i="0"]'); await p.check('#dlg2 [data-an-i="1"]');
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'c131-popup.png') });
  await p.click('#sf-senden'); await p.waitForTimeout(2500);
  const iE = calls.findIndex((c) => /POST \/messages\/M1\/createReply /.test(c));
  const iA1 = calls.findIndex((c) => /POST \/messages\/E1\/attachments .*Angebot\.pdf.*QUJD/.test(c));
  const iA2 = calls.findIndex((c) => /POST \/messages\/E1\/attachments\/createUploadSession .*Plan gross\.pdf/.test(c));
  const iS = calls.findIndex((c) => /POST \/messages\/E1\/send/.test(c));
  const iT = calls.findIndex((c) => /PATCH \/messages\/E1 .*"body"/.test(c));
  pruef('Antworttext vor dem Senden eingesetzt (C228)', iT > iE && iT < iS, calls);
  pruef('Antwort-Entwurf angelegt, kleiner Anhang direkt, großer per Upload-Sitzung, dann gesendet', iE >= 0 && iA1 > iE && iA2 > iE && iS > Math.max(iA1, iA2), calls);
  pruef('Großer Anhang in Stücken ohne Anmelde-Kopf hochgeladen', uploads.length === 2 && uploads.every((x) => /auth=false/.test(x)) && /bytes 0-3276799\/5000000/.test(uploads[0]) && /bytes 3276800-4999999\/5000000/.test(uploads[1]), uploads);
  pruef('Nicht über das einfache „reply“ gesendet', !calls.some((c) => /\/M1\/reply /.test(c)));
  pruef('Meldung nennt die Anhänge', /Antwort mit 2 Anhängen gesendet/.test(await p.innerText('body')));

  // 2. „Nicht mitschicken“: einfaches Antworten wie bisher
  calls.length = 0;
  await p.click('[data-mail="M1"]'); await p.waitForTimeout(800);
  await p.click('#p-aktion'); await p.click('#p-antworten'); await p.waitForTimeout(400); await p.fill('#p-text', 'Kurz'); await p.click('#pform button[type=submit]'); await p.waitForTimeout(400);
  await p.click('#dlg2 [data-an="nein"]'); await p.click('#dlg2 [data-aw="keine"]'); await p.click('#dlg2 [data-ab="nein"]'); await p.click('#sf-senden'); await p.waitForTimeout(900);
  pruef('„Nicht mitschicken“: normale Antwort, keine Anhänge kopiert', calls.some((c) => /POST \/messages\/M1\/createReply /.test(c)) && gesendet().length === 1 && /\/E\d\/send /.test(gesendet()[0]) && !calls.some((c) => /attachments/.test(c)), calls);

  // 3. Mail ohne Anhang: keine Frage
  await p.click('[data-mail="M2"]'); await p.waitForTimeout(800);
  pruef('Ohne Anhang: kein Hinweis', !/fragt die App, ob die Anhänge/.test(await p.textContent('#dlg .l-antwort')));
  await p.click('#p-aktion'); await p.click('#p-antworten'); await p.waitForTimeout(400); await p.fill('#p-text', 'Ok'); await p.click('#pform button[type=submit]'); await p.waitForTimeout(400);
  pruef('Ohne Anhang: Popup ohne Anhang-Frage', (await p.locator('#dlg2 #an').count()) === 0 && (await p.locator('#dlg2 [data-aw]').count()) === 5);
  await p.click('#dlg2 [data-zu]'); await p.waitForTimeout(300); await p.click('#dlg .l-zurueck'); await p.waitForTimeout(300);

  // 4. Als Entwurf: nur die Anhang-Frage, dann Entwurf mit Anhang
  calls.length = 0;
  await p.click('[data-mail="M1"]'); await p.waitForTimeout(800);
  await p.click('#p-aktion'); await p.click('#p-antworten'); await p.waitForTimeout(400); await p.fill('#p-text', 'Entwurf'); await p.click('#p-entwurf'); await p.waitForTimeout(400);
  pruef('Entwurf: Popup nur mit Anhang-Frage', await p.isVisible('#dlg2 #an') && (await p.locator('#dlg2 [data-aw]').count()) === 0 && /Entwurf speichern/.test(await p.innerText('#dlg2')));
  await p.click('#sf-senden'); await p.waitForTimeout(300);
  pruef('Entwurf ohne Wahl: nicht gespeichert', !calls.some((c) => /createReply/.test(c)));
  await p.click('#dlg2 [data-an="ja"]'); await p.uncheck('#dlg2 [data-an-i="1"]'); await p.click('#sf-senden'); await p.waitForTimeout(1500);
  pruef('Entwurf angelegt mit nur dem gewählten Anhang, nicht gesendet', calls.some((c) => /createReply /.test(c)) && calls.filter((c) => /POST \/messages\/E\d\/attachments/.test(c)).length === 1 && calls.some((c) => /Angebot\.pdf/.test(c)) && !calls.some((c) => /\/send/.test(c)), calls);
  pruef('Meldung: Entwurf mit 1 Anhang', /Entwurf mit 1 Anhang in Outlook gespeichert/.test(await p.innerText('body')));
  pruef('Keine JS-Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'ALLES OK' : 'FEHLER'); process.exit(ok ? 0 : 1);
})();
