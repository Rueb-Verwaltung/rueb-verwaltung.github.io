/* Rüb-Verbund: gemeinsames Verhalten für Startseite und alle Module.
   1. Update-Hinweis: Neue Version erkannt → Leiste „Aktualisieren“. Nie neu installieren nötig.
   2. Zurück-Geste (Android): Ebene höher statt letzte Maske – offenes Blatt schließen, im Modul zur Startseite.
   Eingebunden mit <script src="/gemeinsam.js" defer></script>. Kein Zugriff auf Daten. */
(function () {
  "use strict";
  var HUB = new URL("/", location.href).href;
  var istHub = location.pathname === "/" || location.pathname === "/index.html";

  /* ---------- 1. Update ---------- */
  var seite = location.pathname.replace(/[^/]*$/, "");   // Ordner der App
  var stand = null;
  function fingerabdruck() {
    return fetch(seite + "?pruefen=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : null; })
      .then(function (t) { return t ? (t.match(/\?v=\d+/g) || []).join("") + "|" + t.length : null; }).catch(function () { return null; });
  }
  function leiste() {
    if (document.getElementById("rb-update")) return;
    var d = document.createElement("div");
    d.id = "rb-update";
    d.setAttribute("role", "status");
    d.innerHTML = '<span>Neue Version verfügbar</span><button type="button">Aktualisieren</button>';
    d.style.cssText = "position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:9999;display:flex;align-items:center;gap:12px;padding:10px 12px 10px 16px;border-radius:14px;background:#f2f2ef;color:#111;font:500 15px/1.3 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35)";
    var b = d.querySelector("button");
    b.style.cssText = "margin-left:auto;min-height:40px;padding:0 16px;border:0;border-radius:10px;background:#111;color:#fff;font:600 15px system-ui,sans-serif";
    b.onclick = aktualisieren;
    document.body.appendChild(d);
  }
  function aktualisieren() {
    var weiter = function () { location.reload(); };
    if (!("serviceWorker" in navigator)) return weiter();
    navigator.serviceWorker.getRegistrations().then(function (regs) {
      return Promise.all(regs.map(function (r) { return r.update().catch(function () {}); }));
    }).then(function () { return caches && caches.keys ? caches.keys() : []; })
      .then(function (k) { return Promise.all(k.filter(function (x) { return x !== "scan-geteilt"; }).map(function (x) { return caches.delete(x); })); })
      .then(weiter, weiter);
  }
  function pruefen() {
    fingerabdruck().then(function (f) {
      if (!f) return;
      if (stand === null) { stand = f; return; }
      if (f !== stand) leiste();
    });
  }
  pruefen();
  document.addEventListener("visibilitychange", function () { if (!document.hidden) pruefen(); });
  setInterval(function () { if (!document.hidden) pruefen(); }, 30 * 60 * 1000);
  window.RB_UPDATE = { pruefen: pruefen, aktualisieren: aktualisieren };

  /* ---------- 2. Zurück = Ebene höher ---------- */
  // Reiter wechseln ersetzt den Verlaufseintrag (kein Hüpfen zwischen Reitern)
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(".nav a[href^='#'], .reiter a[href^='#']");
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    if (location.hash !== a.getAttribute("href")) location.replace(a.getAttribute("href"));
  }, true);

  // Blätter (Dialoge): öffnen legt einen Eintrag an, Zurück schließt das Blatt
  var zurueckLaeuft = false, wartend = [];
  function eintragFuer(dlg) {
    if (zurueckLaeuft) { wartend.push(dlg); return; }
    history.pushState({ rbBlatt: true }, "");
  }
  if (window.HTMLDialogElement) {
    var zeigen = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () {
      var war = this.open;
      zeigen.apply(this, arguments);
      if (war) return;
      var dlg = this;
      eintragFuer(dlg);
      dlg.addEventListener("close", function zu() {
        dlg.removeEventListener("close", zu);
        var i = wartend.indexOf(dlg);
        if (i >= 0) { wartend.splice(i, 1); return; }
        if (!dlg.rbPerZurueck && history.state && history.state.rbBlatt) { zurueckLaeuft = true; history.back(); }
        dlg.rbPerZurueck = false;
      });
    };
  }
  addEventListener("popstate", function (e) {
    if (zurueckLaeuft) {
      zurueckLaeuft = false;
      wartend.splice(0).forEach(function (d) { if (d.open) history.pushState({ rbBlatt: true }, ""); });
      return;
    }
    var offen = document.querySelectorAll("dialog[open]");
    if (offen.length) { var d = offen[offen.length - 1]; d.rbPerZurueck = true; d.close(); return; }
    if (e.state && e.state.rbEbene === "hub") location.replace(HUB);
  });

  // Im Modul: Zurück auf oberster Ebene führt zur Startseite (auch wenn das Modul direkt geöffnet wurde)
  if (!istHub && !(history.state && history.state.rbEbene)) {
    history.replaceState({ rbEbene: "hub" }, "");
    history.pushState({ rbEbene: "modul" }, "");
  }
})();
