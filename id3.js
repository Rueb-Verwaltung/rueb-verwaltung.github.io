/* ID3-Tags von MP3-Dateien lesen und schreiben (C216). Reine Rechenarbeit: kein Netz, keine Anzeige, läuft auch in Node (Tests).
     RB_ID3.lesen(d)              d = Uint8Array (Anfang der Datei genügt, wenn der ganze Kopf drin ist)
                                  → { version, laenge, felder, bild, rahmen } oder null (kein ID3v2)
     RB_ID3.schreiben(d, neu)     d = GANZE Datei, neu = { felder: { titel: "…", … }, bild: undefined | null | { typ, daten } }
                                  → neue Datei als Uint8Array. Felder, die in neu fehlen, bleiben; "" löscht das Feld.
     RB_ID3.sparsam(holen)        liest nur Texte und „hat Cover“, „hat Liedtext“, überspringt beide; holen(von, bis) → Uint8Array → { felder, bild: true|false, text: true|false }
     RB_ID3.kopfLaenge(d)         Länge des Kopfes in Byte (0 = keiner), RB_ID3.tonAb(d) = wo die Tondaten beginnen
   Grundsätze: Tondaten werden nie angefasst. Einträge, die wir nicht kennen (Bewertung, ReplayGain …), bleiben erhalten.
   Vorhandene Fassung 2.3 oder 2.4 bleibt; ohne Tag oder bei 2.2 entsteht 2.3, weil Windows und alte Geräte das am sichersten lesen. */
(function (global) {
  "use strict";
  // Feld → Eintrag in 2.3/2.4 und in 2.2
  const FELDER = { titel: ["TIT2", "TT2"], interpret: ["TPE1", "TP1"], album: ["TALB", "TAL"], albuminterpret: ["TPE2", "TP2"], jahr: ["TYER", "TYE"], track: ["TRCK", "TRK"], cd: ["TPOS", "TPA"], genre: ["TCON", "TCO"], komponist: ["TCOM", "TCM"], kommentar: ["COMM", "COM"], liedtext: ["USLT", "ULT"] };
  // Alte Kennungen 2.2 → 2.3, damit beim Umschreiben nichts verloren geht
  const AUS22 = { TT1: "TIT1", TT2: "TIT2", TT3: "TIT3", TP1: "TPE1", TP2: "TPE2", TP3: "TPE3", TP4: "TPE4", TAL: "TALB", TYE: "TYER", TRK: "TRCK", TPA: "TPOS", TCO: "TCON", TCM: "TCOM", COM: "COMM", ULT: "USLT", TBP: "TBPM", TEN: "TENC", TCR: "TCOP", TPB: "TPUB", TLA: "TLAN", TLE: "TLEN", TSS: "TSSE", TKE: "TKEY", TXT: "TEXT", TXX: "TXXX", WXX: "WXXX", TRC: "TSRC", TOR: "TORY", TOA: "TOPE", TOT: "TOAL", TDA: "TDAT", TIM: "TIME", UFI: "UFID", POP: "POPM", CNT: "PCNT" };
  const GENRES = "Blues|Classic Rock|Country|Dance|Disco|Funk|Grunge|Hip-Hop|Jazz|Metal|New Age|Oldies|Other|Pop|R&B|Rap|Reggae|Rock|Techno|Industrial|Alternative|Ska|Death Metal|Pranks|Soundtrack|Euro-Techno|Ambient|Trip-Hop|Vocal|Jazz+Funk|Fusion|Trance|Classical|Instrumental|Acid|House|Game|Sound Clip|Gospel|Noise|AlternRock|Bass|Soul|Punk|Space|Meditative|Instrumental Pop|Instrumental Rock|Ethnic|Gothic|Darkwave|Techno-Industrial|Electronic|Pop-Folk|Eurodance|Dream|Southern Rock|Comedy|Cult|Gangsta|Top 40|Christian Rap|Pop/Funk|Jungle|Native American|Cabaret|New Wave|Psychadelic|Rave|Showtunes|Trailer|Lo-Fi|Tribal|Acid Punk|Acid Jazz|Polka|Retro|Musical|Rock & Roll|Hard Rock".split("|");

  const syncsicher = (d, p) => ((d[p] & 127) << 21) | ((d[p + 1] & 127) << 14) | ((d[p + 2] & 127) << 7) | (d[p + 3] & 127);
  const gross = (d, p) => d[p] * 16777216 + (d[p + 1] << 16) + (d[p + 2] << 8) + d[p + 3];
  const sync = (n) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127], be = (n) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  const zeichen = (d, p, n) => String.fromCharCode(...d.subarray(p, p + n));
  const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
  function verbinden(teile) { let n = 0; for (const t of teile) n += t.length; const z = new Uint8Array(n); n = 0; for (const t of teile) { z.set(t, n); n += t.length; } return z; }
  function entsync(d) { const z = new Uint8Array(d.length); let n = 0; for (let i = 0; i < d.length; i++) { z[n++] = d[i]; if (d[i] === 0xff && d[i + 1] === 0) i++; } return z.slice(0, n); }

  const kopfLaenge = (d) => (d.length >= 10 && zeichen(d, 0, 3) === "ID3" && d[3] >= 2 && d[3] <= 4 ? 10 + syncsicher(d, 6) + (d[3] === 4 && d[5] & 0x10 ? 10 : 0) : 0);
  // Manche Dateien tragen mehrere Köpfe hintereinander; alle gehören weg, sonst liest ein Gerät den alten
  function tonAb(d) { let p = 0; for (let n; (n = kopfLaenge(d.subarray(p))) && p + n < d.length;) p += n; return p; }

  /* ---------- Text ---------- */
  function text(d, kod) {
    try {
      if (kod === 1) { if (d.length < 2) return ""; const be16 = d[0] === 0xfe && d[1] === 0xff, bom = be16 || (d[0] === 0xff && d[1] === 0xfe); return new TextDecoder(be16 ? "utf-16be" : "utf-16le").decode(bom ? d.subarray(2) : d); }
      if (kod === 2) return new TextDecoder("utf-16be").decode(d);
      if (kod === 3) return new TextDecoder("utf-8").decode(d);
      return new TextDecoder("windows-1252").decode(d);
    } catch { return ""; }
  }
  // Ende einer mit Null abgeschlossenen Zeichenfolge: [Ende, Anfang des Nächsten]
  function bisNull(d, p, breit) {
    if (breit) { for (; p + 1 < d.length; p += 2) if (!d[p] && !d[p + 1]) return [p, p + 2]; return [d.length, d.length]; }
    for (; p < d.length; p++) if (!d[p]) return [p, p + 1]; return [d.length, d.length];
  }
  const saeubern = (s) => s.replace(/\u0000+$/, "").split("\u0000").filter(Boolean).join("; ").trim();
  const einfach = (s) => /^[\x20-\x7e\xa0-\xff]*$/.test(s);
  // Kodierung wählen: Latin-1, wenn es reicht, sonst UTF-16 (2.3) oder UTF-8 (2.4)
  function kodiert(v, s) {
    if (einfach(s)) return { kod: 0, roh: bytes(s), ende: Uint8Array.of(0) };
    if (v === 4) return { kod: 3, roh: new TextEncoder().encode(s), ende: Uint8Array.of(0) };
    const z = new Uint8Array(2 + s.length * 2); z[0] = 0xff; z[1] = 0xfe;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); z[2 + i * 2] = c & 255; z[3 + i * 2] = c >> 8; }
    return { kod: 1, roh: z, ende: Uint8Array.of(0, 0) };
  }
  const genreText = (s) => { const m = /^\((\d+)\)(.*)$/.exec(s) || /^(\d+)()$/.exec(s); return m ? (m[2] || GENRES[+m[1]] || s).trim() : s; };

  /* ---------- Rahmen ---------- */
  function rahmenLesen(d) {
    const laenge = kopfLaenge(d); if (!laenge) return null;
    const v = d[3], flags = d[5], v2 = v === 2; if (v2 && flags & 0x40) return { v, laenge, liste: [] };
    let k = d.subarray(10, Math.min(laenge, d.length)), p = 0; const unsync = !!(flags & 0x80);
    if (v < 4 && unsync) k = entsync(k);
    if (!v2 && flags & 0x40) p = v === 4 ? syncsicher(k, 0) : 4 + gross(k, 0);
    const kopf = v2 ? 6 : 10, name = v2 ? /^[A-Z0-9]{3}$/ : /^[A-Z0-9]{4}$/, liste = [];
    const passt = (q) => q === k.length || (q < k.length && (k[q] === 0 || name.test(zeichen(k, q, v2 ? 3 : 4))));
    while (p + kopf < k.length && name.test(zeichen(k, p, v2 ? 3 : 4))) {
      const id = zeichen(k, p, v2 ? 3 : 4); let f1 = v2 ? 0 : k[p + 8], f2 = v2 ? 0 : k[p + 9];
      let n = v2 ? (k[p + 3] << 16) | (k[p + 4] << 8) | k[p + 5] : gross(k, p + 4);
      if (v === 4) { const s = syncsicher(k, p + 4); if (passt(p + kopf + s) || !passt(p + kopf + n)) n = s; }
      const von = p + kopf, bis = von + n; if (bis > k.length) break;
      p = bis; if (!n) continue;
      let e = k.subarray(von, bis), zu = false;
      if (v === 3 && f2 & 0xc0) zu = true;                     // komprimiert oder verschlüsselt: unverändert mitnehmen
      else if (v === 3 && f2 & 0x20) { e = e.subarray(1); f2 &= ~0x20; }
      if (v === 4) {
        if (f2 & 0x0c) zu = true;
        else { let ab = 0; if (f2 & 0x40) ab++; if (f2 & 0x01) ab += 4; e = e.subarray(ab); if (f2 & 2 || unsync) e = entsync(e); f2 = 0; }
      }
      liste.push({ id, f1, f2, daten: e, zu });
    }
    return { v, laenge, liste };
  }
  function bildTyp(d, p) {
    if (d[p] === 0xff && d[p + 1] === 0xd8 && d[p + 2] === 0xff) return "image/jpeg";
    if (gross(d, p) === 0x89504e47) return "image/png";
    if (zeichen(d, p, 4) === "GIF8") return "image/gif";
    if (zeichen(d, p, 4) === "RIFF" && zeichen(d, p + 8, 4) === "WEBP") return "image/webp";
    return "";
  }
  function bildAus(d, v2) {
    const breit = d[0] === 1 || d[0] === 2; let p = 1;
    if (v2) p = 4; else p = bisNull(d, 1, false)[1];
    const art = d[p++], ab = p; p = bisNull(d, p, breit)[1];
    if (!bildTyp(d, p)) for (p = ab; p < ab + 300 && !bildTyp(d, p); p++) if (p >= d.length) return null;
    const typ = bildTyp(d, p); return typ ? { art, typ, daten: d.subarray(p) } : null;
  }
  const zeilen = (t) => t.replace(/\r\n?/g, "\n");
  // Kommentar und Liedtext: { sprache, art (Beschreibung), text }. Technische Kommentare (iTunNORM …) haben eine Beschreibung.
  function kommentarAus(d) {
    const kod = d[0], breit = kod === 1 || kod === 2, [e, w] = bisNull(d, 4, breit);
    return { sprache: zeichen(d, 1, 3), art: text(d.subarray(4, e), kod), text: saeubern(zeilen(text(d.subarray(w), kod))) };
  }
  const feldVon = (id) => { for (const f in FELDER) if (FELDER[f].includes(id)) return f; return id === "TDRC" ? "jahr" : null; };

  function lesen(d) {
    const r = rahmenLesen(d); if (!r) return null;
    const felder = {}, v2 = r.v === 2; let bild = null;
    for (const x of r.liste) {
      if (x.zu) continue;
      if (x.id === (v2 ? "PIC" : "APIC")) { const b = bildAus(x.daten, v2); if (b && (!bild || (b.art === 3 && bild.art !== 3))) bild = b; continue; }
      const f = feldVon(x.id); if (!f || felder[f]) continue;
      if (f === "kommentar") { const k = kommentarAus(x.daten); if (!k.art && k.text) felder.kommentar = k.text; continue; }
      if (f === "liedtext") { const k = kommentarAus(x.daten); if (k.text) felder.liedtext = k.text; continue; }
      let t = saeubern(text(x.daten.subarray(1), x.daten[0])); if (f === "genre") t = genreText(t);
      if (f === "jahr") t = (/\d{4}/.exec(t) || [t])[0];
      if (t) felder[f] = t;
    }
    return { version: r.v, laenge: r.laenge, felder, bild, rahmen: r.liste.map((x) => x.id) };
  }

  /* Für die Bestandsliste: Das Cover ist oft 100-mal größer als alle Texte. Liegt es im Weg, wird dahinter weitergelesen. */
  async function sparsam(holen, stueck = 32768) {
    const a = await holen(0, stueck - 1), ende = kopfLaenge(a); if (!ende) return { felder: {}, bild: false, text: false };
    const ganz = async () => { const r = lesen(ende <= a.length ? a : await holen(0, ende - 1)); const { liedtext, ...felder } = r?.felder || {}; return { felder, bild: !!r?.bild, text: !!liedtext }; };
    if (ende <= a.length || a[3] === 2 || a[5]) return ganz();                       // passt hinein, oder Sonderfall
    const v = a[3], teile = []; let p = 10, puffer = a, ab = 0, bild = false, lt = false;
    for (let runde = 0; p + 10 < ende;) {
      if (p + 10 > ab + puffer.length) { if (++runde > 12) return ganz(); puffer = await holen(p, Math.min(ende, p + stueck) - 1); ab = p; if (puffer.length < 10) break; }
      const q = p - ab, id = zeichen(puffer, q, 4); if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const roh = gross(puffer, q + 4), s = syncsicher(puffer, q + 4); if (v === 4 && roh !== s) return ganz();   // Größe je nach Programm verschieden gezählt
      const n = roh; if (p + 10 + n > ende) break;
      if (id === "APIC") bild ||= n > 100;
      else if (id === "USLT") lt ||= n > 12;            // nur merken, dass es einen gibt
      else if (feldVon(id)) {
        if (q + 10 + n > puffer.length) { if (++runde > 12 || n > 1 << 20) return ganz(); puffer = await holen(p, Math.min(ende, p + Math.max(stueck, n + 10)) - 1); ab = p; if (puffer.length < n + 10) break; continue; }
        teile.push(puffer.slice(q, q + 10 + n));
      }
      p += 10 + n;
    }
    const k = verbinden(teile), klein = verbinden([bytes("ID3"), Uint8Array.of(v, 0, 0), Uint8Array.from(sync(k.length)), k]);
    return { felder: lesen(klein)?.felder || {}, bild, text: lt };
  }

  /* ---------- Schreiben ---------- */
  const rahmen = (v, id, d, f1 = 0, f2 = 0) => verbinden([bytes(id), Uint8Array.from(v === 4 ? sync(d.length) : be(d.length)), Uint8Array.of(f1, f2), d]);
  function textRahmen(v, id, s) { const k = kodiert(v, s); return rahmen(v, id, verbinden([Uint8Array.of(k.kod), k.roh])); }
  function kommentarRahmen(v, s, id = "COMM", sprache = "deu") { const k = kodiert(v, s), leer = k.kod === 1 ? Uint8Array.of(0xff, 0xfe, 0, 0) : Uint8Array.of(0); return rahmen(v, id, verbinden([Uint8Array.of(k.kod), bytes(sprache), leer, k.roh])); }
  const bildRahmen = (v, b) => rahmen(v, "APIC", verbinden([Uint8Array.of(0), bytes(b.typ), Uint8Array.of(0, 3, 0), b.daten]));

  // ID3v1 am Dateiende nachziehen, falls vorhanden: Sonst zeigen alte Geräte weiter die alten Angaben
  function v1(ton, felder) {
    const p = ton.length - 128; if (p < 0 || zeichen(ton, p, 3) !== "TAG") return ton;
    const z = ton.slice(), feld = (ab, n, s) => { const b = bytes((s || "").replace(/[^\x20-\x7e\xa0-\xff]/g, "?")).subarray(0, n); z.fill(0, p + ab, p + ab + n); z.set(b, p + ab); };
    feld(3, 30, felder.titel); feld(33, 30, felder.interpret); feld(63, 30, felder.album); feld(93, 4, felder.jahr); feld(97, 28, felder.kommentar);
    z[p + 125] = 0; z[p + 126] = Math.min(255, parseInt(felder.track, 10) || 0);
    const g = GENRES.findIndex((x) => x.toLowerCase() === (felder.genre || "").toLowerCase()); z[p + 127] = g < 0 ? 255 : g;
    return z;
  }

  function schreiben(d, neu) {
    const alt = rahmenLesen(d), v = alt && alt.v >= 3 ? alt.v : 3, teile = [], jetzt = { ...(lesen(d)?.felder || {}) };
    const aendern = Object.fromEntries(Object.entries(neu.felder || {}).filter(([f]) => FELDER[f]).map(([f, s]) => [f, zeilen(String(s ?? "")).trim()]));
    Object.assign(jetzt, aendern);
    for (const f of Object.keys(FELDER)) if (aendern[f]) teile.push(f === "kommentar" ? kommentarRahmen(v, aendern[f]) : f === "liedtext" ? kommentarRahmen(v, aendern[f], "USLT", "XXX") : textRahmen(v, f === "jahr" && v === 4 ? "TDRC" : FELDER[f][0], aendern[f]));
    let bild = null;
    if (neu.bild) { const typ = bildTyp(neu.bild.daten, 0); if (!["image/jpeg", "image/png"].includes(typ)) throw new Error("Das Cover muss ein JPG oder PNG sein."); bild = bildRahmen(v, { typ, daten: neu.bild.daten }); }
    const v2 = alt?.v === 2;
    for (const x of alt?.liste || []) {
      const f = feldVon(x.id);
      if (f && f in aendern && !(f === "kommentar" && !x.zu && kommentarAus(x.daten).art)) continue;   // wird ersetzt; technische Kommentare bleiben
      if (aendern.jahr !== undefined && ["TDAT", "TIME", "TDA", "TIM"].includes(x.id)) continue;       // gehörten zum alten Jahr
      if (x.id === (v2 ? "PIC" : "APIC")) {
        if (neu.bild !== undefined) continue;
        if (v2) { const b = bildAus(x.daten, true); if (b) teile.push(bildRahmen(v, b)); continue; }
      }
      const id = v2 ? AUS22[x.id] : x.id; if (!id) continue;
      teile.push(rahmen(v, id, x.daten, x.f1, x.f2));
    }
    if (bild) teile.push(bild);
    const ton = v1(d.subarray(tonAb(d)), jetzt), inhalt = verbinden(teile);
    if (!inhalt.length) return ton.slice();
    const rand = 2048, laenge = inhalt.length + rand; if (laenge >= 1 << 28) throw new Error("Der Kopf der Datei wird zu groß.");
    return verbinden([bytes("ID3"), Uint8Array.of(v, 0, 0), Uint8Array.from(sync(laenge)), inhalt, new Uint8Array(rand), ton]);
  }

  const api = { lesen, sparsam, schreiben, bildTyp, kopfLaenge, tonAb, FELDER: Object.keys(FELDER), GENRES };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else global.RB_ID3 = api;
})(typeof window !== "undefined" ? window : globalThis);
