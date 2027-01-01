/* Wischen zwischen Startseite und Modulen (C198), auf Startseite und in allen Modulen gleich.
   Die nächste Seite hängt am Finger und schiebt sich herein; loslassen führt sie zu Ende oder lässt sie zurückgleiten.
   Startseite: Ziele kommen aus cockpit.js (window.RB_WISCHZIEL). Modul: nach rechts zurück zur Startseite, und nach links,
   wenn das Modul von der anderen Seite hereinkam. Kopfzeile und Leiste unten gehen immer; im Inhalt hat eine eigene
   Wischgeste Vorrang (data-wisch-eigen: Monat blättern, Aufgabe abhaken, Bereiche in Real Cash). Der Rand gehört dem Handy.
   Auf dem Blatt stehen echte Inhalte (C200): Jede Seite legt ihr letztes Bild (sichtbarer Teil, ohne Skripte) auf dem Gerät ab,
   das Ziel wird im Ruhemoment fertig gezeichnet. Das Büro speichert seine Inhalte sonst nie, sein Bild lebt nur bis zum
   Schließen der App (sessionStorage). Ohne Anmeldung wird kein Bild gezeigt und alle werden gelöscht. Gibt es keins: Platzhalter.
   data-bild="aus" auf main: diese Ansicht nicht merken (z. B. Kalender in einem anderen Monat). */
(function () {
  "use strict";
  if (window.RB_WISCHEN) return; window.RB_WISCHEN = true;
  var RAND = 28, daheim = /^\/(index\.html)?$/.test(location.pathname), ruhig = matchMedia("(prefers-reduced-motion: reduce)");
  var css = document.createElement("style");
  css.textContent =
    "main,.kopf,.unten{touch-action:pan-y pinch-zoom}"
    + ".rb-blatt{position:fixed;inset:0;z-index:2147482000;background:var(--grund);color:var(--text);will-change:transform;box-shadow:0 0 32px rgba(0,0,0,.35);pointer-events:none;overflow:hidden}"
    + ".rb-blatt iframe{display:block;width:100%;height:100%;border:0;background:var(--grund)}.rb-blatt.rb-bereit{box-shadow:none;transform:translate3d(-200vw,0,0)}"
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

  /* ---------- Bilder der Seiten (C200) ---------- */
  var BILD = "rb.bild:", TAGE = 7 * 864e5, MARKE = { "/": "rb.", "/kalender/": "ka.", "/familie/": "fa.", "/realcash/": "rc.", "/scan-eingang/": "se." };
  function fach(pfad) { return pfad === "/scan-eingang/" ? sessionStorage : localStorage; }
  function angemeldet(pfad) { return !!MARKE[pfad] && !!localStorage.getItem(MARKE[pfad] + "token"); }
  function schluessel(st) { var l = []; for (var i = 0; i < st.length; i++) if (st.key(i).indexOf(BILD) === 0) l.push(st.key(i)); return l; }
  function aufraeumen(alle) { [localStorage, sessionStorage].forEach(function (st) { schluessel(st).forEach(function (k) {
    if (alle || !angemeldet(k.slice(BILD.length).split("#")[0])) st.removeItem(k); }); }); }
  function hier() { return location.pathname.replace(/index\.html$/, ""); }
  function ersterHash() { var a = document.querySelector(".nav a[href^='#']"); return a ? a.getAttribute("href") : ""; }
  function bildLesen(url) {
    try {
      var u = new URL(url, location.href), st = fach(u.pathname); if (!angemeldet(u.pathname)) return null;
      var o = st.getItem(BILD + u.pathname + (u.pathname === "/" ? "" : u.hash)); if (!o) return null;
      o = JSON.parse(o); return Date.now() - o.zeit < TAGE ? o : null;
    } catch (e) { return null; }
  }
  // Sichtbaren Teil nachbauen: ohne Skripte, Fenster und alles unterhalb des Bildschirms
  function nachbau(q, tief) {
    var t = q.tagName;
    if (/^(SCRIPT|DIALOG|IFRAME|NOSCRIPT|AUDIO|VIDEO|CANVAS|TEMPLATE)$/i.test(t) || q.matches(".rb-blatt,.rb-dunkel,.rb-licht,[role=status]")) return null;   // auch keine kurzen Meldungen
    var k = q.cloneNode(false), c = null;
    if (q !== document.body) {
      c = getComputedStyle(q); if (c.display === "none") return null;
      if (c.position === "fixed" || q.matches(".kopf")) tief = -1e6;   // Kopfzeile bleibt beim Scrollen stehen (C213)
      else if (t !== "OPTION" && q.getBoundingClientRect().top + (tief < -1e5 ? 0 : scrollY) > innerHeight * 1.15) return null;
    }
    if (c && q.matches(".kopf,main,.unten")) { k.style.paddingTop = c.paddingTop; k.style.paddingBottom = c.paddingBottom; }   // Aussparungen des Handys gelten im Rahmen nicht
    if (t === "IMG" && !q.currentSrc.startsWith(location.origin + "/")) k.removeAttribute("src");
    k.removeAttribute("srcset"); k.removeAttribute("autofocus"); k.removeAttribute("id"); if (q.id) k.id = q.id;
    if (daheim && t === "DETAILS") k.removeAttribute("open");   // auf der Startseite ist nach der Rückkehr alles zu (C255)
    if (t === "OPTION") k.toggleAttribute("selected", q.selected);
    if (t === "INPUT" && /checkbox|radio/.test(q.type)) k.toggleAttribute("checked", q.checked);
    if (q.namespaceURI === "http://www.w3.org/2000/svg") { k = q.cloneNode(true); return k; }
    for (var n = q.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) k.appendChild(n.cloneNode()); else if (n.nodeType === 1) { var x = nachbau(n, tief); if (x) k.appendChild(x); }
    }
    return k;
  }
  function merkbar() {
    var m = document.querySelector("main");
    return m && !g && !laeuft && angemeldet(hier()) && !document.hidden && innerWidth < 1000 && !document.querySelector("dialog[open],.gezogen,[data-bild=aus],.login") && !!m.childElementCount
      && !(daheim && document.body.matches(".ansicht-ki,.ansicht-mehr,.sucht")) && ![].some.call(document.querySelectorAll("input[type=search],#rb-suche"), function (f) { return f.value; });
  }
  // Nur Seiten merken, die gerade Wischziel sind: die Startseite nennt den Modulen ihre Ziele
  function wischziele() { try { return JSON.parse(localStorage.getItem("rb.wischziele")) || ["/kalender/#kalender", "/scan-eingang/#post"]; } catch (e) { return []; } }
  function zieleNennen() {
    var l = [1, -1].map(function (r) { var z = ziel(r), u = z && new URL(z.url, location.href); return u && u.origin === location.origin ? u.pathname + u.hash : null; }).filter(Boolean), t = JSON.stringify(l);
    if (localStorage.getItem("rb.wischziele") !== t) localStorage.setItem("rb.wischziele", t);
    [localStorage, sessionStorage].forEach(function (st) { schluessel(st).forEach(function (k) { var n = k.slice(BILD.length); if (n !== "/" && l.indexOf(n) < 0) st.removeItem(k); }); });
  }
  var letztes = "", unten = null;
  function merken() {
    if (!merkbar()) return;
    try {
      var stil = [].map.call(document.querySelectorAll("head style,head link[rel=stylesheet]"), function (e) { return e.tagName === "LINK" ? '<link rel="stylesheet" href="' + e.href.replace(/"/g, "") + '">' : e.outerHTML; }).join("");
      var h = document.documentElement, o = { klasse: h.className.replace(/\brb-\S+/g, ""), stil: h.getAttribute("style") || "", kopf: stil, leib: nachbau(document.body, 0).outerHTML, breite: innerWidth, unten: getComputedStyle(h).getPropertyValue("--unten") ? (unten == null ? unten = untenMass() : unten) : null };
      var pfad = hier(), t = JSON.stringify(o), sorte = pfad + (daheim ? "" : location.hash); if (t.length > 3e5 || sorte + t === letztes) return;
      letztes = sorte + t; t = t.slice(0, -1) + ',"zeit":' + Date.now() + "}";
      var st = fach(pfad), namen = [sorte];
      if (!daheim && (!location.hash || location.hash === ersterHash())) namen = [pfad, pfad + ersterHash()];   // ohne Zusatz öffnet das Modul seinen ersten Bereich
      if (!daheim) { var z = wischziele(); namen = namen.filter(function (n) { return z.indexOf(n) >= 0; }); }
      namen.forEach(function (n) { try { st.setItem(BILD + n, t); } catch (e) { schluessel(st).forEach(function (k) { st.removeItem(k); }); } });   // voll: Bilder weichen den Daten
    } catch (e) {}
  }
  function untenMass() { var d = document.createElement("div"); d.style.cssText = "position:fixed;visibility:hidden;height:env(safe-area-inset-bottom,0px)"; document.body.appendChild(d); var m = d.offsetHeight; d.remove(); return m; }
  function rahmen(url, o) {
    var f = document.createElement("iframe"), h = document.documentElement, u = new URL(url, location.href);
    f.setAttribute("sandbox", "allow-same-origin"); f.tabIndex = -1; f.title = "";   // allow-same-origin nur für die Schriften, Skripte bleiben gesperrt
    f.srcdoc = '<!DOCTYPE html><html lang="de" data-theme="' + (h.getAttribute("data-theme") || "dark") + '"><head><base href="' + u.origin + u.pathname + '"><meta name="viewport" content="width=device-width,initial-scale=1">' + o.kopf
      + "<style>*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}html{overflow:hidden!important;scrollbar-width:none}</style></head>" + o.leib + "</html>";
    f.addEventListener("load", function () { var d = f.contentDocument && f.contentDocument.documentElement; if (d) { d.className = o.klasse; if (o.stil) d.setAttribute("style", o.stil); if (o.unten != null) d.style.setProperty("--unten", o.unten + "px"); f.fertig = true; } });
    return f;
  }
  // Mögliche Ziele im Ruhemoment fertig zeichnen, damit beim Wischen nichts mehr zu tun ist
  var bereit = {};
  function vorbereiten() {
    if (g || laeuft || document.hidden || document.querySelector(".gezogen")) return;
    if (daheim) try { zieleNennen(); } catch (e) {}
    var noetig = {}; [1, -1].forEach(function (r) { var z = ziel(r); if (z) noetig[z.url] = 1; });
    Object.keys(bereit).forEach(function (u) { if (!noetig[u] || (bildLesen(u) || {}).zeit !== bereit[u].zeit || bereit[u].thema !== document.documentElement.getAttribute("data-theme")) { bereit[u].el.remove(); delete bereit[u]; } });
    Object.keys(noetig).forEach(function (u) {
      if (bereit[u]) return; var o = bildLesen(u); if (!o || Math.abs(o.breite - innerWidth) > 40) return;
      var el = document.createElement("div"); el.className = "rb-blatt rb-bereit"; el.setAttribute("aria-hidden", "true"); el.inert = true;
      el.appendChild(rahmen(u, o)); document.body.appendChild(el); bereit[u] = { el: el, zeit: o.zeit, thema: document.documentElement.getAttribute("data-theme") };
    });
  }
  var ruhe = window.requestIdleCallback ? function (f) { requestIdleCallback(f, { timeout: 1500 }); } : function (f) { setTimeout(f, 50); };
  var uhr = 0;
  function spaeter() { clearTimeout(uhr); uhr = setTimeout(function () { ruhe(function () { merken(); vorbereiten(); }); }, 700); }
  function beginnen() {
    aufraeumen(false); spaeter();
    new MutationObserver(function (l) { if (l.some(function (m) { return !(m.target.closest && m.target.closest(".rb-blatt,.rb-dunkel")) && ![].some.call(m.addedNodes, istBlatt) && ![].some.call(m.removedNodes, istBlatt); })) spaeter(); })
      .observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "aria-current"] });
    addEventListener("hashchange", spaeter); addEventListener("resize", spaeter); addEventListener("pageshow", spaeter);
    addEventListener("storage", function (e) { if (e.key && /\.token$/.test(e.key)) aufraeumen(false); spaeter(); });
  }
  function istBlatt(n) { return n.classList && (n.classList.contains("rb-blatt") || n.classList.contains("rb-dunkel")); }
  if (document.body) beginnen(); else document.addEventListener("DOMContentLoaded", beginnen);

  var g = null, blatt = null, dunkel = null, bild = 0, laeuft = false;
  function weg() { cancelAnimationFrame(bild); bild = 0; 
    if (blatt) {
      dunkel.remove();
      if (g && g.z && bereit[g.z.url] && bereit[g.z.url].el === blatt) { blatt.removeAttribute("style"); blatt.classList.add("rb-bereit"); } else blatt.remove();   // fertiges Bild fürs nächste Mal behalten
      spaeter();
    }
    blatt = dunkel = null; g = null; laeuft = false; }
  function bauen(z) {
    dunkel = document.createElement("div"); dunkel.className = "rb-dunkel";
    var b = bereit[z.url];
    if (b && b.el.firstChild.fertig && angemeldet(new URL(z.url, location.href).pathname)) { blatt = b.el; blatt.classList.remove("rb-bereit"); document.body.appendChild(dunkel); return; }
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
    if (window.RB_MANTEL && RB_MANTEL.oeffnen(u.href, weg)) { setTimeout(function () { if (laeuft) weg(); }, 6000); return; }   // Musik spielt weiter (mantel.js)
    if (u.pathname === "/" && !u.hash && window.RB_HEIM) RB_HEIM(true); else location.href = u.href;   // Startseite: vorhandener Eintrag, der Verlauf wächst nicht (C255)
    setTimeout(weg, 6000);   // Seite kam nicht (kein Netz): nicht hinter dem Blatt festhängen
  }
  document.addEventListener("touchend", ende); document.addEventListener("touchcancel", ende);
  addEventListener("pageshow", function (e) { if (e.persisted) weg(); });
  addEventListener("pagereveal", function () { if (blatt) weg(); });
})();
