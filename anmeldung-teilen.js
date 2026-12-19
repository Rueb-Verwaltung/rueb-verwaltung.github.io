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
  var eigen = /\/kalender\//.test(pfad) ? "ka." : /\/scan-eingang\//.test(pfad) ? "se." : /\/familie\//.test(pfad) ? "fa." : /\/realcash\//.test(pfad) ? "rc." : "rb.";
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
