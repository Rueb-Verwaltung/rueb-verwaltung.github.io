/* Rüb Push – Cloudflare Worker für gezielte Push-Nachrichten (Web Push, RFC 8030/8291/8292).
   Kanal 2 neben Power Automate: Power Automate schickt an beide (gemeinsames Konto),
   dieser Worker schickt an eine Person (Peter oder Jana) auf deren eigene Geräte.

   Endpunkte (alle mit Microsoft-Anmeldung der App, Authorization: Bearer <Graph-Token>):
     POST /abo      { person, abo, aus? }      Gerät anmelden (abo = PushSubscription.toJSON()) oder seine Schalter ändern
     POST /abo/weg  { endpoint }               Gerät abmelden
     POST /senden   { an:[...], art?, titel, text, link }   sofort senden
     POST /plan     { eintraege:[{ id, zeit, beginn?, art?, titel, text, link, an:[...] }] }  Erinnerungen ersetzen
     GET  /status                              Anzahl Geräte je Person
     /tv/…                                     Fernseher koppeln (C211), siehe tv.js; der Fernseher selbst hat keine Anmeldung
   Zeitgesteuert (cron jede Minute): fällige Erinnerungen aus dem Plan senden.

   Schalter je Gerät (C174): „art“ ist die Kennung der Nachricht, z. B. meldung.zuruf. „aus“ am Gerät nennt nur
   Abgeschaltetes, einzeln (meldung.zuruf) oder als ganze Gruppe (meldung). Ohne Kennung wird immer gesendet.

   Prüfung der Anmeldung: Der Worker fragt mit dem Token bei Microsoft das eigene OneDrive ab
   und vergleicht dessen Kennung mit dem Geheimnis DRIVE_ID. Keine Adresse, kein Name im Code.
   Geheimnisse (wrangler secret put): VAPID_PRIVATE_JWK, DRIVE_ID. Variable: VAPID_PUBLIC.
   Speicher: KV-Namensraum PUSH (Geräte-Abos und Erinnerungsplan). */

import { tv } from "./tv.js";
export { TvRaum } from "./tv.js";   // Fernseher koppeln (C211)

const HERKUNFT = "https://rueb-verwaltung.github.io";
const PERSONEN = ["Peter", "Jana"];
const NACHLAUF_MS = 20 * 60e3;   // verpasste Erinnerungen höchstens 20 Minuten später noch senden

/* ---------- Hilfen ---------- */
const enc = new TextEncoder();
export const b64u = {
  aus(bytes) { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); },
  ein(str) { const s = atob(String(str).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4)); return Uint8Array.from(s, (c) => c.charCodeAt(0)); },
};
const verbinden = (...teile) => { const n = teile.reduce((s, t) => s + t.length, 0), a = new Uint8Array(n); let o = 0; for (const t of teile) { a.set(t, o); o += t.length; } return a; };
async function hmac(schluessel, daten) {
  const k = await crypto.subtle.importKey("raw", schluessel, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, daten));
}
async function hash(text) { return b64u.aus(await crypto.subtle.digest("SHA-256", enc.encode(text))).slice(0, 32); }

/* ---------- Verschlüsselung der Nachricht (RFC 8291, aes128gcm) ---------- */
export async function verschluesseln(abo, klartext, salzVorgabe, schluesselVorgabe) {
  const uaPub = b64u.ein(abo.keys.p256dh), auth = b64u.ein(abo.keys.auth);
  const as = schluesselVorgabe || await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const geteilt = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac(auth, geteilt);
  const ikm = await hmac(prkKey, verbinden(enc.encode("WebPush: info\0"), uaPub, asPub, new Uint8Array([1])));
  const salz = salzVorgabe || crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salz, ikm);
  const cek = (await hmac(prk, verbinden(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, verbinden(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const inhalt = verbinden(enc.encode(klartext), new Uint8Array([2]));   // 2 = letzter Datensatz
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, k, inhalt));
  const kopf = new Uint8Array(21); kopf.set(salz, 0); new DataView(kopf.buffer).setUint32(16, 4096); kopf[20] = asPub.length;
  return verbinden(kopf, asPub, chiffre);
}

/* ---------- Absenderkennung (VAPID, RFC 8292) ---------- */
export async function vapidKopf(endpoint, env, jetzt = Date.now()) {
  const aud = new URL(endpoint).origin;
  const k = await crypto.subtle.importKey("jwk", JSON.parse(env.VAPID_PRIVATE_JWK), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const teil = (o) => b64u.aus(enc.encode(JSON.stringify(o)));
  const inhalt = `${teil({ typ: "JWT", alg: "ES256" })}.${teil({ aud, exp: Math.floor(jetzt / 1000) + 12 * 3600, sub: HERKUNFT + "/" })}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(inhalt));
  return `vapid t=${inhalt}.${b64u.aus(sig)}, k=${env.VAPID_PUBLIC}`;
}

/* ---------- Senden an ein Gerät ---------- */
// Chatnachrichten hält der Push-Dienst 4 Wochen für ein ausgeschaltetes Handy bereit, alles andere 1 Stunde
async function anGeraet(env, abo, nachricht, art) {
  const body = await verschluesseln(abo, JSON.stringify(nachricht));
  const r = await fetch(abo.endpoint, { method: "POST", body, headers: {
    Authorization: await vapidKopf(abo.endpoint, env), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: art === "chat.nachricht" ? "2419200" : "3600", Urgency: "high" } });
  return r.status;
}
async function geraete(env) {
  const aus = [];
  let cursor;
  do {
    const l = await env.PUSH.list({ prefix: "abo:", cursor });
    for (const k of l.keys) { const v = await env.PUSH.get(k.name, "json"); if (v) aus.push({ schluessel: k.name, ...v }); }
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  return aus;
}
const empfaenger = (an) => { const l = (Array.isArray(an) ? an : [an]).flatMap((x) => String(x || "").split(/\s*&\s*/)).filter((x) => PERSONEN.includes(x)); return l.length ? [...new Set(l)] : PERSONEN; };
const ART = /^[a-z]{1,20}(\.[a-z]{1,20})?$/;
const artRein = (a) => (ART.test(a) ? a : undefined);
const abgeschaltet = (g, art) => !!art && (g.aus || []).some((x) => x === art || x === art.split(".")[0]);
// stumm = Personen mit Gerät, die diese Art auf allen ihren Geräten abgeschaltet haben (kein Ersatz über Power Automate)
export async function senden(env, an, nachricht, art) {
  const ziel = empfaenger(an), alle = (await geraete(env)).filter((g) => ziel.includes(g.person)), liste = alle.filter((g) => !abgeschaltet(g, art));
  const stumm = ziel.filter((p) => alle.some((g) => g.person === p) && !liste.some((g) => g.person === p));
  let ok = 0;
  for (const g of liste) {
    try {
      const s = await anGeraet(env, g.abo, nachricht, art);
      if (s === 404 || s === 410) await env.PUSH.delete(g.schluessel);   // Gerät abgemeldet oder App gelöscht
      else if (s >= 200 && s < 300) ok++;
    } catch (e) { /* ein Gerät nicht erreichbar: die anderen trotzdem */ }
  }
  return { an: ziel, geraete: liste.length, ok, stumm };
}

/* ---------- Erinnerungsplan ----------
   Zwei Einträge im Speicher, damit sich Kalender und Zeitplan nicht gegenseitig überschreiben:
   „plan“ schreibt nur der Kalender (/plan), „gesendet“ nur der Zeitplan. Geschrieben wird nur bei Änderung (Tageslimit). */
const merkmal = (e) => e.id + "@" + e.zeit;
const frisch = (o, jetzt) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => jetzt - v <= 3 * 864e5));
const HIER_GESENDET = new Map();   // zusätzlich zum Speicher, der bis zu einer Minute nachläuft
async function faellige(env, eintraege, bekannt, jetzt) {
  const neu = {}; let n = 0;
  for (const e of eintraege) {
    const t = Date.parse(e.zeit), merk = merkmal(e);
    if (!(t <= jetzt) || bekannt[merk] || HIER_GESENDET.has(merk)) continue;
    neu[merk] = jetzt; HIER_GESENDET.set(merk, jetzt);
    // Kurzfristig angelegt: Erinnerungszeit schon vorbei, Beginn aber noch nicht (oder gerade erst) – sofort erinnern
    if (jetzt - Math.max(t, Date.parse(e.beginn) || 0) > NACHLAUF_MS) continue;
    await senden(env, e.an, { titel: e.titel, text: e.text || "", link: e.link || HERKUNFT + "/kalender/", tag: e.id }, e.art);
    n++;
  }
  return { neu, n };
}
export async function faelligeSenden(env, jetzt = Date.now()) {
  const plan = (await env.PUSH.get("plan", "json")) || {}, alt = (await env.PUSH.get("gesendet", "json")) || {};
  const { neu, n } = await faellige(env, plan.eintraege || [], { ...alt, ...plan.gesendet }, jetzt);
  if (Object.keys(neu).length) await env.PUSH.put("gesendet", JSON.stringify({ ...frisch(alt, jetzt), ...neu }));
  return n;
}
// Neuer Plan vom Kalender: schon Fälliges geht sofort raus und wird im selben Schreibvorgang vermerkt
export async function planSetzen(env, eintraege, jetzt = Date.now()) {
  const vorher = (await env.PUSH.get("plan", "json")) || {}, zeitplan = (await env.PUSH.get("gesendet", "json")) || {};
  const { neu, n } = await faellige(env, eintraege, { ...zeitplan, ...vorher.gesendet }, jetzt);
  await env.PUSH.put("plan", JSON.stringify({ eintraege, gesendet: { ...frisch(vorher.gesendet, jetzt), ...neu }, stand: new Date(jetzt).toISOString() }));
  return n;
}

/* ---------- Anmeldung prüfen ---------- */
const GEPRUEFT = new Map();
async function angemeldet(req, env) {
  const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok || !env.DRIVE_ID) return false;
  const h = await hash(tok), c = GEPRUEFT.get(h);
  if (c && c > Date.now()) return true;
  const r = await fetch("https://graph.microsoft.com/v1.0/me/drive?$select=id", { headers: { Authorization: "Bearer " + tok } });
  if (!r.ok) return false;
  const ok = (await r.json()).id === env.DRIVE_ID;
  if (ok) GEPRUEFT.set(h, Date.now() + 10 * 60e3);
  return ok;
}

/* ---------- HTTP ---------- */
const kopf = (req) => ({ "Access-Control-Allow-Origin": HERKUNFT, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", Vary: "Origin" });
const antwort = (req, o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...kopf(req), "Content-Type": "application/json" } });
const kurz = (s, n) => String(s ?? "").slice(0, n);

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: kopf(req) });
    const t = await tv(req, env, () => angemeldet(req, env)); if (t) return antwort(req, t.inhalt, t.status);
    if (!(await angemeldet(req, env))) return antwort(req, { fehler: "nicht angemeldet" }, 401);
    const pfad = new URL(req.url).pathname;
    const j = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    if (pfad === "/abo" && req.method === "POST") {
      if (!PERSONEN.includes(j.person) || !j.abo?.endpoint || !j.abo?.keys?.p256dh || !j.abo?.keys?.auth) return antwort(req, { fehler: "unvollständig" }, 400);
      if (!/^https:\/\//.test(j.abo.endpoint)) return antwort(req, { fehler: "endpoint" }, 400);
      const schluessel = "abo:" + await hash(j.abo.endpoint), alt = await env.PUSH.get(schluessel, "json");
      // Ältere App ohne Schalter: Einstellung derselben Person behalten
      const aus = Array.isArray(j.aus) ? [...new Set(j.aus.map(artRein).filter(Boolean))].slice(0, 50) : (alt?.person === j.person && alt.aus) || [];
      await env.PUSH.put(schluessel, JSON.stringify({ person: j.person, abo: { endpoint: j.abo.endpoint, keys: { p256dh: j.abo.keys.p256dh, auth: j.abo.keys.auth } }, aus, angelegt: alt?.angelegt || new Date().toISOString(), geraet: kurz(j.geraet, 60) }));
      return antwort(req, { ok: true, aus });
    }
    if (pfad === "/abo/weg" && req.method === "POST") { if (j.endpoint) await env.PUSH.delete("abo:" + await hash(j.endpoint)); return antwort(req, { ok: true }); }
    if (pfad === "/senden" && req.method === "POST") {
      if (!j.titel) return antwort(req, { fehler: "titel fehlt" }, 400);
      return antwort(req, await senden(env, j.an, { titel: kurz(j.titel, 120), text: kurz(j.text, 300), link: String(j.link || "").startsWith(HERKUNFT) ? j.link : HERKUNFT + "/" }, artRein(j.art)));
    }
    if (pfad === "/plan" && req.method === "POST") {
      const eintraege = (Array.isArray(j.eintraege) ? j.eintraege : []).slice(0, 500).filter((e) => e && e.id && !isNaN(Date.parse(e.zeit)))
        .map((e) => ({ id: kurz(e.id, 80), zeit: new Date(e.zeit).toISOString(), beginn: isNaN(Date.parse(e.beginn)) ? undefined : new Date(e.beginn).toISOString(), art: artRein(e.art), titel: kurz(e.titel, 120), text: kurz(e.text, 300), link: String(e.link || "").startsWith(HERKUNFT) ? e.link : HERKUNFT + "/kalender/", an: empfaenger(e.an) }));
      const sofort = await planSetzen(env, eintraege);
      return antwort(req, { ok: true, eintraege: eintraege.length, sofort });
    }
    if (pfad === "/status") {
      const g = await geraete(env), z = Object.fromEntries(PERSONEN.map((p) => [p, g.filter((x) => x.person === p).length]));
      return antwort(req, { geraete: z });
    }
    return antwort(req, { fehler: "unbekannt" }, 404);
  },
  async scheduled(ev, env, ctx) { ctx.waitUntil(faelligeSenden(env)); },
};
