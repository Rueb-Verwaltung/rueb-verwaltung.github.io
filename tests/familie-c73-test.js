// C73 Familie: Kundenkarten – anlegen, Code groß zeigen, ohne Netz aus dem Gerätespeicher; Codes mit unabhängigem Leser (zxing) geprüft
const { chromium, devices } = require('playwright');
let ZX = null;
for (const pfad of ['@zxing/library', process.env.ZXING_PFAD || '/tmp/claude-0/s/545963958942/scratchpad/zx/node_modules/@zxing/library']) { try { ZX = require(pfad); break; } catch (e) {} }
(async () => {
  const b = await chromium.launch(); let ok = true;
  const pr = (n, c, i) => { console.log((c ? 'OK   ' : 'FEHL ') + n); if (!c) { ok = false; if (i !== undefined) console.log('    ', JSON.stringify(i).slice(0, 500)); } };
  let daten = { version: 1, listen: [{ id: 'l1', name: 'Einkauf', punkte: [] }], routinen: [], vertraege: [], darlehen: [], zaehler: [], fristen: [], maengel: [], unbekannt: { bleibt: true } };
  let netz = true;
  const ctx = await b.newContext({ ...devices['iPhone 13'] }); let et = 1;
  await ctx.route('https://graph.microsoft.com/**', async (r) => { if (!netz) return r.abort('internetdisconnected');
    const u = decodeURIComponent(r.request().url()), m = r.request().method(); const json = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/$batch')) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes('familie-daten.json') && m === 'GET') return json({ eTag: 'e' + et, '@microsoft.graph.downloadUrl': 'https://dl.test/d' });
    if (u.includes('familie-daten.json') && m === 'PUT') { daten = JSON.parse(r.request().postData()); et++; return json({ eTag: 'e' + et }); }
    if (m === 'PUT') return json({ id: 'x' });
    return json({ value: [] }, u.includes('children') ? 200 : 404); });
  await ctx.route('https://dl.test/d', (r) => (netz ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(daten) }) : r.abort('internetdisconnected')));
  await ctx.addInitScript(() => { localStorage.setItem('fa.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/familie/#listen'); await p.waitForTimeout(2500);
  pr('Listen: Kurzweg „Kundenkarten“ oben', await p.isVisible('.karten-link'));
  await p.click('.karten-link'); await p.waitForTimeout(600);
  let t = await p.innerText('main');
  pr('Leere Mappe mit Anleitung', /Noch keine Kundenkarte/.test(t) && (await p.innerText('#titel')) === 'Kundenkarten', t);
  // Karte anlegen
  await p.click('.plus'); await p.waitForTimeout(400);
  await p.fill('#f-name', 'Testmarkt'); await p.fill('#f-nummer', '4006381333931'); await p.selectOption('#f-format', 'ean13'); await p.selectOption('#f-farbe', '#0050aa');
  await p.click('#fform [type=submit]'); await p.waitForTimeout(1500);
  pr('Gespeichert in OneDrive-Datei, andere Daten bleiben', daten.karten && daten.karten.length === 1 && daten.karten[0].nummer === '4006381333931' && daten.unbekannt.bleibt === true, daten.karten);
  pr('Nach dem Sichern gleich groß gezeigt', await p.isVisible('dialog.karte-vollbild[open] .code-svg'));
  t = await p.innerText('dialog.karte-vollbild');
  pr('Nummer lesbar in Vierergruppen', /4006 3813 3393 1/.test(t), t);
  await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c73-vollbild.png' });
  await p.click('dialog.karte-vollbild [data-zu]'); await p.waitForTimeout(300);
  // zweite Karte per QR, dritte Code 128
  for (const [n, nr, f, farbe] of [['Bonus QR', 'PB-3082 1234 5678', 'qr', '#cc071e'], ['Drogerie', '9876543210123', 'code128', '#6b2c91']]) {
    await p.click('.plus'); await p.waitForTimeout(400);
    await p.fill('#f-name', n); await p.fill('#f-nummer', nr); await p.selectOption('#f-format', f); await p.selectOption('#f-farbe', farbe);
    await p.click('#fform [type=submit]'); await p.waitForTimeout(1500);
    await p.click('dialog.karte-vollbild [data-zu]'); await p.waitForTimeout(300);
  }
  pr('Drei Karten in der Mappe', (await p.$$('.kunden-karte')).length === 3);
  await p.screenshot({ path: '/tmp/claude-0/s/545963958942/scratchpad/c73-mappe.png' });
  // Codes mit unabhängigem Leser prüfen
  const muster = await p.evaluate(() => ({ ean: ean13Muster('400638133393').module, ean13: ean13Muster('4006381333931').text, c1: code128Muster('9876543210123').module, c2: code128Muster('ABC-123x').module, qr: qrMatrix('PB-3082 1234 5678'),
    falsch: (() => { try { ean13Muster('4006381333932'); return ''; } catch (e) { return e.message; } })(), summen: (() => { const t = []; return t; })() }));
  pr('EAN-13: Prüfziffer ergänzt, falsche erkannt', muster.ean13 === '4006381333931' && /Prüfziffer/.test(muster.falsch), muster.falsch);
  if (ZX) {
    const lesen = (bild, w, h, formate) => {
      const lum = new Uint8ClampedArray(w * h); for (let i = 0; i < w * h; i++) lum[i] = bild[i] ? 0 : 255;
      const src = new ZX.RGBLuminanceSource(lum, w, h); const bmp = new ZX.BinaryBitmap(new ZX.HybridBinarizer(src));
      const hints = new Map([[ZX.DecodeHintType.POSSIBLE_FORMATS, formate], [ZX.DecodeHintType.TRY_HARDER, true]]);
      const r = new ZX.MultiFormatReader(); r.setHints(hints); return r.decode(bmp).getText();
    };
    const strich = (m, fmt) => { const s = 3, rand = 12, w = (m.length + 2 * rand) * s, h = 60; const img = new Array(w * h).fill(false);
      for (let y = 0; y < h; y++) for (let i = 0; i < m.length; i++) if (m[i] === '1') for (let k = 0; k < s; k++) img[y * w + (i + rand) * s + k] = true; return lesen(img, w, h, [fmt]); };
    const qr = (z) => { const s = 6, rand = 4, n = z.length, w = (n + 2 * rand) * s; const img = new Array(w * w).fill(false);
      z.forEach((zeile, r) => zeile.forEach((an, c) => { if (an) for (let a = 0; a < s; a++) for (let bb = 0; bb < s; bb++) img[((r + rand) * s + a) * w + (c + rand) * s + bb] = true; })); return lesen(img, w, w, [ZX.BarcodeFormat.QR_CODE]); };
    const probe = (f) => { try { return f(); } catch (e) { return 'FEHLER ' + (e.message || e.name || e); } };
    const e1 = probe(() => strich(muster.ean, ZX.BarcodeFormat.EAN_13)), c1 = probe(() => strich(muster.c1, ZX.BarcodeFormat.CODE_128)), c2 = probe(() => strich(muster.c2, ZX.BarcodeFormat.CODE_128)), q = probe(() => qr(muster.qr));
    pr('Leser liest EAN-13', e1 === '4006381333931', e1);
    pr('Leser liest Code 128 (Ziffern, ungerade Länge)', c1 === '9876543210123', c1);
    pr('Leser liest Code 128 (Buchstaben)', c2 === 'ABC-123x', c2);
    pr('Leser liest QR', q === 'PB-3082 1234 5678', q);
  } else console.log('HINW zxing nicht installiert – Lesetest übersprungen');
  // ohne Netz: Mappe aus dem Gerätespeicher
  netz = false;
  await p.goto('http://localhost:8780/familie/#karten'); await p.reload(); await p.waitForTimeout(2500);
  pr('Ohne Netz: drei Karten aus dem Gerätespeicher', (await p.$$('.kunden-karte')).length === 3, await p.innerText('main'));
  await p.click('.kunden-karte >> nth=0'); await p.waitForTimeout(500);
  pr('Ohne Netz: Code groß, Bearbeiten möglich (wird nachgetragen)', await p.isVisible('dialog.karte-vollbild[open] .code-svg') && (await p.isVisible('#kv-bearb')), [await p.isVisible('dialog.karte-vollbild[open] .code-svg'), await p.isVisible('#kv-bearb'), await p.innerText('#stand'), await p.evaluate(() => !!S.daten)]);
  await p.click('dialog.karte-vollbild [data-zu]'); await p.waitForTimeout(300);
  pr('Zuletzt genutzte Karte steht vorn', (await p.innerText('.kunden-karte >> nth=0')).includes((await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('fa.kartenGenutzt')); const id = Object.entries(g).sort((a, b) => b[1].localeCompare(a[1]))[0][0]; return JSON.parse(localStorage.getItem('fa.karten')).find((k) => k.id === id).name; }))));
  netz = true;
  // Startseite: Favorit
  const s = await ctx.newPage(); await s.goto('http://localhost:8780/'); await s.waitForTimeout(1500);
  pr('Startseite: Favorit „Kundenkarten“', await s.isVisible('#favoriten a[href="familie/#karten"]'));
  pr('Keine JS-Fehler', !errs.length, errs);
  await b.close(); console.log(ok ? '\nC73: BESTANDEN' : '\nC73: FEHLGESCHLAGEN'); process.exit(ok ? 0 : 1);
})();
