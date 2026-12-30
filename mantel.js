/* Player bleibt in allen Modulen unten stehen und spielt weiter (C219). Nur auf der Startseite eingebunden.
   Jedes Modul ist eine eigene Seite; ein Seitenwechsel würde den Ton beenden. Solange eine Playlist da ist, öffnet die Startseite
   ein Modul deshalb in einem Rahmen über sich, darunter die Musikleiste (musik.js hängt sie an [data-mu-leiste]).
   Ohne Playlist bleibt alles beim gewöhnlichen Seitenwechsel. Der Weg zurück: Das Modul ruft wie immer „/“ auf, das erste Skript
   in index.html merkt, dass es im Rahmen steckt, und ruft heim(). Passwörter lassen sich absichtlich nicht einbetten: eigene Seite.
     RB_MANTEL.oeffnen(url, fertig)  true = im Rahmen geöffnet; fertig() läuft, sobald das Modul zu sehen ist
     RB_MANTEL.heim(hash)            Rahmen schließen · .offen() · .fenster() = Fenster des Moduls */
(function () {
  "use strict";
  var MODULE = /^\/(kalender|scan-eingang|realcash|familie|gesundheit)\//, huelle = null, rahmen = null, still = [], vv = window.visualViewport;
  function musikDa() { return !!(window.RB_MUSIK && window.RB_MUSIK.stand().i >= 0); }
  function fenster() { try { return rahmen && rahmen.contentWindow.location.href ? rahmen.contentWindow : null; } catch (e) { return null; } }
  function stil() {
    if (document.getElementById("rb-mantel-stil")) return;
    var s = document.createElement("style"); s.id = "rb-mantel-stil";
    s.textContent = ".rb-mantel{position:fixed;inset:0;z-index:70;display:flex;flex-direction:column;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);background:var(--grund)}"
      + ".rb-mantel iframe{flex:1;min-height:0;width:100%;border:0;display:block;background:var(--grund)}"
      + ".rb-mantel>div{background:var(--flaeche);border-top:1px solid var(--linie);padding-bottom:env(safe-area-inset-bottom,0px)}.rb-mantel>div .mu-leiste{border-bottom:0}"
      + ".rb-mantel.tippt>div{display:none}html.rb-im-modul,html.rb-im-modul body{overflow:hidden}html.rb-im-modul :is(.mu,.eri,.med){z-index:80}html.rb-im-modul #rb-update{display:none}";
    document.head.appendChild(s);
  }
  function oeffnen(url, fertig) {
    var u = new URL(url, location.href);
    if (u.origin !== location.origin || !MODULE.test(u.pathname) || !(huelle || musikDa())) return false;
    if (huelle) { rahmen.contentWindow.location.href = u.href; if (fertig) rahmen.addEventListener("load", fertig, { once: true }); return true; }
    stil(); huelle = document.createElement("div"); huelle.className = "rb-mantel";
    rahmen = document.createElement("iframe"); rahmen.title = "Modul"; rahmen.allow = "camera; microphone; clipboard-read; clipboard-write; fullscreen; geolocation; screen-wake-lock; web-share; autoplay";
    var fuss = document.createElement("div"); fuss.setAttribute("data-mu-leiste", "");
    rahmen.addEventListener("load", geladen); if (fertig) rahmen.addEventListener("load", fertig, { once: true });
    rahmen.src = u.href; huelle.appendChild(rahmen); huelle.appendChild(fuss);
    still = [].filter.call(document.body.children, function (e) { return !e.inert && !/^(SCRIPT|STYLE)$/.test(e.tagName); }); still.forEach(function (e) { e.inert = true; });
    document.body.insertBefore(huelle, document.body.firstChild);   // vor allen Ansichten: Die Leiste gehört jetzt hierher
    document.documentElement.classList.add("rb-im-modul"); window.RB_MUSIK.zeigen(); tastatur(); return true;
  }
  function geladen() {
    if (!rahmen) return;
    var w = fenster(), p = w && w.location.pathname;
    if (!w) return heim("");                              // Fehlerseite oder fremde Seite: nicht im Rahmen festsitzen
    if (p === "blank") return;
    if (!MODULE.test(p)) { location.href = w.location.href; return; }   // z. B. Passwörter: eigene Seite, die Playlist ist gemerkt
    try {
      // Zählt das Modul den Rand für Uhrzeit und Kamera selbst mit, dann hier nicht noch einmal
      var d = w.document, m = d.createElement("div"); m.style.cssText = "position:fixed;visibility:hidden;height:env(safe-area-inset-top,0px)"; d.body.appendChild(m);
      huelle.style.paddingTop = m.offsetHeight ? "0px" : ""; m.remove();
      if (!w.RB_MEDIEN) mikrofone(w);
      if (!document.querySelector(".mu,.eri,.med")) w.focus();
    } catch (e) {}
  }
  // Module ohne medien.js (Real Cash): Mikrofon hat trotzdem Vorrang vor der Musik
  function mikrofone(w) {
    [[w.SpeechRecognition, "start"], [w.webkitSpeechRecognition, "start"], [w.MediaDevices, "getUserMedia"]].forEach(function (x) {
      var p = x[0] && x[0].prototype, alt = p && p[x[1]]; if (typeof alt !== "function" || alt.rbPause) return;
      p[x[1]] = function (a) { if (x[1] === "start" || (a && a.audio)) try { window.RB_MEDIEN.anhalten(); } catch (e) {} return alt.apply(this, arguments); };
      p[x[1]].rbPause = true;
    });
  }
  function heim(hash) {
    if (!huelle) return;
    var h = huelle; huelle = rahmen = null; still.forEach(function (e) { e.inert = false; }); still = [];
    document.documentElement.classList.remove("rb-im-modul");
    if (hash && hash !== location.hash) location.hash = hash; else if (!hash && location.hash && location.hash !== "#heute") location.replace("#heute");
    setTimeout(function () { h.remove(); if (window.RB_MUSIK) window.RB_MUSIK.zeigen(); document.dispatchEvent(new CustomEvent("rb-heim")); }, 0);
  }
  // Bildschirmtastatur: Der Rahmen endet darüber, die Musikleiste macht so lange Platz
  function tastatur() {
    if (!huelle || !vv) return;
    var auf = Math.abs(vv.scale - 1) < 0.02 && window.innerHeight - vv.height > 120;
    huelle.classList.toggle("tippt", auf);
    huelle.style.bottom = auf ? "auto" : ""; huelle.style.height = auf ? vv.height + "px" : ""; huelle.style.top = auf ? vv.offsetTop + "px" : "";
  }
  if (vv) { vv.addEventListener("resize", tastatur); vv.addEventListener("scroll", tastatur); }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
    if (oeffnen(a.href)) e.preventDefault();
  });
  window.RB_MANTEL = { oeffnen: oeffnen, heim: heim, offen: function () { return !!huelle; }, fenster: fenster };
})();
