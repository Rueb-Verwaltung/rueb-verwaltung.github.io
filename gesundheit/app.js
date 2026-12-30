/* Gesundheit – Grundgerüst (C250): Daten, Warteschlange, Blätter, Reiter. Kraft: kraft.js, Laufen: laufen.js.
   Vorsorge und Rauchfrei: gesundheit/vorsorge/, ihre Einträge stehen weiter in der Familien-Datei.
   Jede Änderung gilt einem Eintrag mit fester id („plaene/…“). Sie bleibt auf dem Gerät, bis das OneDrive sie hat; so geht im Studio ohne Netz nichts verloren. */
"use strict";
const $ = (id) => document.getElementById(id), esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LS = { get(k, d) { try { const v = localStorage.getItem("sp." + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { v == null ? localStorage.removeItem("sp." + k) : localStorage.setItem("sp." + k, JSON.stringify(v)); return true; } catch { return false; } } };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7), kopie = (x) => JSON.parse(JSON.stringify(x)), heute = () => new Date().toLocaleDateString("sv");
const tagText = (d) => new Date(d + "T12:00").toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
const PERSONEN = ["Peter", "Jana"], LISTEN = ["plaene", "trainings", "laeufe"];
const wer = () => { for (const k of ["fa.ich", "rb.person", "sp.person"]) try { const n = JSON.parse(localStorage.getItem(k)); if (PERSONEN.includes(n)) return n; } catch {} return ""; };
const ladeStand = LS.get("daten", null);
let D = ladeStand, frisch = false, FEHLER = "", ANMELDEN = false, sendet = false, laedt = false, zuletzt = 0, sendeUhr = 0, sendungen = 0;
const bereich = () => (location.hash === "#laufen" ? "laufen" : "kraft");

function melden(t, f, zurueck) {
  const m = $("meldung"); m.textContent = t; m.className = "meldung an" + (f ? " fehler" : "") + (zurueck ? " mit" : "");
  if (zurueck) { const b = document.createElement("button"); b.type = "button"; b.id = "zurueck"; b.textContent = "Rückgängig"; b.onclick = () => { m.className = "meldung"; zurueck(); zeichnen(); }; m.append(b); }
  clearTimeout(melden.uhr); melden.uhr = setTimeout(() => { m.className = "meldung"; }, f || zurueck ? 7000 : 2500);
}

/* ---------- Warteschlange ---------- */
const offen = () => LS.get("offen", {}), gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b), objekt = (x) => x && typeof x === "object" && !Array.isArray(x), mitId = (l) => Array.isArray(l) && l.every((x) => objekt(x) && x.id);
// Nur was hier geändert wurde (basis → neu), kommt auf den Stand des anderen Geräts (fern). Listen werden über die id zusammengeführt.
function zusammen(basis, neu, fern) {
  if (gleich(basis, neu)) return fern; if (gleich(basis, fern)) return neu;
  if (mitId(basis) && mitId(neu) && mitId(fern)) {
    const in_ = (l, id) => l.find((x) => x.id === id), umsortiert = !gleich(basis.map((x) => x.id).filter((i) => in_(neu, i)), neu.map((x) => x.id).filter((i) => in_(basis, i)));
    const [a, b] = umsortiert ? [neu, fern] : [fern, neu], ids = a.map((x) => x.id);
    b.forEach((x, i) => { if (!ids.includes(x.id)) { const v = i ? ids.indexOf(b[i - 1].id) : -1; ids.splice(i && v < 0 ? ids.length : v + 1, 0, x.id); } });   // Neues hinter seinen Vorgänger
    return ids.map((id) => { const o = in_(basis, id), n = in_(neu, id), f = in_(fern, id); return n && f ? (o ? zusammen(o, n, f) : n) : n ? (o && gleich(o, n) ? null : n) : o ? null : f; }).filter(Boolean);
  }
  if (objekt(basis) && objekt(neu) && objekt(fern)) { const aus = { ...fern }; for (const k of new Set([...Object.keys(basis), ...Object.keys(neu)])) { const w = zusammen(basis[k], neu[k], fern[k]); if (w === undefined) delete aus[k]; else aus[k] = w; } return aus; }
  return neu;
}
function anwenden(d, ops) {
  for (const [k, { w, basis }] of Object.entries(ops)) {
    const [liste, id] = k.split("/"); if (!LISTEN.includes(liste)) continue;
    const l = d[liste] = d[liste] || [], i = l.findIndex((x) => x.id === id);
    if (w === null) { if (i >= 0) l.splice(i, 1); } else if (i >= 0) l[i] = basis ? zusammen(basis, w, l[i]) : { ...l[i], ...w }; else l.push(w);
  }
  return d;
}
const finde = (liste, id) => (D?.[liste] || []).find((x) => x.id === id);
const meine = (liste) => (D?.[liste] || []).filter((x) => x.person === wer());
// wert = ganzer Eintrag, null = löschen. basis = Stand, von dem aus geändert wurde (Rückgängig: der Stand direkt nach dem Löschen)
function setzen(liste, id, wert, warten = 0, basis = null) {
  const o = offen(), k = `${liste}/${id}`, jetzt = finde(liste, id) || null, w = wert ? kopie(basis && jetzt ? zusammen(basis, wert, jetzt) : wert) : null;
  o[k] = { w, basis: o[k] ? o[k].basis : jetzt && kopie(jetzt) };
  if (!LS.set("offen", o)) melden("Nicht gespeichert: Der Speicher des Handys ist voll.", true);
  D = anwenden(D, { [k]: { w, basis: null } }); LS.set("daten", D); standZeigen();
  clearTimeout(sendeUhr); sendeUhr = setTimeout(senden, warten);
}
async function senden() {
  if (sendet) return; const ops = offen(); if (!Object.keys(ops).length) return;
  sendet = true; standZeigen();
  try {
    const neu = await SPEICHER.aendern((d) => anwenden(d, ops)), o = offen();
    // Was sich während des Speicherns noch einmal geändert hat, bleibt offen
    for (const k of Object.keys(ops)) { if (gleich(o[k], ops[k])) delete o[k]; else if (o[k]) o[k].basis = ops[k].w; }
    LS.set("offen", Object.keys(o).length ? o : null); D = anwenden(neu, o); LS.set("daten", D); FEHLER = ""; ANMELDEN = false; frisch = true;
  } catch (e) { FEHLER = e.message; ANMELDEN = e.art === "anmelden"; clearTimeout(sendeUhr); sendeUhr = setTimeout(senden, 30000); }
  sendet = false; sendungen++; standZeigen();
  if (!FEHLER && Object.keys(offen()).length) senden();
}
function standZeigen() {
  const n = Object.keys(offen()).length;
  $("stand").textContent = sendet ? "Speichert …" : n ? (FEHLER ? "Wartet auf Netz" : "Speichert …") : FEHLER && !frisch ? "Letzter Stand" : "";
}
async function laden() {
  if (laedt || sendet) return; laedt = true; zuletzt = Date.now(); const nr = sendungen;
  try { const s = await SPEICHER.laden(); if (nr !== sendungen || sendet) { laedt = false; return setTimeout(laden, 500); } const neu = anwenden(s.daten, offen()), anders = JSON.stringify(neu) !== JSON.stringify(D); D = neu; frisch = true; FEHLER = ""; ANMELDEN = false; LS.set("daten", D); if (anders || !laden.da) zeichnenRuhig(); laden.da = true; }
  catch (e) { FEHLER = e.message; ANMELDEN = e.art === "anmelden"; zeichnenRuhig(); }
  laedt = false; standZeigen(); if (Object.keys(offen()).length) senden();
  if (typeof LAUFEN !== "undefined") LAUFEN.nachreichen();
}

/* ---------- Anzeige ---------- */
const tippt = () => document.activeElement?.matches("main input, main select");
let spaeter = false;
function zeichnenRuhig() { if (tippt() || $("dlg").open) spaeter = true; else zeichnen(); }
document.addEventListener("focusout", () => setTimeout(() => { if (spaeter && !tippt() && !$("dlg").open) zeichnen(); }, 400));
window.zeichnen = zeichnen;
function zeichnen() {
  spaeter = false; const b = bereich();
  document.querySelectorAll(".nav a[data-b]").forEach((a) => a.setAttribute("aria-current", a.dataset.b === b ? "page" : "false"));
  aktion([]); standZeigen();
  if (!wer()) { $("inhalt").innerHTML = `<div class="leer"><h2>Wer nutzt dieses Gerät?</h2>${PERSONEN.map((p) => `<button type="button" class="knopf" data-person="${p}">${p}</button>`).join("")}</div>`; return; }
  if (!D) { $("inhalt").innerHTML = FEHLER ? `<div class="leer"><h2>Nicht geladen</h2><p>${esc(FEHLER)}</p>${ANMELDEN ? '<a class="knopf primaer" href="/">Zur Startseite</a>' : '<button type="button" class="knopf primaer" id="nochmal">Noch einmal versuchen</button>'}</div>` : '<p class="leise">Laden …</p>'; if ($("nochmal")) $("nochmal").onclick = laden; return; }
  $("inhalt").innerHTML = (FEHLER ? `<p class="warnung">${esc(FEHLER)} ${ANMELDEN ? '<a href="/">Anmelden</a>' : "Eingaben bleiben auf dem Handy und werden nachgereicht."}</p>` : "") + `<div id="seite"></div>`;
  (b === "laufen" ? LAUFEN : KRAFT).zeichnen($("seite"));
}
// Knöpfe in der Daumenzone: [id, Text, Art, Funktion]
function aktion(l) { const a = $("aktion"); a.hidden = !l.length; a.innerHTML = l.map(([id, t, art]) => `<button type="button" class="knopf ${art}" id="${id}">${esc(t)}</button>`).join(""); l.forEach(([id, , , f]) => { $(id).onclick = f; }); }
function blatt(titel, html, knoepfe) {
  const d = $("dlg"); d.innerHTML = `<div class="blatt-form"><div class="blatt-titel"><h2 id="dlg-titel">${esc(titel)}</h2></div><div class="blatt-inhalt">${html}</div><div class="blatt-leiste">${knoepfe.map(([t, art], i) => `<button type="button" class="knopf ${art}" data-k="${i}">${esc(t)}</button>`).join("")}</div></div>`;
  d.querySelectorAll("[data-k]").forEach((b) => { b.onclick = () => { d.close(); knoepfe[b.dataset.k][2]?.(); }; });
  d.showModal(); return d;
}
document.addEventListener("click", (e) => {
  const p = e.target.closest("[data-person]"); if (p) { LS.set("person", p.dataset.person); zeichnen(); return; }
  // Beim Laufen darf ein Tipp auf „Zurück“ oder „Vorsorge“ die Aufzeichnung nicht still beenden
  const a = e.target.closest("a[href]"); if (a && !a.getAttribute("href").startsWith("#") && a.target !== "_blank" && LAUFEN.laeuft()) { e.preventDefault(); blatt("Lauf wird aufgezeichnet", "<p>Verlässt du die Seite, wird die Strecke so lange nicht erfasst.</p>", [["Seite verlassen", "", () => { window.GEHEN = true; location.href = a.href; }], ["Hier bleiben", "primaer"]]); }
  // Reiter ersetzen den Verlaufseintrag: Zurück führt aus dem Modul, nicht durch die Reiter
  else if (a && a.closest(".nav") && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); if (a.href !== location.href) location.replace(a.href); }
}, true);
addEventListener("hashchange", () => { zeichnen(); scrollTo(0, 0); });
document.addEventListener("visibilitychange", () => { if (document.hidden) senden(); else if (Date.now() - zuletzt > 30000) laden(); });
addEventListener("online", () => { senden(); laden(); LAUFEN.nachreichen(); });
addEventListener("DOMContentLoaded", () => { zeichnen(); laden(); });
