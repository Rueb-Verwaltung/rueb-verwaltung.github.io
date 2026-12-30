/* Gesundheit › Laufen – Rechnen mit GPS-Punkten (C250). Ohne Oberfläche, auch in Node prüfbar.
   Punkt: [Breite, Länge, Sekunden seit Start ohne Pausen, Höhe oder null, Abschnitt]. Über eine Pause hinweg wird keine Strecke gezählt. */
"use strict";
const STRECKE = (function () {
  const GENAU = 30, SCHRITT = 5, LUECKE = 30, TEMPO = { laufen: 9, gehen: 4, rad: 25 };   // Meter, Meter, Sekunden, m/s
  const R = 6371008.8, rad = (x) => x * Math.PI / 180;
  function meter(a, b) {
    const s = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  const neu = (id, person, art, start) => ({ id, person, art, start, ab: start, punkte: [], abschnitt: 0, meter: 0, km: [], luecken: 0, pausen: 0, pauseSeit: null, letzte: null });
  // Laufzeit in Sekunden ohne Pausen
  const dauer = (l, jetzt = Date.now()) => Math.max(0, ((l.pauseSeit || jetzt) - l.start - l.pausen) / 1000);
  // Zeit ohne brauchbaren Standort zählen, auch wenn man danach wieder am selben Ort steht
  const luecke = (l, zeit) => { const s = zeit - (l.letzte || l.ab || l.start); if (s > LUECKE * 1000) l.luecken += Math.round(s / 1000); l.letzte = zeit; };
  // true = Punkt übernommen. Ungenaues, Zittern im Stand und Sprünge zählen nicht.
  function punkt(l, p, zeit) {
    if (l.pauseSeit || !(p.accuracy <= GENAU) || zeit < l.start) return false;
    const t = dauer(l, zeit), q = [+p.latitude.toFixed(5), +p.longitude.toFixed(5), Math.round(t), p.altitude != null && p.altitudeAccuracy != null && p.altitudeAccuracy <= 15 ? Math.round(p.altitude) : null, l.abschnitt];
    const v = l.punkte.at(-1);
    if (v && v[4] === q[4]) {
      const dt = t - v[2], m = meter(v, q);
      if (dt <= 0 || m < Math.max(SCHRITT, p.accuracy / 3)) { luecke(l, zeit); return false; }
      if (m / dt > (TEMPO[l.art] || 9)) return false;
      const vorher = l.meter; l.meter += m;
      for (let k = Math.floor(vorher / 1000) + 1; k * 1000 <= l.meter; k++) l.km.push(Math.round(v[2] + dt * (k * 1000 - vorher) / m));
    }
    luecke(l, zeit); l.punkte.push(q); return true;
  }
  const pause = (l, jetzt = Date.now()) => { if (!l.pauseSeit) { luecke(l, jetzt); l.pauseSeit = jetzt; } };
  const weiter = (l, jetzt = Date.now()) => { if (l.pauseSeit) { l.pausen += jetzt - l.pauseSeit; l.pauseSeit = null; l.abschnitt++; l.letzte = null; l.ab = jetzt; } };
  // Anstieg mit 5 m Schwelle, sonst zählt das Rauschen der Höhe mit. null = keine Höhe vom Gerät
  function anstieg(punkte) {
    const h = punkte.map((p) => p[3]).filter((x) => x != null); if (h.length < 10) return null;
    let tief = h[0], summe = 0;
    for (const x of h) { if (x < tief) tief = x; else if (x - tief >= 5) { summe += x - tief; tief = x; } }
    return Math.round(summe);
  }
  const zeitText = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const tempo = (s, m) => (m >= 50 && s > 0 ? zeitText(s / m * 1000) : "–");
  const kmText = (m) => (m / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const jeKm = (km) => km.map((s, i) => s - (i ? km[i - 1] : 0));
  const abschnitte = (punkte) => { const a = []; for (const p of punkte) { if (!a.length || a.at(-1).n !== p[4]) a.push({ n: p[4], l: [] }); a.at(-1).l.push([p[0], p[1]]); } return a.map((x) => x.l); };
  return { meter, neu, dauer, punkt, pause, weiter, anstieg, zeitText, tempo, kmText, jeKm, abschnitte };
})();
if (typeof module !== "undefined") module.exports = STRECKE;
