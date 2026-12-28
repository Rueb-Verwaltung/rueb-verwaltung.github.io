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
  /* Arten von Nachrichten (C174): Kennung „gruppe.punkt“. Neue Art = hier ergänzen und beim Senden als „art“ mitgeben.
     Gespeichert wird nur Abgeschaltetes, deshalb ist Neues von selbst an. */
  var ARTEN = [
    { id: "meldung", titel: "Kalender-Meldungen", punkte: [["meldung.aufgabe", "Neue Aufgabe"], ["meldung.termin", "Neuer Termin"], ["meldung.zuruf", "Zuruf"], ["meldung.kommentar", "Kommentar"], ["meldung.erledigt", "Erledigt"]] },
    { id: "erinnerung", titel: "Kalender-Erinnerungen", punkte: [["erinnerung.termin", "Termine"], ["erinnerung.aufgabe", "Aufgaben"], ["erinnerung.muell", "Müll"], ["erinnerung.geburtstag", "Geburtstage"]] },
    { id: "chat", titel: "Chat", punkte: [["chat.nachricht", "Neue Nachrichten"]] },
  ];
  function lies(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function abos() { return registrierung().then(function (r) { return r.pushManager.getSubscription(); }); }
  function anmeldung(person, s) { return { person: person, abo: s.toJSON(), geraet: istIos ? "iPhone" : /android/i.test(navigator.userAgent) ? "Android" : lies("rb.geraet", "") === "laptop" ? "Laptop" : "Browser", aus: P.aus(person) }; }
  var lauf = null, letzte = 0;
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
        return rufen("/abo", token, anmeldung(person, s));
      }).then(function () { localStorage.setItem("rb.pushPerson", JSON.stringify(person)); localStorage.removeItem("rb.pushAusOffen"); });
    },
    abbestellen: function (token) {
      return registrierung().then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) {
        if (!s) return;
        var ep = s.endpoint;
        return s.unsubscribe().then(function () { return token ? rufen("/abo/weg", token, { endpoint: ep }).catch(function () {}) : null; });
      }).then(function () { localStorage.removeItem("rb.pushPerson"); });
    },
    /* ---------- Schalter je Gerät und Person (C174) ---------- */
    arten: ARTEN,
    aus: function (person) { var l = lies("rb.pushAus", {})[person || P.person()]; return Array.isArray(l) ? l : []; },
    istAn: function (kennung) {
      var aus = P.aus(), g = ARTEN.filter(function (x) { return x.id === kennung; })[0];
      if (g) return aus.indexOf(kennung) < 0 && g.punkte.some(function (p) { return aus.indexOf(p[0]) < 0; });
      return aus.indexOf(kennung) < 0;
    },
    // Hauptschalter aus: Auswahl darunter bleibt gemerkt. Wieder an und darunter alles aus: alles an, sonst käme nichts.
    schalten: function (kennung, an) {
      var alle = lies("rb.pushAus", {}), aus = P.aus().filter(function (x) { return x !== kennung; });
      var g = ARTEN.filter(function (x) { return x.id === kennung; })[0];
      if (!an) aus.push(kennung);
      else if (g && g.punkte.every(function (p) { return aus.indexOf(p[0]) >= 0; })) aus = aus.filter(function (x) { return x.split(".")[0] !== g.id; });
      alle[P.person()] = aus;
      localStorage.setItem("rb.pushAus", JSON.stringify(alle)); localStorage.setItem("rb.pushAusOffen", "true");
    },
    offen: function () { return !!P.person() && lies("rb.pushAusOffen", false); },
    // Schalter zum Push-Dienst bringen. Schnelles Tippen wird gebündelt (der Speicher dort nimmt einen Schreibvorgang je Sekunde).
    schalterSichern: function (tokenHolen) {
      if (lauf) return lauf;
      function runde() {
        return new Promise(function (f) { setTimeout(f, Math.max(0, letzte + 1100 - Date.now())); }).then(function () { return Promise.all([abos(), tokenHolen()]); }).then(function (x) {
          if (!x[0]) throw new Error("Push ist auf diesem Gerät nicht mehr angemeldet. Bitte aus- und wieder einschalten.");
          if (!x[1]) throw new Error("Bitte zuerst anmelden.");
          var a = anmeldung(P.person(), x[0]), stand = JSON.stringify(a.aus);
          return rufen("/abo", x[1], a).then(function () {
            letzte = Date.now();
            if (JSON.stringify(P.aus()) !== stand) return runde();
            localStorage.removeItem("rb.pushAusOffen");
          });
        });
      }
      lauf = runde().then(function () { lauf = null; }, function (e) { lauf = null; throw e; });
      return lauf;
    },
    // Erledigt = angekommen oder vom Empfänger bewusst abgeschaltet. Nur sonst ersatzweise über Power Automate.
    erledigt: function (r, an) { return !!r && (r.ok > 0 || P.stumm(r, an)); },
    stumm: function (r, an) { return !!r && !!an.length && an.every(function (p) { return (r.stumm || []).indexOf(p) >= 0; }); },
    senden: function (token, n) { return P.konfiguriert() ? rufen("/senden", token, n) : Promise.resolve(null); },
    planen: function (token, eintraege) { return P.konfiguriert() ? rufen("/plan", token, { eintraege: eintraege }) : Promise.resolve(null); },
    test: function (token) { return P.senden(token, { an: [P.person()], titel: "Test: Push auf diesem Gerät funktioniert", link: location.origin + "/" }); },
  };
  window.RB_PUSH = P;
})();
