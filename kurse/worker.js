/* Rüb Kurse – Cloudflare Worker (C247): Tageskurse des Nasdaq 100 für das Modul Trading.
   Nur öffentliche Kurse, keine persönlichen Daten, keine Geheimnisse. Feste Quelle, keine freie Adresse. */
const HERKUNFT = "https://rueb-verwaltung.github.io";
const QUELLE = "https://query1.finance.yahoo.com/v8/finance/chart/%5ENDX?range=2y&interval=1d";
const KOPF = { "Access-Control-Allow-Origin": HERKUNFT, "Content-Type": "application/json", Vary: "Origin" };
const antwort = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...KOPF, "Cache-Control": s === 200 ? "public, max-age=300" : "no-store" } });

// Nur abgeschlossene Handelstage: Der laufende Tag zählt erst nach US-Börsenschluss (mit 15 Minuten Abstand)
export function tage(j, jetzt = Date.now()) {
  const r = j?.chart?.result?.[0], q = r?.indicators?.quote?.[0]; if (!r?.timestamp || !q) return [];
  const versatz = r.meta?.gmtoffset ?? -18000, tag = (t) => new Date((t + versatz) * 1000).toISOString().slice(0, 10), ende = r.meta?.currentTradingPeriod?.regular?.end || 0;
  const aus = r.timestamp.map((t, i) => ({ d: tag(t), o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] })).filter((x) => [x.o, x.h, x.l, x.c].every((v) => Number.isFinite(v) && v > 0));
  return aus.filter((x, i) => x.d !== aus[i + 1]?.d && !(ende && x.d === tag(ende) && jetzt / 1000 < ende + 900));
}
export default {
  async fetch(req) {
    if (req.method !== "GET" || new URL(req.url).pathname !== "/ndx") return antwort({ fehler: "nicht gefunden" }, 404);
    try {
      const r = await fetch(QUELLE, { headers: { "User-Agent": "Mozilla/5.0" }, cf: { cacheTtl: 300, cacheEverything: true } });
      if (!r.ok) return antwort({ fehler: "Kursquelle antwortet nicht" }, 502);
      const t = tage(await r.json()); return t.length ? antwort({ tage: t }) : antwort({ fehler: "keine Kurse" }, 502);
    } catch { return antwort({ fehler: "Kursquelle nicht erreichbar" }, 502); }
  },
};
