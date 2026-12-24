// Scanner: Glättung (jede Textzeile gerade) und Retusche (Finger, Lochung, Knicke) gegen Testfotos mit bekannter Lösung.
// Gegenprobe: Gestaltung des Dokuments (Farbbalken, Hautton-Flächen, Linien bis zum Rand, Punkte am Rand) bleibt stehen. Braucht den Testserver auf Port 8780.
const { chromium } = require("playwright"), path = require("path");
(async () => {
  const b = await chromium.launch(); let fehler = 0; const pruefe = (n, ok, w) => { console.log(ok ? "ok  " : "FEHLER", n, w ?? ""); if (!ok) fehler++; };
  const seite = async () => { const p = await b.newPage(); p.on("pageerror", (e) => pruefe("Seitenfehler " + e.message, false)); await p.goto("http://localhost:8780/scan-eingang/"); await p.addScriptTag({ path: path.join(__dirname, "scanner-szenen.js") }); return p; };
  // [Szene, größte erlaubte Zeilenwelle in mm, erwartete Retusche]
  const faelle = [["gerade, Holz", 0.8, {}], ["gewölbt", 0.9, {}], ["Buchrücken", 2, {}], ["schräge Welle", 2.2, {}], ["Brieffalten", 2.9, {}], ["wenig Text", 1.1, {}], ["Finger", 0.8, { finger: 1 }], ["Finger dunkel", 1.1, { finger: 2 }], ["Lochung", 1.3, { loecher: 2 }], ["Knick dunkel", 1.5, { knicke: 2 }]];
  const lauf = async (p) => { while (faelle.length) { const [name, grenze, soll] = faelle.shift();
    const r = await p.evaluate(async (name) => {
      const f = SZENEN.foto({ W: 2268, H: 3024, ...SZENEN.LISTE[name] }), W = f.W, H = f.H, px = f.canvas.getContext("2d").getImageData(0, 0, W, H).data, g = SCANRECHNEN.glaetten(px, W, H, SCANRECHNEN.eckenFoto(px, W, H).ecken); let welle = 0;
      for (let j = 4; j <= 56; j++) { const v = []; for (let i = 4; i <= 56; i++) { const [x, y] = g.karte(i / 60, j / 60), q = Math.round(y) * W + Math.round(x); if (f.U[q] >= 0) v.push(f.V[q] * 210 * f.verh); } if (v.length) welle = Math.max(welle, Math.max(...v) - Math.min(...v)); }
      const s = await SCANSEITE({ blob: new Blob([await KAMERA.jpegVon(f.canvas, 0.92)], { type: "image/jpeg" }) }), o = await KAMERA.ocr(new Blob([s.jpeg], { type: "image/jpeg" })), wort = f.text.split(/\s+/), da = o.text.split(/\s+/); let t = 0; for (const x of wort) { const i = da.indexOf(x); if (i >= 0) { da.splice(i, 1); t++; } }
      const k = await KAMERA.bildLaden(new Blob([s.jpeg])), d = k.getContext("2d").getImageData(0, 0, k.width, k.height).data; let rand = 0; const dkl = (x, y) => d[(y * k.width + x) * 4 + 1] < 215; for (let y = 0; y < k.height; y++) for (let x = 0; x < k.width * 0.04; x++) for (const X of [x, k.width - 1 - x]) if (dkl(X, y)) rand++; for (let y = 0; y < k.height * 0.015; y++) for (let x = 0; x < k.width; x++) for (const Y of [y, k.height - 1 - y]) if (dkl(x, Y)) rand++;
      // Knickreste: lange dünne dunkle Striche außerhalb des Kastens
      let strich = 0; for (let y = 0; y < k.height; y++) { if (y < k.height * 0.2 || y > k.height * 0.46 && y < k.height * 0.6) continue; let n = 0; for (let x = 0; x < k.width * 0.7; x++) { if (dkl(x, y)) n++; else { if (n > 45) strich += n; n = 0; } } }
      return { welle, weg: s.weg, text: t / wort.length, rand, strich }; }, name);
    pruefe(`${name}: Zeilen gerade`, r.welle <= grenze, r.welle.toFixed(2) + " mm"); pruefe(`${name}: Text vollständig`, r.text >= 0.97, (r.text * 100).toFixed(0) + " %"); const erw = { finger: 0, loecher: 0, knicke: 0, ...soll };
    pruefe(`${name}: Retusche wie erwartet`, Object.keys(erw).every((k) => erw[k] === r.weg[k]), JSON.stringify(r.weg)); pruefe(`${name}: Rand sauber`, r.rand < 25, r.rand); if (soll.knicke) pruefe(`${name}: keine Spur vom Knick`, r.strich === 0, r.strich); } };
  const [p1, p2, p3] = await Promise.all([seite(), seite(), seite()]); await Promise.all([lauf(p1), lauf(p2), lauf(p3)]);
  // Gegenprobe auf der flachen Seite: 10 Bildpunkte je mm
  const g = await p1.evaluate(() => { const mm = 10, W = 2100, H = 2970, aus = {}; const bild = (malen) => { const c = KAMERA.leinwand(W, H), g = c.getContext("2d", { willReadFrequently: true }); g.scale(mm, mm); g.fillStyle = "#dedacf"; g.fillRect(0, 0, 210, 297); g.fillStyle = "#222"; for (let y = 60; y < 250; y += 7) for (let x = 25; x < 165; x += 9) g.fillRect(x, y, 7, 2.2); malen(g); return g.getImageData(0, 0, W, H).data; };
    const F = { "Farbbalken am Rand": (g) => { g.fillStyle = "#d9793a"; g.fillRect(0, 0, 210, 14); g.fillRect(202, 100, 8, 60); g.fillStyle = "#c98f72"; g.fillRect(0, 150, 12, 30); }, "Hautton-Bild am Rand": (g) => { g.fillStyle = "#d8a184"; g.fillRect(170, 20, 40, 30); },
      "Linien bis zum Rand": (g) => { g.fillStyle = "#1c1c1c"; g.fillRect(0, 99, 210, 0.7); g.fillStyle = "#2a2a90"; g.fillRect(0, 199, 210, 0.7); }, "graue Tabellenlinien im Satzspiegel": (g) => { g.fillStyle = "#999"; for (let y = 58; y < 250; y += 14) g.fillRect(20, y, 170, 0.4); }, "Punkte am Rand": (g) => { g.fillStyle = "#222"; for (const y of [70, 95, 120, 165]) { g.beginPath(); g.arc(12, y, 2.8, 0, 7); g.fill(); } } };
    for (const n in F) { const px = bild(F[n]), vor = px.slice(), w = KAMERA.retusche(px, W, H, mm); let anders = 0; for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - vor[i]) > 6) anders++; aus[n] = { ...w, anders }; } return aus; });
  for (const n in g) pruefe(`Gegenprobe ${n}: nichts entfernt`, g[n].anders === 0, JSON.stringify(g[n]));
  await b.close(); console.log(fehler ? "FEHLER" : "SCANNER-RETUSCHE BESTANDEN"); if (fehler) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
