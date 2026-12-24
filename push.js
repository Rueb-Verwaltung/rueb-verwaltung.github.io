/* Rüb Push – gezielte Push-Nachrichten pro Person (Kanal 2, C79).
   Gerät anmelden auf der Startseite (Mehr → Push auf diesem Gerät); Module senden über RB_PUSH.senden/planen.
   Solange URL und Schlüssel leer sind (vor der Einrichtung des Cloudflare-Workers), ist alles aus
   und die Module nutzen weiter nur Power Automate. Keine personenbezogenen Daten in dieser Datei. */
(function () {
  "use strict";
  var KONF = {
    url: "https://rueb-push.rueb-verwaltung.workers.dev",   // Adresse des Workers (S29, 24.12.2026)
    vapid: "BFc2rYJU-UXa1DnUKf_C81ZCd_jYrQTnNKRRlQXxZocDZcnEZyfOunLgd4Az_mYXfxoYI8hBgdEqLh9McPz0OpI",   // öffentlicher VAPID-Schlüssel (darf öffentlich sein)
  };
  var istIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var installiert = function () { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; };
  var unterstuetzt = function () { return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; };
  function schluessel(b64) {
    var s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
    return Uint8Array.from(s, function (c) { return c.charCodeAt(0); });
  }
  function registrierung() { return navigator.serviceWorker.getRegistration("/").then(function (r) { return r || navigator.serviceWorker.register("/sw.js"); }); }
  function rufen(pfad, token, body) {
    return fetch(KONF.url + pfad, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.fehler || "Push-Dienst " + r.status); return j; }); });
  }
  var P = {
    konfiguriert: function () { return !!(KONF.url && KONF.vapid); },
    // aus | an | gesperrt | nicht-eingerichtet | nicht-unterstuetzt | ios-home
    status: function () {
      if (!P.konfiguriert()) return Promise.resolve("nicht-eingerichtet");
      if (istIos && !installiert()) return Promise.resolve("ios-home");
      if (!unterstuetzt()) return Promise.resolve("nicht-unterstuetzt");
      if (Notification.permission === "denied") return Promise.resolve("gesperrt");
      return registrierung().then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) { return s && localStorage.getItem("rb.pushPerson") ? "an" : "aus"; }, function () { return "aus"; });
    },
    person: function () { try { return JSON.parse(localStorage.getItem("rb.pushPerson")) || ""; } catch (e) { return ""; } },
    // muss direkt aus einem Tippen heraus aufgerufen werden (iPhone)
    abonnieren: function (person, token) {
      if (!P.konfiguriert()) return Promise.reject(new Error("Push ist noch nicht eingerichtet."));
      return Notification.requestPermission().then(function (e) {
        if (e !== "granted") throw new Error("Mitteilungen wurden nicht erlaubt.");
        return registrierung();
      }).then(function (r) {
        return r.pushManager.getSubscription().then(function (s) { return s || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: schluessel(KONF.vapid) }); });
      }).then(function (s) {
        return rufen("/abo", token, { person: person, abo: s.toJSON(), geraet: istIos ? "iPhone" : /android/i.test(navigator.userAgent) ? "Android" : "Browser" });
      }).then(function () { localStorage.setItem("rb.pushPerson", JSON.stringify(person)); });
    },
    abbestellen: function (token) {
      return registrierung().then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) {
        if (!s) return;
        var ep = s.endpoint;
        return s.unsubscribe().then(function () { return token ? rufen("/abo/weg", token, { endpoint: ep }).catch(function () {}) : null; });
      }).then(function () { localStorage.removeItem("rb.pushPerson"); });
    },
    senden: function (token, n) { return P.konfiguriert() ? rufen("/senden", token, n) : Promise.resolve(null); },
    planen: function (token, eintraege) { return P.konfiguriert() ? rufen("/plan", token, { eintraege: eintraege }) : Promise.resolve(null); },
    test: function (token) { return P.senden(token, { an: [P.person()], titel: "Test: Push auf diesem Gerät funktioniert", link: location.origin + "/" }); },
  };
  window.RB_PUSH = P;
})();
