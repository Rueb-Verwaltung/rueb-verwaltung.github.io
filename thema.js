/* Einheitliche Darstellung (C94): EIN Schalter „Hell / Dunkel / Wie System“ für Startseite und alle Module.
   Gespeichert in localStorage „rb.design“ (gleiche Herkunft für alle Module). Synchron im <head> laden,
   damit nichts aufblitzt. Ältere Modul-Schlüssel (ka./rc./se./fa./…design) werden mitgeführt. */
(function () {
  "use strict";
  var MODULE = ["ka", "rc", "se", "fa", "mu", "ch"];
  var mq = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  function lesen(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function wert() { var w = lesen("rb.design"); return w === "hell" || w === "dunkel" || w === "automatisch" ? w : "automatisch"; }
  function dunkel(w) { return w === "dunkel" || (w === "automatisch" && !!(mq && mq.matches)); }
  function anwenden() {
    var w = wert(), d = dunkel(w), r = document.documentElement;
    r.setAttribute("data-theme", d ? "dark" : "light");
    for (var i = 0; i < MODULE.length; i++) try { localStorage.setItem(MODULE[i] + ".design", JSON.stringify(w)); } catch (e) {}
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var j = 0; j < metas.length; j++) { metas[j].removeAttribute("media"); metas[j].setAttribute("content", d ? "#0b0b0b" : "#f1f0ed"); }
  }
  function setzen(w) { try { localStorage.setItem("rb.design", JSON.stringify(w)); } catch (e) {} anwenden(); }
  anwenden();
  document.addEventListener("DOMContentLoaded", anwenden);
  if (mq && mq.addEventListener) mq.addEventListener("change", anwenden);
  window.addEventListener("storage", function (e) { if (e.key === "rb.design") anwenden(); });
  window.addEventListener("pageshow", anwenden);
  window.RB_THEMA = { wert: wert, setzen: setzen, anwenden: anwenden, dunkel: function () { return dunkel(wert()); } };
})();
