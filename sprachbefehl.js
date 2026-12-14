/* Rüb-Verbund: Sprachbefehl auf jeder Seite (Mikrofon-Knopf unten links).
   „Milch und Brot auf die Einkaufsliste“ · „Morgen 10 Uhr Zahnarzt für Jana“ · „Steuererklärung erledigt“
   Ablauf: Sprechen (oder tippen) → Vorschau „Verstanden: …“ → Speichern. Gespeichert wird als Datei im Eingang
   des Ziel-Moduls (Format rueb-vorschlag, „sofort“); das Modul übernimmt sie beim nächsten Öffnen ohne Rückfrage.
   Die Module bleiben dadurch getrennt: dieses Skript kennt nur die Eingang-Ordner. */
(function () {
  "use strict";
  if (window.RB_SPRACHE) return;
  var KONTO = { clientId: "d6c8954f-e242-407e-a7d3-45919bc259c7", tenantId: "6340eda6-50c9-41ee-97fc-6651dae5e2a6" };
  var EINGANG = { familie: "Familie App/Eingang", kalender: "Kalender App/Eingang" };
  var MELDUNGEN = "Rüb Cockpit/Meldungen";  // Power Automate schickt jede Datei als Push
  var HUB = new URL("/", location.href).href;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  /* ---------- Verstehen ---------- */
  function gross(s) { s = String(s || "").trim(); return s.charAt(0).toUpperCase() + s.slice(1); }
  function verstehen(text) {
    var t = String(text || "").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "").replace(/^(bitte|hey|ok)\s+/i, "");
    var m;
    // Liste: „Milch und Brot auf die Einkaufsliste (setzen)“ · „Einkaufsliste: Milch, Brot“ · „Schreib Milch auf die Einkaufsliste“
    m = /^(?:(?:schreib|setz|pack|trag)e?\s+)?(.+?)\s+(?:auf|in|zur|zu)\s+(?:die|der|den|meine|unsere|unserer)?\s*([a-zäöüß]+?)-?liste(?:\s+(?:setzen|schreiben|packen|hinzufügen|eintragen))?$/i.exec(t)
      || (function () { var x = /^([a-zäöüß]+?)-?liste:?\s+(.+)$/i.exec(t); return x ? [x[0], x[2], x[1]] : null; })();
    if (m) {
      var liste = gross(m[2].replace(/s$/, "")) || "Einkauf";
      var punkte = m[1].split(/\s*,\s*|\s+und\s+/i).map(gross).filter(Boolean);
      return { art: "liste", liste: liste, punkte: punkte, text: punkte.join(", ") + " → Liste „" + liste + "“" };
    }
    // Zuruf: „Sag Peter, bitte Müll rausbringen“ · „Sag Jana, sie soll morgen das Paket holen“ · „Zuruf an Peter: …“
    m = /^(?:sag(?:e)?|zuruf an|nachricht an)\s+(peter|jana)\b[,:]?\s*(?:(?:er|sie|du)\s+soll(?:st|te)?\s+|dass\s+(?:er|sie)\s+)?(?:bitte\s+)?(.+)$/i.exec(t);
    if (m && m[2]) {
      var an = gross(m[1].toLowerCase()), was = gross(m[2].replace(/\s+soll(?:st|te)?$/i, ""));
      return { art: "zuruf", an: an, sprache: was, text: "Zuruf an " + an + ": „" + was + "“ (wird eine Aufgabe für " + an + ", mit Mitteilung)" };
    }
    // Abhaken: „Steuererklärung erledigt“ · „Hake Müll rausbringen ab“
    m = /^(?:die\s+|der\s+|das\s+)?(.+?)\s+(?:ist\s+|sind\s+)?(?:erledigt|abhaken|abgehakt|fertig|gemacht)$/i.exec(t) || /^hak(?:e)?\s+(.+?)\s+ab$/i.exec(t);
    if (m) return { art: "abhaken", titel: m[1], text: "„" + m[1] + "“ abhaken (Aufgaben, Listen, Routinen)" };
    // sonst: Eintrag im Kalender (Datum, Uhrzeit, Person liest der Kalender wie bei der Schnelleingabe)
    if (!t) return null;
    return { art: "eintrag", sprache: t, text: "Neuer Eintrag: „" + t + "“ (Kalender liest Datum, Uhrzeit, Person)" };
  }

  /* ---------- Anmeldung: vorhandene Anmeldung eines Moduls mit Schreibrecht nutzen ---------- */
  var PRAEFIXE = ["fa.", "ka.", "se."];
  function lies(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function token(nur) {
    var gueltig = (nur || PRAEFIXE).map(function (p) { return [p, lies(p + "token")]; }).filter(function (x) { return x[1]; });
    var frisch = gueltig.filter(function (x) { return x[1].access && Date.now() < x[1].ablauf; })[0];
    if (frisch) return Promise.resolve(frisch[1].access);
    var mitRefresh = gueltig.filter(function (x) { return x[1].refresh; })[0];
    if (!mitRefresh) return Promise.reject(new Error("Bitte einmal Kalender oder Familie öffnen und anmelden."));
    var body = new URLSearchParams({ client_id: KONTO.clientId, grant_type: "refresh_token", refresh_token: mitRefresh[1].refresh, scope: "openid profile offline_access Files.ReadWrite" });
    return fetch("https://login.microsoftonline.com/" + KONTO.tenantId + "/oauth2/v2.0/token", { method: "POST", body: body })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (!j.access_token) throw new Error("Anmeldung abgelaufen. Bitte ein Modul öffnen und neu anmelden.");
        var alt = mitRefresh[1];
        localStorage.setItem(mitRefresh[0] + "token", JSON.stringify(Object.assign({}, alt, { access: j.access_token, refresh: j.refresh_token || alt.refresh, ablauf: Date.now() + (j.expires_in - 60) * 1000 })));
        return j.access_token;
      });
  }
  function ablegen(ordner, inhalt) {
    return token().then(function (tok) {
      var pfad = ((window.ORDNER ? ORDNER.pfad(ordner) : ordner) + "/" + new Date().toISOString().replace(/[:.]/g, "-") + " Sprache.json").split("/").map(encodeURIComponent).join("/");
      return fetch("https://graph.microsoft.com/v1.0/me/drive/root:/" + pfad + ":/content", {
        method: "PUT", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify(inhalt),
      }).then(function (r) { if (!r.ok) throw new Error("Speichern im OneDrive fehlgeschlagen (" + r.status + ")"); });
    });
  }
  function wer() { return lies("ka.ich") || lies("fa.ich") || lies("rb.person") || ""; }
  function ausfuehren(b) {
    var basis = { format: "rueb-vorschlag", version: 1, von: wer() || "Sprache", sofort: true, titel: "Sprachbefehl" };
    if (b.art === "liste") return ablegen(EINGANG.familie, Object.assign(basis, { sammlung: "punkte", liste: b.liste, eintraege: b.punkte.map(function (p) { return { text: p }; }) }));
    if (b.art === "abhaken") { var x = Object.assign(basis, { sammlung: "abhaken", eintraege: [{ titel: b.titel }] }); return Promise.all([ablegen(EINGANG.kalender, x), ablegen(EINGANG.familie, x)]); }
    if (b.art === "zuruf") {
      // Mitteilung sofort (nicht erst, wenn der Kalender geöffnet wird); der Kalender meldet dann nicht noch einmal
      var von = wer(), selbst = von === b.an;
      var meldung = selbst ? Promise.resolve() : ablegen(MELDUNGEN, { format: "rueb-meldung", version: 1, an: b.an, von: von || "?", text: "Zuruf von " + (von || "?") + ": " + b.sprache, link: HUB + "kalender/#aufgaben", zeit: new Date().toISOString() }).catch(function () { selbst = true; });
      return meldung.then(function () { return ablegen(EINGANG.kalender, Object.assign(basis, { titel: "Zuruf", sammlung: "eintraege", eintraege: [{ sprache: b.sprache, person: b.an, von: von, zuruf: true, gemeldet: !selbst }] })); });
    }
    return ablegen(EINGANG.kalender, Object.assign(basis, { sammlung: "eintraege", eintraege: [{ sprache: b.sprache }] }));
  }

  /* ---------- Oberfläche ---------- */
  var css = document.createElement("style");
  css.textContent = [
    "#rb-mikro{position:fixed;left:16px;bottom:calc(var(--nav-h,0px) + env(safe-area-inset-bottom,0px) + 16px);z-index:50;width:56px;height:56px;border-radius:50%;border:1px solid var(--linie,#444);background:var(--flaeche-2,#2a2a2a);color:var(--text,#f2f2ef);box-shadow:0 4px 16px rgba(0,0,0,.35);display:grid;place-items:center;cursor:pointer}",
    "#rb-mikro svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}",
    "#rb-sprache{border:0;border-radius:18px;padding:0;width:min(520px,calc(100vw - 24px));background:#1c1c1c;color:#f2f2ef;font:16px/1.4 system-ui,sans-serif}",
    "#rb-sprache::backdrop{background:rgba(0,0,0,.55)}",
    "#rb-sprache form{padding:18px}#rb-sprache h2{margin:0 0 10px;font-size:18px}",
    "#rb-sprache textarea{width:100%;min-height:70px;box-sizing:border-box;border-radius:12px;border:1px solid #444;background:#111;color:inherit;font:inherit;padding:10px}",
    "#rb-sprache .rb-vers{margin:12px 0;padding:12px;border-radius:12px;background:#262626;min-height:22px}",
    "#rb-sprache .rb-hinweis{color:#aaa;font-size:13px;margin:6px 0 0}",
    "#rb-sprache .rb-leiste{display:flex;gap:8px;margin-top:12px}#rb-sprache .rb-leiste button{flex:1 1 0;min-height:48px;border-radius:12px;border:1px solid #444;background:#262626;color:inherit;font:600 16px system-ui,sans-serif}",
    "#rb-sprache .rb-leiste .rb-ok{background:#f2f2ef;color:#111;border:0}#rb-sprache .rb-an{outline:2px solid #e5484d}",
  ].join("");
  document.head.appendChild(css);

  var knopf = document.createElement("button");
  knopf.type = "button"; knopf.id = "rb-mikro"; knopf.setAttribute("aria-label", "Sprachbefehl");
  knopf.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
  var dlg = document.createElement("dialog");
  dlg.id = "rb-sprache";
  dlg.innerHTML = '<form method="dialog"><h2>Was soll ich tun?</h2>' +
    '<textarea id="rb-text" placeholder="z. B. Milch und Brot auf die Einkaufsliste"></textarea>' +
    '<div class="rb-vers" id="rb-vers" aria-live="polite"></div>' +
    '<p class="rb-hinweis">Beispiele: „Morgen 10 Uhr Zahnarzt für Jana“ · „Sag Peter, bitte Müll rausbringen“ · „Batterien auf die Einkaufsliste“</p>' +
    '<div class="rb-leiste"><button type="button" id="rb-zu">Abbrechen</button><button type="button" id="rb-nochmal">Nochmal</button><button type="button" class="rb-ok" id="rb-ok">Speichern</button></div></form>';
  function einbauen() { document.body.appendChild(knopf); document.body.appendChild(dlg); }
  if (document.body) einbauen(); else document.addEventListener("DOMContentLoaded", einbauen);

  var feld = function () { return dlg.querySelector("#rb-text"); };
  var befehl = null, erkennung = null;
  function zeigen() {
    befehl = verstehen(feld().value);
    dlg.querySelector("#rb-vers").textContent = befehl ? "Verstanden: " + befehl.text : "…";
    dlg.querySelector("#rb-ok").disabled = !befehl;
  }
  function hoeren() {
    if (!SR) { dlg.querySelector("#rb-vers").textContent = "Spracheingabe gibt es in diesem Browser nicht – bitte tippen."; return; }
    try { if (erkennung) erkennung.abort(); } catch (e) {}
    erkennung = new SR();
    erkennung.lang = "de-DE"; erkennung.interimResults = true; erkennung.maxAlternatives = 1;
    knopf.classList.add("rb-an"); dlg.querySelector("#rb-vers").textContent = "Ich höre zu …";
    erkennung.onresult = function (e) { var t = ""; for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; feld().value = t; zeigen(); };
    erkennung.onerror = function (e) { dlg.querySelector("#rb-vers").textContent = e.error === "not-allowed" ? "Mikrofon nicht erlaubt – bitte in den Einstellungen freigeben oder tippen." : "Nicht verstanden – bitte nochmal oder tippen."; };
    erkennung.onend = function () { knopf.classList.remove("rb-an"); };
    try { erkennung.start(); } catch (e) {}
  }
  knopf.addEventListener("click", function () { feld().value = ""; zeigen(); dlg.showModal(); hoeren(); });
  dlg.addEventListener("input", zeigen);
  dlg.addEventListener("close", function () { try { erkennung && erkennung.abort(); } catch (e) {} });
  dlg.querySelector("#rb-zu").addEventListener("click", function () { dlg.close(); });
  dlg.querySelector("#rb-nochmal").addEventListener("click", function () { feld().value = ""; zeigen(); hoeren(); });
  dlg.querySelector("#rb-ok").addEventListener("click", function () {
    if (!befehl) return;
    var b = befehl, ok = dlg.querySelector("#rb-ok");
    ok.disabled = true; ok.textContent = "Speichert …";
    ausfuehren(b).then(function () {
      dlg.close(); melden("Gespeichert: " + b.text + (b.art === "liste" ? "" : ""));
      document.dispatchEvent(new CustomEvent("rb-sprachbefehl", { detail: b }));
    }, function (err) { dlg.querySelector("#rb-vers").textContent = err.message || String(err); })
      .then(function () { ok.disabled = false; ok.textContent = "Speichern"; });
  });
  function melden(t) {
    var m = document.createElement("div");
    m.textContent = t; m.setAttribute("role", "status");
    m.style.cssText = "position:fixed;left:12px;right:12px;bottom:calc(var(--nav-h,0px) + 84px);z-index:9998;padding:12px 16px;border-radius:12px;background:#f2f2ef;color:#111;font:500 15px system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35)";
    document.body.appendChild(m); setTimeout(function () { m.remove(); }, 3500);
  }
  if (location.hash === "#befehl") { history.replaceState(history.state, "", location.pathname); setTimeout(function () { knopf.click(); }, 300); }
  function abhaken(id, titel) {
    return ablegen(EINGANG.kalender, { format: "rueb-vorschlag", version: 1, von: wer() || "Startseite", sofort: true, titel: "Abgehakt auf der Startseite", sammlung: "abhaken", eintraege: [{ id: id, titel: titel }] });
  }
  window.RB_SPRACHE = { verstehen: verstehen, token: token, abhaken: abhaken };
})();
