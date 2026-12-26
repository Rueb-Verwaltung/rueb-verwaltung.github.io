// Scanner (C217, Nachbesserung): geknicktes Formular mit sehr feiner Schrift. Feine Striche satt, Papier weiß, Spalten gerade, kein Tisch am Rand.
// Alles erfunden, die richtige Lösung ist aus der Testszene bekannt. Braucht den Testserver auf Port 8780.
const { chromium } = require("playwright"), path = require("path"), fs = require("fs"), BILD = process.env.BILDER;
let ok = true; const pruef = (n, b, info) => { console.log((b ? "OK   " : "FEHL ") + n + (info === undefined ? "" : "  " + JSON.stringify(info))); if (!b) ok = false; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage(), fehler = []; p.on("pageerror", (e) => fehler.push(e.message));
  await p.goto("http://localhost:8780/scan-eingang/", { timeout: 90000 }); await p.addScriptTag({ path: path.join(__dirname, "scanner-szenen.js") });
  for (const n of await p.evaluate(() => Object.keys(SZENEN.FORMULAR))) {
    const r = await p.evaluate(async ([n, zeigen]) => {
      const W = 2268, H = 3024, f = SZENEN.foto({ ...SZENEN.FORMULAR[n], W, H }), px = f.canvas.getContext("2d").getImageData(0, 0, W, H).data, e = SCANRECHNEN.eckenFoto(px, W, H), G = SCANRECHNEN.glaetten(px, W, H, e.ecken);
      KAMERA.retusche(G.px, G.w, G.h, G.w / 210); let c = KAMERA.leinwand(G.w, G.h); c.getContext("2d").putImageData(new ImageData(G.px, G.w, G.h), 0, 0); c = KAMERA.verbessern(c, "digital"); const d = c.getContext("2d").getImageData(0, 0, G.w, G.h).data;
      const wo = (u, v) => { const [x, y] = G.karte(u, v), q = Math.round(y) * W + Math.round(x); return [f.U[q], f.V[q]]; };
      let spalte = 0; for (const u of [0.1, 0.5, 0.8, 0.93]) { const a = []; for (let v = 0.03; v < 0.98; v += 0.02) { const s = wo(u, v)[0]; if (s >= 0) a.push(s); } spalte = Math.max(spalte, Math.max(...a) - Math.min(...a)); }
      const T = f.tex.data, tw = f.tex.width, th = f.tex.height, klein = new Uint8Array(tw * th); for (const [x, y, w, h] of f.klein) for (let b = y | 0; b < y + h; b++) for (let a = x | 0; a < x + w; a++) klein[b * tw + a] = 1;
      let schmutz = 0, tinte = 0, blass = 0, papier = 0, weiss = 0;
      for (let y = 2; y < G.h; y += 3) for (let x = 2; x < G.w; x += 3) { const [s, t] = wo((x + 0.5) / G.w, (y + 0.5) / G.h), l = d[(y * G.w + x) * 4 + 1]; if (!(s >= 0)) { if (l < 235) schmutz++; continue; }
        const X = Math.min(tw - 12, Math.max(11, s * tw | 0)), Y = Math.min(th - 12, Math.max(11, t * th | 0)), q = Y * tw + X, hell = (i) => T[i * 4 + 1] > 240; if (T[q * 4 + 1] < 110 && klein[q]) { tinte++; if (l > 170) blass++; } else if ([q, q - 10, q + 10, q - 9 * tw, q + 9 * tw].every(hell)) { papier++; if (l > 250) weiss++; } }
      return { spalte: +(spalte * 210).toFixed(1), blass: Math.round(blass / tinte * 100), weiss: Math.round(weiss / papier * 100), schmutz: +(schmutz * 900 / G.w / G.h).toFixed(3), bild: zeigen ? c.toDataURL("image/jpeg", 0.9) : "" };
    }, [n, !!BILD]);
    if (BILD) { fs.mkdirSync(BILD, { recursive: true }); fs.writeFileSync(path.join(BILD, "c217-" + n.replace(/\W+/g, "-") + ".jpg"), Buffer.from(r.bild.split(",")[1], "base64")); } delete r.bild;
    pruef(n + ": feine Schrift satt", r.blass <= 25, r.blass + " % blass"); pruef(n + ": Papier bleibt weiß", r.weiss >= 93, r.weiss + " %"); pruef(n + ": Spalten gerade", r.spalte <= 2.2, r.spalte + " mm"); pruef(n + ": kein Tisch am Rand", r.schmutz <= 0.05, r.schmutz + " %");
  }
  // Hand geht vor: von Hand gesetzte Ecken werden nicht verschoben
  const h = await p.evaluate(() => { const W = 1134, H = 1512, f = SZENEN.foto({ ...SZENEN.FORMULAR["Formular, unten hoch"], W, H }), px = f.canvas.getContext("2d").getImageData(0, 0, W, H).data, e = SCANRECHNEN.eckenFoto(px, W, H).ecken.map(([x, y]) => [x, y]); e[2][0] -= 90; const G = SCANRECHNEN.glaetten(px, W, H, e, { hand: true }), a = G.karte(1, 1); return Math.hypot(a[0] - e[2][0], a[1] - e[2][1]); });
  pruef("Ecke von Hand bleibt, wo sie gesetzt wurde", h < 14, +h.toFixed(1)); pruef("keine Skriptfehler", !fehler.length, fehler);
  await b.close(); console.log(ok ? "SCANNER-FORMULAR BESTANDEN" : "FEHLER"); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
