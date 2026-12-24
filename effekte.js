/* Bedienung, die sich gut anfühlt (C196), im <head> von Startseite und allen Modulen.
   - Antippen: Fläche gibt nach und federt zurück, Lichtpunkt unter dem Finger, kurzes Vibrieren (Android).
   - Modul öffnen: die Seite wächst aus der angetippten Stelle heraus, zurück schrumpft sie dorthin (Chrome 126+, Safari 18.2+;
     ältere Browser wechseln wie bisher).
   - Bereich wechseln: Inhalt gleitet kurz ein, das Symbol im Menü hüpft. „Weniger Bewegung“ am Gerät schaltet alles ab. */
(function () {
  "use strict";
  if (window.RB_EFFEKTE) return; window.RB_EFFEKTE = true;
  var ruhig = matchMedia("(prefers-reduced-motion: reduce)");
  var ZIEL = "button,a.modul,a.eintrag,.nav a,.reiter a,.favoriten a,.treffer a,summary,[role=button],.kt";
  var css = document.createElement("style");
  css.textContent =
    "@media (prefers-reduced-motion:no-preference){"
    + "@view-transition{navigation:auto}"
    + "::view-transition-group(root){animation-duration:.3s}"
    + "::view-transition-old(root),::view-transition-new(root){mix-blend-mode:normal;animation:none}"
    + "html.rb-hin::view-transition-new(root){animation:rb-auf .3s cubic-bezier(.2,.8,.2,1) both}"
    + "html.rb-hin::view-transition-old(root){animation:rb-weg .3s ease-out both}"
    + "html.rb-her::view-transition-old(root){z-index:1;animation:rb-auf .24s cubic-bezier(.5,0,.8,.4) reverse both}"
    + "html.rb-her::view-transition-new(root){animation:rb-weg .24s ease-out reverse both}"
    + "html.rb-blende::view-transition-old(root){z-index:1;animation:rb-aus .2s ease-out both}@keyframes rb-aus{to{opacity:0}}"
    + "@keyframes rb-auf{from{clip-path:circle(5% at var(--rb-x,50%) var(--rb-y,50%));opacity:.3}40%{opacity:1}to{clip-path:circle(150% at var(--rb-x,50%) var(--rb-y,50%))}}"
    + "@keyframes rb-weg{to{transform:scale(.95);opacity:.5}}"
    + ".rb-tipp{scale:.96;transition:scale .08s ease-out}"
    + ".rb-los{transition:scale .32s cubic-bezier(.3,1.7,.5,1)}"
    + ".rb-licht{position:fixed;z-index:2147483000;pointer-events:none;overflow:hidden}"
    + ".rb-licht i{position:absolute;width:20px;height:20px;margin:-10px;border-radius:50%;background:currentColor;opacity:.16;animation:rb-licht .42s ease-out forwards}"
    + "@keyframes rb-licht{to{transform:scale(var(--rb-g,12));opacity:0}}"
    + ".rb-rein{animation:rb-rein .24s cubic-bezier(.2,.8,.2,1)}"
    + "@keyframes rb-rein{from{opacity:.2;translate:0 10px}}"
    + ".rb-huepf svg{animation:rb-huepf .36s cubic-bezier(.3,1.6,.5,1)}"
    + "@keyframes rb-huepf{40%{transform:translateY(-4px) scale(1.12)}}"
    + "#inhalt:empty::before{animation:rb-warten 1.1s ease-in-out infinite alternate}@keyframes rb-warten{to{opacity:.45}}"
    + "}"
    // Solange noch nichts da ist: Platzhalter statt leerer Seite
    + "#inhalt:empty::before{content:'';display:block;height:150px;border-radius:18px;background:var(--flaeche);box-shadow:0 164px 0 var(--flaeche),0 328px 0 var(--flaeche)}"
    + "a,button,summary{-webkit-tap-highlight-color:transparent}";
  document.head.appendChild(css);

  /* Antippen */
  var gedrueckt = null, licht = null, x0 = 0, y0 = 0;
  function loslassen() {
    var z = gedrueckt; gedrueckt = null; if (!z) return;
    z.classList.add("rb-los"); z.classList.remove("rb-tipp");
    setTimeout(function () { z.classList.remove("rb-los"); }, 340);
  }
  function leuchten(z, x, y) {
    var k = z.getBoundingClientRect(), s = getComputedStyle(z);
    if (k.width > innerWidth * 1.1 || k.height > 260) return;
    licht = document.createElement("span"); licht.className = "rb-licht"; licht.setAttribute("aria-hidden", "true");
    licht.style.cssText = "left:" + k.left + "px;top:" + k.top + "px;width:" + k.width + "px;height:" + k.height + "px;border-radius:" + s.borderRadius + ";color:" + s.color + ";--rb-g:" + Math.ceil(k.width / 9);
    licht.innerHTML = '<i style="left:' + (x - k.left) + "px;top:" + (y - k.top) + 'px"></i>';
    // In ein offenes Blatt legen: das liegt über allem anderen
    (z.closest("dialog[open]") || document.body).appendChild(licht);
    setTimeout(function (l) { l.remove(); }, 440, licht);
  }
  document.addEventListener("pointerdown", function (e) {
    if (ruhig.matches || !e.isPrimary || e.button) return;
    var z = e.target.closest && e.target.closest(ZIEL); if (!z || z.disabled) return;
    loslassen(); gedrueckt = z; x0 = e.clientX; y0 = e.clientY;
    z.classList.remove("rb-los"); z.classList.add("rb-tipp");
  }, { passive: true, capture: true });
  addEventListener("pointermove", function (e) { if (gedrueckt && Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 12) loslassen(); }, { passive: true });
  ["pointerup", "pointercancel", "blur"].forEach(function (a) { addEventListener(a, loslassen, { passive: true }); });
  document.addEventListener("click", function (e) {
    var z = e.target.closest && e.target.closest(ZIEL); if (!z || z.disabled) return;
    var k = z.getBoundingClientRect(), mitFinger = e.detail > 0, x = mitFinger ? e.clientX : k.left + k.width / 2, y = mitFinger ? e.clientY : k.top + k.height / 2;
    merken(x, y);
    if (!mitFinger || ruhig.matches || !e.isTrusted) return;
    leuchten(z, x, y);
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (x1) {}
    if (z.matches(".nav a,.reiter a")) { z.classList.add("rb-huepf"); setTimeout(function () { z.classList.remove("rb-huepf"); }, 380); }
  }, true);

  /* Bereich wechseln */
  addEventListener("hashchange", function () {
    if (ruhig.matches) return;
    setTimeout(function () {
      var m = document.querySelector("main"); if (!m || /rein-(links|rechts)/.test(m.className)) return;
      m.classList.remove("rb-rein"); void m.offsetWidth; m.classList.add("rb-rein");
      setTimeout(function () { m.classList.remove("rb-rein"); }, 260);
    }, 0);
  });

  /* Modul öffnen und zurück: gleiche Stelle auf beiden Seiten */
  function merken(x, y) { if (start()) try { sessionStorage.setItem("rb.tipp", JSON.stringify([Math.round(x / innerWidth * 100), Math.round(y / innerHeight * 100)])); } catch (e) {} }
  function start(pfad) { return /^\/(index\.html)?$/.test(pfad || location.pathname); }
  function richten(e, von, nach) {
    var w = document.documentElement, p = null; if (!e.viewTransition) return;
    try { p = JSON.parse(sessionStorage.getItem("rb.tipp")); } catch (x) {}
    w.style.setProperty("--rb-x", (p ? p[0] : 50) + "%"); w.style.setProperty("--rb-y", (p ? p[1] : 50) + "%");
    var gewischt = 0; try { gewischt = Number(sessionStorage.getItem("rb.wisch")); sessionStorage.removeItem("rb.wisch"); } catch (x) {}
    var blende = Date.now() - gewischt < 8000; w.classList.toggle("rb-blende", blende);
    var her = !blende && !start(von) && start(nach); w.classList.toggle("rb-her", her); w.classList.toggle("rb-hin", !blende && !her);
    e.viewTransition.finished.catch(function () {}).then(function () { w.classList.remove("rb-her", "rb-hin", "rb-blende"); });
  }
  // Abgebrochene Übergänge (z. B. sofort weitergetippt) sind kein Fehler
  function still(t) { if (t) [t.ready, t.finished, t.updateCallbackDone].forEach(function (p) { if (p) p.catch(function () {}); }); }
  addEventListener("pageswap", function (e) { still(e.viewTransition); });
  addEventListener("pagereveal", function (e) {
    still(e.viewTransition);
    var a = window.navigation && navigation.activation, von = a && a.from && a.from.url;
    richten(e, von ? new URL(von).pathname : start() ? "/modul/" : "/", location.pathname);
  });
})();
