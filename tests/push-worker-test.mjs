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
    gesendet.push({ url, ok: !!o.headers.Authorization.startsWith("vapid t="), enc: o.headers["Content-Encoding"], ttl: o.headers.TTL });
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

// Plan: Fälliges geht beim Eintreffen des Plans sofort raus, Späteres über den Zeitplan, jedes genau einmal
const jetzt = Date.now(), iso = (ms) => new Date(jetzt + ms).toISOString();
const plan1 = [
  { id: "t1", zeit: iso(-60e3), titel: "10:00 · Zahnarzt", an: ["Jana"] },
  { id: "t2", zeit: iso(3600e3), titel: "später", an: ["Peter"] },
  { id: "t3", zeit: iso(-3600e3), titel: "längst vorbei", an: ["Peter"] }];
gesendet.length = 0;
const p1 = await (await anfrage("/plan", { eintraege: plan1 })).json();
pruef("Plan: fällige Erinnerung sofort, nur an Jana, längst Vergangenes nicht", p1.sofort === 1 && gesendet.length === 1 && gesendet[0].url.endsWith("/jana"), { p1, gesendet });
gesendet.length = 0;
const n1 = await W.faelligeSenden(env, jetzt + 60e3), p2 = await (await anfrage("/plan", { eintraege: plan1 })).json();
pruef("Kein zweites Mal, weder im Zeitplan noch bei neuem Plan", n1 === 0 && p2.sofort === 0 && gesendet.length === 0, { n1, p2 });
const n2 = await W.faelligeSenden(env, jetzt + 3600e3 + 20e3), n3 = await W.faelligeSenden(env, jetzt + 3600e3 + 80e3);
pruef("Zeitplan: spätere Erinnerung zur Uhrzeit an Peter, genau einmal", n2 === 1 && n3 === 0 && gesendet.length === 1 && gesendet[0].url.endsWith("/peter"), { n2, n3, gesendet });
// Speicher: ohne Fälliges kein Schreibzugriff (Tageslimit), Zeitplan überschreibt den Plan nie
const setze = env.PUSH.put; const geschrieben = []; env.PUSH.put = (k, v) => { geschrieben.push(k); return setze.call(env.PUSH, k, v); };
await W.faelligeSenden(env, jetzt + 3600e3 + 140e3);
pruef("Leerlauf schreibt nichts", geschrieben.length === 0, geschrieben);
await anfrage("/plan", { eintraege: [{ id: "t5", zeit: iso(7200e3), titel: "noch später", an: ["Jana"] }] }); geschrieben.length = 0;
await W.faelligeSenden(env, jetzt + 7200e3);
pruef("Zeitplan schreibt nur „gesendet“, nicht den Plan", JSON.stringify(geschrieben) === '["gesendet"]', geschrieben);
env.PUSH.put = setze;
// Kurzfristig angelegt (24.12.2026): Standard „30 Min. vorher“ liegt schon in der Vergangenheit
gesendet.length = 0;
const k1 = await (await anfrage("/plan", { eintraege: [
  { id: "kurz", zeit: iso(-30 * 60e3), beginn: iso(-44e3), titel: "gerade begonnen", an: ["Jana"] },
  { id: "bald", zeit: iso(-25 * 60e3), beginn: iso(5 * 60e3), titel: "beginnt gleich", an: ["Jana"] },
  { id: "alt", zeit: iso(-90 * 60e3), beginn: iso(-60 * 60e3), titel: "lange vorbei", an: ["Jana"] },
  { id: "kaputt", zeit: iso(-90 * 60e3), beginn: "x", titel: "Beginn unlesbar", an: ["Jana"] }] })).json();
const k2 = await W.faelligeSenden(env, jetzt + 5 * 60e3);
pruef("Kurzfristig angelegt: sofort erinnern, genau einmal; lange Vergangenes nicht", k1.sofort === 2 && k2 === 0 && gesendet.length === 2, { k1, k2, n: gesendet.length });
pruef("Fremde Links werden ersetzt", JSON.parse(kv.get("plan")).eintraege.every((e) => e.link.startsWith("https://rueb-verwaltung.github.io")));

// C174: Schalter je Gerät, Kennung je Nachricht
const lese = (n) => JSON.parse([...kv.values()].find((v) => v.includes(n)));
const angelegt = lese("push.test/jana").angelegt;
const s0 = await (await anfrage("/abo", { person: "Jana", abo: jana, aus: ["meldung.zuruf", "erinnerung", "<b>", 5, "meldung.zuruf"] })).json();
pruef("C174: Schalter gespeichert, Unsinn und Doppeltes verworfen, Anmeldedatum bleibt", JSON.stringify(s0.aus) === '["meldung.zuruf","erinnerung"]' && lese("push.test/jana").angelegt === angelegt, s0);
await anfrage("/abo", { person: "Jana", abo: jana });
pruef("C174: ältere App ohne Schalter löscht die Einstellung nicht", lese("push.test/jana").aus.length === 2, lese("push.test/jana").aus);
const probe = async (art, an = ["Jana"]) => { gesendet.length = 0; const x = await (await anfrage("/senden", { an, art, titel: "x" })).json(); return { ...x, ziele: gesendet.map((g) => g.url.split("/").pop()).join() }; };
let e = await probe("meldung.zuruf");
pruef("C174: abgeschalteter Zuruf kommt nicht an, Absender erfährt es (stumm)", e.ziele === "" && e.ok === 0 && e.stumm.join() === "Jana", e);
e = await probe("meldung.kommentar"); pruef("C174: andere Art derselben Gruppe kommt an", e.ziele === "jana" && e.ok === 1 && !e.stumm.length, e);
e = await probe("erinnerung.muell"); pruef("C174: ganze Gruppe aus gilt für jeden Unterpunkt", e.ziele === "" && e.stumm.join() === "Jana", e);
e = await probe("meldung.zuruf", ["Peter", "Jana"]); pruef("C174: der andere bekommt sie weiter", e.ziele === "peter" && e.stumm.join() === "Jana", e);
e = await probe(undefined); pruef("C174: ohne Kennung (Testnachricht, ältere App) kommt immer an", e.ziele === "jana", e);
e = await probe("chat.nachricht"); pruef("Haltezeit: Chatnachricht 4 Wochen (TTL 2419200)", e.ziele === "jana" && gesendet[0].ttl === "2419200", gesendet);
e = await probe("meldung.zuruf", ["Peter"]); pruef("Haltezeit: Zuruf 1 Stunde (TTL 3600)", e.ziele === "peter" && gesendet[0].ttl === "3600", gesendet);
await anfrage("/abo", { person: "Jana", abo: { ...abo, endpoint: "https://push.test/jana2" } });
e = await probe("meldung.zuruf"); pruef("C174: gilt je Gerät, Janas zweites Gerät bekommt sie", e.ziele === "jana2" && e.ok === 1 && !e.stumm.length, e);
await anfrage("/abo/weg", { endpoint: "https://push.test/jana2" });
gesendet.length = 0;
const planC174 = [{ id: "c1", zeit: iso(-60e3), titel: "Müll", art: "erinnerung.muell", an: ["Peter", "Jana"] }];
await anfrage("/plan", { eintraege: planC174 }); const planZiele = gesendet.map((g) => g.url.split("/").pop()).join();
await anfrage("/abo", { person: "Jana", abo: jana, aus: [] }); await anfrage("/plan", { eintraege: planC174 }); await W.faelligeSenden(env, jetzt + 60e3);
pruef("C174: Erinnerung nur an Peter; nach dem Einschalten nichts nachträglich", planZiele === "peter" && gesendet.length === 1, gesendet);

console.log(ok ? "\nALLE OK" : "\nFEHLER");
process.exit(ok ? 0 : 1);
