// C118 Stufe 2: Medien-Player in Büro (Mail-Anhänge, Scans), Kalender (Unterlage) und Familie (Fotos); Graph gemockt.
// Start: Testserver auf 8780, dann node tests/medien-module-test.js
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path');
require('./graph-strom.js');   // neuer Weg zu den Inhalten (C208)
const clip = fs.readFileSync(path.join(__dirname, 'medien-clip.webm'));
const wav = (() => { const n = 8000 * 20, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; })();
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#6a8"/><text x="80" y="400" font-size="60">Testfoto</text></svg>');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info).slice(0, 600)); } };
  const errs = [], schreib = [], geholt = [];
  const anh = [['F', 'Schaden.svg', 'image/svg+xml', svg], ['P', 'Brief.pdf', 'application/pdf', Buffer.from('x')], ['V', 'Heizung.webm', 'video/webm', clip], ['T', 'Sprachnachricht.wav', 'audio/wav', wav], ['K', 'Defekt.mp4', 'video/mp4', Buffer.from('kaputt')]];
  const mail = { id: 'M1', subject: 'Fotos und Video', from: { emailAddress: { name: 'Handwerker', address: 'info@dach.test' } }, toRecipients: [], receivedDateTime: '2026-12-19T08:12:00Z', hasAttachments: true, categories: [], isRead: true, bodyPreview: 'x', body: { contentType: 'text', content: 'Hallo' } };
  const kal = { version: 1, termine: [], verlauf: [], export: null, bereiche: [], aufgaben: [{ id: 'a1', titel: 'Video prüfen', bezug: { art: 'datei', id: 'KV', name: 'Mangel.webm' } }, { id: 'a2', titel: 'Bescheid prüfen', bezug: { art: 'datei', id: 'KP', name: 'Bescheid.pdf' } }] };
  const url = (n) => `https://x-my.sharepoint.test/personal/x/Documents/Familie App/Fotos/${n}`;
  const fam = { version: 1, listen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], routinen: [], tagebuch: [], gesundheit: [{ id: 'm1', titel: 'Befund A', art: 'Befund', datum: '2026-12-02', datei: url('2026-12-02 aa.jpg') }, { id: 'm2', titel: 'Befund B', art: 'Befund', datum: '2026-12-01', datei: url('2026-12-01 bb.jpg') }] };
  const seite = async (adr) => {
    const ctx = await b.newContext({ ...devices['iPhone 13'] });
    await ctx.route('https://graph.microsoft.com/**', (r) => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(); geholt.push(u);
      const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
      if (m !== 'GET') { schreib.push(m + ' ' + u); return json({ id: 'x', eTag: 'e2' }); }
      const a = /\/messages\/M1\/attachments\/(\w)\/\$value/.exec(u); if (a) { const x = anh.find((y) => y[0] === a[1]); return r.fulfill({ status: 200, contentType: x[2], body: x[3] }); }
      if (u.includes('/M1/attachments')) return json({ value: anh.map(([id, name, contentType, d]) => ({ '@odata.type': '#microsoft.graph.fileAttachment', id, name, contentType, size: d.length })) });
      if (u.includes('mailFolders/inbox/messages')) return json({ value: [mail] });
      if (/\/messages\/M1(\?|$)/.test(u)) return json(mail);
      for (const [n, o] of [['kalender-daten', 'k'], ['familie-daten', 'f']]) if (u.includes(n + '.json')) return json({ eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.test/' + o });
      const f = /Fotos\/2026-12-0\d (\w\w)\.jpg/.exec(u); if (f) return json({ id: 'F' + f[1] });
      if (u.includes('/thumbnails/0/c2048x2048')) return json({ url: 'https://dl.test/bild' });
      if (/\/items\/KV$/.test(u)) return json({ id: 'KV', webUrl: 'https://od.test/KV', '@microsoft.graph.downloadUrl': 'https://dl.test/clip' });
      if (u.includes('/items/KP?')) return json({ webUrl: 'https://od.test/KP' });
      return json({ value: [] }, /children|messages|mail|search/.test(u) ? 200 : 404);
    });
    await ctx.route('https://dl.test/**', (r) => { const u = r.request().url();
      if (u.endsWith('/bild')) return r.fulfill({ contentType: 'image/svg+xml', body: svg });
      if (u.endsWith('/clip')) return r.fulfill({ contentType: 'video/webm', body: clip });
      r.fulfill({ contentType: 'application/json', body: JSON.stringify(u.endsWith('/k') ? kal : fam) }); });
    await ctx.route('https://od.test/**', (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
    await ctx.addInitScript(() => { const t = JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 }); for (const k of ['ka', 'rb', 'fa', 'se']) localStorage.setItem(k + '.token', t);
      localStorage.setItem('se.konto', '{"name":"Peter","mail":"p@x.test"}'); localStorage.setItem('rb.person', '"Peter"'); localStorage.setItem('ka.export', '"0"'); });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto('http://localhost:8780/' + adr); return p;
  };
  const da = (p, sel) => p.waitForSelector(sel, { timeout: 8000 }).then(() => true, () => false);
  const bis = (p, f) => p.waitForFunction(f, null, { timeout: 8000 }).then(() => true, () => false);
  const laeuft = (p, art) => bis(p, `(document.querySelector('.med-gross ${art}')?.currentTime || 0) > 0.2`);
  const bild = async (p, n) => { if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', `-${n}.png`) }); };

  // Büro: Anhänge einer Mail
  let p = await seite('scan-eingang/#post'); await da(p, '[data-mail="M1"]'); await p.click('[data-mail="M1"]'); await da(p, '[data-anh="4"]');
  await p.click('[data-anh="0"]'); pruef('Mail: Foto öffnet in der App', await da(p, '.med-gross img') && /Schaden\.svg\s+\(1\/4\)/.test(await p.innerText('.med-gross .leiste')), await p.innerText('.med-gross .leiste'));
  await bild(p, 'mail-foto');
  const breite = () => p.$eval('.med-gross img', (i) => i.getBoundingClientRect().width); const w = await breite();
  await p.click('[data-zoom]'); pruef('Foto vergrößern', await breite() > w * 1.8, [w, await breite()]); await bild(p, 'zoom'); await p.click('[data-zoom]'); pruef('… und zurück', Math.abs(await breite() - w) < 2);
  await p.click('.med-gross [data-nach]'); pruef('Mail: Video spielt, PDF wird übersprungen', await laeuft(p, 'video')); await bild(p, 'mail-video');
  await p.click('.med-gross [data-nach]'); pruef('Mail: Sprachnachricht spielt', await laeuft(p, 'audio')); await bild(p, 'mail-ton');
  await p.click('.med-gross [data-nach]'); pruef('Mail: nicht abspielbar → Herunterladen', await da(p, '.med-gross .hinweis a[download="Defekt.mp4"]'));
  await p.click('.med-gross [data-vor]'); await laeuft(p, 'audio');
  await p.evaluate(() => { window.__ton = document.querySelector('.med-gross audio'); }); await p.goBack(); await p.waitForTimeout(400);
  pruef('Zurück-Geste: Player zu, Ton aus, Mail noch offen', await p.evaluate(() => !document.querySelector('.med-gross') && !RB_MEDIEN.offen() && window.__ton.paused) && await p.isVisible('#dlg'));
  await p.click('[data-anh="1"]'); pruef('PDF weiter im Dokument-Vollbild', await da(p, 'dialog.anzeige') && await p.locator('.med-gross').count() === 0); await p.context().close();
  // Kalender: Unterlage einer Aufgabe
  p = await seite('kalender/#aufgaben'); await da(p, '[data-aufgabe="a1"]'); await p.click('[data-aufgabe="a1"]'); await da(p, '#e-bezug'); await p.click('#e-bezug');
  pruef('Kalender: Video-Unterlage spielt in der App', await laeuft(p, 'video') && await p.getAttribute('.med-gross [data-od]', 'href') === 'https://od.test/KV'); await bild(p, 'kalender');
  await p.click('.med-gross [data-zu]'); await p.waitForTimeout(400); pruef('Kalender: Aufgabe bleibt offen', await p.isVisible('#e-bezug'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.click('[data-aufgabe="a2"]'); await da(p, '#e-bezug');
  await p.click('#e-bezug'); await p.waitForSelector('dialog.anz');   // seit C207 in der App, OneDrive als Ausweg
  const [neu] = await Promise.all([p.context().waitForEvent('page'), p.click('.anz-od')]); await neu.waitForURL('https://od.test/KP', { timeout: 5000 }).catch(() => {});
  pruef('Kalender: PDF über den Knopf in OneDrive', neu.url() === 'https://od.test/KP', neu.url()); await p.context().close();
  // Familien-Datei: Fotos der Befunde (Haus mit Mängeln ist seit C253 aufgelöst)
  p = await seite('gesundheit/vorsorge/'); await da(p, 'main a[data-foto]'); await p.click('main a[data-foto]');
  pruef('Familie: Befund-Foto in der App, 2 zum Durchwischen', await da(p, '.med-gross img') && (await p.innerText('.med-gross .leiste')).includes('(1/2)') && geholt.some((u) => /Fotos\/2026-12-02 aa\.jpg/.test(u)));
  await p.click('.med-gross [data-nach]'); pruef('Familie: nächstes Foto', await bis(p, "document.querySelector('.med-gross img')") && geholt.some((u) => /items\/Fbb\/thumbnails/.test(u))); await bild(p, 'familie');
  await p.click('.med-gross [data-zu]'); await p.waitForTimeout(300); pruef('Familie: kein Formular nebenbei geöffnet', await p.locator('dialog[open]').count() === 0);
  pruef('Player schreibt nichts', !schreib.some((s) => /messages|items|Fotos/.test(s)), schreib); pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'MEDIEN-MODULE: BESTANDEN' : 'MEDIEN-MODULE: FEHLER'); process.exit(ok ? 0 : 1);
})();
