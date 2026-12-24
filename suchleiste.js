/* Suchfeld und Mikrofon fest unten, in allen Modulen gleich wie auf der Startseite (C188).
   Einmal hier statt in jedem Modul. Hat die Ansicht eine eigene Suche (Kalender, Aufgaben, Post, Verträge, Plan),
   filtert das Feld diese live; das alte Feld bleibt unsichtbar als Empfänger stehen. „überall suchen“ und Enter ohne
   eigene Suche öffnen die Suche der Startseite mit dem Begriff. Das Mikrofon hängt sprachbefehl.js in diese Zeile. */
(function () {
  "use strict";
  var leiste = document.getElementById("unten"), nav = leiste && leiste.querySelector(".nav"), wz = document.getElementById("werkzeug");
  if (!nav || document.getElementById("suche-feld")) return;
  var css = document.createElement("style");
  css.textContent = [
    ".such-leiste{background:var(--flaeche);border-top:1px solid var(--linie);padding:8px 12px}",
    ".unten:has(>.nav[hidden])>.such-leiste{display:none}",
    ".werkzeug:not([hidden]):not(.rb-leer)+.such-leiste{border-top:0;padding-top:0}",
    ".such-leiste>*{max-width:696px;margin:0 auto}",
    ".such-leiste .suche-feld{display:flex;gap:8px}",
    ".such-leiste input{flex:1;min-width:0;box-sizing:border-box;height:48px;margin:0;padding:0 16px;border-radius:14px;border:1px solid var(--linie);background:var(--flaeche-2);color:var(--text);font:inherit;font-size:16px}",
    ".such-leiste .such-ueberall{display:block;width:100%;min-height:44px;margin-bottom:8px;padding:0 14px;border:1px solid var(--linie);border-radius:12px;background:none;color:var(--text);font:inherit;font-size:15px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}",
    ".such-leiste .such-ueberall[hidden]{display:none}",
    ".such-leiste #rb-mikro{position:static;flex:none;width:48px;height:48px;box-shadow:none}",
    "html.rb-tastatur .such-leiste #rb-mikro{display:grid}",
    // Eigene Suchfelder der Module: nur noch Empfänger
    "#werkzeug input[type=search],#werkzeug .post-suche,#werkzeug .filter:not(:has(select)),#werkzeug.rb-leer{display:none}",
    // Mikrofon schwebt nicht mehr, dafür zählt die neue Zeile zum Seitenabstand
    "body>#inhalt{padding-bottom:calc(var(--nav-h) + var(--werkzeug-h) + var(--such-h,64px) + var(--unten) + 88px)}"
  ].join("");
  document.head.appendChild(css);

  var zeile = document.createElement("div");
  zeile.className = "such-leiste";
  zeile.innerHTML = '<button type="button" class="such-ueberall" hidden></button><div class="suche-feld" id="suche-feld"><input type="search" id="rb-suche" autocomplete="off" enterkeyhint="search" data-kein-diktat></div>';
  leiste.insertBefore(zeile, nav);
  var feld = zeile.querySelector("input"), knopf = zeile.querySelector("button"), ansicht = null, eigene = null;

  function ueberall() { var q = feld.value.trim(); if (q.length > 1) location.href = "/#suche=" + encodeURIComponent(q); }
  function knopfZeigen() { var q = feld.value.trim(); knopf.hidden = q.length < 2; knopf.textContent = "„" + q + "“ überall suchen ›"; }
  function weitergeben() { if (eigene && eigene.value !== feld.value) { eigene.value = feld.value; eigene.dispatchEvent(new Event("input", { bubbles: true })); } }
  // Nach jedem Neuzeichnen: neues Suchfeld der Ansicht suchen und beide Felder angleichen
  function abgleichen() {
    var neu = wz && !wz.hidden ? wz.querySelector("input[type=search]") : null;
    var jetzt = location.hash + "|" + (neu ? neu.id : "");
    var gewechselt = jetzt !== ansicht; ansicht = jetzt;
    if (neu !== eigene || gewechselt) {
      eigene = neu;
      if (gewechselt) feld.value = neu ? neu.value : "";
      else if (neu && neu.hasAttribute("value")) { if (document.activeElement !== feld) feld.value = neu.value; }   // Modul merkt sich den Begriff selbst
      else weitergeben();                                                                                           // sonst Begriff in die neue Liste mitnehmen
      var text = neu ? neu.getAttribute("aria-label") : "Alles durchsuchen";
      feld.placeholder = text + " …"; feld.setAttribute("aria-label", text);
    }
    if (wz && !wz.hidden) {
      wz.classList.remove("rb-leer");
      var sichtbar = [].some.call(wz.querySelectorAll("button,select,input,a"), function (e) { return e.getClientRects().length; });
      wz.classList.toggle("rb-leer", !sichtbar);
      document.documentElement.style.setProperty("--werkzeug-h", wz.offsetHeight + "px");
    }
    knopfZeigen();
  }
  feld.addEventListener("input", function () { weitergeben(); knopfZeigen(); });
  feld.addEventListener("keydown", function (e) { if (e.key !== "Enter") return; e.preventDefault(); if (!eigene) ueberall(); feld.blur(); });
  knopf.addEventListener("click", ueberall);
  if (wz) {
    // Modul setzt den Begriff selbst (z. B. per Sprachbefehl), auch direkt nach dem Neuzeichnen, bevor abgleichen() lief
    wz.addEventListener("input", function (e) { if (e.target.type !== "search") return; eigene = e.target; if (feld.value !== eigene.value) { feld.value = eigene.value; knopfZeigen(); } }, true);   // Capture: das Büro meldet ohne „bubbles“
    new MutationObserver(abgleichen).observe(wz, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  }
  addEventListener("hashchange", function () { setTimeout(abgleichen, 0); });
  function messen() { document.documentElement.style.setProperty("--such-h", zeile.offsetHeight + "px"); }
  if (window.ResizeObserver) new ResizeObserver(messen).observe(zeile);
  messen(); abgleichen();
})();
