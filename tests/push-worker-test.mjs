// C79: Push-Worker – Verschlüsselung (gegen http_ece), VAPID-Signatur, Anmeldung, Senden, Plan
// Aufruf: NODE_PATH=<Ordner mit http_ece> node tests/push-worker-test.mjs
import { createRequire } from "module";
import nodeCrypto from "crypto";
const require = createRequire(process.env.ECE_DIR + "/");
const ece = require("http_ece");
const W = await import("../push/worker.js");
let ok = true;
const pruef = (n, bed, info) => { console.log((bed ? "OK   " : "FEHL ") + n); if (!bed) { ok = false; if (info !== undefined) console.log("     ", JSON.stringify(info).slice(0, 500)); } };

// Gerät (Browser) simulieren
const ua = nodeCrypto.createECDH("prime256v1"); ua.generateKeys();
const auth = nodeCrypto.randomBytes(16);
const abo = { endpoint: "https://push.test/abc", keys: { p256dh: W.b64u.aus(ua.getPublicKey()), auth: W.b64u.aus(auth) } };

// 1. Verschlüsselung: http_ece (Referenz) entschlüsselt, was der Worker verschlüsselt
const text = JSON.stringify({ titel: "Für Jana: Müll rausbringen", text: "ä ö ü ß €" });
const body = await W.verschluesseln(abo, text);
const klar = ece.decrypt(Buffer.from(body), { version: "aes128gcm", privateKey: ua, authSecret: auth });
pruef("Verschlüsselung RFC 8291: Referenz entschlüsselt korrekt", klar.toString("utf8") === text, klar.toString("utf8"));

// 2. VAPID: Signatur mit öffentlichem Schlüssel prüfbar
const paar = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const env = { VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey("jwk", paar.privateKey)), VAPID_PUBLIC: W.b64u.aus(await crypto.subtle.exportKey("raw", paar.publicKey)), DRIVE_ID: "drive-ok" };
const vk = await W.vapidKopf("https://fcm.googleapis.com/fcm/send/xyz", env);
const jwt = vk.match(/t=([^,]+)/)[1], [h, c, s] = jwt.split(".");
const gueltig = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, paar.publicKey, W.b64u.ein(s), new TextEncoder().encode(h + "." + c));
const claims = JSON.parse(new TextDecoder().decode(W.b64u.ein(c)));
pruef("VAPID: Signatur gültig, aud = Push-Dienst, sub ohne private Adresse", gueltig && claims.aud === "https://fcm.googleapis.com" && /^https:\/\/rueb-verwaltung/.test(claims.sub), claims);

// 3. Worker mit KV- und Netz-Attrappe
const kv = new Map();
env.PUSH = { async get(k, t) { const v = kv.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { kv.set(k, v); }, async delete(k) { kv.delete(k); },
  async list({ prefix }) { return { keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
const gesendet = [];
globalThis.fetch = async (url, o = {}) => {
  if (String(url).startsWith("https://graph.microsoft.com/")) return new Response(JSON.stringify({ id: o.headers.Authorization === "Bearer gut" ? "drive-ok" : "fremd" }), { status: 200 });
  if (String(url).startsWith("https://push.test/")) {
    const k = [...kv.values()].map((v) => JSON.parse(v)).find((x) => x.abo?.endpoint === url);
    gesendet.push({ url, ok: !!o.headers.Authorization.startsWith("vapid t="), enc: o.headers["Content-Encoding"] });
    return new Response("", { status: url.endsWith("/weg") ? 410 : 201 });
  }
  return new Response("", { status: 404 });
};
const anfrage = (pfad, body, tok = "gut") => W.default.fetch(new Request("https://push.worker.test" + pfad, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env);

pruef("Ohne gültige Anmeldung: 401", (await anfrage("/status", null, "falsch")).status === 401);
const jana = { ...abo, endpoint: "https://push.test/jana" }, peter = { ...abo, endpoint: "https://push.test/peter" }, alt = { ...abo, endpoint: "https://push.test/weg" };
pruef("Gerät Jana anmelden", (await anfrage("/abo", { person: "Jana", abo: jana })).status === 200);
await anfrage("/abo", { person: "Peter", abo: peter }); await anfrage("/abo", { person: "Peter", abo: alt });
pruef("Unbekannte Person abgelehnt", (await anfrage("/abo", { person: "Gast", abo })).status === 400);
const st = await (await anfrage("/status")).json();
pruef("Status zählt Geräte je Person", st.geraete.Jana === 1 && st.geraete.Peter === 2, st);

gesendet.length = 0;
let r = await (await anfrage("/senden", { an: ["Jana"], titel: "Für Jana: Bitte Paket abholen", link: "https://rueb-verwaltung.github.io/kalender/" })).json();
pruef("Senden an Jana erreicht nur Janas Gerät", gesendet.length === 1 && gesendet[0].url.endsWith("/jana") && gesendet[0].ok && gesendet[0].enc === "aes128gcm", { r, gesendet });
gesendet.length = 0;
r = await (await anfrage("/senden", { an: "Peter & Jana", titel: "Für beide" })).json();
pruef("„Peter & Jana“ erreicht alle Geräte; abgemeldetes Gerät (410) wird entfernt", gesendet.length === 3 && ![...kv.keys()].some((k) => kv.get(k).includes("/weg")), { r, n: gesendet.length });

// Plan: fällige Erinnerung genau einmal, verpasste (älter 20 Min) nicht
const jetzt = Date.now();
await anfrage("/plan", { eintraege: [
  { id: "t1", zeit: new Date(jetzt - 60e3).toISOString(), titel: "10:00 · Zahnarzt", an: ["Jana"] },
  { id: "t2", zeit: new Date(jetzt + 3600e3).toISOString(), titel: "später", an: ["Peter"] },
  { id: "t3", zeit: new Date(jetzt - 3600e3).toISOString(), titel: "längst vorbei", an: ["Peter"] },
] });
gesendet.length = 0;
const n1 = await W.faelligeSenden(env, jetzt);
const n2 = await W.faelligeSenden(env, jetzt + 60e3);
pruef("Plan: nur die fällige Erinnerung, nur an Jana, kein zweites Mal", n1 === 1 && n2 === 0 && gesendet.length === 1 && gesendet[0].url.endsWith("/jana"), { n1, n2, gesendet });
await anfrage("/plan", { eintraege: [{ id: "t1", zeit: new Date(jetzt - 60e3).toISOString(), titel: "10:00 · Zahnarzt", an: ["Jana"] }] });
gesendet.length = 0; await W.faelligeSenden(env, jetzt + 120e3);
pruef("Neuer Plan vom Kalender: bereits gesendete Erinnerung bleibt gesendet", gesendet.length === 0, gesendet);
// Kurzfristig angelegt (24.12.2026): Standard „30 Min. vorher“ liegt schon in der Vergangenheit
const iso = (ms) => new Date(jetzt + ms).toISOString();
await anfrage("/plan", { eintraege: [
  { id: "kurz", zeit: iso(-30 * 60e3), beginn: iso(-44e3), titel: "gerade begonnen", an: ["Jana"] },
  { id: "bald", zeit: iso(-25 * 60e3), beginn: iso(5 * 60e3), titel: "beginnt gleich", an: ["Jana"] },
  { id: "alt", zeit: iso(-90 * 60e3), beginn: iso(-60 * 60e3), titel: "lange vorbei", an: ["Jana"] },
  { id: "kaputt", zeit: iso(-90 * 60e3), beginn: "x", titel: "Beginn unlesbar", an: ["Jana"] }] });
gesendet.length = 0;
const k1 = await W.faelligeSenden(env, jetzt), k2 = await W.faelligeSenden(env, jetzt + 5 * 60e3);
pruef("Kurzfristig angelegt: sofort erinnern, genau einmal; lange Vergangenes nicht", k1 === 2 && k2 === 0 && gesendet.length === 2, { k1, k2, n: gesendet.length });
pruef("Fremde Links werden ersetzt", JSON.parse(kv.get("plan")).eintraege.every((e) => e.link.startsWith("https://rueb-verwaltung.github.io")));

console.log(ok ? "\nALLE OK" : "\nFEHLER");
process.exit(ok ? 0 : 1);
