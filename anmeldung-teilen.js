/* Rüb-Verwaltung – eine Anmeldung für alle Module.
   Läuft synchron VOR den Modul-Skripten. Hat das Modul auf diesem Gerät noch keine Anmeldung,
   übernimmt es die jüngste eines anderen Moduls (gleiche App-Registrierung, gleiches Konto).
   Kopiert wird nur das Refresh-Token; das Modul holt sich damit sofort ein eigenes Zugriffstoken
   mit seinen Berechtigungen (ablauf 0). Abmelden bleibt über „Überall abmelden“ auf der Startseite.
   Hat sich ein Modul selbst abgemeldet (Merker „<präfix>abgemeldet“), wird nichts übernommen. */
(function () {
  "use strict";
  var PRAEFIXE = ["rb.", "ka.", "se.", "fa.", "rc."];
  var pfad = location.pathname;
  var eigen = /\/kalender\//.test(pfad) ? "ka." : /\/scan-eingang\//.test(pfad) ? "se." : /\/(familie|gesundheit)\//.test(pfad) ? "fa." : /\/realcash\//.test(pfad) ? "rc." : "rb.";
  function lesen(k) { try { var v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } }
  try {
    // Rückkehr von der Microsoft-Anmeldung nicht stören
    if (/[?&](code|error)=/.test(location.search)) return;
    var t = lesen(eigen + "token");
    if (t && t.refresh) return;
    // Bewusst abgemeldet: nicht still wieder anmelden (gilt bis zur nächsten echten Anmeldung)
    if (lesen(eigen + "abgemeldet")) return;
    var beste = null;
    PRAEFIXE.forEach(function (p) {
      if (p === eigen) return;
      var x = lesen(p + "token");
      if (x && x.refresh && (!beste || (x.ablauf || 0) > (beste.t.ablauf || 0))) beste = { p: p, t: x };
    });
    if (!beste) return;
    localStorage.setItem(eigen + "token", JSON.stringify({ access: "", refresh: beste.t.refresh, ablauf: 0 }));
    var konto = lesen(beste.p + "konto");
    if (konto && !lesen(eigen + "konto")) localStorage.setItem(eigen + "konto", JSON.stringify(konto));
  } catch (e) { /* ohne geteilte Anmeldung zeigt das Modul wie bisher „Anmelden“ */ }
})();

/* Robuste Anmeldung (C136) – gilt für alle Module, eingebunden je Modul mit
     window.RB_ANMELDUNG?.haerten(AUTH, "fa.", "#listen")
   Regeln:
   - Jeder Anmeldeversuch bleibt eine Stunde gültig; ein zweiter Versuch macht den ersten nicht ungültig.
   - Voller Gerätespeicher: Zwischenstände („…cache“, liegen im OneDrive) weichen, nie Offline-Eingaben.
   - Scheitert die Rückkehr von Microsoft, wird eine noch vorhandene Anmeldung (auch eines anderen Moduls) benutzt.
   - Abgemeldet wird nur, wenn Microsoft die Anmeldung wirklich ablehnt, nicht bei Störung oder Funkloch.
   - Notausgang: Bleibt der Bildschirm leer, erscheinen nach 15 Sekunden „Neu laden“ und „Neu anmelden“. */
(function () {
  "use strict";
  var PRAEFIXE = ["rb.", "ka.", "se.", "fa.", "rc."];
  var STUNDE = 3600e3, ZEITLIMIT = 20000, NOTAUSGANG = 15000;
  var aktiv = null;
  function lesen(k) { try { var v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } }
  function weg(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function ablegen(k, v) {
    var t = JSON.stringify(v);
    try { localStorage.setItem(k, t); return true; } catch (e) {}
    PRAEFIXE.forEach(function (p) { weg(p + "cache"); });
    try { localStorage.setItem(k, t); return true; } catch (e) { return false; }
  }
  function sitzung(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v);
    } catch (e) {}
    return null;
  }
  // Offene Anmeldeversuche: im Gerätespeicher und zur Sicherheit auch im Speicher dieses Fensters
  function versuche(p) {
    var a = lesen(p + "pkce"), b = null;
    try { b = JSON.parse(sitzung(p + "pkce") || "null"); } catch (e) {}
    var alle = [].concat(a || [], b || []), gesehen = {};
    return alle.filter(function (x) {
      if (!x || !x.state || gesehen[x.state] || Date.now() - (x.zeit || Date.now()) > STUNDE) return false;
      return (gesehen[x.state] = true);
    });
  }
  function versucheMerken(p, liste) {
    if (!liste.length) { weg(p + "pkce"); sitzung(p + "pkce", null); return; }
    ablegen(p + "pkce", liste);
    sitzung(p + "pkce", JSON.stringify(liste));
  }
  // Andere Anmeldungen auf diesem Gerät, jüngste zuerst
  function andere(p) {
    return PRAEFIXE.filter(function (x) { return x !== p; }).map(function (x) { return lesen(x + "token"); })
      .filter(function (t) { return t && t.refresh; }).sort(function (a, b) { return (b.ablauf || 0) - (a.ablauf || 0); });
  }

  function haerten(AUTH, p, startHash) {
    aktiv = AUTH;

    AUTH.anmelden = async function (prompt) {
      var verifier = this.b64url(crypto.getRandomValues(new Uint8Array(48)));
      var challenge = this.b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
      var state = this.b64url(crypto.getRandomValues(new Uint8Array(24)));
      versucheMerken(p, [{ verifier: verifier, state: state, hash: location.hash, zeit: Date.now() }].concat(versuche(p)).slice(0, 5));
      var q = new URLSearchParams({
        client_id: CFG.clientId, response_type: "code", redirect_uri: this.redirect(), response_mode: "query",
        scope: this.scope, state: state, code_challenge: challenge, code_challenge_method: "S256",
      });
      // Bekanntes Konto: direkt weiter, ohne Kontoauswahl. Nach einem Fehler oder dem Abmelden wieder mit Auswahl.
      var konto = lesen(p + "konto");
      if (prompt) q.set("prompt", prompt);
      else if (konto && konto.mail && !sitzung(p + "wahl")) q.set("login_hint", konto.mail);
      else q.set("prompt", "select_account");
      // Microsoft lässt sich nicht einbetten: Liegt das Modul im Rahmen der Startseite (mantel.js), wechselt das ganze Fenster
      var ziel = window; try { if (parent !== window && parent.RB_MANTEL) ziel = parent; } catch (e) {}
      ziel.location.assign(this.basis() + "/authorize?" + q);
    };

    AUTH.tokenAnfragen = async function (params) {
      var ab = new AbortController(), uhr = setTimeout(function () { ab.abort(); }, ZEITLIMIT), res, j;
      try {
        res = await fetch(this.basis() + "/token", {
          method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: ab.signal,
          body: new URLSearchParams(Object.assign({ client_id: CFG.clientId, scope: this.scope }, params)),
        });
        j = await res.json();
      } catch (e) { throw new TypeError("Netzwerkfehler: keine Verbindung zu Microsoft."); }   // Zeitlimit, Funkloch, keine lesbare Antwort
      finally { clearTimeout(uhr); }
      if (!res.ok || !j.access_token) {
        if (res.ok || res.status >= 500 || res.status === 429 || j.error === "temporarily_unavailable") throw new TypeError("Netzwerkfehler: Microsoft antwortet gerade nicht.");
        throw new Error(j.error_description || j.error || "Anmeldung fehlgeschlagen");
      }
      var t = { access: j.access_token, refresh: j.refresh_token || params.refresh_token, ablauf: Date.now() + (j.expires_in - 60) * 1000 };
      if (!ablegen(p + "token", t)) throw new Error("Der Speicher dieses Geräts ist voll. Die Anmeldung kann nicht gespeichert werden.");
      var konto = typeof jwtKonto === "function" && j.id_token ? jwtKonto(j.id_token) : null;
      if (konto) ablegen(p + "konto", konto);
      return t;
    };

    AUTH.rueckkehr = async function () {
      var q = new URLSearchParams(location.search);
      if (!q.has("code") && !q.has("error")) return false;
      var liste = versuche(p), pk = liste.filter(function (x) { return x.state === q.get("state"); })[0], grund;
      versucheMerken(p, liste.filter(function (x) { return x !== pk; }));
      history.replaceState(null, "", this.redirect() + ((pk && pk.hash) || startHash || ""));
      if (pk && q.has("code")) {
        try {
          await this.tokenAnfragen({ grant_type: "authorization_code", code: q.get("code"), redirect_uri: this.redirect(), code_verifier: pk.verifier });
          weg(p + "abgemeldet"); sitzung(p + "wahl", null);
          return true;
        } catch (e) { grund = e.message; }
      } else if (pk) grund = q.get("error") === "access_denied" ? "Die Anmeldung wurde abgebrochen." : q.get("error_description") || q.get("error");
      else grund = "Die Anmeldung wurde unterbrochen.";
      console.warn("Anmeldung:", grund);
      sitzung(p + "wahl", "1");
      // Noch angemeldet (dieses oder ein anderes Modul)? Dann einfach weiter.
      var t = lesen(p + "token");
      if (t && t.refresh) return false;
      var a = lesen(p + "abgemeldet") ? null : andere(p)[0];
      if (a && ablegen(p + "token", { access: "", refresh: a.refresh, ablauf: 0 })) return false;
      throw new Error(grund + " Bitte noch einmal auf den Knopf tippen.");
    };

    var laeuft = null;
    AUTH.token = function () {
      var t = lesen(p + "token"), ich = this;
      if (!t) return Promise.resolve(null);
      if (t.access && Date.now() < t.ablauf) return Promise.resolve(t.access);
      if (!t.refresh) return Promise.resolve(null);
      if (laeuft) return laeuft;
      laeuft = (async function () {
        var kandidaten = [t.refresh].concat(andere(p).map(function (x) { return x.refresh; }));
        kandidaten = kandidaten.filter(function (r, i) { return kandidaten.indexOf(r) === i; });
        for (var i = 0; i < kandidaten.length; i++) {
          try { return (await ich.tokenAnfragen({ grant_type: "refresh_token", refresh_token: kandidaten[i] })).access; }
          catch (e) { if (e instanceof TypeError || navigator.onLine === false) throw e; }   // Störung: angemeldet bleiben
        }
        weg(p + "token");
        return null;
      })().finally(function () { laeuft = null; });
      return laeuft;
    };
  }

  // Notausgang: leerer Bildschirm (Absturz, hängendes Netz) darf nie eine Sackgasse sein
  function notausgang() {
    var ziel = document.getElementById("inhalt") || document.getElementById("tag");
    if (!ziel || document.getElementById("rb-notausgang")) return;
    if (!/^(Laden? …)?$/.test(ziel.textContent.trim()) || ziel.querySelector("button, a, input")) return;
    var d = document.createElement("div");
    d.id = "rb-notausgang"; d.className = "login";
    d.innerHTML = "<h2>Das dauert zu lange</h2><p>Die App bekommt keine Antwort. Ihre Daten im OneDrive sind davon nicht betroffen.</p>" +
      '<button type="button" class="knopf primaer">Neu laden</button> <button type="button" class="knopf">Neu anmelden</button>';
    var b = d.querySelectorAll("button");
    b[0].onclick = function () { location.reload(); };
    b[1].onclick = function () { if (aktiv) aktiv.anmelden("select_account"); else location.reload(); };
    ziel.appendChild(d);
  }
  setTimeout(notausgang, NOTAUSGANG);

  window.RB_ANMELDUNG = { haerten: haerten };
})();
