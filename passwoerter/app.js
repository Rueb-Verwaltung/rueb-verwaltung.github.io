/* Passwörter – Oberfläche. Alle Inhalte werden als Text gesetzt (kein innerHTML).
   Bewusst ohne gemeinsam.js und sprachbefehl.js: kein Diktat (Sprache ginge an den Browser-Anbieter), kein fremder Zugriff.
   Sperren heißt: Seite neu laden. Damit sind Hauptpasswort und Einträge sicher aus dem Speicher der Seite. */
"use strict";
(function () {
  if (window.top !== window.self) { document.body.replaceChildren(); return; }   // nie in fremde Seiten einbetten
  const RUHE = 5 * 60e3, HINTERGRUND = 2 * 60e3, ABLAGE = 45e3;
  const $ = (s, w = document) => w.querySelector(s);
  function h(name, attr = {}, ...kinder) {
    const e = document.createElement(name);
    for (const [k, v] of Object.entries(attr || {})) {
      if (v === false || v == null) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "value") e.value = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    e.append(...kinder.flat(Infinity).filter((k) => k != null && k !== false));
    return e;
  }
  function bild(id) {
    const N = "http://www.w3.org/2000/svg", s = document.createElementNS(N, "svg"), u = document.createElementNS(N, "use");
    s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#i-" + id); s.append(u); return s;
  }
  const inhalt = $("#inhalt"), unten = $("#unten"), dlg = $("#dlg");
  let ansicht = "alle", such = "", bereich = "";

  let mt;
  function melden(text, schlimm) {
    const m = $("#meldung"); m.textContent = text; m.className = "meldung an" + (schlimm ? " fehler" : "");
    clearTimeout(mt); mt = setTimeout(() => { m.className = "meldung"; }, schlimm ? 8000 : 3500);
  }
  // Während der Arbeit alle Knöpfe im Blatt sperren, damit nichts dazwischenkommt; Fehler anzeigen
  let arbeitet = false;
  async function tun(knopf, arbeit, text = "Bitte warten …") {
    const alt = knopf.textContent, k = [...new Set([knopf, ...dlg.querySelectorAll("button, input, select, textarea")])].filter((x) => !x.disabled);
    k.forEach((x) => { x.disabled = true; }); knopf.textContent = text; arbeitet = true;
    try { return await arbeit(); }
    catch (e) { fehlerZeigen(e); return undefined; }
    finally { arbeitet = false; k.forEach((x) => { x.disabled = false; }); knopf.textContent = alt; }
  }
  function fehlerZeigen(e) {
    const text = e instanceof TypeError ? "Keine Verbindung." : e.message || "Unbekannter Fehler";
    const ort = dlg.open ? $(".grund", dlg) : $(".grund", inhalt);
    if (ort) { ort.textContent = text; ort.hidden = false; } else melden(text, true);
  }

  /* ---------- Sperre ---------- */
  let zuletzt = Date.now(), verdecktSeit = 0, sperrt = false, entwurf = null;   // entwurf: liefert ungespeicherte Eingaben des offenen Formulars
  const verdecken = (an) => { document.documentElement.classList.toggle("verdeckt", an); $("#vorhang").hidden = !an; };
  async function sperren(grund) {
    if (sperrt) return; sperrt = true; verdecken(true);
    // Laufendes Speichern abwarten und offene Eingaben als eigenen Eintrag „Entwurf“ sichern, höchstens 60 Sekunden
    const arbeit = (async () => {
      await TRESOR.fertig(); await new Promise((r) => setTimeout(r, 50));
      const w = entwurf && entwurf();
      if (w) await TRESOR.anlegenEintrag(TRESOR.neueId(), w).then(() => { grund += ` Ihre offene Eingabe liegt im Tresor als „${w.titel}“.`; }, () => { grund += " Ihre offene Eingabe konnte nicht gespeichert werden."; });
    })();
    await Promise.race([arbeit, new Promise((r) => setTimeout(r, 60e3))]);
    try { sessionStorage.setItem("pw.hinweis", grund); } catch {}
    location.reload();
  }
  function wache() {   // Ergebnis true = wird gesperrt
    if (sperrt) return true;
    if (!TRESOR.offen()) return false;
    if (Date.now() - zuletzt > RUHE) sperren("Nach 5 Minuten ohne Eingabe gesperrt.");
    else if (verdecktSeit && Date.now() - verdecktSeit > HINTERGRUND) sperren("Im Hintergrund gesperrt.");
    return sperrt;
  }
  setInterval(wache, 5000);
  for (const a of ["pointerdown", "keydown", "input", "scroll"]) document.addEventListener(a, () => { if (!wache()) zuletzt = Date.now(); }, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {   // Vorschaubild im App-Wechsler verdecken, Aufgedecktes wieder verbergen
      verdecktSeit = Date.now(); if (!TRESOR.offen()) return;
      verdecken(true);
      for (const x of dlg.querySelectorAll(".geheim")) x.textContent = PUNKTE;
      for (const x of dlg.querySelectorAll("[data-maske]")) maskieren(x, true);
      return;
    }
    if (wache()) return;
    verdecktSeit = 0; verdecken(false); ablageLeeren();
  });
  window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });

  /* ---------- Zwischenablage ---------- */
  let ablageBis = 0;
  async function kopieren(wert, was, geheim) {
    try { await navigator.clipboard.writeText(wert); } catch { melden("Kopieren nicht erlaubt. Bitte anzeigen und von Hand kopieren.", true); return; }
    if (geheim) { ablageBis = Date.now() + ABLAGE; setTimeout(ablageLeeren, ABLAGE + 100); }
    melden(`${was} kopiert`);
  }
  // Leeren klappt nur, solange die App offen ist; Browser erlauben es im Hintergrund nicht
  function ablageLeeren() { if (ablageBis && Date.now() >= ablageBis && !document.hidden) navigator.clipboard.writeText("").then(() => { ablageBis = 0; }, () => {}); }

  /* ---------- Blätter ---------- */
  function blatt(titel, teile, knoepfe, absenden) {
    const grund = h("p", { class: "grund", role: "alert", hidden: true });
    const form = h("form", { class: "blatt-form", autocomplete: "off", onsubmit: (e) => { e.preventDefault(); grund.hidden = true; absenden && absenden(); } },
      h("div", { class: "blatt-titel" }, h("h2", { id: "dlg-titel" }, titel)), h("div", { class: "blatt-inhalt" }, teile), grund, h("div", { class: "blatt-leiste" }, knoepfe));
    dlg.replaceChildren(form); entwurf = null;
    if (!dlg.open) { dlg.showModal(); history.pushState({ blatt: true }, ""); }
    $(".blatt-inhalt", dlg).scrollTop = 0;
    return form;
  }
  const zu = () => { if (dlg.open) dlg.close(); };
  dlg.addEventListener("cancel", (e) => { if (arbeitet) e.preventDefault(); });
  let zurueck = false;
  dlg.addEventListener("close", () => { dlg.replaceChildren(); entwurf = null; if (!zurueck && history.state?.blatt) history.back(); zurueck = false; });
  window.addEventListener("popstate", () => {
    if (!dlg.open) return;
    if (arbeitet) { history.pushState({ blatt: true }, ""); return; }
    zurueck = true; dlg.close();
  });
  const knopf = (text, onclick, art = "") => h("button", { type: "button", class: "knopf " + art, onclick }, text);
  const senden = (text) => h("button", { type: "submit", class: "knopf primaer" }, text);
  // Eingabefeld ohne Rechtschreibprüfung und Autokorrektur: Beides kann Text an den Hersteller schicken
  const eingabe = (id, attr = {}) => h("input", { id, type: "text", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", "data-1p-ignore": true, "data-bwignore": true, ...attr });
  const feld = (text, el, ...dazu) => h("div", { class: "feld" }, h("label", { for: el.id }, text), el, ...dazu);
  const symbolKnopf = (b, text, onclick) => h("button", { type: "button", class: "sk", "aria-label": text, title: text, onclick }, bild(b));
  const PUNKTE = "••••••••";
  // Felder der Einträge: Textfeld mit Punkten statt type=password, sonst bietet der Browser an, jedes Passwort bei sich zu speichern.
  // Das Hauptpasswort bleibt type=password (Tastatur lernt nicht mit).
  const verborgen = (el) => (el.dataset.maske === "stil" ? el.classList.contains("maske") : el.type === "password");
  function maskieren(el, an) { if (el.dataset.maske === "stil") el.classList.toggle("maske", an); else el.type = an ? "password" : "text"; }
  const zeigeKnopf = (el) => { el.dataset.maske ||= "typ"; return symbolKnopf("auge", "Anzeigen oder verbergen", () => maskieren(el, !verborgen(el))); };
  const webadresse = (u) => { try { const a = new URL(/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : "https://" + u); return /^https?:$/.test(a.protocol) ? a.href : ""; } catch { return ""; } };
  const tag = (d) => (d ? new Date(d).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");

  /* ---------- Start: Anmelden, Anlegen, Öffnen ---------- */
  function hinweisLesen() { try { const t = sessionStorage.getItem("pw.hinweis"); sessionStorage.removeItem("pw.hinweis"); return t; } catch { return null; } }
  const grundfeld = () => h("p", { class: "grund", role: "alert", hidden: true });
  async function start() {
    const hinweis = hinweisLesen();
    try { const l = await TRESOR.lage();
      if (l === "da") oeffnenZeigen(hinweis);
      else if (l === "neu") anlegenZeigen();
      else inhalt.replaceChildren(h("div", { class: "tor" }, h("h2", {}, "Tresor-Datei fehlt"), h("p", {}, `„${TRESOR.ort()}“ ist nicht mehr da, es gibt aber Sicherungen. Bitte die Datei aus dem OneDrive-Papierkorb zurückholen. Sonst die neueste Datei aus „Sicherung“ in den Ordner „Passwörter“ kopieren und in „Familie.kdbx“ umbenennen.`), knopf("Neu prüfen", () => location.reload(), "primaer"))); }
    catch (e) {
      const an = e.art === "anmelden";
      inhalt.replaceChildren(h("div", { class: "tor" }, h("h2", {}, an ? "Bitte zuerst anmelden" : "Tresor nicht erreichbar"),
        h("p", {}, an ? "Das Modul nutzt die Anmeldung der Startseite. Danach hierher zurückkehren." : e instanceof TypeError ? "Keine Verbindung zum OneDrive." : e.message),
        an ? h("a", { class: "knopf primaer", href: "/" }, "Zur Startseite") : knopf("Noch einmal versuchen", () => location.reload(), "primaer")));
    }
  }
  function oeffnenZeigen(hinweis) {
    const pw = eingabe("haupt", { type: "password", enterkeyhint: "go", required: true }), los = senden("Öffnen");
    inhalt.replaceChildren(h("form", { class: "tor", autocomplete: "off", onsubmit: async (e) => {
      e.preventDefault(); $(".grund", inhalt).hidden = true;
      const ok = await tun(los, async () => { await TRESOR.oeffnen(pw.value); return true; }, "Öffne …");
      if (ok) { pw.value = ""; zuletzt = Date.now(); hauptansicht(); } else pw.select();
    } }, h("div", { class: "tor-bild" }, bild("schloss")), h("h2", {}, "Tresor öffnen"), hinweis ? h("p", { class: "leise" }, hinweis) : null,
      h("div", { class: "feldgruppe" }, feld("Hauptpasswort", pw, zeigeKnopf(pw))), grundfeld(), los,
      h("p", { class: "hinweis" }, "Falls der Browser fragt: Das Hauptpasswort bitte nicht im Browser speichern.")));
    pw.focus();
  }
  function hauptpasswortPruefen(a, b) {
    if (a.length < 14) return "Bitte mindestens 14 Zeichen verwenden.";
    if (new Set(a).size < 8) return "Bitte abwechslungsreicher: mindestens 8 verschiedene Zeichen.";
    return a !== b ? "Die beiden Eingaben stimmen nicht überein." : "";
  }
  function neuesHauptpasswort() {
    const a = eingabe("neu1", { type: "password", required: true }), b = eingabe("neu2", { type: "password", required: true }), v = h("output", { class: "vorschlag", hidden: true });
    return { a, b, teile: [
      h("ol", { class: "schritte" }, h("li", {}, "Vorschlag erzeugen und von Hand auf Papier schreiben, zweimal prüfen."), h("li", {}, "Vom Papier zweimal eintippen. So fällt ein Schreibfehler sofort auf."), h("li", {}, "Das Papier sicher verwahren, nicht fotografieren und nicht mailen.")),
      knopf("Vorschlag erzeugen", () => { v.textContent = TRESOR.hauptpasswortVorschlag(); v.hidden = false; }), v,
      h("div", { class: "feldgruppe" }, feld("Hauptpasswort", a, zeigeKnopf(a)), feld("Wiederholen", b, zeigeKnopf(b))),
      h("p", { class: "warnung" }, "Ohne das Hauptpasswort sind alle Einträge endgültig verloren. Niemand kann es zurücksetzen.")] };
  }
  function anlegenZeigen() {
    const n = neuesHauptpasswort(), los = senden("Tresor anlegen");
    inhalt.replaceChildren(h("form", { class: "tor breit", autocomplete: "off", onsubmit: async (e) => {
      e.preventDefault(); const g = $(".grund", inhalt), f = hauptpasswortPruefen(n.a.value, n.b.value);
      g.textContent = f; g.hidden = !f; if (f) return;
      if (await tun(los, async () => { await TRESOR.anlegen(n.a.value); return true; }, "Lege an …")) { zuletzt = Date.now(); hauptansicht(); notfallblatt(); }
    } }, h("h2", {}, "Gemeinsamen Tresor anlegen"), h("p", {}, "Ein Tresor und ein Hauptpasswort für Sie beide. Die Datei wird auf diesem Gerät verschlüsselt und liegt nur in Ihrem OneDrive."), n.teile, grundfeld(), los));
  }

  /* ---------- Hauptansicht ---------- */
  function hauptansicht() {
    const suche = h("input", { type: "search", id: "suche", placeholder: "Suchen …", "aria-label": "Suchen", autocomplete: "off", autocapitalize: "none", spellcheck: "false", oninput: (e) => { such = e.target.value; listeZeigen(); } });
    const wahl = h("select", { id: "bereich", "aria-label": "Bereich", onchange: (e) => { bereich = e.target.value; listeZeigen(); } });
    const reiter = (id, b, text, los) => h("button", { type: "button", "data-r": id, onclick: los }, bild(b), h("span", {}, text));
    unten.replaceChildren(h("button", { type: "button", class: "plus", "aria-label": "Neuer Eintrag", onclick: () => bearbeiten(null) }, bild("plus")),
      h("div", { class: "werkzeug" }, suche, wahl),
      h("nav", { class: "nav", "aria-label": "Bereiche" }, reiter("alle", "liste", "Alle", () => wechseln("alle")), reiter("pruefen", "pruefen", "Prüfen", () => wechseln("pruefen")),
        reiter("mehr", "mehr", "Mehr", () => wechseln("mehr")), reiter("sperren", "schloss", "Sperren", () => sperren("Gesperrt."))));
    unten.hidden = false; zeigen();
  }
  function wechseln(a) { ansicht = a; zeigen(); window.scrollTo(0, 0); }
  function zeigen() {
    for (const b of unten.querySelectorAll("[data-r]")) b.setAttribute("aria-pressed", String(b.dataset.r === ansicht));
    $(".werkzeug", unten).hidden = ansicht === "mehr"; $(".plus", unten).hidden = ansicht !== "alle";
    const w = $("#bereich"), alle = TRESOR.bereiche();
    if (bereich && !alle.some((b) => b.id === bereich)) bereich = "";
    w.replaceChildren(h("option", { value: "" }, "Alle Bereiche"), ...alle.map((b) => h("option", { value: b.id }, b.name))); w.value = bereich;
    ansicht === "mehr" ? mehrZeigen() : listeZeigen();
  }
  const zeile = (e, sub) => h("li", {}, h("button", { type: "button", class: "zeile", "data-id": e.id, onclick: () => ansehen(e.id) },
    h("span", { class: "zeile-haupt" }, h("span", { class: "zeile-titel" }, e.titel), h("span", { class: "zeile-sub" }, sub || [e.nutzer, e.bereich].filter(Boolean).join(" · "))), bild("pfeil")));
  function listeZeigen() {
    const funde = ansicht === "pruefen" ? TRESOR.pruefen() : null, q = such.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const alle = TRESOR.liste().filter((e) => !e.geloescht);
    const l = alle.filter((e) => (!funde || funde.has(e.id)) && (!bereich || e.bereichId === bereich) && q.every((x) => `${e.titel} ${e.nutzer} ${e.url} ${e.notiz} ${e.bereich}`.toLowerCase().includes(x)));
    $("#stand").textContent = `${alle.length} ${alle.length === 1 ? "Eintrag" : "Einträge"}`;
    const kopf = funde ? h("p", { class: "leise" }, "Kurze und mehrfach benutzte Passwörter. Die mehrfach benutzten zuerst ändern.") : null;
    if (l.length) return inhalt.replaceChildren(...[kopf, h("ul", { class: "liste karte" }, l.map((e) => zeile(e, funde && funde.get(e.id).join(", "))))].filter(Boolean));
    inhalt.replaceChildren(h("div", { class: "leer" }, !alle.length ? [h("h2", {}, "Noch keine Einträge"), h("p", {}, "Über das Plus einzeln erfassen oder unter „Mehr“ eine Tabelle aus Excel oder Word übernehmen."), knopf("Tabelle übernehmen", importZeigen, "primaer")]
      : [h("p", {}, funde && !q.length && !bereich ? "Keine kurzen oder mehrfach benutzten Passwörter gefunden." : "Nichts gefunden.")]));
  }

  /* ---------- Eintrag ansehen und bearbeiten ---------- */
  function ansehen(id) {
    const e = TRESOR.liste().find((x) => x.id === id); if (!e) return melden("Der Eintrag wurde inzwischen gelöscht.", true);
    const geheim = (hole) => { const w = h("span", { class: "wert geheim" }, PUNKTE);
      return [w, symbolKnopf("auge", "Anzeigen oder verbergen", () => { w.textContent = w.textContent === PUNKTE ? hole() : PUNKTE; })]; };
    const url = webadresse(e.url), teile = [], alt = TRESOR.verlauf(id);
    if (e.nutzer) teile.push(h("div", { class: "feld" }, h("span", { class: "lbl" }, "Benutzer"), h("span", { class: "wert" }, e.nutzer), symbolKnopf("kopie", "Benutzer kopieren", () => kopieren(e.nutzer, "Benutzer"))));
    if (TRESOR.passwort(id)) teile.push(h("div", { class: "feld" }, h("span", { class: "lbl" }, "Passwort"), geheim(() => TRESOR.passwort(id)), symbolKnopf("kopie", "Passwort kopieren", () => kopieren(TRESOR.passwort(id), "Passwort", true))));
    if (e.url) teile.push(h("div", { class: "feld" }, h("span", { class: "lbl" }, "Webseite"), h("span", { class: "wert" }, e.url), url && h("a", { class: "sk", href: url, target: "_blank", rel: "noopener noreferrer", "aria-label": "Webseite öffnen" }, bild("offen"))));
    if (e.notiz) teile.push(h("div", { class: "feld block" }, h("span", { class: "lbl" }, "Notiz"), h("span", { class: "notiz" }, e.notiz)));
    const rest = [h("p", { class: "hinweis" }, [e.bereich, e.geaendert && `geändert am ${tag(e.geaendert)}`].filter(Boolean).join(" · "))];
    if (alt.length) rest.push(h("details", {}, h("summary", {}, `Frühere Passwörter (${alt.length})`), h("div", { class: "feldgruppe" }, alt.map((a) => h("div", { class: "feld" }, h("span", { class: "lbl" }, "bis " + tag(a.zeit)), geheim(() => a.passwort))))));
    const holen = (b) => tun(b, async () => { await TRESOR.zurueckholen(id); zu(); zeigen(); melden("Zurückgeholt"); });
    blatt(e.titel, [h("div", { class: "feldgruppe" }, teile), ...rest], [knopf("Schließen", zu), e.geloescht ? knopf("Zurückholen", (x) => holen(x.currentTarget), "primaer") : knopf("Bearbeiten", () => bearbeiten(id), "primaer")]);
  }
  function bearbeiten(id) {
    const e = id ? TRESOR.liste().find((x) => x.id === id) : { titel: "", nutzer: "", url: "", notiz: "", bereichId: bereich };
    if (!e) return melden("Der Eintrag wurde inzwischen gelöscht.", true);
    const alt = { titel: e.titel, nutzer: e.nutzer, url: e.url, notiz: e.notiz, passwort: id ? TRESOR.passwort(id) : "" }, neueId = id || TRESOR.neueId();
    const p = eingabe("f-passwort", { class: "maske", "data-maske": "stil", value: alt.passwort });
    const f = { titel: eingabe("f-titel", { value: e.titel, autocapitalize: "sentences" }), nutzer: eingabe("f-nutzer", { value: e.nutzer, inputmode: "email" }), passwort: p,
      url: eingabe("f-url", { value: e.url, inputmode: "url" }), notiz: h("textarea", { id: "f-notiz", rows: "3", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", value: e.notiz }),
      bereichId: h("select", { id: "f-bereich" }, TRESOR.bereiche().map((x) => h("option", { value: x.id }, x.name))) };
    if (e.bereichId) f.bereichId.value = e.bereichId;
    // Nur geänderte Felder speichern. Verglichen wird mit dem Feldinhalt nach dem Setzen: Ein einzeiliges Feld verschluckt Umbrüche.
    const anfang = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.value]));
    const wert = (k) => (k === "passwort" ? p.value : f[k].value.trim());
    const geaendert = () => Object.fromEntries(Object.keys(f).filter((k) => f[k].value !== anfang[k]).map((k) => [k, wert(k)]));
    const los = senden("Speichern"), erz = (sonder) => { p.value = TRESOR.erzeugen(20, sonder); maskieren(p, false); };
    const weg = id && knopf("Löschen", async (x) => {
      const k = x.currentTarget; if (!k.dataset.sicher) { k.dataset.sicher = "1"; k.textContent = "Wirklich löschen?"; return; }
      await tun(k, async () => { await TRESOR.loeschen(id); if (form.isConnected) zu(); zeigen(); melden("In den Papierkorb gelegt"); });
    }, "gefahr");
    const form = blatt(id ? "Bearbeiten" : "Neuer Eintrag", [
      h("div", { class: "feldgruppe" }, feld("Name", f.titel), feld("Benutzer", f.nutzer), feld("Passwort", p, zeigeKnopf(p)), feld("Webseite", f.url), feld("Bereich", f.bereichId), h("div", { class: "feld block" }, h("label", { for: "f-notiz" }, "Notiz"), f.notiz)),
      h("div", { class: "knopf-reihe" }, knopf("Passwort erzeugen", () => erz(true)), knopf("Ohne Sonderzeichen", () => erz(false))),
      h("p", { class: "hinweis" }, "Erst hier speichern, dann auf der Webseite eintragen. Das alte Passwort bleibt unter „Frühere Passwörter“."), weg],
    [knopf("Abbrechen", zu), los], async () => {
      if (!f.titel.value.trim()) { fehlerZeigen(new Error("Bitte einen Namen eintragen.")); f.titel.focus(); return; }
      await tun(los, async () => {
        const w = geaendert();
        if (!id) await TRESOR.anlegenEintrag(neueId, { ...Object.fromEntries(Object.keys(f).map((k) => [k, wert(k)])) });
        else if (Object.keys(w).length) await TRESOR.aendernEintrag(id, w, alt);
        if (form.isConnected) zu(); zeigen(); melden("Gespeichert");
      }, "Speichere …");
    });
    entwurf = () => { const w = geaendert(); delete w.bereichId; return Object.keys(w).length ? { ...Object.fromEntries(Object.keys(f).map((k) => [k, wert(k)])), titel: `Entwurf: ${wert("titel") || "ohne Namen"}` } : null; };
    if (!id) f.titel.focus();
  }

  /* ---------- Mehr ---------- */
  function mehrZeigen() {
    const punkt = (text, sub, los) => h("li", {}, h("button", { type: "button", class: "zeile", onclick: los }, h("span", { class: "zeile-haupt" }, h("span", { class: "zeile-titel" }, text), h("span", { class: "zeile-sub" }, sub)), bild("pfeil")));
    const korb = TRESOR.liste().filter((e) => e.geloescht);
    inhalt.replaceChildren(h("ul", { class: "liste karte" },
      punkt("Tabelle übernehmen", "Aus Excel oder Word einfügen", importZeigen), punkt("Notfallblatt drucken", "Ort und Anleitung, Hauptpasswort von Hand eintragen", notfallblatt),
      punkt("Hauptpasswort ändern", "Gilt danach für beide", hauptpasswortZeigen)),
    h("h2", { class: "gruppen-titel" }, `Papierkorb (${korb.length})`), korb.length ? h("ul", { class: "liste karte" }, korb.map((e) => zeile(e, e.nutzer || "Antippen zum Zurückholen"))) : h("p", { class: "leise" }, "Leer."),
    h("p", { class: "hinweis" }, `Datei: ${TRESOR.ort()} (KeePass-Format). Sperrt nach 5 Minuten ohne Eingabe und nach 2 Minuten im Hintergrund.`));
  }
  function hauptpasswortZeigen() {
    const alt = eingabe("alt", { type: "password", required: true }), n = neuesHauptpasswort(), los = senden("Ändern");
    blatt("Hauptpasswort ändern", [h("div", { class: "feldgruppe" }, feld("Bisheriges", alt, zeigeKnopf(alt))), n.teile, h("p", { class: "hinweis" }, "Ältere Sicherungen öffnen sich weiter nur mit dem bisherigen Hauptpasswort.")], [knopf("Abbrechen", zu), los], async () => {
      const f = hauptpasswortPruefen(n.a.value, n.b.value); if (f) return fehlerZeigen(new Error(f));
      await tun(los, async () => { await TRESOR.hauptpasswortAendern(alt.value, n.a.value); zu(); zeigen(); melden("Hauptpasswort geändert. Bitte das Notfallblatt ersetzen."); }, "Ändere …");
    });
  }
  function notfallblatt() {
    const linie = (t) => h("p", { class: "d-linie" }, t);
    $("#druck").replaceChildren(h("h1", {}, "Notfallblatt Passwörter"), h("p", {}, `Stand ${tag(Date.now())}`),
      h("h2", {}, "1. Hauptpasswort (von Hand eintragen)"), linie(""), h("h2", {}, "2. Öffnen in der App"), h("p", {}, `${location.origin}/passwoerter/ aufrufen, vorher auf der Startseite mit dem Microsoft-Konto anmelden.`),
      h("h2", {}, "3. Öffnen ohne die App"), h("p", {}, `Im OneDrive die Datei „${TRESOR.ort()}“ herunterladen und mit einem KeePass-Programm öffnen, zum Beispiel KeePassXC. Tagesstände liegen im Unterordner „Sicherung“.`),
      h("h2", {}, "4. Zugang zum Microsoft-Konto (von Hand eintragen)"), linie("Konto:"), linie("Wiederherstellung (Telefon, Code):"),
      h("p", {}, "Sicher verwahren. Nicht fotografieren, nicht mailen, nicht einscannen. Ohne Hauptpasswort sind alle Einträge verloren."));
    blatt("Notfallblatt", [h("p", {}, "Das Blatt enthält Ort und Anleitung. Hauptpasswort und Microsoft-Zugang tragen Sie nach dem Druck von Hand ein; gedruckt werden sie nie."),
      h("p", {}, "Der Microsoft-Zugang gehört dazu: Steht er nur im Tresor, kommen Sie im Notfall nicht an die Datei.")], [knopf("Später", zu), knopf("Drucken", () => window.print(), "primaer")]);
  }

  /* ---------- Tabelle übernehmen ---------- */
  function importZeigen() {
    const f = h("textarea", { id: "tabelle", rows: "8", autocomplete: "off", spellcheck: "false", placeholder: "Hier einfügen" });
    blatt("Tabelle übernehmen", [h("ol", { class: "schritte" }, h("li", {}, "In Excel oder Word die Tabelle markieren und kopieren, am besten mit Überschriften."), h("li", {}, "Hier einfügen. Der Text bleibt auf diesem Gerät.")), h("div", { class: "feldgruppe" }, h("div", { class: "feld block" }, h("label", { for: "tabelle" }, "Tabelle"), f))],
      [knopf("Abbrechen", zu), senden("Weiter")], () => {
        const z = TABELLE.zerlegen(f.value);
        if (!z.length || z[0].length < 2) return fehlerZeigen(new Error("Keine Tabelle erkannt. Bitte mindestens zwei Spalten kopieren."));
        f.value = ""; importPruefen(z, TABELLE.zuordnen(z));
      });
  }
  function importPruefen(zeilen, z) {
    const ZIELE = [["titel", "Name"], ["nutzer", "Benutzer"], ["passwort", "Passwort"], ["url", "Webseite"], ["bereich", "Bereich"], ["notiz", "Notiz"], ["anhang", "An Notiz anhängen"], ["weglassen", "Nicht übernehmen"]];
    const vorschau = h("div", { class: "vorschau" }), los = senden("Übernehmen"), kopf = h("input", { type: "checkbox", id: "kopfzeile" }); kopf.checked = z.ueberschrift;
    const wahl = zeilen[0].map((_, i) => { const s = h("select", { id: "sp" + i, onchange: () => {
      if (!["anhang", "weglassen"].includes(s.value)) wahl.forEach((o) => { if (o !== s && o.value === s.value) o.value = "anhang"; }); zeig(); } }, ZIELE.map(([v, t]) => h("option", { value: v }, t))); s.value = z.ziele[i]; return s; });
    const lies = () => TABELLE.eintraege(zeilen, wahl.map((s) => s.value), kopf.checked);
    function zeig() {
      const e = lies(), ohne = e.filter((x) => !x.passwort).length, rand = e.filter((x) => x.passwort !== x.passwort.trim()).length, um = e.filter((x) => /\n/.test(x.passwort)).length;
      los.textContent = `${e.length} übernehmen`; los.disabled = !e.length;
      vorschau.replaceChildren(h("p", { class: "leise" }, `${e.length} Einträge` + (ohne ? `, davon ${ohne} ohne Passwort` : "") + ". Vorschau der ersten fünf, Passwörter verdeckt:"),
        rand || um ? h("p", { class: "warnung" }, [rand && `${rand} Passwörter mit Leerzeichen am Anfang oder Ende`, um && `${um} mit Zeilenumbruch`].filter(Boolean).join(", ") + ". Sie werden unverändert übernommen, bitte danach prüfen.") : "",
        h("ul", { class: "liste karte" }, e.slice(0, 5).map((x) => h("li", { class: "zeile" }, h("span", { class: "zeile-haupt" }, h("span", { class: "zeile-titel" }, x.titel), h("span", { class: "zeile-sub" }, [x.nutzer || "ohne Benutzer", x.passwort ? "Passwort erkannt" : "ohne Passwort", x.bereich].filter(Boolean).join(" · ")))))));
    }
    kopf.addEventListener("change", zeig);
    // Spaltennamen nur aus der Überschrift zeigen: Sonst stünde hier ein Passwort im Klartext
    const name = (i) => (z.ueberschrift && zeilen[0][i].trim()) || `Spalte ${i + 1}`;
    blatt("Spalten prüfen", [h("div", { class: "feldgruppe" }, h("div", { class: "feld" }, h("label", { for: "kopfzeile" }, "Erste Zeile ist Überschrift"), kopf), wahl.map((s, i) => feld(name(i), s))), vorschau], [knopf("Zurück", importZeigen), los], async () => {
      const r = await tun(los, () => TRESOR.uebernehmen(lies()), "Übernehme …"); if (!r) return;
      ansicht = "alle"; zeigen();
      blatt("Übernommen", [h("p", {}, `${r.dazu} ${r.dazu === 1 ? "Eintrag" : "Einträge"} übernommen` + (r.doppelt.length ? `, ${r.doppelt.length} übersprungen, weil in allen Feldern gleich: ${r.doppelt.join(", ")}.` : ".")),
        h("p", { class: "warnung" }, "Die alte Excel- oder Word-Datei enthält weiter alle Passwörter im Klartext."),
        h("ol", { class: "schritte" }, h("li", {}, "Fünf Einträge stichprobenartig prüfen."), h("li", {}, "Alte Datei löschen, auch Kopien, Mailanhänge und Ausdrucke."), h("li", {}, "Im OneDrive den Papierkorb leeren. Damit sind auch die früheren Versionen der Datei weg."), h("li", {}, "Wichtige Passwörter ändern (E-Mail, Bank), wenn die Datei je geteilt oder gemailt wurde."))],
      [knopf("Fertig", zu, "primaer")]);
    });
    zeig();
  }
  start();
})();
