/* Trading – feste Regel (C247): Marktumkehr im Nasdaq 100, nur Tagesschlusskurse, nur steigende Kurse.
   Kaufen: In den letzten 20 Tagen lag ein Schluss mindestens 5 % unter dem 120-Tage-Hoch UND der Schluss steigt wieder über den 20-Tage-Schnitt.
   Verkaufen: Schluss unter dem tiefsten Kurs der 10 Handelstage davor. Knock-out = Einsatz weg.
   Reine Rechnung ohne Netz und ohne Oberfläche, damit tests/trading-c247-test.js sie nachrechnen kann. */
(function () {
  "use strict";
  const STANDARD = { start: 1000, einsatz: 5, hebel: 100, entnahme: 25, stopp: 50 };
  const GEBUEHR = 1;   // Euro je Order (Trade Republic, Fremdkostenpauschale)
  const PROBE_ZIEL = 50;
  const runden = (x) => Math.round(x * 100) / 100;
  const schnitt = (a) => a.reduce((s, x) => s + x, 0) / a.length;

  // tage: [{d,o,h,l,c}] aufsteigend, nur abgeschlossene Handelstage
  function lage(tage) {
    const n = tage.length; if (n < 130) return null;
    const c = tage.map((t) => t.c), schluss = c[n - 1], s20 = schnitt(c.slice(-20)), vorher = c[n - 2] <= schnitt(c.slice(-21, -1));
    const hoch120 = Math.max(...c.slice(-120)), tief20 = Math.min(...c.slice(-20)), tief10 = Math.min(...tage.slice(-11, -1).map((t) => t.l));
    const rueckgang = tief20 < hoch120 * 0.95, umkehr = schluss > s20 && vorher;
    return { tag: tage[n - 1].d, schluss, s20, hoch120, tief20, tief10, rueckgang, umkehr, unter: schluss <= s20, kaufen: rueckgang && umkehr, verkaufen: schluss < tief10,
      // Schwellen für den nächsten Handelstag; null = dort ist kein Kaufsignal möglich
      kaufAb: schluss <= s20 && Math.min(...c.slice(-19)) < Math.max(...c.slice(-119)) * 0.95 ? schnitt(c.slice(-19)) : null, verkaufUnter: Math.min(...tage.slice(-10).map((t) => t.l)) };
  }
  // Trade: { einsatz, erloes (Euro, 0 = Knock-out), zu: Datum oder null, entnahme }
  const ergebnis = (t) => (t.zu ? runden(t.erloes - t.einsatz - GEBUEHR - (t.erloes > 0 ? GEBUEHR : 0)) : 0);
  function konto(d) {
    const art = d.echt ? "echt" : "probe", alle = (d.trades || []).filter((t) => t.art === art), zu = alle.filter((t) => t.zu), offen = alle.find((t) => !t.zu) || null;
    let kapital = d.start, entnommen = 0, serie = 0;
    for (const t of zu) { const e = ergebnis(t); kapital += e - (t.entnahme || 0); entnommen += t.entnahme || 0; serie = e > 0 ? 0 : serie + 1; }
    kapital = runden(kapital);
    return { art, alle, zu, offen, kapital, entnommen: runden(entnommen), gesamt: runden(kapital + entnommen), gewinner: zu.filter((t) => ergebnis(t) > 0).length, serie,
      einsatz: Math.floor(kapital * d.einsatz / 100), gestoppt: kapital <= d.start * d.stopp / 100 };
  }
  const entnahme = (d, gewinn) => (gewinn > 0 ? runden(gewinn * d.entnahme / 100) : 0);
  // Eine klare Anweisung. alt: Kurse sind zu alt, dann gibt es nie ein Signal.
  function anweisung(d, l, alt) {
    const k = konto(d);
    if (!l || alt) return { was: "keine", titel: "Kein Signal", grund: "Aktuelle Kurse fehlen. Ohne Kurse nicht kaufen." };
    if (k.offen) {
      if (l.tag < k.offen.auf) return { was: "halten", titel: "Halten", grund: "Seit dem Kauf gibt es noch keinen neuen Schlusskurs." };
      return l.verkaufen ? { was: "verkaufen", titel: "Verkaufen", grund: "Der Schlusskurs liegt unter dem 10-Tage-Tief." } : { was: "halten", titel: "Halten", grund: "Der Ausstieg ist nicht erreicht. Nicht nachkaufen, nicht vorzeitig verkaufen." };
    }
    if (k.gestoppt) return { was: "stopp", titel: "Schluss", grund: `Das Kapital ist auf ${d.stopp} % gefallen. Die Regel endet hier. Kein Geld nachschießen.` };
    if (!l.kaufen) return { was: "nichts", titel: "Nicht kaufen", grund: !l.rueckgang ? "Es gab zuletzt keinen Rückgang von 5 %, also auch keine Umkehr." : l.unter ? "Der Rückgang läuft noch, die Umkehr ist nicht bestätigt." : "Die Umkehr ist schon vorbei. Nicht hinterherlaufen." };
    // Je Signaltag nur ein Trade: nach einem Knock-out am selben Tag nicht wieder einsteigen
    if (k.alle.some((t) => t.signal === l.tag)) return { was: "nichts", titel: "Nicht kaufen", grund: "Für dieses Signal gab es schon einen Trade. Bis zum nächsten Schlusskurs warten." };
    return { was: "kaufen", titel: "Kaufen", grund: "Nach einem Rückgang steigt der Kurs wieder über den 20-Tage-Schnitt." };
  }
  // Letzter Kurstag älter als 5 Kalendertage (langes Wochenende eingerechnet)
  const zuAlt = (tag, heute) => !tag || (new Date(heute) - new Date(tag)) / 864e5 > 5;
  const api = { STANDARD, GEBUEHR, PROBE_ZIEL, lage, konto, ergebnis, entnahme, anweisung, zuAlt, runden };
  if (typeof module !== "undefined") module.exports = api; else window.REGEL = api;
})();
