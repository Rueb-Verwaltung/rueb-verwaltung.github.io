// Erzeugt im Browser Testfotos mit bekannter Lösung: Brief als gewölbte Fläche im Raum, Kamera, Tisch, Licht, Rauschen.
// Wird mit page.addScriptTag geladen. SZENEN.foto(einstellungen) → { canvas, U, V, ecken, text }
(function () {
  const zufall = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 1 | s)), (s ^= s + Math.imul(s ^ (s >>> 7), 61 | s)), ((s ^ (s >>> 14)) >>> 0) / 4294967296);
  const SATZ = ["Sehr geehrte Damen und Herren,", "hiermit stellen wir Ihnen die nachfolgenden Leistungen in Rechnung.", "Bitte überweisen Sie den Betrag bis zum 24.12.2026 auf das unten genannte Konto.", "Die Wartung der Heizungsanlage wurde am 03.12.2026 vollständig durchgeführt.", "Alle Messwerte lagen innerhalb der vorgeschriebenen Grenzen.", "Der nächste Termin ist nach Ablauf von zwölf Monaten vorgesehen.", "Für Rückfragen steht Ihnen unser Kundendienst gerne zur Verfügung.", "Die Gewährleistung beträgt fünf Jahre ab dem Tag der Abnahme."];
  function brief(verh = Math.SQRT2, voll = 1, papier = "#fbfaf6", loch) {
    const W = 1700, H = Math.round(W * verh), c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    g.fillStyle = papier; g.fillRect(0, 0, W, H); g.fillStyle = "#1a1a1c"; const zeilen = [];
    const z = (t, x, y, gr = 34, f = "") => { if (y > H - 90) return; g.font = `${f} ${gr}px "DejaVu Sans"`; g.fillText(t, x, y); zeilen.push(t); };
    z("Beispiel Haustechnik GmbH", 160, 190, 52, "bold"); z("Musterweg 12, 12345 Musterstadt", 160, 250); g.fillStyle = "#b3231d"; g.fillRect(1260, 130, 260, 120); g.fillStyle = "#1a1a1c";
    z("Rechnung Nr. 2026-4711", 160, 480, 46, "bold"); let y = 580;
    for (let k = 0; k < 40 * voll; k++) { z(SATZ[k % SATZ.length], 160, y, 31); y += k % 8 === 7 ? 96 : 54; if (k === 9) { g.lineWidth = 3; g.strokeRect(160, y, 1380, 190); z("Wartung 1 Stück 1.034,50 EUR", 200, y + 70, 31); z("Gesamtbetrag 1.234,56 EUR", 200, y + 145, 34, "bold"); y += 260; } }
    if (loch) for (const d of [-1, 1]) { g.fillStyle = loch; g.beginPath(); g.arc(12 * W / 210, H / 2 + d * 40 * W / 210, 2.75 * W / 210, 0, 7); g.fill(); }   // Lochung nach DIN: 80 mm Abstand, 12 mm vom Rand
    return { c, text: zeilen.join(" ") };
  }
  // Formular wie eine Lohnabrechnung (alles erfunden): sehr kleine, graue Schrift, dünne senkrechte und waagrechte Linien, Fußnoten
  function formular() {
    const W = 1700, H = Math.round(W * Math.SQRT2), c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"), klein = [];
    g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, W, H);
    const z = (t, x, y, gr, farbe = "#1a1a1c", schrift = "Arial") => { g.fillStyle = farbe; g.font = `${gr}px ${schrift}`; g.fillText(t, x, y); if (gr < 22) klein.push([x, y - gr, g.measureText(t).width, gr * 1.25]); }, l = (x0, y0, x1, y1, b = 2) => { g.strokeStyle = "#2a2a2c"; g.lineWidth = b; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    z("Abrechnung der Beispielbezüge", 140, 140, 30); z("für Dezember 2026", 650, 140, 30, "#1a1a1c", "Courier New");
    for (let b = 0; b < 9; b++) { const y = 180 + b * 235; l(140, y, 1580, y);
      ["Personal-Nr.", "Geburtsdatum", "Faktor", "Konfession", "Freibetrag jährl.", "Eintritt", "Urlaub Tage", "Betrag"].forEach((t, i) => { z(t, 146 + i * 180, y + 22, 17, "#3a3a3c"); l(140 + i * 180, y, 140 + i * 180, y + 40, 1.5); z(String(1034.5 + b * 111 + i * 7).replace(".", ","), 150 + i * 180, y + 74, 30, "#1a1a1c", "Courier New"); });
      for (let k = 0; k < 3; k++) z("Steuer-Brutto, Solidaritätszuschlag, Kirchensteuer, Beitrag zur Pflegeversicherung, Netto-Abzüge", 146, y + 118 + k * 30, 17, "#3a3a3c"); }
    for (let k = 0; k < 4; k++) z(k + 1 + " Std = Stunden, T = Tage, Km = Kilometer, St = Stück, E = Einmalbezug, P = Pauschalierung, A = Abfindung, V = Vorjahr, W = Entgeltguthaben", 146, 2300 + k * 20, 14, "#3a3a3c");
    l(1340, 600, 1340, 2260); l(1580, 600, 1580, 2260); return { c, text: "", klein };
  }
  // Schlagschatten von Handy und Arm bei Licht von oben: { x, y: Mitte 0..1, weich: Randbreite, tief: Abdunklung, dreh: Grad }
  function handy(x, y, s) {
    const a = (s.dreh || 0) * Math.PI / 180, dx = x - s.x, dy = (y - s.y) * 4 / 3, u = dx * Math.cos(a) + dy * Math.sin(a), v = dy * Math.cos(a) - dx * Math.sin(a);
    const kiste = (hx, hy, mx, my) => Math.max(Math.abs(u - mx) - hx, Math.abs(v - my) - hy), ab = Math.min(kiste(0.17, 0.34, 0, 0), kiste(0.13, 0.7, 0.24, 0.75));
    const q = Math.min(1, Math.max(0, 0.5 - ab / s.weich)); return 1 - s.tief * q * q * (3 - 2 * q);
  }
  function foto(e) {
    const { W = 3024, H = 4032, kipp = 0, dreh = 0, neig = 0, welle = 0, art = "zylinder", tisch = "holz", verh = Math.SQRT2, groesse = 0.86, licht = 0.35, rausch = 5, saat = 7, voll = 1, unschaerfe = 0, papier, schatten, loch, finger, knick, falz, hart = 0.7, nachbar, form } = e;
    const r = zufall(saat), b = form ? formular() : brief(verh, voll, papier, loch), tex = b.c.getContext("2d").getImageData(0, 0, b.c.width, b.c.height), tw = tex.width, th = tex.height;
    const px = new Uint8ClampedArray(W * H * 4), U = new Float32Array(W * H).fill(-1), V = new Float32Array(W * H);
    // Tisch
    const farbe = { holz: [128, 88, 56], dunkel: [52, 54, 60], hell: [214, 208, 198], weiss: [232, 231, 229], kariert: [150, 60, 60] }[tisch];
    const korn = new Float32Array(4096); for (let i = 0; i < 4096; i++) korn[i] = r() - 0.5;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y * W + x) * 4; let k = 1;
      if (tisch === "holz") k = 1 + 0.28 * Math.sin(y / 37 + 3 * Math.sin(x / 700) + 2 * korn[(y >> 4) & 4095]) * (0.6 + korn[(y >> 1) & 4095]) + ((y % 900) < 10 ? -0.4 : 0);
      if (tisch === "kariert") k = ((x >> 7) + (y >> 7)) & 1 ? 1.35 : 0.65;
      px[p] = farbe[0] * k; px[p + 1] = farbe[1] * k; px[p + 2] = farbe[2] * k; px[p + 3] = 255; }
    // Blatt im Raum: s,t in 0…1; Wölbung z
    const f = Math.max(W, H) * 0.78, bw = 1, bh = verh, rad = (g) => g * Math.PI / 180, cd = Math.cos(rad(dreh)), sd = Math.sin(rad(dreh)), ck = Math.cos(rad(kipp)), sk = Math.sin(rad(kipp)), cn = Math.cos(rad(neig)), sn = Math.sin(rad(neig));
    // gefaltet: Höhe der Lagen als Knickpunkte [[Lage, Höhe], …] längs (s) und quer (t)
    const zug = (K, v) => { if (!K) return 0; let i = 0; while (i < K.length - 2 && v > K[i + 1][0]) i++; const [a, b] = [K[i], K[i + 1]]; return a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0]); };
    const hoehe = (s, t) => falz ? zug(falz.t, t) + zug(falz.s, s) : art === "zylinder" ? welle * Math.sin(Math.PI * s) : art === "buch" ? welle * Math.exp(-s * 4.5) : art === "s" ? welle * Math.sin(2 * Math.PI * s) * 0.6 : art === "falten" ? welle * (Math.abs(((t * 3) % 1) - 0.5) * 1.2 + 0.4 * Math.sin(5 * s + 4 * t)) : welle * Math.sin(3.4 * s + 1.8 * t) * (0.5 + 0.5 * t);
    const raum = (s, t) => { let x = (s - 0.5) * bw, y = (t - 0.5) * bh, z = -hoehe(s, t); [x, y] = [x * cd - y * sd, x * sd + y * cd]; [y, z] = [y * ck - z * sk, y * sk + z * ck]; [x, z] = [x * cn + z * sn, -x * sn + z * cn]; return [x, y, z]; };
    let dist = Math.max(bw * f / (W * groesse), bh * f / (H * groesse)), ox = 0, oy = 0; const bild = (s, t) => { const [x, y, z] = raum(s, t), q = f / (z + dist); return [W / 2 + (x + ox) * q, H / 2 + (y + oy) * q, z]; };
    // Kamera so ausrichten, dass das ganze Blatt im Bild liegt (wie beim Fotografieren)
    for (let n = 0; n < 12; n++) { let a = 1e9, b2 = -1e9, c = 1e9, d2 = -1e9; for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const q = bild(i / 12, j / 12); a = Math.min(a, q[0]); b2 = Math.max(b2, q[0]); c = Math.min(c, q[1]); d2 = Math.max(d2, q[1]); }
      ox += (W / 2 - (a + b2) / 2) * dist / f; oy += (H / 2 - (c + d2) / 2) * dist / f; dist *= 1 + 0.8 * (Math.max((b2 - a) / W, (d2 - c) / H) / groesse - 1); }
    const NX = 90, NY = 120, P = []; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) P.push(bild(i / NX, j / NY));
    // weicher Schlagschatten
    const sch = document.createElement("canvas"); sch.width = W; sch.height = H; const sg = sch.getContext("2d"); sg.putImageData(new ImageData(px, W, H), 0, 0);
    sg.save(); sg.shadowColor = "rgba(0,0,0,.55)"; sg.shadowBlur = W * 0.012; sg.shadowOffsetX = W * 0.004; sg.shadowOffsetY = W * 0.005; sg.beginPath();
    for (let i = 0; i <= NX; i++) sg.lineTo(P[i][0], P[i][1]); for (let j = 0; j <= NY; j++) sg.lineTo(P[j * (NX + 1) + NX][0], P[j * (NX + 1) + NX][1]); for (let i = NX; i >= 0; i--) sg.lineTo(P[NY * (NX + 1) + i][0], P[NY * (NX + 1) + i][1]); for (let j = NY; j >= 0; j--) sg.lineTo(P[j * (NX + 1)][0], P[j * (NX + 1)][1]);
    sg.fillStyle = "#eee"; sg.fill(); sg.restore(); const d = sg.getImageData(0, 0, W, H).data;
    if (nachbar) { const q = nachbar.map(([s, t]) => bild(s, t)), k = document.createElement("canvas"); k.width = W; k.height = H; const kg = k.getContext("2d"); kg.putImageData(new ImageData(d, W, H), 0, 0); kg.shadowColor = "rgba(0,0,0,.5)"; kg.shadowBlur = W * 0.008; kg.fillStyle = "#f6f5f1"; kg.beginPath(); q.forEach((p) => kg.lineTo(p[0], p[1])); kg.fill(); d.set(kg.getImageData(0, 0, W, H).data); }   // zweites Blatt daneben
    const Z = new Float32Array(W * H).fill(1e9);
    const dreieck = (a, b2, c2) => { const [A, B, C] = [a, b2, c2], x0 = Math.max(0, Math.floor(Math.min(A.p[0], B.p[0], C.p[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A.p[0], B.p[0], C.p[0]))), y0 = Math.max(0, Math.floor(Math.min(A.p[1], B.p[1], C.p[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(A.p[1], B.p[1], C.p[1])));
      const D = (B.p[1] - C.p[1]) * (A.p[0] - C.p[0]) + (C.p[0] - B.p[0]) * (A.p[1] - C.p[1]); if (!D) return;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const l = ((B.p[1] - C.p[1]) * (x - C.p[0]) + (C.p[0] - B.p[0]) * (y - C.p[1])) / D, m = ((C.p[1] - A.p[1]) * (x - C.p[0]) + (A.p[0] - C.p[0]) * (y - C.p[1])) / D, n = 1 - l - m; if (l < -1e-4 || m < -1e-4 || n < -1e-4) continue;
        const z = l * A.p[2] + m * B.p[2] + n * C.p[2], p = y * W + x; if (z >= Z[p]) continue; Z[p] = z; const s = l * A.s + m * B.s + n * C.s, t = l * A.t + m * B.t + n * C.t; U[p] = s; V[p] = t;
        const u = Math.min(tw - 1.01, Math.max(0, s * tw - 0.5)), v = Math.min(th - 1.01, Math.max(0, t * th - 0.5)), uu = u | 0, vv = v | 0, fx = u - uu, fy = v - vv, q = (vv * tw + uu) * 4, h = 0.004, nx = (hoehe(s + h, t) - hoehe(s - h, t)) / (2 * h), ny = (hoehe(s, t + h) - hoehe(s, t - h)) / (2 * h * verh), sh = Math.max(0.35, 1 - hart * (nx * 0.6 + ny * 0.4)) * (knick ? knick.reduce((a, k) => a * (1 - 0.45 * Math.exp(-(((t - k) * verh * 210) ** 2) / 0.12) - 0.12 * Math.exp(-(((t - k) * verh * 210) ** 2) / 12)), 1) : 1);
        for (let k = 0; k < 3; k++) d[p * 4 + k] = sh * ((tex.data[q + k] * (1 - fx) + tex.data[q + 4 + k] * fx) * (1 - fy) + (tex.data[q + tw * 4 + k] * (1 - fx) + tex.data[q + tw * 4 + 4 + k] * fx) * fy); } };
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const e2 = (a, b3) => ({ p: P[b3 * (NX + 1) + a], s: a / NX, t: b3 / NY }), a = e2(i, j), b4 = e2(i + 1, j), c = e2(i + 1, j + 1), o = e2(i, j + 1); dreieck(a, b4, c); dreieck(a, c, o); }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y * W + x) * 4, l = (1 - licht * ((x / W) * 0.7 + (y / H) * 0.3)) * 0.92 * (schatten ? handy(x / W, y / H, schatten) : 1), n = (r() + r() - 1) * rausch; d[p] = d[p] * l + n; d[p + 1] = d[p + 1] * l + n; d[p + 2] = d[p + 2] * l * 0.96 + n; }
    const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); g.putImageData(new ImageData(d, W, H), 0, 0);
    if (finger) for (const [s, t2, tiefe, haut] of finger) {   // Daumen vom Blattrand: s = 0 links, 1 rechts
      const [x, y] = bild(s, t2), mm = Math.hypot(bild(1, t2)[0] - bild(0, t2)[0], bild(1, t2)[1] - bild(0, t2)[1]) / 210, vz = s < 0.5 ? 1 : -1; g.save(); g.translate(x, y); g.scale(vz * mm, mm); g.rotate(0.25);
      g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 2.5 * mm; g.beginPath(); g.moveTo(-60, -10); g.lineTo(tiefe - 10, -9); g.bezierCurveTo(tiefe + 3, -9, tiefe + 3, 9, tiefe - 10, 9); g.lineTo(-60, 11); g.closePath(); const v = g.createLinearGradient(0, -10, 0, 11); v.addColorStop(0, haut[0]); v.addColorStop(0.45, haut[1]); v.addColorStop(1, haut[2]); g.fillStyle = v; g.fill();
      g.shadowBlur = 0; g.fillStyle = "rgba(245,205,190,.75)"; g.beginPath(); g.ellipse(tiefe - 8, 0, 7, 5.5, 0, 0, 7); g.fill(); g.restore(); }
    if (unschaerfe) { g.filter = `blur(${unschaerfe}px)`; g.drawImage(c, 0, 0); g.filter = "none"; }
    return { canvas: c, U, V, W, H, ecken: [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => bild(s, t).slice(0, 2)), text: b.text, verh, tex, klein: b.klein };
  }
  const LISTE = {
    "gerade, Holz": { kipp: 12, dreh: 4 }, "schräg, dunkel": { kipp: 32, dreh: -14, neig: 12, tisch: "dunkel" }, "heller Tisch": { kipp: 15, dreh: 7, tisch: "hell" }, "weiß auf weiß": { kipp: 14, dreh: -5, tisch: "weiss" }, "Karodecke": { kipp: 18, dreh: 9, tisch: "kariert" },
    "gewölbt": { kipp: 24, dreh: 3, welle: 0.12, tisch: "dunkel" }, "Buchrücken": { kipp: 26, dreh: -4, welle: 0.2, art: "buch" }, "S-Welle": { kipp: 25, dreh: 5, welle: 0.1, art: "s" }, "schräge Welle": { kipp: 22, dreh: -7, welle: 0.1, art: "schraeg", tisch: "hell" }, "Brieffalten": { kipp: 20, dreh: 3, welle: 0.05, art: "falten" },
    "Kassenbon": { kipp: 14, dreh: 6, verh: 2.6, tisch: "dunkel", groesse: 0.8 }, "wenig Text": { kipp: 25, dreh: 4, welle: 0.1, voll: 0.25 }, "Schatten stark": { kipp: 16, dreh: -9, licht: 0.75 }, "Finger": { kipp: 15, dreh: 4, tisch: "dunkel", finger: [[1, 0.72, 17, ["#c98f72", "#dba487", "#9a6248"]]] }, "Finger dunkel": { kipp: 18, dreh: -5, welle: 0.05, finger: [[0, 0.8, 11, ["#7a4f38", "#8d5d43", "#553322"]], [1, 0.6, 14, ["#7a4f38", "#8d5d43", "#553322"]]] },
    "Lochung": { kipp: 14, dreh: -3, tisch: "dunkel", loch: "#2e2f34" }, "Knick dunkel": { kipp: 18, dreh: 4, welle: 0.03, art: "falten", knick: [1 / 3, 2 / 3] }, "45° gedreht": { kipp: 10, dreh: 38, groesse: 0.62 },
  };
  // C217: gefaltete Briefe. Die Lagen stehen verschieden schräg und sind deshalb verschieden hell
  const F3 = (a) => ({ t: [[0, 0], [1 / 3, a], [2 / 3, 0], [1, a]] }), F2 = (a) => ({ t: [[0, a], [0.5, 0], [1, a]] }), K3 = [1 / 3, 2 / 3];
  const GEFALTET = {
    "Zickzack, dunkel": { kipp: 14, dreh: 3, tisch: "dunkel", falz: F3(0.08), hart: 3, knick: K3 }, "Zickzack, Holz": { kipp: 18, dreh: -6, falz: F3(0.1), hart: 3, knick: K3 }, "Zickzack, hell": { kipp: 14, dreh: 5, tisch: "hell", falz: F3(0.08), hart: 3, knick: K3 }, "Zickzack umgekehrt": { kipp: 20, dreh: 4, tisch: "dunkel", falz: F3(-0.09), hart: 4, knick: K3 },
    "Zickzack stark": { kipp: 16, dreh: -3, falz: F3(0.13), hart: 4, knick: K3 }, "Wickelfalz": { kipp: 15, dreh: 6, tisch: "dunkel", falz: { t: [[0, 0.12], [1 / 3, 0], [2 / 3, 0], [1, 0.12]] }, hart: 3, knick: K3 }, "halb gefaltet": { kipp: 16, dreh: -4, tisch: "dunkel", falz: F2(0.12), hart: 4, knick: [0.5] }, "halb gefaltet, Dach": { kipp: 14, dreh: 5, falz: F2(-0.12), hart: 4, knick: [0.5] },
    "längs gefaltet": { kipp: 14, dreh: 3, tisch: "dunkel", falz: { s: [[0, 0.1], [0.5, 0], [1, 0.1]] }, hart: 2 }, "Kreuzfalz": { kipp: 15, dreh: -5, tisch: "dunkel", falz: { ...F2(0.08), s: [[0, 0.06], [0.5, 0], [1, 0.06]] }, hart: 3, knick: [0.5] }, "Kreuzfalz, Holz": { kipp: 12, dreh: 7, falz: { ...F2(-0.08), s: [[0, 0], [0.5, 0.06], [1, 0]] }, hart: 3, knick: [0.5] },
    "Zickzack, weiß": { kipp: 14, dreh: -4, tisch: "weiss", falz: F3(0.08), hart: 3, knick: K3 }, "Zickzack, wenig Text": { kipp: 16, dreh: 5, voll: 0.25, falz: F3(0.09), hart: 4, knick: K3 }, "Zickzack, Schatten": { kipp: 16, dreh: -5, licht: 0.7, tisch: "dunkel", falz: F3(0.08), hart: 3, knick: K3 }, "Zickzack, Karodecke": { kipp: 16, dreh: 6, tisch: "kariert", falz: F3(0.09), hart: 3, knick: K3 },
  };
  // Gegenprobe: ein zweites Blatt daneben gehört nicht dazu
  const NACHBAR = { "Blatt daneben": { kipp: 12, dreh: 3, tisch: "dunkel", groesse: 0.55, nachbar: [[1.05, 0.02], [2, 0.05], [2, 1.05], [1.04, 1.03]] }, "Blatt darunter": { kipp: 14, dreh: -4, groesse: 0.5, nachbar: [[0.02, 1.05], [1.03, 1.06], [1.02, 2], [0, 2]] }, "Blatt darüber": { kipp: 10, dreh: 5, tisch: "dunkel", groesse: 0.55, nachbar: [[0, -1], [1, -1], [1.02, -0.06], [0.01, -0.05]] },
    "Blatt links, Karodecke": { kipp: 12, dreh: -5, tisch: "kariert", groesse: 0.55, nachbar: [[-1, 0], [-0.07, 0.01], [-0.06, 1.02], [-1, 1]] }, "Zettel daneben": { kipp: 12, dreh: 4, tisch: "dunkel", groesse: 0.66, nachbar: [[1.04, 0.3], [1.3, 0.32], [1.29, 0.6], [1.03, 0.58]] } };
  // Ohne Hilfe nicht zu schaffen: hier muss Tippen helfen
  const TIPPEN = { "Lage fehlt": { kipp: 5.4681, dreh: 6.5228, neig: 4.9289, tisch: "kariert", falz: { t: [[0, -0.1363], [0.5, 0], [1, -0.1363]], s: [[0, -0.0954], [0.5, 0], [1, -0.0954]] }, hart: 2.3607, licht: 0.1167, voll: 0.3, groesse: 0.8844, saat: 6 },
    "Kante unsichtbar": { kipp: 24.8286, dreh: -3.3112, neig: -0.9823, tisch: "weiss", falz: F3(0.0565), hart: 1.5441, licht: 0.6499, groesse: 0.6203, saat: 31, knick: K3 } };
  // Geknicktes Formular, etwas unscharf: feine Schrift muss lesbar, Spalten gerade und der Rand sauber werden
  const F = (t0, t1, t2, t3) => ({ t: [[0, t0], [1 / 3, t1], [2 / 3, t2], [1, t3]] });
  const FORMULAR = {
    "Formular, Zickzack": { form: 1, kipp: 10, dreh: 2, neig: 6, tisch: "holz", falz: F(0, 0.09, 0, 0.09), hart: 2, knick: K3, unschaerfe: 1.4 }, "Formular, unten hoch": { form: 1, kipp: 8, dreh: -2, neig: -10, tisch: "holz", falz: F(0.02, 0, 0.1, 0), hart: 2, knick: K3, unschaerfe: 1.6 },
    "Formular, heller Tisch": { form: 1, kipp: 12, dreh: 3, neig: 9, tisch: "hell", falz: F(0.1, 0, 0.09, 0.02), hart: 2, knick: K3, unschaerfe: 1.4 }, "Formular, dunkel": { form: 1, kipp: 14, dreh: -3, neig: 12, tisch: "dunkel", falz: F(0, 0.12, 0.02, 0.1), hart: 2, knick: K3, unschaerfe: 1.8, rausch: 9 },
  };
  window.SZENEN = { foto, brief, FORMULAR, LISTE, GEFALTET, NACHBAR, TIPPEN };
})();
