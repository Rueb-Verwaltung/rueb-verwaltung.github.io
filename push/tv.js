/* Fernseher koppeln (C211): Vermittlung zwischen Handy und TV-Seite.
   Hier laufen nur zwei kurze, verschlüsselte Texte durch (Verbindungsangebot und Antwort). Der Schlüssel steckt im Code
   auf dem Fernseher und kommt nie hierher. Fotos und Videos gehen direkt vom Handy zum Fernseher.
     POST /tv/angebot { raum, d }   Handy, nur mit Anmeldung
     GET  /tv/angebot?raum=         Fernseher, ohne Anmeldung (raum ist aus dem Code abgeleitet, 128 Bit)
     POST /tv/antwort { raum, d }   Fernseher, nur wenn ein Angebot wartet, nur einmal
     GET  /tv/antwort?raum=         Handy, nur mit Anmeldung
   Durable Object statt KV: KV braucht bis zu einer Minute, bis ein Eintrag überall lesbar ist. */
const GILT_MS = 3 * 60e3, RAUM = /^[0-9a-f]{32}$/, TEXT = /^[A-Za-z0-9_-]{20,30000}$/;

export class TvRaum {
  constructor(state) { this.lager = state.storage; }
  async fetch(req) {
    const { was, d } = await req.json(), aus = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
    const r = await this.lager.get("r"), offen = r && r.bis > Date.now() ? r : null;
    if (was === "angebotLegen") {
      const bis = Date.now() + GILT_MS; await this.lager.put("r", { angebot: d, antwort: "", bis }); await this.lager.setAlarm(bis);
      return aus({ ok: true });
    }
    if (was === "angebotHolen") return aus({ d: offen && !offen.antwort ? offen.angebot : "" });
    if (was === "antwortLegen") {
      if (!offen || offen.antwort) return aus({ fehler: "kein offenes Angebot" }, 409);
      await this.lager.put("r", { ...offen, antwort: d }); return aus({ ok: true });
    }
    return aus({ d: offen ? offen.antwort : "" });
  }
  async alarm() { await this.lager.deleteAll(); }
}

// Liefert { status, inhalt } oder null, wenn die Adresse nicht hierher gehört. angemeldet() prüft das Microsoft-Token.
export async function tv(req, env, angemeldet) {
  const u = new URL(req.url), art = (/^\/tv\/(angebot|antwort)$/.exec(u.pathname) || [])[1];
  if (!art) return null;
  const legen = req.method === "POST";
  if ((art === "angebot") === legen && !(await angemeldet())) return { status: 401, inhalt: { fehler: "nicht angemeldet" } };
  if (!env.TV) return { status: 503, inhalt: { fehler: "nicht eingerichtet" } };
  const j = legen ? await req.json().catch(() => ({})) : { raum: u.searchParams.get("raum") };
  if (!RAUM.test(j.raum || "") || (legen && !TEXT.test(j.d || ""))) return { status: 400, inhalt: { fehler: "unvollständig" } };
  const r = await env.TV.get(env.TV.idFromName(j.raum)).fetch("https://tv/", { method: "POST", body: JSON.stringify({ was: art + (legen ? "Legen" : "Holen"), d: j.d }) });
  return { status: r.status, inhalt: await r.json() };
}