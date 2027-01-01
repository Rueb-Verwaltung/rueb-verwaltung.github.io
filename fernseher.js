/* Fernseher (C211): Fotos und Videos aus dem Betrachter (medien.js) auf dem Fernseher zeigen, das Handy ist die Fernbedienung.
   Der Fernseher öffnet /tv/ im eigenen Browser und zeigt einen Code; gekoppelt wird über /tv/kopplung.js.
   Das Handy lädt die Datei stückweise aus OneDrive und reicht sie direkt weiter. Die Anmeldung bleibt auf dem Handy.
   Gezeigt wird nur, was in der Großansicht offen ist. Die Verbindung hält, solange die Startseite offen ist.
   Braucht AUTH.token(), RB_LADEN (laden.js) und RB_KOPPLUNG. */
(function () {
  const K = window.RB_KOPPLUNG, MB = 1048576, STUECK = 2 * MB, VORAUS = 2, PAKET = 60000, STAU = MB;
  const TYPEN = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/mp4", webm: "video/webm", mkv: "video/x-matroska", "3gp": "video/3gpp" };
  const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const endung = (x) => (/\.([a-z0-9]+)$/i.exec(x.name) || [])[1]?.toLowerCase() || "";
  let V = null, jetzt = null, nr = 0, versuch = 0, wach = null, D = null;   // V { pc, steuer, daten, kette }, jetzt { nr, lesen, stand }
  const hoerer = new Set(), verbunden = () => !!V?.bereit;
  const wechsel = () => { for (const f of hoerer) f(verbunden()); if (D) malen(); };

  /* ---------- Verbinden ---------- */
  async function verbinden(code) {
    const v = ++versuch; trennen(true); const abbruch = () => { if (v !== versuch) throw Object.assign(new Error(), { abgebrochen: true }); };
    const token = async () => { const t = await AUTH.token(); if (!t) throw new Error("Bitte zuerst auf der Startseite anmelden."); return t; };
    const erstes = await token(), raum = await K.raum(code); abbruch();
    const pc = new RTCPeerConnection(K.NETZ), n = { pc, steuer: pc.createDataChannel("steuer"), daten: pc.createDataChannel("daten"), kette: Promise.resolve(), bereit: false };
    V = n; n.daten.binaryType = "arraybuffer"; n.daten.bufferedAmountLowThreshold = STAU / 2;
    const weg = () => { if (V === n) trennen(); };
    pc.onconnectionstatechange = () => { if (/failed|closed/.test(pc.connectionState)) weg(); };
    n.steuer.onclose = n.daten.onclose = weg;
    const fertig = new Promise((ok) => { n.steuer.onmessage = (e) => { const b = JSON.parse(e.data); if (b.t === "bereit") ok(); else if (V === n) empfangen(n, b); }; });
    try {
      await pc.setLocalDescription(await pc.createOffer()); await K.legen("angebot", raum, await K.beschreibung(pc), erstes); abbruch();
      let antwort = ""; const ende = Date.now() + 30e3;
      while (!antwort) {
        if (Date.now() > ende) throw new Error("Der Fernseher antwortet nicht. Stimmt der Code, und ist er dort noch zu sehen?");
        await K.warten(1000); abbruch(); antwort = await K.holen("antwort", raum, await token()); abbruch();
      }
      await pc.setRemoteDescription(JSON.parse(antwort));
      if (!(await Promise.race([fertig.then(() => true), K.warten(25e3)]))) throw new Error("Keine direkte Verbindung möglich. Handy und Fernseher müssen im selben WLAN sein, nicht im Gastnetz.");
      abbruch(); n.bereit = true; wachBleiben(); wechsel();
    } catch (e) {
      if (V === n) trennen(true);
      if (e.status === 401 || e.status === 404 || e.status === 503) throw new Error("Die Fernseher-Verbindung ist noch nicht eingerichtet.");
      throw e;
    }
  }
  function trennen(still) {
    const v = V; V = null; jetzt = null; wach?.release().catch(() => {}); wach = null; if (!v) return;
    if (v.steuer.readyState === "open") v.steuer.send('{"t":"ende"}');
    v.steuer.onclose = v.daten.onclose = v.pc.onconnectionstatechange = null; setTimeout(() => v.pc.close(), 200);
    if (v.bereit) { v.bereit = false; if (!still) wechsel(); }
  }
  const senden = (o) => { if (verbunden() && V.steuer.readyState === "open") V.steuer.send(JSON.stringify(o)); };
  // Geht der Bildschirm aus, hält Android die Seite an und der Fernseher bekommt nichts mehr
  const wachBleiben = () => { if (verbunden() && !document.hidden) navigator.wakeLock?.request("screen").then((w) => { if (verbunden()) wach = w; else w.release(); }, () => {}); };
  document.addEventListener("visibilitychange", wachBleiben);

  /* ---------- Dateien lesen und weiterreichen ---------- */
  const ausBlob = (b, typ) => ({ ganz: b.size, typ: b.type || typ, lesen: async (von, bis) => b.slice(von, bis).arrayBuffer() });
  // Fotos: Fassung in Fernsehergröße (macht auch HEIC anzeigbar), sonst das Original
  async function foto(x, h) {
    if (!x.id) return ausBlob(await RB_LADEN.lesen(await fetch(await h.adresse(x))), "image/jpeg");
    if (endung(x) !== "gif") for (const g of ["c3840x2160", "c2048x2048"]) try { return ausBlob(await RB_LADEN.bild(x.id, g), "image/jpeg"); } catch (e) { if (e.anmelden) throw e; }
    return ausBlob(await RB_LADEN.lesen(await RB_LADEN.datei(x)), "image/jpeg");
  }
  async function film(x, h) {
    const typ = TYPEN[endung(x)] || "video/mp4";
    if (!x.id) return { ...ausBlob(await RB_LADEN.lesen(await fetch(await h.adresse(x))), typ), typ };
    const ganz = x.size || (await h.angaben(x)).groesse;
    async function lesen(von, bis) {
      for (let i = 0; ; i++) try {
        // Nur die Kennung: Eine alte Adresse aus der Liste ist im langen Film längst abgelaufen, laden.js holt bei Bedarf eine frische
        const r = await RB_LADEN.datei({ id: x.id }, { bereich: `bytes=${von}-${bis - 1}` });
        if (r.status !== 206) { r.body?.cancel().catch(() => {}); throw new Error(r.ok ? "Kein Teilabruf" : "OneDrive " + r.status); }
        const d = await r.arrayBuffer(); if (d.byteLength !== bis - von) throw new Error("Unvollständig"); return d;
      } catch (e) { if (i === 2 || e.anmelden) throw e; await K.warten(500 * (i + 1)); }
    }
    return { ganz, typ, lesen };
  }
  // Ein Teilstück, die nächsten werden schon vorgeladen
  function stueck(j, q, von) {
    const hol = (a) => {
      if (a >= q.ganz) return null;
      if (!j.lager.has(a)) { const p = q.lesen(a, Math.min(a + STUECK, q.ganz)); p.catch(() => j.lager.delete(a)); j.lager.set(a, p); }
      return j.lager.get(a);
    };
    const p = hol(von); for (let i = 1; i <= VORAUS; i++) hol(von + i * STUECK);
    for (const a of j.lager.keys()) if (a < von || a > von + VORAUS * STUECK) j.lager.delete(a);
    return p;
  }
  async function liefern(v, b) {
    const j = jetzt; let kopf = { id: b.id, fehler: "abgelöst" }, daten = null;
    if (j && j.nr === b.nr) try {
      const q = await j.quelle; if (b.von >= q.ganz) throw new Error("Ende der Datei");
      daten = await stueck(j, q, b.von); kopf = { id: b.id, von: b.von, laenge: daten.byteLength, ganz: q.ganz, typ: q.typ };
    } catch (e) { kopf = { id: b.id, fehler: e.message || "Fehler" }; }
    // Kopf und Bytes eines Stücks gehören zusammen, deshalb nacheinander
    v.kette = v.kette.then(async () => {
      if (V !== v || v.daten.readyState !== "open") return;
      if (daten && jetzt !== j) { daten = null; kopf = { id: b.id, fehler: "abgelöst" }; }
      v.daten.send(JSON.stringify(kopf));
      for (let o = 0; daten && o < daten.byteLength; o += PAKET) {
        while (v.daten.bufferedAmount > STAU) { await new Promise((f) => { const u = setTimeout(f, 1000); v.daten.onbufferedamountlow = () => { clearTimeout(u); f(); }; }); if (v.daten.readyState !== "open") return; }
        v.daten.send(new Uint8Array(daten, o, Math.min(PAKET, daten.byteLength - o)));
      }
    }).catch(() => {});
  }
  function empfangen(v, b) {
    if (b.t === "hole") { if (jetzt && b.nr === jetzt.nr) jetzt.laedt(); liefern(v, b); }
    else if (b.t === "stand" && jetzt && b.nr === jetzt.nr) jetzt.stand(b);
  }

  /* x auf den Fernseher bringen. h = { api, angaben, adresse } aus medien.js, stand(b) meldet { zeit, dauer, laeuft, ende, fehler }, laedt() jeden Abruf eines Teilstücks (C252) */
  function zeigen(x, h, { video, ab = 0, stand = () => {}, laedt = () => {} } = {}) {
    if (!verbunden()) return;
    const j = jetzt = { nr: ++nr, stand, laedt, lager: new Map(), quelle: null };
    j.quelle = (video ? film : foto)(x, h); j.quelle.catch((e) => { if (jetzt === j) stand({ fehler: e.offline || navigator.onLine === false ? "Keine Verbindung zum Internet." : "Die Datei ist gerade nicht abrufbar." }); });
    senden({ t: "zeigen", nr: j.nr, art: video ? "video" : "bild", ab });
  }
  function leeren() { if (jetzt) { jetzt = null; senden({ t: "leer" }); } }

  /* ---------- Fenster „Fernseher“ ---------- */
  function stil() {
    if (document.getElementById("fs-stil")) return;
    const st = document.createElement("style"); st.id = "fs-stil";
    st.textContent = `
      .fs { width: min(100% - 24px, 480px); max-height: calc(100% - 24px); box-sizing: border-box; margin: auto auto max(12px, env(safe-area-inset-bottom)); padding: 18px; overflow: auto; border: 1px solid var(--linie); border-radius: 18px; background: var(--flaeche); color: var(--text); font-size: 16px; line-height: 1.45; }
      .fs::backdrop { background: rgba(0,0,0,.6); }
      .fs h2 { margin: 0 0 8px; font-size: 19px; } .fs p { margin: 0 0 12px; } .fs ol { margin: 0 0 14px; padding-left: 22px; } .fs li { margin: 0 0 6px; }
      .fs b { overflow-wrap: anywhere; }
      .fs label { display: block; margin: 0 0 6px; font-weight: 600; }
      .fs input { width: 100%; box-sizing: border-box; min-height: 52px; padding: 0 14px; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche-2); color: var(--text); font: 600 22px ui-monospace, Consolas, monospace; letter-spacing: .08em; text-transform: uppercase; }
      .fs button { width: 100%; min-height: 50px; margin-top: 10px; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche-2); color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
      .fs button.haupt { background: var(--akzent); color: var(--auf-akzent, var(--grund)); }
      .fs button:disabled { opacity: .5; } .fs video { width: 100%; border-radius: 12px; background: #000; }
      .fs .meldung { margin: 10px 0 0; } .fs .meldung:empty { display: none; }`;
    document.head.appendChild(st);
  }
  let kamera = null; const kameraAus = () => { kamera?.getTracks().forEach((t) => t.stop()); kamera = null; };
  function malen(text = "") {
    const d = D; kameraAus();
    if (verbunden()) {
      d.innerHTML = `<h2>Fernseher verbunden</h2><p>Jedes Foto und Video, das Sie hier groß öffnen, erscheint auf dem Fernseher. Bitte das Handy eingeschaltet und die App offen lassen.</p>
        <button type="button" class="haupt" data-zu>Weiter</button><button type="button" data-trennen>Verbindung trennen</button>`;
      d.querySelector("[data-trennen]").addEventListener("click", () => { trennen(); d.close(); });
    } else {
      d.innerHTML = `<h2>Auf dem Fernseher zeigen</h2><ol><li>Am Fernseher den Internet-Browser öffnen: <b>${escH(location.host)}/tv</b></li><li>Dort „Start“ drücken.</li><li>Den angezeigten Code hier eingeben${"BarcodeDetector" in window ? " oder scannen" : ""}.</li></ol>
        <form><label for="fs-code">Code vom Fernseher</label><input id="fs-code" data-kein-diktat autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="11" enterkeyhint="go">
        <p class="meldung" role="status">${escH(text)}</p><button class="haupt">Verbinden</button></form>
        ${"BarcodeDetector" in window ? '<button type="button" data-scan>Code scannen</button>' : ""}<button type="button" data-zu>Abbrechen</button>`;
      const f = d.querySelector("form"), e = d.querySelector("input"), m = d.querySelector(".meldung");
      f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const code = K.codeRein(e.value); if (!code) { m.textContent = "Der Code hat acht Zeichen, zum Beispiel ABCD-2345."; e.focus(); return; }
        const k = f.querySelector("button"); k.disabled = true; m.textContent = "Wird verbunden …";
        try { await verbinden(code); } catch (x) { if (!x.abgebrochen && D === d) { k.disabled = false; m.textContent = x.message; } }
      });
      d.querySelector("[data-scan]")?.addEventListener("click", () => scannen(d, e, f, m));
    }
    d.querySelector("[data-zu]").addEventListener("click", () => d.close());
  }
  async function scannen(d, e, f, m) {
    try {
      kamera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }); if (D !== d) return kameraAus();
      const v = document.createElement("video"); v.muted = v.playsInline = true; v.srcObject = kamera; f.before(v); await v.play();
      const leser = new BarcodeDetector({ formats: ["qr_code"] });
      for (const s = kamera; kamera === s; await K.warten(250)) {
        const c = K.codeRein((/#fernseher\/([\w-]+)$/.exec((await leser.detect(v).catch(() => []))[0]?.rawValue || "") || [])[1]);
        if (c) { kameraAus(); v.remove(); e.value = K.codeSchoen(c); f.requestSubmit(); }
      }
    } catch { kameraAus(); m.textContent = "Die Kamera ist nicht verfügbar. Bitte den Code eintippen."; }
  }
  function oeffnen(code = "") {
    stil(); if (D) return;
    const d = D = document.createElement("dialog"); d.className = "fs"; d.setAttribute("aria-label", "Fernseher");
    d.addEventListener("close", () => { if (D !== d) return; D = null; kameraAus(); if (!verbunden()) { versuch++; trennen(true); } d.remove(); });
    document.body.appendChild(d); malen(code ? "Steht dieser Code auf Ihrem Fernseher? Dann „Verbinden“ tippen." : ""); if (code && !verbunden()) d.querySelector("input").value = K.codeSchoen(code);
    d.showModal();
  }
  // QR-Bild mit der Handykamera gescannt. Nie von selbst verbinden: Der Link könnte von jemand anderem stammen
  function ausAdresse() {
    const m = /^#fernseher(?:\/([\w-]+))?$/.exec(location.hash); if (!m) return;
    history.replaceState(null, "", "#dateien"); window.RB_MEDIEN?.oeffnen(); oeffnen(K.codeRein(m[1]));
  }
  addEventListener("hashchange", ausAdresse); addEventListener("DOMContentLoaded", ausAdresse);
  addEventListener("pagehide", (e) => { if (!e.persisted) trennen(true); });
  window.RB_FERNSEHER = { oeffnen: () => oeffnen(), verbunden, trennen, zeigen, leeren, senden, beiWechsel: (f) => hoerer.add(f) };
})();