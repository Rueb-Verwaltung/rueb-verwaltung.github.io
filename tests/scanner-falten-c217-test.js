// Scanner (C217): gefaltete Blätter ganz erkennen, ein Blatt daneben nicht mitnehmen; in der Kamera durch Tippen mithelfen (Stelle, Ecke, vier Ecken), Ecken wandern mit.
// Kamera ist eine Leinwand, die der Test selbst bemalt. Braucht den Testserver auf Port 8780.
const { chromium, devices } = require("playwright"), path = require("path"), fs = require("fs"), BILD = process.env.BILDER;
let ok = true; const pruef = (n, b, info) => { console.log((b ? "OK   " : "FEHL ") + n + (info === undefined ? "" : "  " + (typeof info === "string" ? info : JSON.stringify(info)).slice(0, 300))); if (!b) ok = false; };
const HILF = () => { window.deckung = (A, B, w, h) => { const E = SCANRECHNEN.enthaelt; let u = 0, s = 0; for (let y = 0; y < 160; y++) for (let x = 0; x < 120; x++) { const a = E(A, x / 120 * w, y / 160 * h), b = E(B, x / 120 * w, y / 160 * h); u += a || b; s += a && b; } return s / u; }; };
(async () => {
  const b = await chromium.launch(), fehler = [];
  const seite = async (opt) => { const c = await b.newContext(opt), p = await c.newPage(); p.on("pageerror", (e) => fehler.push(e.message));
    await p.addInitScript(() => { delete window.ImageCapture; localStorage.setItem("scan-eingang:kameraText", '"aus"'); navigator.mediaDevices.getUserMedia = async () => window.film.captureStream(15); });
    await p.goto("http://localhost:8780/scan-eingang/", { timeout: 90000 }); await p.addScriptTag({ path: path.join(__dirname, "scanner-szenen.js") }); await p.evaluate(HILF); return p; };
  const p1 = await seite({}), p2 = await seite({ ...devices["Pixel 7"] });

  /* 1. Ohne Hilfe. „Zickzack, hell“ geht nur mit Tippen: Lage und Tisch haben denselben Ton */
  const namen = await p1.evaluate(() => [...Object.keys(SZENEN.GEFALTET).filter((n) => n !== "Zickzack, hell").map((n) => ["GEFALTET", n]), ...Object.keys(SZENEN.NACHBAR).map((n) => ["NACHBAR", n])]);
  const teil1 = async () => { for (const [g, n] of namen) { const r = await p1.evaluate(([g, n]) => { const f = SZENEN.foto({ ...SZENEN[g][n], W: 1080, H: 1440 }), px = f.canvas.getContext("2d").getImageData(0, 0, 1080, 1440).data, e = SCANRECHNEN.eckenFoto(px, 1080, 1440); return deckung(e.ecken, f.ecken, 1080, 1440); }, [g, n]); pruef(`${n}: ${g === "NACHBAR" ? "nur das eine Blatt" : "ganzes Blatt"}`, r > 0.93, r.toFixed(3)); } };

  /* 2. Tippen im Kamerabild */
  const zeig = (g, n) => p2.evaluate(([g, n]) => { const f = SZENEN.foto({ ...SZENEN[g][n], W: 1080, H: 1440 }); window.szene = f; window.versatz = [0, 0]; window.film ||= Object.assign(document.createElement("canvas"), { width: 1080, height: 1440 }); const x = film.getContext("2d"); clearInterval(window.uhr); window.uhr = setInterval(() => { x.fillStyle = "#8a8782"; x.fillRect(0, 0, 1080, 1440); x.drawImage(f.canvas, versatz[0], versatz[1]); }, 60); }, [g, n]);
  const stand = () => p2.evaluate(() => { const poly = document.querySelector(".sc-rahmen polygon"), q = poly.hasAttribute("hidden") ? null : poly.getAttribute("points").split(" ").map((s) => s.split(",").map(Number)); return { d: q ? deckung(q, szene.ecken.map(([x, y]) => [x + versatz[0], y + versatz[1]]), 1080, 1440) : 0, hand: poly.classList.contains("hand"), text: document.querySelector(".sc-hinweis").textContent, punkte: document.querySelectorAll(".sc-rahmen circle").length, zurueck: !document.querySelector('[data-k="zurueck"]').hidden }; });
  const tipp = async (s, t) => { const [x, y] = await p2.evaluate(([s, t]) => { const H = SCANRECHNEN.homographie([[0, 0], [1, 0], [1, 1], [0, 1]], szene.ecken), a = SCANRECHNEN.anwenden(H, s, t), r = document.querySelector(".sc-bild video").getBoundingClientRect(), k = Math.min(r.width / 1080, r.height / 1440); return [r.left + (r.width - 1080 * k) / 2 + (a[0] + versatz[0]) * k, r.top + (r.height - 1440 * k) / 2 + (a[1] + versatz[1]) * k]; }, [s, t]); await p2.touchscreen.tap(x, y); };
  const bis = async (f, ms = 25000) => { let s; for (const t0 = Date.now(); Date.now() - t0 < ms;) { s = await stand(); if (f(s)) return s; await p2.waitForTimeout(120); } return s; };
  const foto = (n) => { if (BILD) { fs.mkdirSync(BILD, { recursive: true }); return p2.screenshot({ path: `${BILD}/c217-${n}.png` }); } };
  const oeffnen = async (g, n) => { await zeig(g, n); await p2.evaluate(() => { window.sc = SCANNER.starten(); }); };
  const schliessen = async () => { await p2.click('[data-k="zu"]'); if (await p2.$("#dlg2[open]")) await p2.click("#dlg2 button[type=submit]"); await p2.waitForSelector("#scanner", { state: "detached" }); };
  const aufnahme = async () => { await p2.click('[data-k="foto"]'); await p2.waitForFunction(() => sc.seiten()[0]?.stand === "fertig", null, { timeout: 90000 }); return p2.evaluate(() => { const s = sc.seiten()[0]; return { d: deckung(s.ecken.map(([x, y]) => [x * 1080, y * 1440]), szene.ecken.map(([x, y]) => [x + versatz[0], y + versatz[1]]), 1080, 1440), sicher: s.sicher }; }); };

  const teil2 = async () => {
  await oeffnen("TIPPEN", "Lage fehlt"); let s = await bis((s) => s.d > 0.1); pruef("Ausgangslage: nur ein Teil erkannt", s.d > 0.1 && s.d < 0.8, s); await foto("1-teil");
  await tipp(0.72, 0.5); await p2.waitForTimeout(300); s = await stand(); pruef("Tippen in den Rahmen ändert nichts", s.punkte === 0 && /gehört schon/.test(s.text), s);
  await tipp(0.22, 0.25); s = await bis((s) => s.d > 0.92); pruef("Tippen auf die fehlende Lage erweitert auf das ganze Blatt", s.d > 0.92 && s.punkte === 1 && !s.hand && s.zurueck, s); await foto("2-erweitert");
  await p2.evaluate(() => { versatz = [45, -30]; }); await p2.waitForTimeout(500); s = await bis((s) => s.d > 0.92); pruef("Rahmen bleibt ganz, wenn sich das Bild bewegt", s.d > 0.92 && s.punkte === 1, s);
  await p2.evaluate(() => { versatz = [0, 0]; }); await p2.waitForTimeout(500); await p2.click('[data-k="zurueck"]'); s = await bis((s) => s.d > 0.1 && s.d < 0.8); pruef("Zurücksetzen: Randerkennung arbeitet wieder allein", s.d < 0.8 && !s.punkte && !s.zurueck, s);
  await tipp(0.22, 0.25); await bis((s) => s.d > 0.92); let a = await aufnahme(); pruef("Foto übernimmt das erweiterte Blatt", a.d > 0.93 && a.sicher, a); s = await stand(); pruef("nach der Aufnahme gilt die Hilfe nicht mehr", !s.punkte && !s.zurueck, s); await schliessen();

  // Kante kaum zu sehen: wie ein Mensch vorgehen – fehlende Lage antippen, dann der Aufforderung folgen
  await oeffnen("TIPPEN", "Kante unsichtbar"); s = await bis((s) => s.d > 0.05 || /Ganzes Blatt/.test(s.text)); pruef("Ausgangslage 2: ganzes Blatt nicht erkannt", s.d < 0.8, s);
  const antwort = () => bis((s) => !/Wird geprüft/.test(s.text), 15000); await tipp(0.5, 0.85); s = await antwort(); let n = 1, gebeten = /Ecke/.test(s.text);
  for (const E = [[0, 0], [1, 0], [1, 1], [0, 1]]; n < 14 && !(s.hand && s.d > 0.95); ) { const e = E.shift(); E.push(e); await tipp(...e); n++; s = await antwort(); gebeten ||= /Ecke/.test(s.text); await p2.waitForTimeout(250); s = await stand(); }
  pruef("Kante nicht zu sehen: bittet um die Ecken", gebeten); pruef("Ecken antippen setzt den Rahmen", s.d > 0.95 && s.hand && s.punkte === 4, [n + " mal getippt", s]); await foto("3-ecken");
  for (let i = 1; i <= 12; i++) { await p2.evaluate((i) => { versatz = [-5 * i, 6 * i]; }, i); await p2.waitForTimeout(200); } await p2.waitForTimeout(600); s = await stand(); pruef("Ecken wandern mit dem Bild mit", s.d > 0.93 && s.hand, s);
  a = await aufnahme(); pruef("Foto übernimmt die Ecken von Hand", a.d > 0.93 && a.sicher, a); await schliessen();
  };
  await Promise.all([teil1(), teil2()]);
  pruef("keine Skriptfehler", !fehler.length, fehler); await b.close(); console.log(ok ? "SCANNER-FALTEN BESTANDEN" : "FEHLER"); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
