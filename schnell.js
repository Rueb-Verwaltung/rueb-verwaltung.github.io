/* Rüb Schnellzugriff (C80): eigene App-Symbole, die direkt in einen Bereich springen.
   Eingebunden im <head> jeder App, gleich nach dem Manifest-Link (synchron).
   Aufruf mit ?app=<schluessel>: Manifest, Symbol und Titel werden auf den Schnellzugriff umgestellt,
   so dass „Zum Home-Bildschirm“ bzw. „App installieren“ ein eigenes Symbol anlegt.
   Neuer Schnellzugriff = eine Zeile hier + Symbol und Manifest in /s/ (tools/schnell-bauen.js). */
(function () {
  "use strict";
  var LISTE = [
    { id: "einkauf",  name: "Einkauf",   modul: "/familie/",      hash: "#listen/Einkauf", farbe: "#2e9e6a", zweck: "Einkaufsliste" },
    { id: "aufgaben", name: "Aufgaben",  modul: "/kalender/",     hash: "#aufgaben",       farbe: "#3d7be0", zweck: "Aufgaben im Kalender" },
    { id: "kalender", name: "Kalender",  modul: "/kalender/",     hash: "#kalender",       farbe: "#d0533f", zweck: "Monatsansicht" },
    { id: "sprechen", name: "Sprechen",  modul: "/",              hash: "#befehl",         farbe: "#7a52d6", zweck: "Sprachbefehl" },
    { id: "post",     name: "Post",      modul: "/scan-eingang/", hash: "#post",           farbe: "#c98a12", zweck: "Büro → Post" },
    { id: "realcash", name: "Real Cash", modul: "/realcash/",     hash: "#heute",          farbe: "#1f7a8c", zweck: "Geld heute" },
  ];
  LISTE.forEach(function (s) { s.url = s.modul + "?app=" + s.id + s.hash; s.symbol = "/s/" + s.id + "-192.png"; });
  window.RB_SCHNELL = LISTE;

  var m = /[?&]app=([a-z0-9-]+)/.exec(location.search);
  var s = m && LISTE.filter(function (x) { return x.id === m[1]; })[0];
  if (!s || location.pathname.replace(/index\.html$/, "") !== s.modul) return;
  function link(rel, href) {
    var l = document.querySelector('link[rel="' + rel + '"]');
    if (!l) { l = document.createElement("link"); l.rel = rel; document.head.appendChild(l); }
    l.href = href;
  }
  link("manifest", "/s/" + s.id + ".webmanifest");
  link("apple-touch-icon", "/s/" + s.id + "-180.png");
  link("icon", "/s/" + s.id + "-192.png");
  document.title = s.name;
  window.RB_SCHNELL_TITEL = s.name;
  var t = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (!t) { t = document.createElement("meta"); t.name = "apple-mobile-web-app-title"; document.head.appendChild(t); }
  t.content = s.name;
  if (!location.hash) history.replaceState(null, "", location.pathname + location.search + s.hash);
  document.documentElement.setAttribute("data-schnell", s.id);
})();
