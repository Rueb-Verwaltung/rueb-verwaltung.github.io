/* Trading – feste Regel (C247): Marktumkehr im Nasdaq 100, nur Tagesschlusskurse, nur steigende Kurse.
   Kaufen: In den letzten 20 Tagen lag ein Schluss mindestens 5 % unter dem 120-Tage-Hoch UND der Schluss steigt wieder über den 20-Tage-Schnitt.
   Verkaufen: Schluss unter dem tiefsten Kurs der 10 Handelstage davor. Knock-out = Einsatz weg.
   Reine Rechnung ohne Netz und ohne Oberfläche, damit tests/trading-c247-test.js sie nachrechnen kann. */
(function () {
  "use strict";
  const STANDARD = { start: 1000, startEcht: 1000, einsatz: 5, hebel: 100, entnahme: 25, stopp: 50 };
  const GEBUEHR = 1;   // Euro je Order (Trade Republic, Fremdkostenpauschale)
  const PROBE_ZIEL = 50;
  const runden = (x) => Math.round(x * 100) / 100;
  const schnitt = (a) => a.reduce((s, x) => s + x, 0) / a.length;

  // tage: [{d,o,h,l,c}] aufsteigend, nur abgeschlossene Handelstage
  // verkauftage/kauftage: alle Signaltage der Reihe, damit ein verpasstes Signal nicht verschwindet
  function lage(tage) {
    const l = punkt(tage); if (!l) return null;
    const verkauftage = tage.filter((t, i) => i >= 10 && t.c < Math.min(...tage.slice(i - 10, i).map((x) => x.l))).map((t) => t.d), kauftage = [];
    for (let n = Math.max(130, tage.length - 5); n <= tage.length; n++) { const x = punkt(tage.slice(0, n)); if (x.kaufen) kauftage.push(x.tag); }
    return { ...l, verkauftage, kauftage, daten: tage.map((t) => t.d) };
  }
  function punkt(tage) {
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
    const start = d.echt ? d.startEcht : d.start; let kapital = start, entnommen = 0, serie = 0;
    for (const t of zu) { const e = ergebnis(t); kapital += e - (t.entnahme || 0); entnommen += t.entnahme || 0; serie = e > 0 ? 0 : serie + 1; }
    kapital = runden(kapital);
    return { art, start, alle, zu, offen, kapital, entnommen: runden(entnommen), gesamt: runden(kapital + entnommen), gewinner: zu.filter((t) => ergebnis(t) > 0).length, serie,
      einsatz: Math.floor(kapital * d.einsatz / 100), gestoppt: kapital <= start * d.stopp / 100 };
  }
  const entnahme = (d, gewinn) => (gewinn > 0 ? runden(gewinn * d.entnahme / 100) : 0);
  // Eine klare Anweisung. alt: Kurse sind zu alt, dann gibt es nie ein Signal.
  function anweisung(d, l, alt) {
    const k = konto(d), o = k.offen, raus = o && l ? l.verkauftage.find((t) => t >= o.auf && t > (o.signal || "")) : null;
    // Ein einmal erreichter Ausstieg bleibt bestehen, auch wenn der Kurs danach steigt oder neuere Kurse fehlen
    if (raus) return { was: "verkaufen", titel: "Verkaufen", grund: raus === l.tag ? "Der Schlusskurs liegt unter dem 10-Tage-Tief." : `Der Ausstieg war schon am ${raus.split("-").reverse().join(".")} erreicht. Jetzt verkaufen.` };
    if (!l || alt) return { was: "keine", titel: "Kein Signal", grund: o ? "Aktuelle Kurse fehlen. Später noch einmal nachsehen." : "Aktuelle Kurse fehlen. Ohne Kurse nicht kaufen." };
    if (o) return { was: "halten", titel: "Halten", grund: l.tag < o.auf ? "Seit dem Kauf gibt es noch keinen neuen Schlusskurs." : "Der Ausstieg ist nicht erreicht. Nicht nachkaufen, nicht vorzeitig verkaufen." };
    if (k.gestoppt) return { was: "stopp", titel: "Schluss", grund: `Das Kapital ist auf ${d.stopp} % gefallen. Die Regel endet hier. Kein Geld nachschießen.` };
    if (!l.kaufen) return { was: "nichts", titel: "Nicht kaufen", grund: !l.rueckgang ? "Es gab zuletzt keinen Rückgang von 5 %, also auch keine Umkehr." : l.unter ? "Der Rückgang läuft noch, die Umkehr ist nicht bestätigt." : "Die Umkehr ist schon vorbei. Nicht hinterherlaufen." };
    // Je Signaltag nur ein Trade: nach einem Knock-out am selben Tag nicht wieder einsteigen
    if (k.alle.some((t) => t.signal === l.tag)) return { was: "nichts", titel: "Nicht kaufen", grund: "Für dieses Signal gab es schon einen Trade. Bis zum nächsten Schlusskurs warten." };
    return { was: "kaufen", titel: "Kaufen", grund: "Nach einem Rückgang steigt der Kurs wieder über den 20-Tage-Schnitt." };
  }
  // Signal, das am Kauftag galt: der letzte Schluss davor (oder am Kaufabend) war ein Kaufsignal und ist noch nicht verbraucht
  function signalFuer(d, l, auf) {
    const frei = (t) => l.kauftage.includes(t) && !konto(d).alle.some((x) => x.signal === t);
    return [auf, l.daten.filter((t) => t < auf).pop()].find((t) => t && frei(t)) || null;
  }
  /* US-Börsenkalender: ganze Feiertage der New Yorker Börse. Unplanmäßige Schließungen fehlen; dann gibt es vorsichtshalber kein Signal. */
  const iso = (d) => d.toISOString().slice(0, 10), utc = (j, m, t) => new Date(Date.UTC(j, m, t));
  function feiertage(j) {
    const nter = (m, wt, n) => { const e = utc(j, m, 1); return utc(j, m, 1 + (wt - e.getUTCDay() + 7) % 7 + 7 * (n - 1)); }, fest = (m, t) => { const e = utc(j, m, t), w = e.getUTCDay(); return utc(j, m, t + (w === 6 ? -1 : w === 0 ? 1 : 0)); };
    const a = j % 19, b = Math.floor(j / 100), c = j % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), x = h + l - 7 * m + 114;
    const ostern = utc(j, Math.floor(x / 31) - 1, x % 31 + 1), karfreitag = new Date(ostern - 2 * 864e5), mai = utc(j, 4, 31), memorial = utc(j, 4, 31 - (mai.getUTCDay() + 6) % 7), neujahr = utc(j, 0, 1).getUTCDay() === 6 ? [] : [fest(0, 1)];
    return [...neujahr, nter(0, 1, 3), nter(1, 1, 3), karfreitag, memorial, fest(5, 19), fest(6, 4), nter(8, 1, 1), nter(10, 4, 4), fest(11, 25)].map(iso);
  }
  const handelstag = (d) => { const w = new Date(d + "T12:00Z").getUTCDay(); return w > 0 && w < 6 && !feiertage(Number(d.slice(0, 4))).includes(d); };
  // Letzter Handelstag, dessen Schlusskurs jetzt vorliegen muss (ab 17 Uhr New York)
  function sollTag(jetzt = new Date()) {
    const t = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(jetzt).map((x) => [x.type, x.value]));
    let d = `${t.year}-${t.month}-${t.day}`; const davor = () => { d = iso(new Date(new Date(d + "T12:00Z") - 864e5)); };
    if (Number(t.hour) < 17) davor(); while (!handelstag(d)) davor(); return d;
  }
  const zuAlt = (tag, jetzt) => !tag || tag < sollTag(jetzt);
  const api = { STANDARD, GEBUEHR, PROBE_ZIEL, lage, konto, ergebnis, entnahme, anweisung, signalFuer, handelstag, sollTag, zuAlt, runden };
  if (typeof module !== "undefined") module.exports = api; else window.REGEL = api;
})();
