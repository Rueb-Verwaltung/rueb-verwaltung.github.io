// C146: Gemerkte Ordner über die feste OneDrive-Kennung verfolgen. Nachgestelltes OneDrive mit Kennungen, Ordner werden im Test verschoben.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, i) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (i !== undefined) console.log('     ', JSON.stringify(i).slice(0, 700)); } };
  // Ordner: Kennung → Pfad
  const ordner = { A: 'Haus', B: 'Haus/Stadtwerke', C: 'Belege', D: 'Archiv', F: 'Haus/Versicherung' };
  let status = { version: 1, testmodus: false, todos: {}, mailOrdner: { '@stadtwerke.test': 'Haus/Stadtwerke' }, protokoll: [{ zeit: '2026-11-03T10:00:00Z', id: 'x', von: 'a.pdf', nach: 'b.pdf', ordner: 'Belege', todo: false }] };
  const vorschlaege = { version: 1, ordner: ['Haus/Versicherung'], vorschlaege: [{ id: 'P1', datei: 'p1.pdf', dateiname: 'Police.pdf', zielordner: 'Haus/Versicherung', absender: 'V' }] };
  const mail = { id: 'M1', subject: 'Abschlag', from: { emailAddress: { name: 'Stadtwerke', address: 'info@stadtwerke.test' } }, receivedDateTime: '2026-12-13T08:12:00Z', hasAttachments: false, categories: [], isRead: true, body: { content: 'Hallo' } };
  let schreib = 0, stapel = 0; const hoch = [], angelegt = [];
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const finde = (p) => Object.entries(ordner).find(([, x]) => x.toLowerCase() === p.toLowerCase());
  const antwort = (url) => {
    const it = /\/me\/drive\/items\/([A-Z])\?/.exec(url);
    if (it) { const p = ordner[it[1]]; if (!p) return { status: 404, body: {} }; const t = p.split('/'), n = t.pop(); return { status: 200, body: { id: it[1], name: n, folder: {}, parentReference: { path: '/drives/x/root:' + (t.length ? '/' + t.map(encodeURIComponent).join('/') : '') } } }; }
    const pf = /root:\/([^?:]+)\?/.exec(decodeURIComponent(url)), f = pf && finde(pf[1]);
    return f ? { status: 200, body: { id: f[0], name: f[1].split('/').pop(), folder: {} } } : { status: 404, body: {} };
  };
  await ctx.route('https://graph.microsoft.com/**', async (r) => {
    const roh = r.request().url(), u = decodeURIComponent(roh), m = r.request().method();
    const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) { const q = JSON.parse(r.request().postData()).requests; if (q.some((x) => /Belege|items/.test(x.url))) stapel++; return json({ responses: q.map((x) => ({ id: x.id, ...antwort(x.url) })) }); }
    if (u.includes('/me/messages') || u.includes('/me/mailFolders')) { if (u.includes('/$value')) return r.fulfill({ status: 200, body: 'EML' }); if (u.includes('inbox/messages')) return json({ value: [mail] }); if (/messages\/M1/.test(u) && m === 'GET') return json(mail); return json({ value: [] }); }
    if (u.includes('status.json?')) return json({ eTag: 's1', '@microsoft.graph.downloadUrl': 'https://dl.test/status' });
    if (u.includes('status.json:/content') && m === 'PUT') { schreib++; status = JSON.parse(r.request().postData()); return json({ eTag: 's2' }); }
    if (u.includes('vorschlaege.json?')) return json({ eTag: 'v1', '@microsoft.graph.downloadUrl': 'https://dl.test/vorschlaege' });
    if (/root:\/Scans:\/children/.test(u) && m === 'GET') return json({ value: [{ id: 'P1', name: 'p1.pdf', file: {}, size: 9, createdDateTime: '2026-12-14T08:00:00Z' }] });
    if (m === 'POST' && u.includes('/children')) { const n = JSON.parse(r.request().postData()).name; if (!/^(Scans|_Scan-Eingang|Sicherung)$/.test(n)) angelegt.push(n); return json({ id: 'Z', folder: {} }, 201); }
    const put = /root:\/(.+)\/([^/]+):\/content/.exec(u);
    if (put && m === 'PUT') { if (!/Sicherung|Cockpit|Startseite/.test(u)) hoch.push(put[1]); return json({ id: 'f', name: put[2] }); }
    const k = /root(?::\/([^?]*?):)?\/children/.exec(u);
    if (k) { const e = k[1] || ''; if (e && !finde(e)) return json({}, 404); return json({ value: Object.entries(ordner).filter(([, x]) => x.split('/').slice(0, -1).join('/') === e).map(([id, x]) => ({ id, name: x.split('/').pop(), folder: { childCount: Object.values(ordner).filter((y) => y.startsWith(x + '/')).length } })) }); }
    if (/root:\/[^?:]+\?/.test(u) && m === 'GET') { const a = antwort(roh); return json(a.body, a.status); }
    return json({}, 404);
  });
  await ctx.route('https://dl.test/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(r.request().url().endsWith('status') ? status : vorschlaege) }));
  await ctx.addInitScript(() => { localStorage.setItem('se.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('se.konto', JSON.stringify({ name: 'Peter', mail: 'p@x.test' })); });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const laden = async (frisch = true) => { if (frisch) await p.evaluate(() => { const m = JSON.parse(localStorage.getItem('se.ordnerMerk') || '{}'); m.stand = 0; localStorage.setItem('se.ordnerMerk', JSON.stringify(m)); }).catch(() => {}); await p.goto('http://localhost:8780/scan-eingang/?' + Math.random() + '#post'); await p.waitForSelector('[data-mail="M1"]'); await p.waitForTimeout(900); };
  const ablegen = async () => { await p.click('[data-mail="M1"]'); await p.click('#p-aktion'); await p.click('#p-ablage'); await p.waitForSelector('#a-ok'); await p.check('[data-teil="0"]'); await p.waitForTimeout(900); };
  await laden(false);
  pruef('Kennungen einmal gemerkt', status.ordnerIds?.['haus/stadtwerke'] === 'B' && status.ordnerIds.belege === 'C' && status.ordnerIds['haus/versicherung'] === 'F' && schreib === 1, [status.ordnerIds, schreib]);
  const s1 = stapel; await laden(false);
  pruef('Danach ruhig: kein weiterer Abruf, kein Schreiben', stapel === s1 && schreib === 1, [stapel, s1, schreib]);
  // Verschieben und Umbenennen im OneDrive
  ordner.B = 'Archiv/Strom & Wasser 100%'; ordner.F = 'Archiv/Versicherung';
  await laden(); await ablegen();
  pruef('Vorschlag für Absender folgt dem verschobenen, umbenannten Ordner', await p.inputValue('[data-tf="0"]') === 'Archiv/Strom & Wasser 100%' && /Ordner vorhanden/.test(await p.innerText('[data-pruef="0"]')), [await p.inputValue('[data-tf="0"]'), await p.innerText('[data-pruef="0"]')]);
  pruef('Baum zeigt ihn an der neuen Stelle', (await p.innerText('#dlg2 .ob-zeile.gewaehlt')).includes('Strom & Wasser'));
  pruef('Neuer Ort dauerhaft gemerkt', status.mailOrdner['@stadtwerke.test'] === 'Archiv/Strom & Wasser 100%', status.mailOrdner);
  await p.click('#dlg2 [data-zu]'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await p.click('[data-pruefen="P1"]'); await p.click('#az-aktion'); await p.click('#sa-ablegen'); await p.waitForTimeout(700);
  pruef('Auch Claudes Vorschlag folgt', await p.inputValue('#p-ordner') === 'Archiv/Versicherung', await p.inputValue('#p-ordner'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  // Übergeordneter Ordner umbenannt
  ordner.D = 'Ablage'; ordner.B = 'Ablage/Strom & Wasser 100%'; ordner.F = 'Ablage/Versicherung';
  await laden(); await ablegen();
  pruef('Übergeordneter Ordner umbenannt: folgt', await p.inputValue('[data-tf="0"]') === 'Ablage/Strom & Wasser 100%', await p.inputValue('[data-tf="0"]'));
  // Während das Fenster offen ist verschoben: nicht still, sondern neu bestätigen
  ordner.B = 'Belege/Stadtwerke'; hoch.length = 0;
  await p.click('#a-ok'); await p.waitForTimeout(1300);
  pruef('Unterwegs verschoben: nichts abgelegt, neuer Ort im Feld, Hinweis', !hoch.length && !angelegt.length && await p.inputValue('[data-tf="0"]') === 'Belege/Stadtwerke' && /verschoben oder umbenannt/.test(await p.innerText('#meldung')), [hoch, angelegt, await p.inputValue('[data-tf="0"]'), await p.innerText('#meldung')]);
  await p.waitForTimeout(700); await p.click('#a-ok'); await p.waitForTimeout(1500);
  pruef('Zweites Tippen legt am neuen Ort ab', hoch.join() === 'Belege/Stadtwerke' && !angelegt.length, [hoch, angelegt]);
  // Alter Pfad wieder vorhanden: gilt weiter (Jahreswechsel)
  ordner.B = 'Belege/Stadtwerke 2026'; ordner.G = 'Belege/Stadtwerke';
  await laden(); await ablegen();
  pruef('Neuer Ordner mit altem Namen gewinnt', await p.inputValue('[data-tf="0"]') === 'Belege/Stadtwerke' && status.ordnerIds['belege/stadtwerke'] === 'G', [await p.inputValue('[data-tf="0"]'), status.ordnerIds]);
  // Gelöscht: kein falsches Ziel
  await p.click('#dlg2 [data-zu]'); await p.waitForTimeout(700); delete ordner.G; await laden(); await ablegen();
  pruef('Gelöschter Ordner: ehrlich „fehlt“', /Ordner fehlt/.test(await p.innerText('[data-pruef="0"]')) && /gibt es in „Belege“ nicht/.test(await p.innerText('#dlg2 .ob-info')), await p.innerText('[data-pruef="0"]'));
  pruef('Übrige Daten unverändert', status.version === 1 && status.protokoll.length === 2 && status.protokoll[0].ordner === 'Belege');
  pruef('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? 'ORDNER MERKEN: BESTANDEN' : 'ORDNER MERKEN: FEHLER'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
