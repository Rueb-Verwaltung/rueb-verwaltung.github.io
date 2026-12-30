/* Gesundheit › Kraft (C250): mehrere Pläne mit Trainingstagen, je Übung Gewicht (pro Seite oder gesamt) und Wiederholungen, Satzzahl je Plan.
   Ein festgehaltenes Training ist eine Kopie der Werte von diesem Tag; spätere Änderungen am Plan verändern es nicht. */
"use strict";
const KRAFT = (function () {
  let pid = LS.get("plan", null), tid = null, bearbeiten = false, datum = null, monat = null, mehr = 15;
  const plaene = () => meine("plaene"), P = () => finde("plaene", pid), T = () => P()?.tage.find((t) => t.id === tid);
  const verlauf = () => meine("trainings").sort((a, b) => b.datum.localeCompare(a.datum) || (b.zeit || 0) - (a.zeit || 0));
  const farbe = (n) => "t" + ((n | 0) % 4), art = (x) => (x.art === "seite" ? "pro Seite" : x.art === "gesamt" ? "gesamt" : String(x.kg || "").trim() ? "Seite/gesamt?" : "");
  const leer = () => ({ id: uid(), name: "", zusatz: "", kg: "", art: "", wdh: "" });
  const saetze = (n) => `${n} ${+n === 1 ? "Satz" : "Sätze"}`, key = (d) => `${d}_${pid}_${tid}`;
  const fokus = (id) => { if (typeof id === "string" && $(id)) { $(id).focus(); $(id).select?.(); } };
  function waehlen() {
    const l = plaene(); if (!l.some((p) => p.id === pid)) { pid = l[0]?.id || null; tid = null; }
    const p = P(); if (!p || p.tage.some((t) => t.id === tid)) return;
    const v = verlauf().find((x) => x.plan === pid), i = v ? p.tage.findIndex((t) => t.id === v.tag) : -1; tid = p.tage[(i + 1) % p.tage.length]?.id;   // nach dem letzten Training kommt der nächste Tag
  }
  const zahlFeld = (x, i, k, name) => `<input class="zahl" id="${k}-${esc(x.id)}" data-u="${esc(x.id)}" data-f="${k}" inputmode="decimal" autocomplete="off" placeholder="–" value="${esc(x[k])}" aria-label="${name} ${esc(x.name)}">`;
  function zeichnen(ziel) {
    waehlen(); const p = P(), t = T();
    if (!p) { ziel.innerHTML = `<div class="leer"><h2>Noch kein Plan</h2><p>Lege einen Plan mit Trainingstagen und Übungen an.</p></div>`; aktion([["neu", "Plan anlegen", "primaer", () => fokus(tun.neu())]]); return; }
    const letzt = verlauf().find((x) => x.plan === pid && x.tag === tid), nr = p.tage.indexOf(t);
    ziel.innerHTML = `<div class="wahl"><select id="plan" aria-label="Plan">${plaene().map((x) => `<option value="${esc(x.id)}"${x.id === pid ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select><button type="button" class="knopf" data-t="neu">Neuer Plan</button></div>
      <div class="tage">${p.tage.map((x, i) => `<button type="button" data-t="tag" data-w="${esc(x.id)}" aria-pressed="${x === t}">Tag ${i + 1}</button>`).join("")}${bearbeiten ? '<button type="button" data-t="tagNeu">+ Tag</button>' : ""}</div>
      <div class="tagkopf"><h2>${esc(t.name)}</h2><p>${saetze(esc(p.saetze))} je Übung${letzt ? ` · zuletzt ${tagText(letzt.datum)}` : ""}</p></div>` + (bearbeiten ? formular(p, t) : tabelle(t) + kalender());
    if (bearbeiten) aktion([["fertig", "Fertig", "primaer", () => { bearbeiten = false; neuZeichnen(); scrollTo(0, 0); }]]);
    else if (t.uebungen.length) { const d = datum || heute(); aktion([["festhalten", `${finde("trainings", key(d)) ? "Aktualisieren" : "Festhalten"}: ${d === heute() ? "heute" : tagText(d)}`, "primaer", festhalten]]); }
    return nr;
  }
  const neuZeichnen = () => window.zeichnen();
  const tabelle = (t) => `<div class="karte"><table class="satz"><thead><tr><th>Übung</th><th>Gewicht (kg)</th><th>Wieder&shy;holungen</th></tr></thead><tbody>${t.uebungen.map((x, i) => `<tr><td><b>${esc(x.name)}</b><small>${esc(x.zusatz)}</small></td><td>${zahlFeld(x, i, "kg", "Gewicht")}<small>${art(x)}</small></td><td>${zahlFeld(x, i, "wdh", "Wiederholungen")}</td></tr>`).join("") || '<tr><td colspan="3">Noch keine Übungen.</td></tr>'}</tbody></table></div><button type="button" class="knopf" data-t="bearbeiten">Plan bearbeiten</button>`;
  const formular = (p, t) => `<div class="feldgruppe"><div class="feld"><label for="p-name">Plan</label><input id="p-name" data-p="name" value="${esc(p.name)}" autocomplete="off"></div><div class="feld"><label for="p-saetze">Sätze je Übung</label><input id="p-saetze" data-p="saetze" type="number" min="1" max="20" value="${esc(p.saetze)}"></div><div class="feld"><label for="t-name">Tag ${p.tage.indexOf(t) + 1}</label><input id="t-name" data-tg="name" value="${esc(t.name)}" autocomplete="off"></div></div>
    <h3 class="gruppen-titel">Übungen</h3><div class="karte">${t.uebungen.map((x, i) => `<div class="uebung"><input id="n-${esc(x.id)}" data-u="${esc(x.id)}" data-f="name" value="${esc(x.name)}" placeholder="Übung" aria-label="Übung" autocomplete="off"><div class="dreier"><input data-u="${esc(x.id)}" data-f="zusatz" value="${esc(x.zusatz)}" placeholder="Zusatz, z. B. Langhantel" aria-label="Zusatz" autocomplete="off"><button type="button" class="knopf" data-t="hoch" data-w="${esc(x.id)}" aria-label="${esc(x.name)} nach oben"${i ? "" : " disabled"}>↑</button><button type="button" class="knopf" data-t="runter" data-w="${esc(x.id)}" aria-label="${esc(x.name)} nach unten"${i < t.uebungen.length - 1 ? "" : " disabled"}>↓</button></div>
      <div class="dreier"><label>Gewicht (kg)${zahlFeld(x, i, "kg", "Gewicht")}</label><label>Wiederholungen${zahlFeld(x, i, "wdh", "Wiederholungen")}</label></div><div class="dreier"><select id="a-${esc(x.id)}" data-u="${esc(x.id)}" data-f="art" aria-label="Gewichtsangabe ${esc(x.name)}">${[["", "Gewicht: bitte wählen"], ["seite", "Gewicht pro Seite"], ["gesamt", "Gesamtgewicht"]].map(([v, n]) => `<option value="${v}"${v === (x.art || "") ? " selected" : ""}>${n}</option>`).join("")}</select><button type="button" class="knopf gefahr" data-t="uebungWeg" data-w="${esc(x.id)}">Löschen</button></div></div>`).join("")}</div>
    <button type="button" class="knopf" data-t="uebungNeu">+ Übung</button><div class="knopf-reihe"><button type="button" class="knopf" data-t="kopieren">Plan kopieren</button>${p.tage.length > 1 ? '<button type="button" class="knopf gefahr" data-t="tagWeg">Tag löschen</button>' : ""}<button type="button" class="knopf gefahr" data-t="planWeg">Plan löschen</button></div>`;
  function kalender() {
    const V = verlauf(), h = heute(), m = monat || h.slice(0, 7), [j, mo] = m.split("-").map(Number), vor = (new Date(j, mo - 1, 1).getDay() + 6) % 7 + 1, tage = new Date(j, mo, 0).getDate(), je = {}, lief = new Set(meine("laeufe").map((l) => l.datum));
    V.forEach((x) => { je[x.datum] = je[x.datum] || x; });
    const n = Object.keys(je).filter((d) => d.startsWith(m)).length, L = datum ? V.filter((x) => x.datum === datum) : V.slice(0, mehr);
    let z = ""; for (let i = 1; i <= tage; i++) { const d = `${m}-${String(i).padStart(2, "0")}`, x = je[d]; z += `<button type="button" data-t="datum" data-w="${d}" class="${[x ? farbe(x.farbe) : "", d === h ? "jetzt" : "", lief.has(d) ? "lief" : "", i === 1 ? "ab" + vor : ""].join(" ")}" aria-pressed="${d === datum}" aria-label="${tagText(d)}${x ? ", trainiert: " + esc(x.tagName) : ""}${lief.has(d) ? ", gelaufen" : ""}"${d > h ? " disabled" : ""}><i>${i}</i></button>`; }
    return `<div class="monat"><h2>${new Date(j, mo - 1, 1).toLocaleDateString("de-DE", { month: "long", year: "numeric" })}<small>${n} ${n === 1 ? "Trainingstag" : "Trainingstage"}${lief.size ? " · Strich = Lauf" : ""}</small></h2><button type="button" class="knopf" data-t="monat" data-w="-1" aria-label="Voriger Monat">←</button><button type="button" class="knopf" data-t="monat" data-w="1" aria-label="Nächster Monat"${m >= h.slice(0, 7) ? " disabled" : ""}>→</button></div>
      <div class="kal">${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((x) => `<span>${x}</span>`).join("")}${z}</div>
      <h3 class="gruppen-titel">${datum ? tagText(datum) : "Letzte Trainings"}</h3>${L.length ? `<ul class="liste karte">${L.map((x) => `<li class="${farbe(x.farbe)}"><details class="klapp"><summary><span class="punkt"></span><span class="zeile-haupt"><span class="zeile-titel">${esc(x.tagName)}</span><span class="zeile-sub">${tagText(x.datum)} · ${esc(x.planName)} · ${saetze(esc(x.saetze))}</span></span></summary><table class="satz fertig"><tbody>${(x.uebungen || []).map((u) => `<tr><td>${esc(u.name)}</td><td>${u.kg ? `${esc(u.kg)} kg<small>${art(u)}</small>` : "–"}</td><td>${u.wdh ? `${esc(u.wdh)} Wdh.` : "–"}</td></tr>`).join("")}</tbody></table><button type="button" class="knopf gefahr" data-t="trainingWeg" data-w="${esc(x.id)}">Training löschen</button></details></li>`).join("")}</ul>` : `<p class="leise">${datum ? "Nichts festgehalten. Oben den Trainingstag wählen, dann unten festhalten." : "Noch kein Training festgehalten."}</p>`}
      ${datum ? '<button type="button" class="knopf" data-t="alle">Alle zeigen</button>' : V.length > mehr ? '<button type="button" class="knopf" data-t="mehr">Ältere zeigen</button>' : ""}`;
  }
  function festhalten() {
    const p = P(), t = T(), d = datum || heute(), id = key(d), alt = finde("trainings", id) ? kopie(finde("trainings", id)) : null;
    setzen("trainings", id, { id, person: wer(), datum: d, plan: pid, tag: tid, planName: p.name, tagName: t.name, saetze: p.saetze, farbe: p.tage.indexOf(t), zeit: Date.now(), uebungen: t.uebungen.map(({ name, zusatz, kg, art: a, wdh }) => ({ name, zusatz, kg, art: a, wdh })) });
    monat = d.slice(0, 7); neuZeichnen(); melden(`${t.name}: ${alt ? "aktualisiert" : "festgehalten"}`, false, () => setzen("trainings", id, alt));
  }
  const aendern = (f, text) => { const id = pid, alt = kopie(P()), n = kopie(P()); f(n, n.tage.find((t) => t.id === tid)); setzen("plaene", id, n); if (text) melden(text, false, () => { pid = id; setzen("plaene", id, alt, 0, n); }); };
  const planWahl = (id) => { pid = id; tid = null; LS.set("plan", id); }, tausch = (w, um) => aendern((p, t) => { const l = t.uebungen, i = l.findIndex((x) => x.id === w), j = i + um; if (i >= 0 && l[j]) [l[i], l[j]] = [l[j], l[i]]; });
  const tun = {
    tag(w) { tid = w; }, bearbeiten() { bearbeiten = true; scrollTo(0, 0); }, datum(w) { datum = datum === w || w === heute() && !verlauf().some((x) => x.datum === w) ? null : w; }, alle() { datum = null; }, mehr() { mehr += 30; },
    monat(w) { const [j, m] = (monat || heute().slice(0, 7)).split("-").map(Number); monat = new Date(j, m - 1 + +w, 1).toLocaleDateString("sv").slice(0, 7); },
    neu() { const id = uid(); setzen("plaene", id, { id, person: wer(), name: "Neuer Plan", saetze: 3, angelegt: Date.now(), tage: [{ id: uid(), name: "Tag 1", uebungen: [leer()] }] }); planWahl(id); bearbeiten = true; neuZeichnen(); return "p-name"; },
    kopieren() { const id = uid(); setzen("plaene", id, { ...kopie(P()), id, name: P().name + " (Kopie)", angelegt: Date.now() }); planWahl(id); scrollTo(0, 0); return "p-name"; },
    planWeg() { const alt = kopie(P()); setzen("plaene", pid, null); bearbeiten = false; melden(`Plan „${alt.name}“ gelöscht`, false, () => { setzen("plaene", alt.id, alt); planWahl(alt.id); }); },
    tagNeu() { const t = { id: uid(), name: `Tag ${P().tage.length + 1}`, uebungen: [leer()] }; aendern((p) => p.tage.push(t)); tid = t.id; return "t-name"; },
    tagWeg() { aendern((p) => { p.tage = p.tage.filter((t) => t.id !== tid); }, "Tag gelöscht"); },
    uebungNeu() { const x = leer(); aendern((p, t) => t.uebungen.push(x)); return "n-" + x.id; }, uebungWeg(w) { aendern((p, t) => { t.uebungen = t.uebungen.filter((x) => x.id !== w); }, "Übung gelöscht"); },
    hoch(w) { tausch(w, -1); }, runter(w) { tausch(w, 1); },
    trainingWeg(w) { const alt = kopie(finde("trainings", w)); setzen("trainings", w, null); melden("Training gelöscht", false, () => setzen("trainings", w, alt)); },
  };
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (!b || !D) return; const f = tun[b.dataset.t](b.dataset.w); neuZeichnen(); fokus(f); });
  document.addEventListener("change", (e) => { if (e.target.id === "plan") { planWahl(e.target.value); bearbeiten = false; e.target.blur(); neuZeichnen(); } });
  document.addEventListener("input", (e) => {
    const s = e.target.dataset, w = e.target.value; if (!s || !(s.u || s.p || s.tg) || !P()) return;
    const n = kopie(P()), t = n.tage.find((x) => x.id === tid), u = s.u && t?.uebungen.find((x) => x.id === s.u);
    if (!t || s.u && !u) return melden("Der Plan wurde auf einem anderen Gerät geändert. Bitte noch einmal eingeben.", true);   // Feld gehört zu etwas Gelöschtem
    if (s.u) u[s.f] = w; else if (s.p === "saetze") n.saetze = Math.min(20, Math.max(1, parseInt(w, 10) || 1)); else if (s.p) n.name = w; else t.name = w;
    setzen("plaene", pid, n, 1500);
  });
  return { zeichnen };
})();
