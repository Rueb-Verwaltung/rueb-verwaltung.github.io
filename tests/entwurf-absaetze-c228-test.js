// C228: Entwürfe zeigen Absätze und Leerzeilen wie Outlook; „Als Entwurf“ und Senden mit Ablage behalten sie in der Antwort
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 1200)); } };
  const zitat = '<hr tabindex="-1" style="display:inline-block; width:98%"><div id="divRplyFwdMsg" dir="ltr"><b>Von:</b> Amt</div><div>Alte Nachricht</div>';
  const M = { M1: { id: 'M1', subject: 'Zähler', from: { emailAddress: { name: 'Amt', address: 'amt@x.test' } }, receivedDateTime: '2026-12-22T08:00:00Z', hasAttachments: false, categories: [], isRead: true, body: { contentType: 'html', content: '<p>Bitte melden</p>' } } };
  const D = { F1: { id: 'F1', subject: 'Formatiert', toRecipients: [], ccRecipients: [], bccRecipients: [], lastModifiedDateTime: '2026-12-21T09:16:00Z', hasAttachments: false, bodyPreview: 'x', body: { contentType: 'html', content: `<html><body><p>Hallo <b>Eva</b>,</p><p>zweiter Absatz</p><img src="https://boese.test/x.png">${zitat}</body></html>` } } };
  const calls = []; let modus = 'html', stoerung = false, sende = 'ok', raus = null;
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://boese.test/**', (r) => { calls.push('FREMDBILD'); r.abort(); });
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const u = decodeURIComponent(r.request().url()), m = r.request().method(), leib = r.request().postData();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(leib).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('/me/messages') || u.includes('/me/mailFolders')) {
      const kurz = u.replace(/^.*?\/me/, '').replace(/\?.*$/, ''), id = /\/messages\/([A-Z]\d)/.exec(u)?.[1];
      if (m !== 'GET') calls.push(`${m} ${kurz} ${leib || ''}`);
      if (/createReply(All)?$/.test(kurz)) {
        D.E1 = { id: 'E1', subject: 'AW: Zähler', toRecipients: [], ccRecipients: [], bccRecipients: [], lastModifiedDateTime: '2026-12-22T10:00:00Z', hasAttachments: false, bodyPreview: '', body: modus === 'text' ? { contentType: 'text', content: '________\r\nVon: Amt' } : { contentType: 'html', content: `<html><head></head><body><div dir="ltr"></div>${zitat}</body></html>` } };
        const { body, ...ohne } = D.E1; return json(modus === 'nachladen' ? ohne : D.E1, 201);
      }
      if (u.includes('drafts/messages')) return json({ value: Object.values(D).map(({ body, ...x }) => x) });
      if (u.includes('inbox/messages')) return json({ value: Object.values(M) });
      if (id && kurz.includes('/attachments')) return json({ value: [] });
      if (id && kurz.endsWith('/send')) {
        if (sende === 'weg') return r.abort(); if (sende !== 'ok') return json({ error: { message: 'x' } }, sende);
        raus = D[id]; delete D[id]; return r.fulfill({ status: 202, body: '' });
      }
      if (id && m === 'PATCH') { if (stoerung) return json({ error: { message: 'gestört' } }, 500); Object.assign(D[id] || M[id], JSON.parse(leib)); return json(D[id] || M[id]); }
      if (id && kurz.endsWith('/move')) { delete D[id]; return json({ id: 'w' }, 201); }
      if (id) return D[id] || M[id] ? json(D[id] || M[id]) : json({}, 404);
      return json({ value: [] });
    }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('/children')) return json({ value: [] });
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, testmodus: false, todos: {}, protokoll: [] }) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/scan-eingang/#post'); await p.waitForSelector('[data-mail="M1"]');

  // Absätze lesen: gleicher Text, verschiedene Schreibweisen
  const eigen = (html) => p.evaluate((h) => ENTWURF.zerlegen({ contentType: 'html', content: h }).eigen, html);
  const faelle = {
    'Absätze mit Abstand': ['<p>Guten Tag,</p><p>erster Absatz</p>\n<p>Gruß<br>Eva</p>', 'Guten Tag,\n\nerster Absatz\n\nGruß\nEva'],
    'Outlook am PC (MsoNormal ohne Abstand, leere Absätze)': ['<style><!-- p.MsoNormal, li.MsoNormal {margin:0cm; font-size:11pt} --></style><p class="MsoNormal">Guten Tag,</p><p class="MsoNormal">&nbsp;</p><p class="MsoNormal">Text</p><p class="MsoNormal">Zeile 2</p>', 'Guten Tag,\n\nText\nZeile 2'],
    'Neues Outlook (Abstand 8 pt), leerer Absatz zählt nicht doppelt': ['<style>p.MsoNormal{margin:0cm 0cm 8pt}</style><p class="MsoNormal">A</p><p class="MsoNormal">B</p><p class="MsoNormal">&nbsp;</p><p class="MsoNormal">C</p>', 'A\n\nB\n\nC'],
    'Abstand am Absatz abgestellt': ['<p style="margin:0">A</p><p style="margin-top:0;margin-bottom:0">B</p>', 'A\nB'],
    'DIV mit Leerzeilen, auch mehrere': ['<div>A</div><div><br></div><div><br></div><div>B</div><div>C</div>', 'A\n\n\nB\nC'],
    'Absatz neben DIV': ['<div>A</div><p>B</p><div>C</div>', 'A\n\nB\n\nC'],
    'Einfacher Text im HTML (PlainText)': ['<div class="PlainText">A<br>\r\n<br>\r\nB<br>\r\nC</div>', 'A\n\nB\nC'],
    'Umbrüche per white-space': ['<div style="white-space:pre-wrap">A\r\n\r\nB\nC</div>', 'A\n\nB\nC'],
    'Zeilenumbruch nur im Quelltext bleibt ein Leerzeichen': ['<p>ein\r\nSatz</p>', 'ein Satz'],
    'Liste': ['<p>Bitte:</p><ul><li>eins</li><li>zwei</li></ul><p>Danke</p>', 'Bitte:\n\neins\nzwei\n\nDanke'],
  };
  for (const [n, [html, soll]] of Object.entries(faelle)) { const ist = await eigen(html); pruef(n, ist === soll, { ist, soll }); }

  // Eingangspost: antworten, als Entwurf speichern, wieder öffnen
  const text = 'Guten Tag,\n\nerster Absatz\nzweite Zeile\n\nViele Grüße\n<Eva>';
  const antworten = async () => { await p.click('[data-mail="M1"]'); await p.waitForSelector('#p-aktion'); await p.waitForTimeout(400); await p.click('#p-aktion'); await p.click('#p-antworten'); await p.waitForTimeout(400); await p.fill('#p-text', text); await p.click('#p-entwurf'); await p.waitForTimeout(900); };
  const ordner = async (w) => { await p.click(`.segment >> text="${w}"`); await p.waitForTimeout(700); };
  await antworten();
  pruef('Entwurf: jede Zeile eigen, Leerzeilen da, Verlauf unverändert, Zeichen sicher', D.E1?.body.content.includes(zitat) && D.E1.body.content.includes('<div><br></div>') && D.E1.body.content.includes('&lt;Eva&gt;') && D.E1.body.content.indexOf('erster Absatz') < D.E1.body.content.indexOf('divRplyFwdMsg'), D.E1);
  pruef('Nicht gesendet, Text nicht über „comment“', !calls.some((c) => /\/send|"comment"/.test(c)), calls);
  await ordner('Entwürfe'); await p.click('[data-entwurf="E1"]'); await p.waitForSelector('#e-text'); await p.waitForTimeout(400);
  pruef('Wieder geöffnet: derselbe Text mit Absätzen', await p.inputValue('#e-text') === text, await p.inputValue('#e-text'));
  pruef('Öffnen allein ändert nichts', await p.isDisabled('#e-speichern'));
  if (process.env.SHOT_DIR) await p.screenshot({ path: process.env.SHOT_DIR + '/c228-text.png' });
  await p.click('#dlg [data-zu]'); await p.waitForTimeout(400);

  // Formatierter Entwurf: Original wie in Outlook, nichts aus dem Netz
  await p.click('[data-entwurf="F1"]'); await p.waitForSelector('#e-original iframe.da'); await p.waitForTimeout(400);
  const f = await p.evaluate(() => { const d = document.querySelector('#e-original iframe').contentDocument, a = [...d.querySelectorAll('p')].map((x) => x.getBoundingClientRect()); return { luecke: a[1].top - a[0].bottom, fett: !!d.querySelector('b'), verlauf: /Alte Nachricht/.test(d.body.textContent), hoehe: document.querySelector('#e-original iframe').clientHeight }; });
  pruef('Formatiert: Original mit Absätzen und Fettschrift, ohne Verlauf', f.luecke > 8 && f.fett && !f.verlauf && f.hoehe > 60 && !(await p.isVisible('#e-text')), f);
  pruef('Fremdes Bild nicht geladen', !calls.includes('FREMDBILD'));
  if (process.env.SHOT_DIR) await p.screenshot({ path: process.env.SHOT_DIR + '/c228-original.png' });
  await p.click('#e-trotzdem');
  pruef('Bearbeiten: Textfeld statt Original, mit Leerzeile', await p.isVisible('#e-text') && !(await p.locator('#e-original').count()) && await p.inputValue('#e-text') === 'Hallo Eva,\n\nzweiter Absatz', await p.inputValue('#e-text'));
  await p.click('#dlg [data-zu]'); await p.waitForTimeout(400);
  pruef('Nur angesehen: nicht gespeichert', !calls.some((c) => /PATCH \/messages\/F1/.test(c)));

  // Antwort ohne Text im Ergebnis, reiner Text, Störung
  for (const w of ['nachladen', 'text']) { modus = w; delete D.E1; await ordner('Eingang'); await antworten(); const t = await p.evaluate((b) => ENTWURF.zerlegen(b).eigen, D.E1.body); pruef(`Antwort „${w}“: Absätze und Verlauf da`, t.startsWith(text) && /Von:/.test(D.E1.body.content), D.E1); }
  modus = 'html'; stoerung = true; delete D.E1; await antworten(); stoerung = false;
  pruef('Störung: gemeldet, Eingabe bleibt, keine leere Antwort übrig', /nicht gespeichert/.test(await p.innerText('#meldung')) && await p.inputValue('#p-text') === text && !D.E1, [await p.innerText('#meldung'), D.E1]);

  // C231: direkt senden – der Empfänger bekommt dieselben Absätze, gesendet wird genau einmal
  const direkt = async () => { calls.length = 0; raus = null; await p.click('#pform button[type=submit]'); await p.waitForSelector('#dlg2 [data-aw="keine"]'); await p.click('#dlg2 [data-aw="keine"]'); await p.click('#dlg2 [data-ab="nein"]'); await p.click('#sf-senden'); await p.waitForTimeout(900); };
  const sendungen = () => calls.filter((c) => /\/send /.test(c)).length, meldung = () => p.innerText('#meldung');
  sende = 403; await direkt();
  pruef('Senden abgelehnt: gemeldet, Eingabe bleibt, kein Entwurf übrig', /nicht erlaubt/.test(await meldung()) && await p.inputValue('#p-text') === text && !D.E1 && sendungen() === 1, [await meldung(), calls]);
  for (const s of ['weg', 503]) { sende = s; await direkt(); pruef(`Senden unklar (${s}): Hinweis, Entwurf bleibt, kein zweiter Versuch`, /Unklar, ob/.test(await meldung()) && !!D.E1 && await p.inputValue('#p-text') === text && sendungen() === 1, [await meldung(), calls]); delete D.E1; }
  stoerung = true; sende = 'ok'; await direkt(); stoerung = false;
  pruef('Text nicht einsetzbar: nichts gesendet', sendungen() === 0 && !D.E1, calls);
  await direkt();
  const g = raus && await p.evaluate((b) => ENTWURF.zerlegen(b).eigen, raus.body);
  pruef('Direkt gesendet: einmal, mit Absätzen und Verlauf, nicht über „comment“', g === text && raus.body.content.includes(zitat) && sendungen() === 1 && !calls.some((c) => /"comment"|\/reply /.test(c)), [g, calls]);
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'ABSÄTZE: BESTANDEN' : 'ABSÄTZE: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
