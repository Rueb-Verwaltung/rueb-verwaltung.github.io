/* Wischen zwischen Startseite und Modulen (C198), auf Startseite und in allen Modulen gleich.
   Die nächste Seite hängt am Finger und schiebt sich herein; loslassen führt sie zu Ende oder lässt sie zurückgleiten.
   Startseite: Ziele kommen aus cockpit.js (window.RB_WISCHZIEL). Modul: nach rechts zurück zur Startseite, und nach links,
   wenn das Modul von der anderen Seite hereinkam. Kopfzeile und Leiste unten gehen immer; im Inhalt hat eine eigene
   Wischgeste Vorrang (data-wisch-eigen: Monat blättern, Aufgabe abhaken, Bereiche in Real Cash). Der Rand gehört dem Handy. */
(function () {
  "use strict";
  if (window.RB_WISCHEN) return; window.RB_WISCHEN = true;
  var RAND = 28, daheim = /^\/(index\.html)?$/.test(location.pathname), ruhig = matchMedia("(prefers-reduced-motion: reduce)");
  var css = document.createElement("style");
  css.textContent =
    "main,.kopf,.unten{touch-action:pan-y pinch-zoom}"
    + ".rb-blatt{position:fixed;inset:0;z-index:2147482000;background:var(--grund);color:var(--text);will-change:transform;box-shadow:0 0 32px rgba(0,0,0,.35);pointer-events:none;overflow:hidden}"
    + ".rb-blatt>div{max-width:720px;margin:0 auto;padding:calc(env(safe-area-inset-top,0px) + 14px) 16px 0}"
    + ".rb-blatt header{display:flex;align-items:center;gap:10px;height:31px;margin-bottom:12px;font-size:22px;font-weight:600;letter-spacing:-.01em}"
    + ".rb-blatt i{display:block;height:150px;margin-bottom:14px;border-radius:18px;background:var(--flaeche)}"
    + ".rb-blatt .rb-kacheln{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding-top:40px}.rb-blatt .rb-kacheln i{height:64px;margin:0}"
    + ".rb-dunkel{position:fixed;inset:0;z-index:2147481999;background:#000;opacity:0;will-change:opacity;pointer-events:none}";
  document.head.appendChild(css);

  function ziel(dx) {
    if (daheim) return window.RB_WISCHZIEL ? window.RB_WISCHZIEL(dx > 0 ? "rechts" : "links") : null;
    var zurueck = dx > 0 || vonLinks();
    return zurueck ? { name: "Rüb-Verwaltung", url: "/", heim: true } : null;
  }
  // Kam dieses Modul per Rechtswisch von links herein, führt der Gegenwisch zurück
  function vonLinks() { try { return sessionStorage.getItem("rb.wischHer") === location.pathname; } catch (e) { return false; } }
  function eigen(t, dx) {
    var e = t.closest("[data-wisch-eigen]"); if (!e) return false;
    var w = e.dataset.wischEigen; return w === "beide" || w === (dx > 0 ? "rechts" : "links");
  }
  function seitlich(t) {   // Leisten und Tabellen, die selbst seitlich rollen
    for (var e = t; e && e !== document.body; e = e.parentElement)
      if (e.scrollWidth > e.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
    return false;
  }
  function erlaubt(e) {
    var t = e.target; if (!t.closest || document.querySelector("dialog[open],.gezogen")) return false;
    if (!t.closest("main,.kopf,.unten") || t.closest("select,textarea,input:focus,input[type=range],iframe,canvas,#kurve,.kurve") || seitlich(t)) return false;
    return !daheim || !document.body.matches(".ansicht-ki,.ansicht-mehr,.sucht");
  }

  var g = null, blatt = null, dunkel = null, bild = 0, laeuft = false;
  function weg() { cancelAnimationFrame(bild); bild = 0; if (blatt) { blatt.remove(); dunkel.remove(); } blatt = dunkel = null; g = null; laeuft = false; }
  function bauen(z) {
    dunkel = document.createElement("div"); dunkel.className = "rb-dunkel";
    blatt = document.createElement("div"); blatt.className = "rb-blatt"; blatt.setAttribute("aria-hidden", "true");
    blatt.innerHTML = '<div><header><span class="logo"></span><span></span></header>' + (z.heim ? '<div class="rb-kacheln"><i></i><i></i><i></i><i></i><i></i><i></i></div>' : "<i></i><i></i><i></i>") + "</div>";
    blatt.querySelector("header span:last-child").textContent = z.name;
    document.body.append(dunkel, blatt);
  }
  function setzen(dx) {
    var b = innerWidth, weit = Math.min(Math.abs(dx), b);
    blatt.style.transform = "translate3d(" + (g.r > 0 ? weit - b : b - weit) + "px,0,0)";
    dunkel.style.opacity = (weit / b * .45).toFixed(3);
  }
  function malen() { bild = 0; if (g && blatt) setzen(g.r * Math.max(0, g.r * g.dx)); }
  // Seite schon während der Bewegung holen, damit sie beim Loslassen da ist
  function vorholen(url) { try { fetch(url.split("#")[0], { credentials: "same-origin" }).catch(function () {}); } catch (e) {} }

  document.addEventListener("touchstart", function (e) {
    if (laeuft) return;
    weg(); var t = e.touches[0];
    if (e.touches.length === 1 && t.clientX > RAND && t.clientX < innerWidth - RAND && erlaubt(e)) g = { t: e.target, x: t.clientX, y: t.clientY, dx: 0, r: 0, spur: [] };
  }, { passive: true });
  document.addEventListener("touchmove", function (e) {
    if (!g || laeuft) return;
    if (e.touches.length > 1 || document.querySelector(".gezogen")) return weg();
    var t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (!g.r) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) return weg();   // hoch oder runter: scrollen
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      if (eigen(g.t, dx)) return weg();
      g.z = ziel(dx); if (!g.z) return weg();
      g.r = dx > 0 ? 1 : -1; g.x = t.clientX; dx = 0;   // ab hier zählen, sonst springt das Blatt an
      bauen(g.z); vorholen(g.z.url);
    }
    g.dx = dx; g.spur.push([e.timeStamp, dx]); if (g.spur.length > 6) g.spur.shift();
    if (!bild) bild = requestAnimationFrame(malen);
  }, { passive: true });
  function ende(e) {
    if (!g || laeuft) return; if (!g.r || !blatt) return weg();
    var a = g.spur[0], b = g.spur[g.spur.length - 1], lief = b && e.timeStamp - b[0] < 80 && b[0] > a[0];
    var tempo = lief ? g.r * (b[1] - a[1]) / (b[0] - a[0]) : 0, weit = Math.max(0, g.r * g.dx), breite = innerWidth;
    var ja = e.type === "touchend" && (tempo > .35 ? weit > 24 : tempo > -.2 && weit > breite * .28);
    gleiten(ja, ja ? breite - weit : weit, Math.abs(tempo));
  }
  function gleiten(ja, rest, tempo) {
    var z = g.z, r = g.r, dauer = ruhig.matches ? 0 : Math.round(Math.min(280, Math.max(140, rest / Math.max(tempo, 1.4))));
    cancelAnimationFrame(bild); bild = 0; laeuft = true; setzen(r * Math.max(0, r * g.dx)); void blatt.offsetWidth;
    blatt.style.transition = "transform " + dauer + "ms cubic-bezier(.2,.8,.3,1)"; dunkel.style.transition = "opacity " + dauer + "ms linear";
    if (ja) try { navigator.vibrate && navigator.vibrate(8); } catch (x) {}
    setzen(ja ? r * innerWidth : 0);
    setTimeout(function () { if (ja) oeffnen(z, r); else weg(); }, dauer + 20);
  }
  function oeffnen(z, r) {
    var u = new URL(z.url, location.href);
    try {
      sessionStorage.setItem("rb.wisch", String(Date.now()));   // effekte.js: weich überblenden statt aus der Kachel wachsen
      if (daheim) { if (r > 0) sessionStorage.setItem("rb.wischHer", u.pathname); else sessionStorage.removeItem("rb.wischHer"); }
    } catch (x) {}
    if (u.pathname === location.pathname) {
      location.href = u.href; dunkel.style.opacity = 0;
      blatt.style.transition = "opacity .2s"; blatt.style.opacity = 0; setTimeout(weg, 210); return;
    }
    location.href = u.href;
    setTimeout(weg, 6000);   // Seite kam nicht (kein Netz): nicht hinter dem Blatt festhängen
  }
  document.addEventListener("touchend", ende); document.addEventListener("touchcancel", ende);
  addEventListener("pageshow", function (e) { if (e.persisted) weg(); });
  addEventListener("pagereveal", function () { if (blatt) weg(); });
})();
