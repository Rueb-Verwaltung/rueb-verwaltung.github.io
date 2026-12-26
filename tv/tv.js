/* TV-Seite (C211): zeigt, was das Handy schickt. Keine Anmeldung, kein Zugriff auf OneDrive, nichts wird gespeichert.
   Ablauf: Start drücken → Code und QR-Bild → Handy verbindet sich → Foto oder Video.
   Bewusst ältere Schreibweise (kein ?. und ??), siehe kopplung.js. */
(function () {
  "use strict";
  var K = window.RB_KOPPLUNG, $ = function (id) { return document.getElementById(id); };
  var CODE_MS = 10 * 60e3, FRAGEN_MS = 2000, GANZ_MAX = 300 * 1048576;
  var V = null;              // Verbindung { pc, steuer, daten, wartend, lauf }
  var jetzt = null;          // gezeigter Eintrag { nr, art, typ, el, url }
  var strom = false, runde = 0, uhrMeldung = 0;

  function tafel(titel, info, code, knopf) {
    $("tafel").hidden = false; $("titel").textContent = titel; $("info").textContent = info;
    $("code").hidden = $("qr").hidden = !code; $("knopf").hidden = !knopf;
    if (knopf) { $("knopf").textContent = knopf; $("knopf").focus(); }
    if (code) {
      $("code").textContent = K.codeSchoen(code);
      var q = window.qrcode(0, "M"); q.addData(location.origin + "/#fernseher/" + code); q.make(); $("qr").innerHTML = q.createSvgTag(4, 16);
      var s = $("qr").querySelector("svg"); s.removeAttribute("width"); s.removeAttribute("height");
    }
  }
  function meldung(t, ms) { clearTimeout(uhrMeldung); $("meldung").textContent = t; $("meldung").hidden = !t; if (t && ms) uhrMeldung = setTimeout(function () { meldung(""); }, ms); }

  // Dienst im Hintergrund für Videos; ohne ihn werden Videos bis 300 MB ganz geladen
  async function dienst() {
    if (!navigator.serviceWorker) return false;
    try {
      await navigator.serviceWorker.register("/tv/sw.js", { scope: "/tv/" });
      for (var i = 0; i < 50; i++) { var c = navigator.serviceWorker.controller; if (c && /\/tv\/sw\.js$/.test(c.scriptURL)) return true; await K.warten(100); }
    } catch (e) {}
    return false;
  }

  /* ---------- Koppeln ---------- */
  async function neu(hinweis) {
    var r = ++runde, code = K.neuerCode(), info = (hinweis ? hinweis + " " : "") + "Mit der Handykamera scannen oder in der Rüb-App unter Medien › Fernseher eingeben:";
    abbauen(); tafel("Mit dem Handy verbinden", info, code);
    var raum = await K.raum(code), ende = Date.now() + CODE_MS;
    while (r === runde && Date.now() < ende) {
      try {
        var a = await K.holen("angebot", raum); if (r !== runde) return;
        if (a) return annehmen(JSON.parse(a), raum, r);
        $("info").textContent = info;
      } catch (e) {
        if (r !== runde) return;
        if (e.status === 401 || e.status === 404 || e.status === 503) { runde++; return tafel("Noch nicht eingerichtet", "Der Verbindungsdienst der Rüb-App kennt die Fernseher-Funktion noch nicht.", "", "Noch einmal versuchen"); }
        $("info").textContent = e.netz ? "Der Fernseher hat gerade keine Verbindung zum Internet." : info;
      }
      await K.warten(FRAGEN_MS);
    }
    if (r === runde) { runde++; tafel("Code abgelaufen", "Für einen neuen Code OK drücken.", "", "Neuer Code"); }
  }

  async function annehmen(angebot, raum, r) {
    tafel("Wird verbunden …", "Einen Moment bitte.");
    var pc = new RTCPeerConnection(K.NETZ), v = V = { pc: pc, steuer: null, daten: null, wartend: new Map(), lauf: 0, kopf: null };
    var verloren = function () { if (V === v) neu("Die Verbindung wurde beendet."); };
    var uhr = setTimeout(function () { if (V === v) neu("Das hat nicht geklappt. Sind Handy und Fernseher im selben WLAN?"); }, 30000);
    pc.onconnectionstatechange = function () { if (pc.connectionState === "failed" || pc.connectionState === "closed") verloren(); };
    pc.ondatachannel = function (e) {
      var k = e.channel; k.binaryType = "arraybuffer"; k.onclose = verloren;
      if (k.label === "steuer") { v.steuer = k; k.onmessage = function (n) { if (V === v) befehl(JSON.parse(n.data)); }; }
      else { v.daten = k; k.onmessage = function (n) { empfangen(v, n.data); }; }
      var offen = function () { if (V === v && v.steuer && v.daten && v.steuer.readyState === "open" && v.daten.readyState === "open") { clearTimeout(uhr); bereit(); } };
      k.onopen = offen; offen();
    };
    try {
      await pc.setRemoteDescription(angebot); await pc.setLocalDescription(await pc.createAnswer());
      await K.legen("antwort", raum, await K.beschreibung(pc));
    } catch (e) { clearTimeout(uhr); if (V === v && r === runde) neu("Das hat nicht geklappt."); }
  }
  function bereit() { tafel("Verbunden", "Öffnen Sie jetzt auf dem Handy ein Foto oder Video."); wachBleiben(); senden({ t: "bereit" }); }
  function abbauen() {
    leeren(); var v = V; V = null; if (!v) return;
    v.wartend.forEach(function (w) { w.nein(new Error("getrennt")); }); try { v.pc.close(); } catch (e) {}
  }
  function senden(o) { if (V && V.steuer && V.steuer.readyState === "open") V.steuer.send(JSON.stringify(o)); }

  /* ---------- Dateistücke vom Handy: erst ein Kopf (JSON), dann die Bytes dazu ---------- */
  function hole(nr, von) {
    return new Promise(function (ok, nein) {
      if (!V) return nein(new Error("getrennt"));
      var id = ++V.lauf; V.wartend.set(id, { ok: ok, nein: nein }); senden({ t: "hole", id: id, nr: nr, von: von });
    });
  }
  function empfangen(v, d) {
    if (typeof d === "string") {
      var k = JSON.parse(d), w = v.wartend.get(k.id);
      if (k.fehler) { v.wartend.delete(k.id); if (w) w.nein(new Error(k.fehler)); return; }
      v.kopf = Object.assign(k, { puffer: new Uint8Array(k.laenge), da: 0 });
    } else { if (!v.kopf) return; v.kopf.puffer.set(new Uint8Array(d), v.kopf.da); v.kopf.da += d.byteLength; }
    var f = v.kopf; if (!f || f.da < f.laenge) return;
    v.kopf = null; var x = v.wartend.get(f.id); v.wartend.delete(f.id);
    if (x) x.ok({ daten: f.puffer.buffer, von: f.von, ganz: f.ganz, typ: f.typ });
  }
  async function ganz(e) {
    var teile = [], da = 0, s;
    do {
      s = await hole(e.nr, da); if (jetzt !== e) throw new Error("abgelöst"); if (s.ganz > GANZ_MAX) throw new Error("zu groß");
      teile.push(s.daten); da += s.daten.byteLength; if (e.art === "video") meldung("Video wird geladen … " + Math.floor(da / s.ganz * 100) + " %");
    } while (da < s.ganz && s.daten.byteLength);
    return URL.createObjectURL(new Blob(teile, { type: s.typ }));
  }
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener("message", function (n) {
    var port = n.ports[0]; if (!port) return;
    if (!jetzt || jetzt.nr !== n.data.nr) return port.postMessage({ fehler: "abgelöst" });
    hole(n.data.nr, n.data.von).then(function (a) { port.postMessage(a, [a.daten]); }, function (e) { port.postMessage({ fehler: e.message }); });
  });

  /* ---------- Anzeigen ---------- */
  function befehl(b) {
    var v = jetzt && jetzt.art === "video" ? jetzt.el : null;
    if (b.t === "zeigen") return zeigen(b);
    if (b.t === "leer") { leeren(); return tafel("Verbunden", "Öffnen Sie jetzt auf dem Handy ein Foto oder Video."); }
    if (b.t === "ende") return neu("Das Handy hat die Verbindung beendet.");
    if (!v) return;
    if (b.t === "play") spielen(jetzt); else if (b.t === "pause") v.pause(); else if (b.t === "spulen" && isFinite(b.s)) v.currentTime = Math.max(0, Math.min(b.s, v.duration || b.s));
  }
  function wegMit(e) { if (!e) return; if (e.art === "video") { e.el.onerror = null; e.el.pause(); e.el.removeAttribute("src"); e.el.load(); } e.el.remove(); if (e.url) URL.revokeObjectURL(e.url); }
  function leeren() { var e = jetzt; jetzt = null; wegMit(e); $("buehne").innerHTML = ""; meldung(""); }
  async function zeigen(b) {
    var alt = jetzt, e = jetzt = { nr: b.nr, art: b.art, el: document.createElement(b.art === "video" ? "video" : "img"), url: "" };
    meldung("Wird geladen …");
    if (alt && (alt.art === "video" || b.art === "video")) { wegMit(alt); alt = null; }
    if (b.art !== "video") {
      try { e.url = await ganz(e); } catch (f) { wegMit(alt); if (jetzt === e) fehler(e); return; }
      e.el.onload = function () { wegMit(alt); if (jetzt !== e) return; $("tafel").hidden = true; $("buehne").innerHTML = ""; $("buehne").appendChild(e.el); meldung(""); stand(); };
      e.el.onerror = function () { wegMit(alt); if (jetzt === e) fehler(e); };
      e.el.src = e.url; return;
    }
    var v = e.el, ab = b.ab || 0; v.playsInline = true; v.preload = "auto";
    v.onloadedmetadata = function () { if (jetzt !== e) return; $("tafel").hidden = true; if (ab && ab < v.duration) v.currentTime = ab; ab = 0; stand(); };
    v.onplaying = function () { if (jetzt === e) { meldung(e.stumm ? "Für den Ton OK drücken." : ""); stand(); } };
    v.onwaiting = function () { if (jetzt === e) meldung("Wird geladen …"); };
    v.oncanplay = function () { if (jetzt === e && v.paused) meldung(""); };
    v.onpause = v.onseeked = v.onended = function () { if (jetzt === e) stand(); };
    v.onerror = function () { if (jetzt === e) fehler(e); };
    var letzte = 0; v.ontimeupdate = function () { if (jetzt === e && Date.now() - letzte > 900) { letzte = Date.now(); stand(); } };
    $("buehne").innerHTML = ""; $("buehne").appendChild(v);
    if (strom) v.src = "/tv/strom/" + e.nr;
    else try { e.url = await ganz(e); if (jetzt !== e) return; v.src = e.url; } catch (f) { if (jetzt === e) fehler(e, f.message === "zu groß"); return; }
    spielen(e);
  }
  // Ohne vorherigen Tastendruck erlauben manche Browser nur stumme Videos
  function spielen(e) {
    var p = e.el.play(); if (!p) return;
    p.catch(function (f) { if (jetzt !== e || f.name !== "NotAllowedError") return; e.stumm = e.el.muted = true; e.el.play().catch(function () { meldung("Zum Abspielen OK drücken."); }); });
  }
  function fehler(e, zuGross) {
    if (e.gemeldet) return; e.gemeldet = true; $("tafel").hidden = true;
    var t = zuGross ? "Dieses Video ist für diesen Fernseher zu groß." : e.art === "video" ? "Dieses Video kann der Fernseher nicht abspielen." : "Dieses Foto kann der Fernseher nicht anzeigen.";
    meldung(t); senden({ t: "stand", nr: e.nr, fehler: t });
  }
  function stand() { var e = jetzt, v = e.el; senden(e.art === "video" ? { t: "stand", nr: e.nr, zeit: v.currentTime, dauer: isFinite(v.duration) ? v.duration : 0, laeuft: !v.paused && !v.ended, ende: v.ended } : { t: "stand", nr: e.nr }); }

  /* ---------- Fernbedienung und Bildschirm ---------- */
  addEventListener("keydown", function (k) {
    if (!jetzt || jetzt.art !== "video" || !$("tafel").hidden) return;
    var v = jetzt.el;
    if (k.key === "Enter" || k.key === " " || k.key === "MediaPlayPause") { k.preventDefault(); if (jetzt.stumm) { jetzt.stumm = v.muted = false; meldung(""); if (v.paused) spielen(jetzt); } else if (v.paused) spielen(jetzt); else v.pause(); }
    else if (k.key === "ArrowRight") v.currentTime += 10; else if (k.key === "ArrowLeft") v.currentTime -= 10;
  });
  var wach = null;
  function wachBleiben() { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request("screen").then(function (w) { wach = w; }, function () {}); }
  document.addEventListener("visibilitychange", function () { if (V && !document.hidden) wachBleiben(); });

  $("knopf").addEventListener("click", async function () {
    if (!window.RTCPeerConnection || !window.crypto || !crypto.subtle) return tafel("Dieser Browser kann das nicht", "Bitte einen neueren Browser auf dem Fernseher verwenden oder das Handy über „Streamen“ spiegeln.");
    var d = document.documentElement; if (d.requestFullscreen && !document.fullscreenElement) d.requestFullscreen().catch(function () {});
    $("knopf").hidden = true; if (!strom) strom = await dienst();
    neu("");
  });
  $("knopf").focus();
})();