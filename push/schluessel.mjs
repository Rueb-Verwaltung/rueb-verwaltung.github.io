// Erzeugt das VAPID-Schlüsselpaar für Rüb Push. Einmal ausführen: node schluessel.mjs
// Der private Schlüssel geht NUR als Geheimnis zu Cloudflare (wrangler secret put VAPID_PRIVATE_JWK), nie ins Repo.
const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const roh = new Uint8Array(await crypto.subtle.exportKey("raw", p.publicKey));
const b64u = (a) => Buffer.from(a).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
console.log("Öffentlich (VAPID_PUBLIC in wrangler.toml und vapid in /push.js):\n" + b64u(roh));
console.log("\nPrivat (nur für: wrangler secret put VAPID_PRIVATE_JWK):\n" + JSON.stringify(await crypto.subtle.exportKey("jwk", p.privateKey)));
