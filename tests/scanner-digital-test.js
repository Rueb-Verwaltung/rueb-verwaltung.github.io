// Scanner: Ergebnis sieht immer digital aus, auch angeschnitten oder bei wenig Licht; „Farbfoto“ wird nicht für den nächsten Scan gemerkt.
const { chromium } = require("playwright"), path = require("path");
(async () => {
  const b = await chromium.launch(), p = await b.newPage(); let fehler = 0;
  const pruefe = (n, ok, w) => { console.log(ok ? "ok  " : "FEHLER", n, w ?? ""); if (!ok) fehler++; };
  p.on("pageerror", (e) => pruefe("Seitenfehler " + e.message, false));
  await p.goto("http://localhost:8780/scan-eingang/"); await p.addScriptTag({ path: path.join(__dirname, "scanner-szenen.js") });
  for (const [name, zoom, vy, hell, rausch, ganz] of [["angeschnitten", 1.6, 0, 1, 0, true], ["unten fehlt", 1.15, 0.13, 1, 0, true], ["wenig Licht", 1, 0, 0.35, 14, false]]) {
    const r = await p.evaluate(async ([zoom, vy, hell, rausch]) => {
      const W = 1350, H = 1800, f = SZENEN.foto({ kipp: 14, dreh: 3, W, H, saat: 42, tisch: "holz" }), c = KAMERA.leinwand(W, H), g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(f.canvas, W / 2 - W * zoom / 2, H / 2 - H * zoom / 2 + vy * H, W * zoom, H * zoom);
      if (rausch || hell !== 1) { let s = 7; const z = () => (s = (s * 16807) % 2147483647) / 2147483647, im = g.getImageData(0, 0, W, H), d = im.data; for (let i = 0; i < d.length; i += 4) { const n = (z() + z() - 1) * rausch; for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * hell + n; } g.putImageData(im, 0, 0); }
      const e = await SCANSEITE({ blob: new Blob([await KAMERA.jpegVon(c, 0.9)], { type: "image/jpeg" }) }), k = await KAMERA.bildLaden(new Blob([e.jpeg])), d = k.getContext("2d").getImageData(0, 0, k.width, k.height).data;
      let weiss = 0, n = 0; for (let i = 0; i < d.length; i += 16) { n++; if (Math.min(d[i], d[i + 1], d[i + 2]) > 250) weiss++; } return { weiss: weiss / n, sicher: e.sicher, hoch: k.height / k.width };
    }, [zoom, vy, hell, rausch]);
    pruefe(`${name}: Hintergrund weiß`, r.weiss > 0.85, (r.weiss * 100).toFixed(0) + " %");
    pruefe(`${name}: nicht auf einen Streifen beschnitten`, r.hoch > 1.1, r.hoch.toFixed(2));
    if (ganz) pruefe(`${name}: Warnung „Kanten prüfen“`, r.sicher === false);
  }
  const m = await p.evaluate(() => { localStorage.setItem("scan-eingang:scanModus", "farbe"); return fetch("scan-live.js").then((r) => r.text()).then((t) => !/scanModus/.test(t)); });
  pruefe("Darstellung wird nicht dauerhaft gemerkt", m);
  await b.close(); if (fehler) process.exit(1);
})();
