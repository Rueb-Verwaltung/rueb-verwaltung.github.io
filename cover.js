/* Coverbild (C202): liest das eingebettete Bild aus dem ID3-Kopf einer Musikdatei (ID3v2.2 bis v2.4). Nur lesen.
     RB_COVER.holen(kennung, quelle, signal) → { url, typ } oder null (kein Bild); nur Netzfehler und Abbruch werfen
     quelle = Adresse oder Funktion(signal) → Response (laden.js, C208)
   Geladen wird nur der Kopf der Datei: Der Abruf endet, sobald er vollständig ist. Ohne Range-Header,
   denn wie lang der Kopf ist, steht erst in der Datei.
   Bilder in den Ordnern (Folder.jpg) zählen nicht: Die Ordner sind gemischt, das Bild gehört oft zu einem anderen Lied.
   Die letzten Cover bleiben im Arbeitsspeicher, auf dem Gerät wird nichts abgelegt. */
(function () {
  const HOECHSTENS = 8 * 1024 * 1024, BEHALTEN = 12;

  /* ---------- ID3 lesen ---------- */
  const syncsicher = (d, p) => ((d[p] & 127) << 21) | ((d[p + 1] & 127) << 14) | ((d[p + 2] & 127) << 7) | (d[p + 3] & 127);
  const gross = (d, p) => d[p] * 16777216 + (d[p + 1] << 16) + (d[p + 2] << 8) + d[p + 3];
  const text = (d, p, n) => String.fromCharCode(...d.subarray(p, p + n));
  // Länge des Kopfes samt der ersten 10 Byte, 0 = keiner
  const kopfLaenge = (d) => (d.length >= 10 && text(d, 0, 3) === "ID3" && d[3] >= 2 && d[3] <= 4 ? 10 + syncsicher(d, 6) : 0);
  // Unsynchronisation rückgängig machen: FF 00 → FF
  function entsync(d) {
    const z = new Uint8Array(d.length); let n = 0;
    for (let i = 0; i < d.length; i++) { z[n++] = d[i]; if (d[i] === 0xff && d[i + 1] === 0) i++; }
    return z.subarray(0, n);
  }
  // Bildart an den ersten Bytes erkennen; der Angabe in der Datei ist nicht zu trauen („image/jpg“)
  function bildTyp(d, p) {
    if (d[p] === 0xff && d[p + 1] === 0xd8 && d[p + 2] === 0xff) return "image/jpeg";
    if (gross(d, p) === 0x89504e47) return "image/png";
    if (text(d, p, 4) === "GIF8") return "image/gif";
    if (text(d, p, 4) === "RIFF" && text(d, p + 8, 4) === "WEBP") return "image/webp";
    return "";
  }
  // Inhalt eines Bild-Eintrags: Kodierung, Format, Art, Beschreibung, Bild
  function bildAus(d, v2) {
    const breit = d[0] === 1 || d[0] === 2; let p = 1;
    if (v2) p = 4; else { while (p < d.length && d[p]) p++; p++; }
    const art = d[p++], ab = p;
    if (breit) { while (p + 1 < d.length && (d[p] || d[p + 1])) p += 2; p += 2; } else { while (p < d.length && d[p]) p++; p++; }
    // Beschreibung falsch abgeschlossen: Bildanfang in der Nähe suchen
    if (!bildTyp(d, p)) for (p = ab; p < ab + 300 && !bildTyp(d, p); p++) if (p >= d.length) return null;
    const typ = bildTyp(d, p); return typ ? { art, typ, daten: d.subarray(p) } : null;
  }
  // d = Anfang der Datei; liefert { typ, daten } oder null. Titelbild (Art 3) vor jedem anderen Bild.
  function lesen(d) {
    const laenge = kopfLaenge(d); if (!laenge) return null;
    const v = d[3], flags = d[5], v2 = v === 2; if (v2 && flags & 0x40) return null;   // v2.2 komprimiert: nie festgelegt
    let k = d.subarray(10, Math.min(laenge, d.length)), p = 0, erstes = null;
    if (v < 4 && flags & 0x80) k = entsync(k);
    if (!v2 && flags & 0x40) p = v === 4 ? syncsicher(k, 0) : 4 + gross(k, 0);
    const kopf = v2 ? 6 : 10, name = v2 ? /^[A-Z0-9]{3}$/ : /^[A-Z0-9]{4}$/;
    const passt = (q) => q === k.length || (q < k.length && (k[q] === 0 || name.test(text(k, q, v2 ? 3 : 4))));
    while (p + kopf < k.length && name.test(text(k, p, v2 ? 3 : 4))) {
      const id = text(k, p, v2 ? 3 : 4), f = v2 ? 0 : k[p + 9];
      let n = v2 ? (k[p + 3] << 16) | (k[p + 4] << 8) | k[p + 5] : gross(k, p + 4);
      // v2.4 zählt syncsicher; manche Programme schreiben trotzdem gewöhnliche Zahlen
      if (v === 4) { const s = syncsicher(k, p + 4); if (passt(p + kopf + s) || !passt(p + kopf + n)) n = s; }
      const von = p + kopf, bis = von + n; if (!n || bis > k.length) break;
      p = bis;
      if (id !== (v2 ? "PIC" : "APIC")) continue;
      if (v === 3 ? f & 0xc0 : f & 0x0c) continue;                                     // komprimiert oder verschlüsselt
      let e = k.subarray(von + (f & (v === 3 ? 0x20 : 0x40) ? 1 : 0) + (v === 4 && f & 1 ? 4 : 0), bis);
      if (v === 4 && (f & 2 || flags & 0x80)) e = entsync(e);
      const b = bildAus(e, v2); if (!b) continue;
      if (b.art === 3) return b;
      erstes ||= b;
    }
    return erstes;
  }

  /* ---------- Laden ---------- */
  // Nur den Kopf der Datei holen, dann abbrechen
  async function kopfLaden(quelle, signal) {
    const res = await (typeof quelle === "function" ? quelle(signal) : fetch(quelle, { signal, credentials: "omit" }));
    if (!res.ok) throw new Error("Cover " + res.status);
    const l = res.body.getReader(), teile = []; let da = 0, soll = 10, geprueft = false;
    const zusammen = () => { const z = new Uint8Array(da); let p = 0; for (const t of teile) { z.set(t, p); p += t.length; } return z; };
    try {
      while (da < soll) {
        const { done, value } = await l.read(); if (done) break;
        teile.push(value); da += value.length;
        if (!geprueft && da >= 10) { geprueft = true; soll = kopfLaenge(zusammen()); if (!soll) return null; soll = Math.min(soll, HOECHSTENS); }
      }
    } finally { l.cancel().catch(() => {}); }
    return zusammen();
  }
  const zeigbar = (url) => new Promise((f) => { const i = new Image(); i.onload = () => f(true); i.onerror = () => f(false); i.src = url; });

  const fertig = new Map();   // Kennung → { url, typ } oder null; zuletzt benutzte hinten
  async function holen(kennung, quelle, signal) {
    if (fertig.has(kennung)) { const c = fertig.get(kennung); fertig.delete(kennung); fertig.set(kennung, c); return c; }
    const d = await kopfLaden(quelle, signal); let c = null, b = null;
    try { b = d && lesen(d); } catch {}                                                // kaputter Kopf: wie ohne Bild
    if (b) { c = { url: URL.createObjectURL(new Blob([b.daten], { type: b.typ })), typ: b.typ }; if (!await zeigbar(c.url)) { URL.revokeObjectURL(c.url); c = null; } }
    if (signal?.aborted || fertig.has(kennung)) { if (c) URL.revokeObjectURL(c.url); if (signal?.aborted) throw new DOMException("Abgebrochen", "AbortError"); return fertig.get(kennung); }
    fertig.set(kennung, c);
    for (const [alt, w] of fertig) { if (fertig.size <= BEHALTEN) break; fertig.delete(alt); if (w) URL.revokeObjectURL(w.url); }
    return c;
  }
  // Nach dem Ändern eines Covers (C216)
  const vergessen = (kennung) => { const c = fertig.get(kennung); fertig.delete(kennung); if (c) setTimeout(() => URL.revokeObjectURL(c.url), 60e3); };
  window.RB_COVER = { holen, lesen, vergessen };
})();
