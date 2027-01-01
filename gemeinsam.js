/* Rüb-Verbund: gemeinsames Verhalten für Startseite und alle Module.
   1. Update: Neue Version erkannt → lädt von selbst neu (sofort oder nach dem Speichern). Nie neu installieren nötig.
   2. Zurück-Geste (Android): Ebene höher statt letzte Maske – offenes Blatt schließen, im Modul zur Startseite.
   3. Diktieren: Textfelder in Blättern bekommen ein Mikrofon (Spracherkennung des Browsers).
   4. Tastatur: Eingaben in der unteren Leiste rücken über die Bildschirmtastatur (C122).
   5. Hinweisfeld: Fehlt eine Pflichtangabe, steht der Grund im offenen Blatt direkt über den Knöpfen.
   6. Weg ins Hauptmenü: In den Modulen die ←-Taste oben links, auf der Startseite das Logo; die Kopfzeile bleibt stehen (C213).
   7. Kurze Meldungen: überall gleich schließbar – Kreuz, seitlich wegwischen oder von selbst (RB_MELDUNG, C209).
   Eingebunden mit <script src="/gemeinsam.js" defer></script>. Kein Zugriff auf Daten. */
(function () {
  "use strict";
  var HUB = new URL("/", location.href).href;
  var istHub = location.pathname === "/" || location.pathname === "/index.html";

  /* ---------- 1. Update: neue Version lädt von selbst ----------
     Vergleich: Versionen der Skripte/Stile dieser laufenden Seite (?v=) mit der Seite auf dem Server.
     Weicht etwas ab, lädt die App neu – sofort, wenn gerade nichts offen ist; sonst sobald das Blatt
     geschlossen bzw. das Feld verlassen ist. Gemerkte Offline-Eingaben bleiben dabei erhalten (Gerätespeicher). */
  var seite = location.pathname.replace(/[^/]*$/, "");   // Ordner der App
  function versionen(doc) {
    var k = {};
    Array.prototype.forEach.call(doc.querySelectorAll("script[src], link[rel=stylesheet][href]"), function (e) {
      var u = e.getAttribute("src") || e.getAttribute("href") || "", m = u.match(/[?&]v=(\d+)/);
      if (m) k[u.split("?")[0]] = m[1];
    });
    return k;
  }
  var eigene = versionen(document);
  function veraltet(fern) {
    var n = 0;
    for (var pfad in fern) { if (eigene[pfad] !== fern[pfad]) return true; n++; }
    return false;
  }
  // Hängt ein Schritt (Funkloch, Service Worker auf dem Handy), geht es nach ms trotzdem weiter
  function hoechstens(ms, p, sonst) { return Promise.race([p, new Promise(function (f) { setTimeout(function () { f(sonst); }, ms); })]); }
  function serverVersionen() {
    return hoechstens(10000, fetch(seite + "?pruefen=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : null; })
      .then(function (t) { return t ? versionen(new DOMParser().parseFromString(t, "text/html")) : null; }).catch(function () { return null; }), null);
  }
  function musikDa() { return !!(window.RB_MUSIK && window.RB_MUSIK.stand().i >= 0); }
  // Lieder werden gerade gespeichert (C226): Neu laden würde das abbrechen
  function speichertLieder() { return !!(window.RB_WERKSTATT && window.RB_WERKSTATT.speichert && window.RB_WERKSTATT.speichert()); }
  function speichertMeldung() { meldung("Es werden noch Lieder gespeichert. Bitte warten oder unter Musik auf „Anhalten“ tippen, dann neu laden.", false); }
  var leisteZu = null;   // weggewischte Fassung: Leiste kommt erst bei einer noch neueren wieder, geladen wird trotzdem
  function leiste(stand) {
    if (document.getElementById("rb-update") || leisteZu === stand) return;
    var d = document.createElement("div");
    d.id = "rb-update";
    d.setAttribute("role", "status");
    d.innerHTML = '<span>Neue Version – wird nach ' + (musikDa() && !speichertLieder() ? "der Musik" : "dem Speichern") + ' geladen</span><button type="button">Jetzt</button>';
    d.style.cssText = "position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:9999;display:flex;align-items:center;gap:12px;padding:10px 52px 10px 16px;border-radius:14px;background:#f2f2ef;color:#111;font:500 15px/1.3 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35)";
    var b = d.querySelector("button");
    b.style.cssText = "margin-left:auto;min-height:40px;padding:0 16px;border:0;border-radius:10px;background:#111;color:#fff;font:600 15px system-ui,sans-serif";
    b.onclick = aktualisieren;
    document.body.appendChild(d);
    kurz(d, { weg: function () { leisteZu = stand; d.remove(); } });
  }
  function aktualisieren() {
    if (speichertLieder()) return speichertMeldung();
    var weiter = function () { location.reload(); };   // Playlist, Titel und Stelle merkt sich musik.js beim Verlassen der Seite
    if (!("serviceWorker" in navigator)) return weiter();
    hoechstens(6000, navigator.serviceWorker.getRegistrations().then(function (regs) {
      return Promise.all(regs.map(function (r) { return r.update().catch(function () {}); }));
    }).then(function () { return caches && caches.keys ? caches.keys() : []; })
      .then(function (k) { return Promise.all(k.filter(function (x) { return x !== "scan-geteilt"; }).map(function (x) { return caches.delete(x); })); })).then(weiter, weiter);
  }
  // „Ruhig“: kein Blatt offen, kein Eingabefeld aktiv – dann stört ein Neuladen nichts
  function ruhig() {
    var a = document.activeElement;
    // Auch pausierte Musik zählt (Telefonat, Mikrofon): Neu laden würde den Ton unterbrechen, auf dem iPhone bis zum nächsten Tipp
    return !speichertLieder() && !musikDa() && !(window.RB_MANTEL && window.RB_MANTEL.offen()) && !document.querySelector("dialog[open]") && !(a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && !a.closest(".nav"));
  }
  var wartet = false;
  function neuLadenWennRuhig(stand) {
    // Schutz gegen Endlosschleife: höchstens einmal je Minute automatisch neu laden
    var zuletzt = +(sessionStorage.getItem("rb-auto-neu") || 0);
    if (Date.now() - zuletzt < 60000) { leiste(stand); return; }
    if (ruhig()) { sessionStorage.setItem("rb-auto-neu", String(Date.now())); aktualisieren(); return; }
    leiste(stand);
    if (wartet) return;
    wartet = true;
    var t = setInterval(function () { if (ruhig()) { clearInterval(t); sessionStorage.setItem("rb-auto-neu", String(Date.now())); aktualisieren(); } }, 1500);
  }
  function pruefen() {
    serverVersionen().then(function (fern) { if (fern && veraltet(fern)) neuLadenWennRuhig(JSON.stringify(fern)); });
  }
  pruefen();
  document.addEventListener("visibilitychange", function () { if (!document.hidden) pruefen(); });
  setInterval(function () { if (!document.hidden) pruefen(); }, 10 * 60 * 1000);
  var ergebnis = "";
  /* Neu laden per Knopf mit Rückmeldung (C143): vorher Verbindung prüfen, danach Version mit dem Server vergleichen */
  function meldung(text, gut) {
    ergebnis = text + " Geprüft um " + new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr.";
    var i = document.getElementById("m-update-info"); if (i) i.textContent = ergebnis;   // bleibt unter dem Knopf stehen
    var alt = document.getElementById("rb-neu-meldung"); if (alt) alt.remove();
    var d = document.createElement("div");
    d.id = "rb-neu-meldung"; d.setAttribute("role", "status"); d.textContent = (gut ? "✓ " : "") + text;
    // Liegt über der Leiste „Neue Version“: Beide sitzen oben, und je nach Netz kommt die Leiste erst nach der Meldung
    d.style.cssText = "position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:10000;max-width:480px;margin:0 auto;padding:14px 52px 14px 16px;border-radius:14px;font:600 15px/1.35 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35);color:#fff;background:" + (gut ? "#1f7a43" : "#a3332e");
    document.body.appendChild(d);
    kurz(d, { dauer: dauer(text, !gut) });
  }
  var KEINE_VERBINDUNG = "Nicht geladen: keine Verbindung zum Server. Bitte später noch einmal versuchen.";
  function manuell() {   // Ergebnis false = nicht neu geladen
    if (speichertLieder()) { speichertMeldung(); return Promise.resolve(false); }
    return serverVersionen().then(function (fern) {
      if (!fern) { meldung(KEINE_VERBINDUNG, false); return false; }
      try { sessionStorage.setItem("rb-neu-geladen", JSON.stringify(eigene)); sessionStorage.setItem("rb-auto-neu", String(Date.now())); } catch (e) {}
      aktualisieren(); return true;
    });
  }
  (function () {
    var vorher = null;
    try { vorher = sessionStorage.getItem("rb-neu-geladen"); sessionStorage.removeItem("rb-neu-geladen"); } catch (e) {}
    if (!vorher) return;
    serverVersionen().then(function (fern) {
      if (!fern) meldung("Neu geladen, aber die Version ließ sich nicht prüfen (keine Verbindung).", false);
      else if (veraltet(fern)) meldung("Die neue Version ist noch nicht angekommen. App ganz schließen und neu öffnen.", false);
      else meldung(vorher === JSON.stringify(eigene) ? "Neu geladen. Sie haben die neueste Version." : "Hat geklappt: Neue Version geladen.", true);
    });
  })();
  window.RB_UPDATE = { pruefen: pruefen, aktualisieren: aktualisieren, manuell: manuell, ergebnis: function () { return ergebnis; } };

  /* ---------- 4. Tastatur: untere Leiste rückt mit hoch (C122) ----------
     iPhone und Android verkleinern beim Tippen nur den sichtbaren Ausschnitt; eine fest unten sitzende Leiste läge
     sonst hinter der Tastatur. Gilt nur, solange ein Feld in dieser Leiste aktiv ist. Menü und Plus sind so lange weg. */
  (function () {
    var vv = window.visualViewport, wurzel = document.documentElement;
    if (!vv) return;
    var stil = document.createElement("style");
    stil.textContent = "html.rb-tastatur .unten{bottom:var(--tastatur,0px);padding-bottom:0}" +
      "html.rb-tastatur .unten>.nav,html.rb-tastatur .unten>.reiter,html.rb-tastatur .unten>.favoriten,html.rb-tastatur .unten>.plus,html.rb-tastatur #rb-mikro{display:none}";
    document.head.appendChild(stil);
    function messen() {
      var a = document.activeElement, feld = a && a.closest && a.closest(".unten") && /^(INPUT|TEXTAREA)$/.test(a.tagName);
      var h = Math.round(window.innerHeight - vv.height - vv.offsetTop);
      var offen = !!feld && Math.abs(vv.scale - 1) < 0.02 && window.innerHeight - vv.height > 120;
      wurzel.classList.toggle("rb-tastatur", offen);
      if (offen) wurzel.style.setProperty("--tastatur", Math.max(0, h) + "px"); else wurzel.style.removeProperty("--tastatur");
    }
    vv.addEventListener("resize", messen); vv.addEventListener("scroll", messen);
    document.addEventListener("focusin", messen);
    document.addEventListener("focusout", function () { setTimeout(messen, 0); });
  })();

  /* ---------- 2. Zurück = Ebene höher ---------- */
  // Reiter wechseln ersetzt den Verlaufseintrag (kein Hüpfen zwischen Reitern)
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(".nav a[href^='#'], .reiter a[href^='#']");
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    if (location.hash === a.getAttribute("href")) return;
    if (history.state && history.state.wikiSeite) zurueckGehen();   // eigene Ebene unter dem Reiter zuerst verlassen, sonst bleibt sie im Verlauf (C255)
    ersetzen(a.getAttribute("href"));
  }, true);

  // Blätter (Dialoge): öffnen legt einen Eintrag an, Zurück schließt das Blatt
  // C249: Wechselt der Nutzer den Bereich, während der Schritt zurück noch läuft, hebt der Browser den Wechsel wieder auf.
  // Deshalb den Wechsel merken und danach wiederholen. Angekommen ist der Schritt, sobald der Eintrag einen Zustand trägt:
  // Einträge unter und von Blättern haben immer einen (rbUnter, rbBlatt), ein Bereichswechsel über die Adresse nie.
  var zurueckLaeuft = false, wartend = [], ziel = null, nochmal = 0, ersetzt = false, notUhr = 0, schieben = history.pushState;
  function eintragFuer(dlg) {
    if (zurueckLaeuft) { wartend.push(dlg); return; }
    history.replaceState(Object.assign({}, history.state, { rbUnter: true }), "");
    schieben.call(history, { rbBlatt: true }, "");
  }
  function zurueckGehen() {
    if (zurueckLaeuft) { nochmal++; return; }   // mehrere Blätter zugleich geschlossen: Schritt für Schritt
    zurueckLaeuft = true; ziel = null; history.back();
  }
  function angekommen() {
    if (nochmal && history.state.rbBlatt) { nochmal--; history.back(); } else zurueckFertig();
  }
  function zielMerken(zustand, neu) {
    if (ziel && ziel.hash === location.hash) return;   // derselbe Wechsel, noch einmal gemeldet
    ziel = { hash: location.hash, zustand: zustand, neu: neu || !!(ziel && ziel.neu) };
    // Falls ein Browser den Schritt zurück wegen des Wechsels verwirft. Zweimal warten: War die Seite nur blockiert, kommt er dazwischen an.
    clearTimeout(notUhr); notUhr = setTimeout(function () { notUhr = setTimeout(zurueckFertig, 500); }, 1500);
  }
  function ersetzen(adresse) {
    ersetzt = true; location.replace(adresse); ersetzt = false;
    if (zurueckLaeuft) zielMerken(null, false);
  }
  function zurueckFertig() {
    var z = ziel, s = history.state; zurueckLaeuft = false; ziel = null; nochmal = 0; clearTimeout(notUhr);
    if (z && location.hash !== z.hash) {   // zeichnen lässt es das hashchange, das der Browser gleich danach meldet
      var adresse = z.hash || location.pathname + location.search;
      if (z.neu && !(s && s.rbBlatt && !s.rbUnter)) schieben.call(history, z.zustand, "", adresse);
      else history.replaceState(z.zustand, "", adresse);   // auch statt des Eintrags eines schon geschlossenen Blatts
    }
    wartend.splice(0).forEach(function (d) { if (d.open) eintragFuer(d); });
  }
  addEventListener("hashchange", function () { if (zurueckLaeuft && !history.state) zielMerken(null, true); });
  // Ordneransichten (medien.js) wechseln ohne Ereignis
  history.pushState = function (zustand) { schieben.apply(history, arguments); if (zurueckLaeuft) zielMerken(zustand, true); };
  if (window.HTMLDialogElement) {
    var zeigen = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () {
      var war = this.open; wache(true);   // das Blatt hat seinen eigenen
      zeigen.apply(this, arguments);
      if (war) return;
      var dlg = this;
      eintragFuer(dlg);
      dlg.addEventListener("close", function zu() {
        dlg.removeEventListener("close", zu); setTimeout(function () { wache(); }, 400);
        var i = wartend.indexOf(dlg);
        if (i >= 0) { wartend.splice(i, 1); return; }
        if (!dlg.rbPerZurueck && (zurueckLaeuft || (history.state && history.state.rbBlatt))) zurueckGehen();
        dlg.rbPerZurueck = false;
      });
    };
  }
  addEventListener("popstate", function (e) {
    if (zurueckLaeuft) { if (history.state) angekommen(); else zielMerken(null, !ersetzt); return; }   // auch ein Bereichswechsel meldet popstate
    var offen = document.querySelectorAll("dialog[open]");
    if (offen.length) { var d = offen[offen.length - 1]; d.rbPerZurueck = true; d.close(); return; }
    if (e.state && e.state.rbEbene === "hub") return heimwaerts();
    if (istHub && e.state && e.state.rbEbene === "wurzel") wurzelErreicht();
    gesehen = location.hash; wache();
  });

  /* Eine Ebene höher, auch aus dem Modul (C255): zurück auf den vorhandenen Eintrag der Startseite statt auf einen neuen.
     Sonst wächst der Verlauf mit jedem Modul, und hinter der Startseite liegen alte Seiten statt des Endes der App.
     haupt: die ←-Taste führt immer ins Hauptmenü, die Geste zur Ansicht, aus der das Modul geöffnet wurde. */
  function heimwaerts(haupt) {
    if (haupt) try { sessionStorage.setItem("rb.hauptmenue", "1"); } catch (e) {}   // Startseite: alte Suche beenden
    var n = window.navigation, l = [];
    try { if (top === self && n && n.entries && n.currentEntry) l = n.entries().slice(0, n.currentEntry.index); } catch (e) {}
    for (var i = l.length - 1; i >= 0; i--) {
      var u = new URL(l[i].url || HUB + "x");
      if (u.pathname !== "/" && u.pathname !== "/index.html") continue;
      if (haupt && u.hash && u.hash !== "#heute") continue;
      var t = n.traverseTo(l[i].key); t.committed.catch(function () { location.replace(HUB); }); t.finished.catch(function () {});
      return;
    }
    if (haupt) location.href = HUB; else location.replace(HUB);
  }
  window.RB_HEIM = heimwaerts;

  /* Startseite ist die oberste Ebene. Der Hinweis kommt nur, wenn sie beim Zurück wirklich zu sehen war (C255):
     Aus KI, Mehr, Suche, einer Ansicht darüber oder einem Modul im Rahmen führt Zurück zuerst auf „Start“. */
  var gesehen = location.hash, schlussUhr = 0;
  addEventListener("hashchange", function () { gesehen = location.hash; wache(); });
  function absichern() {
    clearTimeout(schlussUhr); schlussUhr = 0;
    if (history.state && history.state.rbEbene === "wurzel") history.pushState({ rbEbene: "start" }, "");
    wache();
  }
  /* Chrome überspringt beim Zurück Einträge, die ohne Antippen entstanden sind: Nach der Rückkehr auf „Start“ ginge die App
     mit der nächsten Geste ohne Hinweis zu. Ein CloseWatcher bekommt die Geste am Android vorher und geht den Schritt selbst. */
  var waechter = null;
  function wache(aus) {
    var soll = !aus && istHub && window.CloseWatcher && /android/i.test(navigator.userAgent) && history.state && history.state.rbEbene === "start" &&
      !document.querySelector("dialog[open]") && !(window.RB_MANTEL && window.RB_MANTEL.offen());
    if (!soll) { if (waechter) { var w = waechter; waechter = null; w.onclose = null; w.destroy(); } return; }
    if (waechter) return;
    try { waechter = new CloseWatcher(); } catch (e) { return; }
    waechter.onclose = function () { waechter = null; history.back(); };
  }
  function wurzelErreicht() {
    var feld = document.getElementById("suche"), mantel = window.RB_MANTEL && window.RB_MANTEL.offen();
    var war = gesehen && gesehen !== "#heute", sucht = feld && feld.value;
    if (war || sucht || mantel) {
      if (mantel) window.RB_MANTEL.heim("");
      if (sucht) { feld.value = ""; feld.dispatchEvent(new Event("input", { bubbles: true })); }
      if (location.hash && location.hash !== "#heute") {   // App direkt mit #ki oder #mehr gestartet
        history.replaceState(history.state, "", "#heute"); dispatchEvent(new HashChangeEvent("hashchange"));
      }
      return absichern();
    }
    // Android: Liegt nichts mehr dahinter, schließt das nächste Zurück die App. Sonst (iPhone, Anmeldeseite dahinter) bleibt es hier
    if (!(history.state.rbBoden && /android/i.test(navigator.userAgent))) { absichern(); return obenHinweis("Sie sind schon auf der Startseite.", 1800); }
    clearTimeout(schlussUhr); schlussUhr = setTimeout(absichern, 3000);
    obenHinweis("Noch einmal zurück schließt die App.", 3000);
  }
  if (istHub) {
    document.addEventListener("click", function () { if (schlussUhr) absichern(); setTimeout(function () { wache(); }, 0); }, true);   // vor jedem Link: sonst fehlt danach die Ebene „Start“
    addEventListener("pagehide", function () { wache(true); });
    addEventListener("pageshow", function () {
      setTimeout(absichern, 0);
      var haupt = null, feld = document.getElementById("suche");
      try { haupt = sessionStorage.getItem("rb.hauptmenue"); sessionStorage.removeItem("rb.hauptmenue"); } catch (e) {}
      if (haupt && feld && feld.value) { feld.value = ""; feld.dispatchEvent(new Event("input", { bubbles: true })); }
    });
  }
  // Hinweis oben, damit Suche und Favoriten frei bleiben
  function obenHinweis(wort, dauer) {
    var h = document.getElementById("rb-oben");
    if (!h) {
      h = document.createElement("div"); h.id = "rb-oben"; h.setAttribute("role", "status");
      h.style.cssText = "position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top,0px) + 12px);z-index:9999;box-sizing:border-box;min-height:48px;padding:14px 52px;border-radius:14px;background:#f2f2ef;color:#111;font:500 15px/1.3 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35);text-align:center";
      var text = document.createElement("span");
      h.appendChild(text); document.body.appendChild(h);
    }
    h.querySelector("span").textContent = wort;
    h.hidden = false; kurz(h, { dauer: dauer, weg: function () { h.hidden = true; } });
  }

  /* ---------- 6. Kurze Meldungen: Kreuz, seitlich wegwischen, von selbst ----------
     kurz(el, { dauer, fest, weg }): dauer in ms (ohne: bleibt stehen), weg blendet aus (ohne: entfernt das Element).
     fest: Frist läuft auch unter dem Finger weiter – für „Rückgängig“, danach wird schon abgelegt (C157).
     Kreuz und Wischen schließen nur, sie lösen nie den Knopf in der Meldung aus. */
  (function () {
    var stil = document.createElement("style");
    stil.textContent = ".rb-kurz{touch-action:pan-y;user-select:none;-webkit-user-select:none}" +
      ".rb-kurz>.rb-zu{position:absolute;top:0;bottom:0;right:0;width:48px;padding:0;border:0;background:none;color:inherit;display:grid;place-items:center;cursor:pointer}" +
      "#meldung.rb-kurz{box-sizing:border-box;display:flex;align-items:center;width:max-content;min-height:44px;padding-right:48px;white-space:normal;border-radius:14px}" +
      "#meldung.rb-kurz.an{pointer-events:auto}#meldung.rb-kurz>.meldung-aktion{flex:none}";
    document.head.appendChild(stil);
  })();
  function dauer(text, fehler) { var n = String(text || "").length; return fehler ? Math.min(10000, Math.max(6000, n * 80)) : Math.min(3500, Math.max(2000, n * 50)); }
  function kurz(h, o) {
    h.rbKurz = o; clearTimeout(h.rbRaus);
    if (!h.classList.contains("rb-kurz")) { h.classList.add("rb-kurz"); kurzWischen(h); }
    if (!h.querySelector(".rb-zu")) {
      var x = document.createElement("button"); x.type = "button"; x.className = "rb-zu"; x.setAttribute("aria-label", "Meldung schließen");
      x.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
      x.addEventListener("click", function () { kurzWeg(h); });
      h.appendChild(x);
    }
    kurzKnoepfe(h, false);
    h.style.transition = h.style.transform = h.style.opacity = "";
    kurzUhr(h);
  }
  function kurzKnoepfe(h, aus) { [].forEach.call(h.querySelectorAll("button"), function (b) { b.disabled = aus; }); }   // unsichtbar: auch nicht per Tastatur erreichbar
  function kurzUhr(h) { clearTimeout(h.rbUhr); if (h.rbKurz.dauer) h.rbUhr = setTimeout(function () { kurzWeg(h); }, h.rbKurz.dauer); }
  function kurzWeg(h) {
    clearTimeout(h.rbUhr); clearTimeout(h.rbRaus);
    if (h.rbKurz.weg) h.rbKurz.weg(); else h.remove();
    kurzKnoepfe(h, true); h.style.transition = h.style.transform = h.style.opacity = "";
  }
  function kurzWischen(h) {
    var start = null, dx = 0, basis = "";
    function lage(x) { return "translateX(" + x + ") " + basis; }   // die Meldung unten ist selbst per transform zentriert
    function ruhe() { return !!window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; }
    h.addEventListener("touchstart", function (e) { e.stopPropagation(); }, { passive: true });   // kein Seitenwechsel (wischen.js hört am document)
    h.addEventListener("pointerdown", function (e) {
      if (!e.isPrimary || e.button || e.target.closest("button")) return;   // nur der erste Finger zählt
      start = e.clientX; dx = 0; clearTimeout(h.rbRaus); if (!h.rbKurz.fest) clearTimeout(h.rbUhr);   // Finger liegt auf: Zeit anhalten
      h.style.transition = "none"; h.style.transform = h.style.opacity = "";
      basis = getComputedStyle(h).transform; if (basis === "none") basis = "";
      try { h.setPointerCapture(e.pointerId); } catch (f) {}
    });
    h.addEventListener("pointermove", function (e) {
      if (start === null || !e.isPrimary) return;
      dx = e.clientX - start;
      h.style.transform = lage(dx + "px"); h.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / h.offsetWidth));
    });
    function los(e) {
      if (start === null || !e.isPrimary) return;
      start = null;
      var weit = e.type === "pointerup" && Math.abs(dx) > 60, ruhig = ruhe();
      if (weit && ruhig) return kurzWeg(h);
      h.style.transition = ruhig ? "none" : "transform .18s ease-out, opacity .18s ease-out";
      if (!weit) { h.style.transform = h.style.opacity = ""; if (!h.rbKurz.fest) kurzUhr(h); return; }
      h.style.transform = lage((dx > 0 ? 1 : -1) * innerWidth + "px"); h.style.opacity = "0";
      h.rbRaus = setTimeout(function () { kurzWeg(h); }, 180);
    }
    h.addEventListener("pointerup", los); h.addEventListener("pointercancel", los);
  }
  window.RB_MELDUNG = {
    zeigen: kurz, dauer: dauer,
    // #meldung der Module: Text und Klassen setzt status() im Modul, hier Frist und Schließen
    unten: function (el, text, fehler, aktion) {
      var plus = el.parentNode.querySelector(".plus");
      el.style.bottom = plus && !plus.hidden ? "calc(100% + 82px)" : "";   // sonst läge das Kreuz unter dem Plus
      kurz(el, { dauer: aktion ? 6000 : dauer(text, fehler), fest: !!aktion, weg: function () { el.classList.remove("an"); } });
    },
  };

  /* ---------- 3. Diktieren (C16) ---------- */
  // In jedem Blatt bekommen Textfelder (Notiz, Kommentar, To-do, Antwort …) ein Mikrofon. Der gesprochene Text wird angehängt.
  // Nur wenn der Browser Spracherkennung kann. Ausnahmen: Zahlen-, Datums- und Suchfelder, data-kein-diktat, eigene Mikrofone.
  var SPRACHE = window.SpeechRecognition || window.webkitSpeechRecognition;
  var MIKRO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v3.5M9 20.5h6"/></svg>';
  var laufend = null;
  function geeignet(el) {
    if (el.dataset.rbDiktat || el.hasAttribute("data-kein-diktat") || el.readOnly || el.disabled || el.hidden) return false;
    if (el.tagName === "INPUT") {
      var t = (el.getAttribute("type") || "text").toLowerCase();
      if (t !== "text") return false;
      if (/numeric|decimal|tel|email|url/.test(el.getAttribute("inputmode") || "")) return false;
    }
    var n = el.nextElementSibling;
    if (n && /mikro/.test(n.className)) return false;           // Modul hat schon ein Mikrofon (z. B. Schnelleingabe Kalender)
    if (el.closest(".schnell")) return false;
    return true;
  }
  // C117: Der Knopf zeigt in Worten, was gerade passiert: „Mikrofon startet …“ → rot „Ich höre zu – sprechen“ → „Diktieren“.
  // Startet das Mikrofon nicht (z. B. Telefonat belegt es), sagt er es nach 3 Sekunden.
  var DFEHLER = { "not-allowed": "Mikrofon nicht erlaubt", "service-not-allowed": "Spracherkennung gesperrt", "audio-capture": "Mikrofon belegt – Telefonat?", "no-speech": "Nichts gehört – nochmal tippen", "network": "Kein Internet für Sprache" };
  function knopfZustand(knopf, z, text) {
    knopf.classList.toggle("an", z === "an"); knopf.classList.toggle("start", z === "start"); knopf.classList.toggle("fehler", z === "fehler");
    knopf.setAttribute("aria-pressed", String(z === "an" || z === "start"));
    knopf.querySelector("span").textContent = text;
  }
  function diktieren(el, knopf) {
    if (laufend) { var war = laufend.el; try { laufend.r.stop(); } catch (x) {} if (war === el) return; }
    var r = new SPRACHE(), basis = el.value.replace(/\s+$/, ""), lief = false, fehler = null;
    r.lang = "de-DE"; r.interimResults = true; r.continuous = false;
    knopfZustand(knopf, "start", "Mikrofon startet …");
    var wache = setTimeout(function () { if (!lief) { fehler = "audio-capture"; try { r.abort(); } catch (x) {} knopfZustand(knopf, "fehler", DFEHLER["audio-capture"]); } }, 3000);
    var an = function () { if (lief) return; lief = true; clearTimeout(wache); knopfZustand(knopf, "an", "Ich höre zu – sprechen"); try { navigator.vibrate && navigator.vibrate(40); } catch (x) {} };
    r.onaudiostart = an; r.onstart = function () { setTimeout(an, 150); };
    r.onresult = function (e) {
      an();
      var text = Array.prototype.map.call(e.results, function (x) { return x[0].transcript; }).join(" ").trim();
      el.value = basis + (basis && text ? " " : "") + text;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    r.onerror = function (e) { fehler = e.error; if (e.error !== "aborted") knopfZustand(knopf, "fehler", DFEHLER[e.error] || "Nicht verstanden – nochmal"); };
    r.onend = function () {
      clearTimeout(wache); laufend = null;
      if (!fehler) knopfZustand(knopf, "aus", "Diktieren");
      else setTimeout(function () { if (!laufend) knopfZustand(knopf, "aus", "Diktieren"); }, 5000);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    try { r.start(); laufend = { r: r, el: el }; el.focus(); } catch (x) { clearTimeout(wache); laufend = null; knopfZustand(knopf, "fehler", "Mikrofon startet nicht"); }
  }
  function ausstatten(wurzel) {
    if (!SPRACHE) return;
    var felder = wurzel.querySelectorAll("textarea, input");
    for (var i = 0; i < felder.length; i++) {
      var el = felder[i];
      if (!geeignet(el)) continue;
      el.dataset.rbDiktat = "1";
      var k = document.createElement("button");
      k.type = "button"; k.className = "rb-diktat"; k.innerHTML = MIKRO + "<span>Diktieren</span>";
      k.setAttribute("aria-label", "Diktieren" + (el.labels && el.labels[0] ? ": " + el.labels[0].textContent.trim() : ""));
      k.setAttribute("aria-pressed", "false");
      (function (el, k) { k.addEventListener("click", function (e) { e.preventDefault(); diktieren(el, k); }); })(el, k);
      el.insertAdjacentElement("afterend", k);
    }
  }
  if (SPRACHE) {
    var css = document.createElement("style");
    css.textContent = ".rb-diktat{display:flex;align-items:center;gap:6px;margin:6px 0 0 auto;min-height:36px;padding:0 12px;border:1px solid currentColor;border-radius:18px;background:transparent;color:inherit;font:500 14px system-ui,sans-serif;cursor:pointer;width:max-content}"
      + ".rb-diktat.an{background:#c0392b;border-color:#c0392b;color:#fff;font-weight:700;animation:rb-puls 1.2s infinite}"
      + ".rb-diktat.start{border-style:dashed}.rb-diktat.fehler{border-color:var(--marke,#c0392b);color:var(--marke,#c0392b);font-weight:600}"
      + "@keyframes rb-puls{50%{box-shadow:0 0 0 6px rgba(192,57,43,.25)}}@media (prefers-reduced-motion:reduce){.rb-diktat.an{animation:none}}";
    document.head.appendChild(css);
    var geplant = false;
    new MutationObserver(function () {
      if (geplant) return; geplant = true;
      requestAnimationFrame(function () { geplant = false; var d = document.querySelectorAll("dialog[open]"); for (var i = 0; i < d.length; i++) ausstatten(d[i]); });
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
  }
  window.RB_DIKTAT = { ausstatten: ausstatten };

  /* ---------- 5. Hinweisfeld bei fehlenden Pflichtangaben ----------
     Die Meldungszeile der Module (#meldung) liegt hinter einem offenen Blatt und ist dort nicht zu sehen. Jede
     Fehlermeldung bei offenem Blatt erscheint deshalb zusätzlich im Blatt, fest über den Knöpfen, und bleibt stehen,
     bis etwas geändert wird. Setzt das Modul dabei den Cursor in ein Feld, wird dieses Feld rot umrandet.
     Direkt aufrufbar: RB_HINWEIS("Text", feld). */
  (function () {
    var stil = document.createElement("style");
    stil.textContent = ".rb-pflicht{flex:none;display:flex;align-items:flex-start;gap:10px;margin:0;padding:12px 16px;background:#b3261e;color:#fff;font:600 15px/1.35 system-ui,sans-serif;text-align:left;overflow-wrap:anywhere}" +
      ".rb-pflicht::before{content:'!';flex:none;width:20px;height:20px;border-radius:50%;background:#fff;color:#b3261e;font-weight:800;line-height:20px;text-align:center}" +
      ".rb-pflicht.lose{border-radius:12px;margin:10px 0}" +
      ".rb-fehlt{outline:2px solid #d93025!important;outline-offset:2px;border-radius:6px}" +
      "dialog:has(.rb-pflicht) .blatt-meldung{display:none}";
    document.head.appendChild(stil);
    var fokus = null, fokusZeit = 0;
    document.addEventListener("focusin", function (e) { fokus = e.target; fokusZeit = performance.now(); });
    function oberstes() { var d = document.querySelectorAll("dialog[open]"); return d[d.length - 1] || null; }
    function weg(dlg) {
      Array.prototype.forEach.call(dlg.querySelectorAll(".rb-pflicht"), function (x) { x.remove(); });
      Array.prototype.forEach.call(dlg.querySelectorAll(".rb-fehlt"), function (x) { x.classList.remove("rb-fehlt"); x.removeAttribute("aria-invalid"); });
    }
    function zeigen(text, feld) {
      var dlg = oberstes(); if (!dlg || !text) return false;
      weg(dlg);
      var h = document.createElement("p"); h.className = "rb-pflicht"; h.setAttribute("role", "alert"); h.textContent = text;
      var leiste = dlg.querySelector(".blatt-leiste, .sc-unten, .rb-leiste");
      if (leiste) { if (!leiste.classList.contains("blatt-leiste")) h.classList.add("lose"); leiste.parentNode.insertBefore(h, leiste); } else { h.classList.add("lose"); dlg.appendChild(h); }
      if (feld && dlg.contains(feld)) { feld.classList.add("rb-fehlt"); if (/^(INPUT|TEXTAREA|SELECT)$/.test(feld.tagName)) feld.setAttribute("aria-invalid", "true"); feld.scrollIntoView({ block: "center" }); }
      return true;
    }
    // Geändert oder neu abgeschickt: alter Hinweis ist überholt
    ["input", "change", "submit"].forEach(function (art) { document.addEventListener(art, function (e) { var d = e.target.closest && e.target.closest("dialog"); if (d) weg(d); }, true); });
    document.addEventListener("click", function (e) { var k = e.target.closest && e.target.closest("dialog button"); if (k) weg(k.closest("dialog")); }, true);
    function beobachten() {
      var m = document.getElementById("meldung"); if (!m) return;
      new MutationObserver(function () {
        if (m.classList.contains("fehler") && m.classList.contains("an")) zeigen(m.textContent, performance.now() - fokusZeit < 60 ? fokus : null);
      }).observe(m, { childList: true });   // jede neue Meldung setzt den Text; das Ausblenden ändert nur die Klasse
    }
    if (document.body) beobachten(); else document.addEventListener("DOMContentLoaded", beobachten);
    window.RB_HINWEIS = zeigen;
  })();

  /* ---------- 6. Weg ins Hauptmenü (C213) ----------
     Im Modul steht oben links die ←-Taste (app.css), wie in Chat und Medien. Hier nur: Kopfzeile bleibt beim Scrollen stehen.
     Auf der Startseite führt das Logo aus KI, Mehr und Suche zurück auf „Heute“ und nach oben. Passwörter: eigenes app.css. */
  (function () {
    var stil = document.createElement("style"), rand = "calc(env(safe-area-inset-top,0px) + 14px)";
    stil.textContent = ".kopf{position:sticky;top:0;z-index:10;background:var(--grund)}"
      + "html{scroll-padding-top:calc(env(safe-area-inset-top,0px) + 56px)}"
      + (istHub ? "main>.kopf{margin-top:calc(-1*" + rand + ");padding-top:" + rand + ";padding-bottom:10px;margin-bottom:8px}" : "")
      + (istHub ? ".logo-link{border-radius:12px;-webkit-tap-highlight-color:transparent}.logo-link:focus-visible{outline:2px solid var(--akzent);outline-offset:-2px}@media (hover:hover){.logo-link:hover{background:var(--flaeche)}}" : "");
    document.head.appendChild(stil);
    var logo = document.querySelector(".kopf .logo-link");
    if (!istHub && logo && window.navigation && top === self) logo.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault(); heimwaerts(true);
    });
    if (!istHub || !logo) return;
    logo.addEventListener("click", function (e) {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      var s = document.getElementById("suche");
      if (s && s.value) { s.value = ""; s.dispatchEvent(new Event("input", { bubbles: true })); }
      if (location.hash && location.hash !== "#heute") ersetzen("#heute");
      scrollTo(0, 0);
    });
  })();

  // Im Modul: Zurück auf oberster Ebene führt zur Startseite (auch wenn das Modul direkt geöffnet wurde)
  if (!istHub && !(history.state && history.state.rbEbene)) {
    history.replaceState({ rbEbene: "hub" }, "");
    history.pushState({ rbEbene: "modul" }, "");
  }
  // Auf der Startseite: Sperre gegen „Zurück“ in frühere Seiten (Microsoft-Anmeldung, zuletzt geschlossenes Modul)
  // Ausnahme: Chat, Medien, KI nach der Rückkehr aus einem Modul neu geladen – „Start“ liegt schon darunter (C255)
  // (nicht in Unterordnern und offenen Blättern: Deren Einträge passen nach dem Neuladen nicht mehr zur Ansicht)
  function startDarunter() {
    var s = history.state; if (s && (s.rbTiefe || s.rbBlatt)) return false;
    try { var n = window.navigation, v = n.entries()[n.currentEntry.index - 1]; return !!v && v.url.split("#")[0] === location.href.split("#")[0]; } catch (e) { return false; }
  }
  if (istHub && !(history.state && history.state.rbEbene) && !startDarunter()) {
    history.replaceState({ rbEbene: "wurzel", rbBoden: history.length === 1 }, "");   // rbBoden: Davor liegt nichts mehr
    history.pushState({ rbEbene: "start" }, "");
  }
})();
