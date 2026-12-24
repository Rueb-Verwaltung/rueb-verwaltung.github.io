/* Familie – Listenarten (C138): Einkauf (Kacheln wie bei Bring!), Leihliste, Packliste, einfache Liste.
   Nur zusätzliche Felder, das Datenformat bleibt:
   Liste: art, sortierung, erledigte · Punkt: menge, gekauft, person, richtung, seit, bis, notiz */
"use strict";
const LISTENARTEN = [["", "Automatisch (nach dem Namen)"], ["einkauf", "Einkaufsliste – Kacheln, alte Artikel bleiben"], ["leihe", "Leihliste – wer hat was, bis wann"], ["pack", "Packliste – wiederverwendbar"], ["einfach", "Einfache Liste zum Abhaken"]];
const SORTIERUNGEN = [["", "Wie eingetragen"], ["name", "Alphabetisch"], ["abteilung", "Nach Abteilung (nur Einkauf)"]];
const ERLEDIGTE = [["", "Alle zeigen"], ["20", "Nur die letzten 20"], ["aus", "Ausblenden"]];
function listenArt(l) {
  if (LISTENARTEN.some(([k]) => k && k === l.art)) return l.art;
  const n = String(l.name || "").toLowerCase();
  return /einkauf|einkäuf|supermarkt|drogerie|baumarkt|wocheneinkauf/.test(n) ? "einkauf" : /leih|geborgt/.test(n) ? "leihe" : /pack|koffer|reise/.test(n) ? "pack" : "einfach";
}
// Abteilungen in Laufrichtung eines üblichen Supermarkts; erster Treffer gilt
const ABTEILUNGEN = [
  ["Haushalt & Drogerie", /papier|spül|wasch|putz|reinig|müllb|seife|shampoo|dusch|zahn|windel|creme|deo|folie|batterie|kerze|schwamm|taschent/],
  ["Getränke", /wasser|saft|bier|wein|cola|limo|sprudel|sekt|schorle/],
  ["Tiefkühl", /tiefk|\btk\b|pizza|eiscreme|\beis\b|pommes|fischst/],
  ["Obst & Gemüse", /apfel|äpfel|banan|birne|beere|traube|orange|zitron|mandarin|tomate|gurke|paprika|salat|zwiebel|knoblauch|kartoffel|karott|möhre|zucchini|brokkoli|kohl|lauch|pilz|champignon|avocado|kräuter|petersilie|obst|gemüse|ingwer|melone/],
  ["Brot & Backwaren", /brot|brötchen|toast|brezel|croissant|semmel|wrap/],
  ["Fleisch, Wurst & Fisch", /fleisch|wurst|schinken|salami|hähnchen|hack|speck|steak|schnitzel|fisch|lachs|thunfisch|pute/],
  ["Kühlregal", /milch|butter|käse|joghurt|quark|sahne|schmand|frischk|mozzarella|margarine|\bei(er)?\b|skyr|feta/],
  ["Vorrat", /nudel|reis|mehl|zucker|salz|öl|essig|soße|sauce|müsli|kaffee|tee|honig|marmelade|dose|gewürz|pfeffer|senf|ketchup|linsen|bohnen|haferfl|brühe|hefe|backpulver|nuss|nüsse/],
  ["Süßes & Snacks", /schoko|keks|chips|gummib|süß|riegel|bonbon|kuchen/],
];
const abteilung = (t) => { const s = String(t).toLowerCase(); return (ABTEILUNGEN.find(([, r]) => r.test(s)) || ["Sonstiges"])[0]; };
const gleich = (t) => String(t || "").trim().toLowerCase().replace(/\s+/g, " ");
// „2 l Milch“ → Menge „2 l“, Artikel „Milch“
function mengeTrennen(t) {
  const m = /^(\d+(?:[.,]\d+)?\s*(?:x|kg|g|l|ml|stk\.?|stück|pck\.?|packung(?:en)?|dosen?|flaschen?|kisten?|bund|becher|gläser|glas)?)\s+(\S.*)$/i.exec(t.trim());
  return m ? { menge: m[1].trim(), text: m[2].charAt(0).toUpperCase() + m[2].slice(1) } : { text: t.trim() };
}
// Punkt auf eine Liste setzen. Einkauf: gibt es den Artikel schon, wird er wieder aktiv statt doppelt.
function punktDazu(l, eingabe, von) {
  if (listenArt(l) === "einkauf") {
    const n = mengeTrennen(String(eingabe)), da = l.punkte.find((p) => gleich(p.text) === gleich(n.text)) || l.punkte.find((p) => gleich(p.text) === gleich(eingabe));
    if (da) { da.erledigt = false; da.von = von; if (n.menge && gleich(da.text) === gleich(n.text)) da.menge = n.menge; return da; }
    const p = { id: uid(), text: n.text, erledigt: false, von }; if (n.menge) p.menge = n.menge;
    l.punkte.push(p); return p;
  }
  const p = { id: uid(), text: String(eingabe), erledigt: false, von };
  if (listenArt(l) === "leihe") Object.assign(p, { richtung: "verliehen", seit: heute() });
  l.punkte.push(p); return p;
}
function punktUmschalten(p, art) {
  p.erledigt = !p.erledigt;
  if (p.erledigt && (art === "einkauf" || art === "leihe")) p.gekauft = new Date().toISOString();
}
const tagKurz = (iso) => iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4) !== heute().slice(0, 4) ? iso.slice(2, 4) : ""}` : "";

function listeHtml(l) {
  const art = listenArt(l), id = esc(l.id), nachName = (a, b) => a.text.localeCompare(b.text, "de");
  const offen = l.punkte.filter((p) => !p.erledigt);
  let fertig = l.punkte.filter((p) => p.erledigt);
  const alle = fertig.length;
  if (art === "einkauf") fertig = fertig.map((p, i) => [p, i]).sort(([a, i], [b, j]) => (b.gekauft || "").localeCompare(a.gekauft || "") || j - i).map(([p]) => p);
  if (l.erledigte === "20") fertig = art === "einkauf" ? fertig.slice(0, 20) : fertig.slice(-20);
  if (l.erledigte === "aus") fertig = [];
  if (l.sortierung === "name") { offen.sort(nachName); fertig.sort(nachName); }
  if (art === "leihe" && !l.sortierung) offen.sort((a, b) => (a.bis || "9").localeCompare(b.bis || "9"));
  const kopf = (neben) => `<div class="karte-kopf"><h2>${esc(l.name)}</h2><span class="neben">${neben}</span><button type="button" class="l-einst" data-liste="${id}" aria-label="Einstellungen für „${esc(l.name)}“"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg></button></div>`;
  const eingabe = (text) => `<form class="neu-zeile" data-neu-punkt="${id}"><input name="t" placeholder="${text}" aria-label="${text}" autocomplete="off" enterkeyhint="done"><button class="knopf knopf-klein" aria-label="Hinzufügen">+</button></form>`;
  const versteckt = l.erledigte === "aus" && alle ? `<p class="l-hinweis">${alle} ${art === "einkauf" ? "alte Artikel" : "Erledigte"} ausgeblendet</p>` : "";

  if (art === "einkauf") {
    const kachel = (p) => `<div class="kachel ${p.erledigt ? "alt" : "offen"}" data-name="${esc(gleich(p.text))}">
      <button type="button" class="kachel-haupt" data-punkt="${id}|${esc(p.id)}" aria-label="„${esc(p.text)}“ ${p.erledigt ? "wieder auf die Liste" : "gekauft"}"><b>${esc(p.text)}</b>${p.menge ? `<span>${esc(p.menge)}</span>` : ""}</button>
      <button type="button" class="kachel-mehr" data-punkt-bearb="${id}|${esc(p.id)}" aria-label="„${esc(p.text)}“ bearbeiten">⋯</button></div>`;
    const raster = (x) => `<div class="kacheln">${x.map(kachel).join("")}</div>`;
    const offenHtml = l.sortierung === "abteilung"
      ? [...ABTEILUNGEN.map(([n]) => n).slice(3), "Tiefkühl", "Getränke", "Haushalt & Drogerie", "Sonstiges"].map((n) => [n, offen.filter((p) => abteilung(p.text) === n)]).filter(([, x]) => x.length).map(([n, x]) => `<h4 class="k-abt">${esc(n)}</h4>${raster(x)}`).join("")
      : raster(offen);
    return `<div class="karte einkauf">${kopf(`${offen.length} zu kaufen`)}${eingabe("Artikel, z. B. 2 l Milch")}
      ${offen.length ? `<h3 class="k-titel k-gruen">Noch zu kaufen</h3>${offenHtml}` : `<p class="l-hinweis">Alles eingekauft.</p>`}
      ${fertig.length ? `<h3 class="k-titel k-rot">Zuletzt gekauft – antippen zum Wiederholen</h3>${raster(fertig)}` : ""}${versteckt}</div>`;
  }
  const sub = (p) => {
    const t = [];
    if (art === "leihe") {
      if (p.person) t.push(`<span>${p.richtung === "geliehen" ? "von" : "an"} ${esc(p.person)}</span>`); else t.push(`<span>${p.richtung === "geliehen" ? "geliehen" : "verliehen"}</span>`);
      if (p.erledigt && p.gekauft) t.push(`<span>zurück am ${tagKurz(p.gekauft)}</span>`);
      else { if (p.seit) t.push(`<span>seit ${tagKurz(p.seit)}</span>`); if (p.bis) t.push(`<span class="${p.bis < heute() ? "neg" : ""}">${p.bis < heute() ? "überfällig seit" : "zurück bis"} ${tagKurz(p.bis)}</span>`); }
    } else { if (p.menge) t.push(`<span>${esc(p.menge)}</span>`); if (p.von) t.push(`<span>${esc(p.von)}</span>`); }
    if (p.notiz) t.push(`<span>${esc(p.notiz)}</span>`);
    return t.length ? `<span class="zeile-sub">${t.join("")}</span>` : "";
  };
  const zeile = (p) => `<li class="a-zeile"><button type="button" class="haken${p.erledigt ? " an" : ""}" data-punkt="${id}|${esc(p.id)}" aria-label="„${esc(p.text)}“ ${p.erledigt ? "wieder öffnen" : art === "leihe" ? "ist zurück" : "abhaken"}"></button>
    <button type="button" class="zeile l-zeile" data-punkt-bearb="${id}|${esc(p.id)}"><span class="zeile-haupt"><span class="zeile-titel${p.erledigt ? " erledigt" : ""}">${esc(p.text)}</span>${sub(p)}</span></button></li>`;
  const fuss = art === "pack" && alle ? `<button type="button" class="knopf knopf-klein" data-neu-packen="${id}">Neu packen: alle Haken entfernen</button>`
    : alle ? `<button type="button" class="knopf knopf-klein" data-aufraeumen="${id}">${alle} ${art === "leihe" ? "Zurückgegebene" : "Erledigte"} entfernen</button>` : "";
  return `<div class="karte">${kopf(art === "pack" ? `${alle} von ${l.punkte.length} gepackt` : art === "leihe" ? `${offen.length} unterwegs` : `${offen.length} offen`)}
    <ul class="liste">${offen.map(zeile).join("")}${fertig.map(zeile).join("")}</ul>${versteckt}
    ${eingabe(art === "leihe" ? "Was ist verliehen?" : "Hinzufügen …")}${fuss}</div>`;
}

// Einzelnen Punkt bearbeiten oder löschen
function punktBlatt(lid, pid) {
  const l = finde("listen", lid), p = l?.punkte.find((x) => x.id === pid); if (!p) return;
  const art = listenArt(l);
  const felder = art === "leihe"
    ? [["text", "Gegenstand"], ["richtung", "Richtung", "select", [["verliehen", "Wir haben es verliehen"], ["geliehen", "Wir haben es geliehen"]]], ["person", "Person"], ["seit", "Seit", "date"], ["bis", "Zurück bis", "date"], ["notiz", "Notiz"]]
    : [["text", art === "einkauf" ? "Artikel" : "Text"], ["menge", "Menge"], ["notiz", "Notiz"]].filter(([k]) => art !== "einkauf" || k !== "notiz");
  const dlg = blattOeffnen(blattHtml(esc(p.text), `<div class="feldgruppe">${felder.map((f) => feldHtml(f, p)).join("")}</div>`,
    `<button type="button" class="knopf gefahr" id="pk-weg">Löschen</button><button type="submit" class="knopf primaer">Sichern</button>`, "pkform"));
  const imDaten = (d) => d.listen.find((x) => x.id === lid);
  $("#pk-weg", dlg).addEventListener("click", async () => {
    if (!(await frage("Löschen?", `„${p.text}“ wird von der Liste „${l.name}“ gelöscht.`))) return;
    try { await speichern((d) => { const x = imDaten(d); x.punkte = x.punkte.filter((y) => y.id !== pid); }); dlg.close(); status("Gelöscht"); render(); } catch (e) { fehler(e); }
  });
  $("#pkform", dlg).addEventListener("submit", async (e) => {
    e.preventDefault();
    const w = {}; for (const [k] of felder) w[k] = $(`#f-${k}`, dlg).value.trim();
    if (!w.text) { $("#f-text", dlg)?.focus(); status("Bitte einen Namen eingeben", true); return; }
    try { await speichern((d) => { const y = imDaten(d).punkte.find((x) => x.id === pid); for (const k in w) if (w[k] || y[k]) y[k] = w[k]; }); dlg.close(); status("Gesichert"); render(); } catch (err) { fehler(err); }
  });
}
function listenBinden(main) {
  $$("[data-punkt-bearb]", main).forEach((b) => b.addEventListener("click", () => punktBlatt(...b.dataset.punktBearb.split("|"))));
  $$("[data-neu-packen]", main).forEach((b) => b.addEventListener("click", async () => {
    try { await speichern((d) => { for (const p of d.listen.find((x) => x.id === b.dataset.neuPacken).punkte) p.erledigt = false; }); render(); } catch (e) { fehler(e); }
  }));
  // Beim Tippen nur passende Kacheln zeigen – alter Artikel ist mit zwei Buchstaben gefunden
  $$(".einkauf .neu-zeile input", main).forEach((i) => i.addEventListener("input", () => {
    const q = gleich(mengeTrennen(i.value + " ").text);
    $$(".kachel", i.closest(".einkauf")).forEach((k) => { k.hidden = !!q && !k.dataset.name.includes(q); });
  }));
}
