/* Familie – Kundenkarten (C73). Alle Karten an einem Ort, Code groß auf weißem Grund, auch ohne Netz.
   Strichcodes (EAN-13, Code 128) erzeugt diese Datei selbst, QR-Codes die Bibliothek lib/qrcode.js (MIT, Kazuhiko Arase).
   Kartennummern liegen in der Familien-Datei im OneDrive und als Kopie auf dem Gerät (für die Kasse ohne Empfang) – nie im Code. */
"use strict";

/* ---------- Strichcodes ---------- */
const EAN_L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const EAN_R = EAN_L.map((m) => m.replace(/./g, (c) => (c === "0" ? "1" : "0")));
const EAN_G = EAN_R.map((m) => [...m].reverse().join(""));
const EAN_PARITAET = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const eanPruefziffer = (z12) => (10 - ([...z12].reduce((s, c, i) => s + +c * (i % 2 ? 3 : 1), 0) % 10)) % 10;
// EAN-13 als Folge von Modulen (1 = Strich). 12 Ziffern bekommen die Prüfziffer, 13 werden geprüft.
function ean13Muster(nr) {
  const z = String(nr).replace(/\s/g, "");
  if (!/^\d{12,13}$/.test(z)) throw new Error("EAN-13 braucht 12 oder 13 Ziffern");
  const p = eanPruefziffer(z.slice(0, 12));
  if (z.length === 13 && +z[12] !== p) throw new Error("Prüfziffer passt nicht – Nummer prüfen oder Format „Code 128“ wählen");
  const d = (z.slice(0, 12) + p).split("").map(Number), par = EAN_PARITAET[d[0]];
  let m = "101";
  for (let i = 1; i <= 6; i++) m += (par[i - 1] === "L" ? EAN_L : EAN_G)[d[i]];
  m += "01010";
  for (let i = 7; i <= 12; i++) m += EAN_R[d[i]];
  return { module: m + "101", text: d.join("") };
}
const C128 = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 " +
  "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 " +
  "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 " +
  "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 " +
  "114131 311141 411131 211412 211214 211232 2331112").split(" ");
// Code 128: reine Ziffern kompakt in Zeichensatz C, sonst B (druckbares ASCII)
function code128Muster(nr) {
  const t = String(nr).trim();
  if (!t || /[^\x20-\x7e]/.test(t)) throw new Error("Code 128: nur Buchstaben, Ziffern und Zeichen ohne Umlaute");
  const werte = [];
  if (/^\d+$/.test(t) && t.length >= 2) {
    werte.push(105);
    const paare = t.length - (t.length % 2);
    for (let i = 0; i < paare; i += 2) werte.push(+t.slice(i, i + 2));
    if (t.length % 2) werte.push(100, t.charCodeAt(t.length - 1) - 32);
  } else { werte.push(104); for (const c of t) werte.push(c.charCodeAt(0) - 32); }
  werte.push(werte.reduce((s, w, i) => s + w * (i || 1), 0) % 103, 106);
  let m = "";
  for (const w of werte) [...C128[w]].forEach((b, i) => { m += (i % 2 ? "0" : "1").repeat(+b); });
  return { module: m, text: t };
}
function qrMatrix(nr) {
  if (typeof qrcode !== "function") throw new Error("QR-Bibliothek fehlt");
  const q = qrcode(0, "M"); q.addData(String(nr).trim(), "Byte"); q.make();
  const n = q.getModuleCount(), z = [];
  for (let r = 0; r < n; r++) { const zeile = []; for (let c = 0; c < n; c++) zeile.push(q.isDark(r, c)); z.push(zeile); }
  return z;
}
// SVG mit Ruhezone; Höhe als Anteil der Breite
function codeSvg(format, nr, muster) {
  // Aztec (z. B. REWE-App): die App erzeugt das Muster nicht selbst; Claude liest es aus einem Foto und legt es als „muster“ ab
  if (format === "aztec") {
    const z = String(muster || "").split("/").filter(Boolean);
    if (!z.length || z.some((x) => !/^[01]+$/.test(x) || x.length !== z.length)) throw new Error("Für einen Aztec-Code fehlt das Muster. Bitte Claude ein Foto des Codes schicken.");
    const n = z.length, rand = 2;
    let p = "";
    z.forEach((zeile, y) => { for (let x = 0; x < n; x++) if (zeile[x] === "1") p += `M${x + rand} ${y + rand}h1v1h-1z`; });
    return `<svg class="code-svg qr" viewBox="0 0 ${n + 2 * rand} ${n + 2 * rand}" shape-rendering="crispEdges" role="img" aria-label="Aztec-Code"><rect width="100%" height="100%" fill="#fff"/><path d="${p}" fill="#000"/></svg>`;
  }
  if (format === "qr") {
    const z = qrMatrix(nr), n = z.length, rand = 4;
    let p = "";
    z.forEach((zeile, r) => zeile.forEach((an, c) => { if (an) p += `M${c + rand} ${r + rand}h1v1h-1z`; }));
    return `<svg class="code-svg qr" viewBox="0 0 ${n + 2 * rand} ${n + 2 * rand}" shape-rendering="crispEdges" role="img" aria-label="QR-Code"><rect width="100%" height="100%" fill="#fff"/><path d="${p}" fill="#000"/></svg>`;
  }
  const { module: m } = format === "ean13" ? ean13Muster(nr) : code128Muster(nr);
  const rand = 10, h = Math.max(40, Math.round((m.length + 2 * rand) * 0.32));
  let p = "", i = 0;
  while (i < m.length) { if (m[i] === "1") { let j = i; while (m[j] === "1") j++; p += `M${i + rand} 0h${j - i}v${h}h-${j - i}z`; i = j; } else i++; }
  return `<svg class="code-svg strich" viewBox="0 0 ${m.length + 2 * rand} ${h}" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Strichcode"><rect width="100%" height="100%" fill="#fff"/><path d="${p}" fill="#000"/></svg>`;
}
const nummerLesbar = (nr) => { const t = String(nr).replace(/\s/g, ""); return /^\d{8,}$/.test(t) ? t.replace(/(\d{4})(?=\d)/g, "$1 ") : String(nr); };

/* ---------- Ansicht ---------- */
const KARTEN_FARBEN = [["#cc071e", "Rot"], ["#0050aa", "Blau"], ["#f5c400", "Gelb"], ["#e2001a", "Signalrot"], ["#00843d", "Grün"], ["#ff6a00", "Orange"], ["#6b2c91", "Lila"], ["#333333", "Grau"]];
const KARTEN_FORMATE = [["code128", "Strichcode (Code 128)"], ["ean13", "Strichcode EAN-13 (13 Ziffern)"], ["qr", "QR-Code"], ["aztec", "Aztec-Code (z. B. REWE-App, Muster von Claude)"]];
const kartenCache = () => LS.get("karten", []);
const kartenListe = () => (S.daten ? S.daten.karten || [] : kartenCache());
// Kopie fürs Gerät nur aus einer wirklich geladenen Datei (sonst würde ein Fehlstart die Kopie leeren)
function kartenMerken() { if (S.daten && S.etag) LS.set("karten", S.daten.karten || []); }
function viewKarten() {
  const g = LS.get("kartenGenutzt", {});
  const k = [...kartenListe()].sort((a, b) => (g[b.id] || "").localeCompare(g[a.id] || "") || String(a.name).localeCompare(String(b.name), "de"));
  if (!k.length) return leerKarte("Noch keine Kundenkarte. Mit + anlegen: Name (z. B. Rewe, Payback, dm) und die Nummer von der Plastikkarte oder aus der App unter „Meine Karte“. An der Kasse dann nur noch antippen.");
  return `<div class="karten-raster">${k.map((x) => `<button type="button" class="kunden-karte" data-karte="${esc(x.id)}" style="--kf:${esc(x.farbe || "#333333")}">
      ${logoOk(x.logo) ? `<img class="kk-logo" src="${esc(x.logo)}" alt="">` : ""}<span class="kk-name">${esc(x.name)}</span><span class="kk-sub">${esc(x.person || "")}${x.person ? " · " : ""}…${esc(String(x.nummer).replace(/\s/g, "").slice(-4))}</span></button>`).join("")}</div>
    <p class="hinweis-klein">Tippen zeigt den Code groß. Coupons zum Aktivieren bleiben in der jeweiligen App.${S.daten ? "" : " Ohne Verbindung: letzter Stand dieses Geräts."}</p>`;
}
async function karteZeigen(id) {
  const x = kartenListe().find((y) => y.id === id); if (!x) return;
  let code;
  try { code = codeSvg(x.format || "code128", x.nummer, x.muster); } catch (e) { code = `<p class="kv-fehler">${esc(e.message)}</p>`; }
  const dlg = $("#dlg");
  dlg.className = "blatt karte-vollbild";
  dlg.innerHTML = `<div class="kv-kopf" style="--kf:${esc(x.farbe || "#333333")}">${logoOk(x.logo) ? `<img class="kv-logo" src="${esc(x.logo)}" alt="">` : ""}<b>${esc(x.name)}</b>${x.person ? `<span>${esc(x.person)}</span>` : ""}</div>
    <div class="kv-code ${x.format === "qr" || x.format === "aztec" ? "ist-qr" : ""}">${code}</div>
    ${x.format === "aztec" ? "" : `<div class="kv-nummer num">${esc(nummerLesbar(x.nummer))}</div>`}
    ${x.notiz ? `<p class="kv-notiz">${esc(x.notiz)}</p>` : ""}
    <div class="kv-leiste">${S.daten ? `<button type="button" class="knopf" id="kv-bearb">Bearbeiten</button>` : ""}<button type="button" class="knopf primaer" data-zu>Fertig</button></div>`;
  $$("[data-zu]", dlg).forEach((b) => b.addEventListener("click", () => dlg.close()));
  $("#kv-bearb", dlg)?.addEventListener("click", () => F.karte(finde("karten", id)));
  if (!dlg.open) dlg.showModal();
  // Bildschirm anlassen, solange der Code gezeigt wird (Helligkeit kann eine Web-App nicht steuern)
  let sperre = null;
  try { if (navigator.wakeLock) sperre = await navigator.wakeLock.request("screen"); } catch (e) { sperre = null; }
  dlg.addEventListener("close", () => { try { sperre && sperre.release(); } catch (e) {} dlg.className = "blatt"; }, { once: true });
  // „Zuletzt genutzt“ nur lokal sortieren, nicht bei jedem Einkauf ins OneDrive schreiben
  const n = LS.get("kartenGenutzt", {}); n[id] = new Date().toISOString(); LS.set("kartenGenutzt", n);
}
