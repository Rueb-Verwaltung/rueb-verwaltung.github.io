/* Fernseher koppeln (C211): gemeinsamer Teil von Handy (fernseher.js) und TV-Seite (tv.js).
   Der Code auf dem Fernseher ist Adresse und Schlüssel zugleich: Daraus entstehen der Raum bei der Vermittlung (push/tv.js)
   und der Schlüssel, mit dem Angebot und Antwort verschlüsselt sind. Die Dateien laufen danach über eine direkte,
   verschlüsselte Verbindung (WebRTC) vom Handy zum Fernseher.
   Bewusst ältere Schreibweise (kein ?. und ??): Browser in Fernsehern sind oft mehrere Jahre alt. */
(function () {
  "use strict";
  var DIENST = "https://rueb-push.rueb-verwaltung.workers.dev";
  var ZEICHEN = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", LAENGE = 8;   // ohne I, L, O, 0, 1
  // Nur damit sich die Geräte finden; Dateien laufen nicht darüber
  var NETZ = { iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] };
  var enc = new TextEncoder(), dec = new TextDecoder();

  function b64u(bytes) { var s = "", a = new Uint8Array(bytes); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function vonB64u(t) { var s = atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4)), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }

  function neuerCode() {
    var c = "", grenze = 256 - 256 % ZEICHEN.length;
    while (c.length < LAENGE) { var z = crypto.getRandomValues(new Uint8Array(1))[0]; if (z < grenze) c += ZEICHEN[z % ZEICHEN.length]; }
    return c;
  }
  // Eingabe von Hand: Kleinbuchstaben, Leerzeichen und Strich sind egal; leer = ungültig
  function codeRein(t) { t = String(t || "").toUpperCase().replace(/[\s-]/g, ""); return t.length === LAENGE && t.split("").every(function (z) { return ZEICHEN.indexOf(z) >= 0; }) ? t : ""; }
  function codeSchoen(c) { return c.slice(0, 4) + "-" + c.slice(4); }

  async function raum(code) {
    var roh = await crypto.subtle.importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveBits"]);
    var b = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("rueb-tv-c211"), iterations: 150000 }, roh, 384));
    var id = ""; for (var i = 0; i < 16; i++) id += ("0" + b[i].toString(16)).slice(-2);
    return { id: id, schluessel: await crypto.subtle.importKey("raw", b.slice(16), "AES-GCM", false, ["encrypt", "decrypt"]) };
  }
  async function zu(r, art, text) {
    var iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: enc.encode(art) }, r.schluessel, enc.encode(text)));
    var a = new Uint8Array(12 + c.length); a.set(iv); a.set(c, 12); return b64u(a);
  }
  async function auf(r, art, d) {
    var a = vonB64u(d); return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: a.slice(0, 12), additionalData: enc.encode(art) }, r.schluessel, a.slice(12)));
  }

  async function rufen(pfad, o) {
    var res;
    try { res = await fetch(DIENST + pfad, o); } catch (e) { throw Object.assign(new Error("Keine Verbindung zum Internet."), { netz: true }); }
    var j = {}; try { j = await res.json(); } catch (e) {}
    if (!res.ok) throw Object.assign(new Error(j.fehler || "Vermittlung " + res.status), { status: res.status });
    return j;
  }
  async function legen(art, r, text, token) {
    var kopf = { "Content-Type": "application/json" }; if (token) kopf.Authorization = "Bearer " + token;
    return rufen("/tv/" + art, { method: "POST", headers: kopf, body: JSON.stringify({ raum: r.id, d: await zu(r, art, text) }) });
  }
  async function holen(art, r, token) {
    var j = await rufen("/tv/" + art + "?raum=" + r.id, { cache: "no-store", headers: token ? { Authorization: "Bearer " + token } : {} });
    return j.d ? auf(r, art, j.d) : "";
  }

  // Eigene Beschreibung samt aller Netzwege; nach 4 s mit dem, was da ist
  function beschreibung(pc) {
    return new Promise(function (f) {
      function fertig() { clearTimeout(uhr); pc.removeEventListener("icegatheringstatechange", pruefen); f(JSON.stringify(pc.localDescription)); }
      function pruefen() { if (pc.iceGatheringState === "complete") fertig(); }
      var uhr = setTimeout(fertig, 4000); pc.addEventListener("icegatheringstatechange", pruefen); pruefen();
    });
  }
  function warten(ms) { return new Promise(function (f) { setTimeout(f, ms); }); }

  window.RB_KOPPLUNG = { NETZ: NETZ, neuerCode: neuerCode, codeRein: codeRein, codeSchoen: codeSchoen, raum: raum, legen: legen, holen: holen, beschreibung: beschreibung, warten: warten };
})();