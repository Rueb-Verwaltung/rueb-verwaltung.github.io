/* Rüb – Tagesansicht (Cockpit).
   Kalender und Familie (C221): liest deren Daten direkt und rechnet mit demselben Baustein wie das Modul
   (kalender/tagesdaten.js, familie/tagesdaten.js). So stimmt die Ansicht auch, wenn ein anderes Gerät oder Claude geändert hat.
   Büro und Real Cash, dazu als Rückfall für alle: die Übergabedateien „Rüb Cockpit/*.json“ (Format „rueb-cockpit“ 1),
   die jedes Modul selbst schreibt. Die Startseite schreibt nichts in Moduldaten. */
"use strict";

const CFG = {
  clientId: "d6c8954f-e242-407e-a7d3-45919bc259c7",
  tenantId: "6340eda6-50c9-41ee-97fc-6651dae5e2a6",
  ordner: "Rüb Cockpit",
};
const LS = {
  get(k, d) { try { const v = localStorage.getItem("rb." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("rb." + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem("rb." + k); } catch {} },
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const $ = (s) => document.querySelector(s);

/* ---------- Datum ---------- */
const zuIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const heute = () => zuIso(new Date());
const plusTage = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return zuIso(d); };
const WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const datumKurz = (iso) => { const d = new Date(iso + "T12:00:00"); return `${WT[d.getDay()]} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`; };
const zeitDe = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : `${zuIso(d) === heute() ? "heute" : datumKurz(zuIso(d))} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

/* ---------- Anmeldung (OAuth 2.0 mit PKCE, nur Lesen) ---------- */
const AUTH = {
  scope: "openid profile offline_access Files.Read",
  basis() { return `https://login.microsoftonline.com/${CFG.tenantId}/oauth2/v2.0`; },
  redirect() { return location.origin + location.pathname; },
  b64url(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); },
  async anmelden() {
    const verifier = this.b64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = this.b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const state = uid() + uid();
    LS.set("pkce", { verifier, state });
    const q = new URLSearchParams({
      client_id: CFG.clientId, response_type: "code", redirect_uri: this.redirect(), response_mode: "query",
      scope: this.scope, state, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account",
    });
    location.assign(`${this.basis()}/authorize?${q}`);
  },
  async tokenAnfragen(params) {
    const res = await fetch(`${this.basis()}/token`, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: CFG.clientId, scope: this.scope, ...params }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error_description || j.error || "Anmeldung fehlgeschlagen");
    const t = { access: j.access_token, refresh: j.refresh_token, ablauf: Date.now() + (j.expires_in - 60) * 1000 };
    LS.set("token", t);
    return t;
  },
  async rueckkehr() {
    const q = new URLSearchParams(location.search);
    if (!q.has("code") && !q.has("error")) return false;
    const pk = LS.get("pkce", null);
    LS.del("pkce");
    history.replaceState(null, "", this.redirect());
    if (q.has("error")) throw new Error(q.get("error_description") || q.get("error"));
    if (!pk || pk.state !== q.get("state")) throw new Error("Anmeldung ungültig – bitte erneut versuchen.");
    await this.tokenAnfragen({ grant_type: "authorization_code", code: q.get("code"), redirect_uri: this.redirect(), code_verifier: pk.verifier });
    return true;
  },
  async token() {
    const t = LS.get("token", null);
    if (!t) return null;
    if (t.access && Date.now() < t.ablauf) return t.access;
    if (!t.refresh) return null;
    try { return (await this.tokenAnfragen({ grant_type: "refresh_token", refresh_token: t.refresh })).access; }
    catch (e) { if (e instanceof TypeError || navigator.onLine === false) throw e; LS.del("token"); return null; }  // ohne Netz angemeldet bleiben
  },
};

// Robuste Anmeldung für alle Module (anmeldung-teilen.js, C136); ohne den Baustein gilt der Code oben
window.RB_ANMELDUNG?.haerten(AUTH, "rb.", "");

/* ---------- Übersicht laden: Moduldaten direkt, Übergabedateien als Rückfall (C221) ---------- */
const GRAPH = "https://graph.microsoft.com/v1.0/me/drive";
const DIREKT = {
  kalender: { datei: "Kalender App/kalender-daten.json", rechnen: (roh, uebergabe, wv) => window.RB_TAGE?.ausDaten(roh, uebergabe, { wv }) },
  familie: { datei: "Familie App/familie-daten.json", rechnen: (roh) => window.RB_TAGE_FAMILIE?.ausDaten(roh) },
};
const WIEDERVORLAGE = "Wiedervorlage", KAL_EINGANG = "Kalender App/Eingang";
const ROH = {};   // zuletzt gelesene Moduldaten mit eTag, nur im Arbeitsspeicher: unverändert = nicht noch einmal laden
// Antwortet OneDrive nicht, soll das die Ansicht nicht aufhalten: nach 10 s gilt der Rückfall
const lesen = (url, tok) => fetch(url, { ...(tok ? { headers: { Authorization: "Bearer " + tok } } : {}), cache: "no-store", signal: AbortSignal.timeout?.(10000) })
  .then((res) => { if (!res.ok) throw new Error(`OneDrive ${res.status}`); return res.json(); });
async function inhaltLesen(f) {
  const res = await window.RB_LADEN.datei(f, { signal: AbortSignal.timeout?.(10000) });   // laden.js (C208)
  if (!res.ok) throw new Error(`OneDrive ${res.status}`);
  return res.json();
}
async function direktLesen(name, tok) {
  try {
    const f = await lesen(`${GRAPH}/root:/${pfadTeile(DIREKT[name].datei)}?$select=id,eTag,@microsoft.graph.downloadUrl`, tok);
    if (!f.eTag || ROH[name]?.etag !== f.eTag) ROH[name] = { etag: f.eTag, daten: await inhaltLesen(f) };
    return ROH[name].daten;
  } catch (e) { console.warn("Direkt lesen", name, e); return null; }
}
const namenLesen = (ordner, tok) => lesen(`${GRAPH}/root:/${pfadTeile(ordner)}:/children?$select=name,webUrl&$top=200`, tok).then((j) => (Array.isArray(j.value) ? j.value : null)).catch(() => null);
const zeitVon = (m) => Date.parse(m?.stand) || 0;
async function cockpitLaden() {
  const tok = await AUTH.token();
  if (!tok) return null;
  await window.ORDNER?.klaeren(tok);
  const vorher = LS.get("cache", null) || [];
  // Erst nachsehen, welche Haken der Kalender noch nicht abgeholt hat, dann die Daten: sonst springt eine Aufgabe kurz zurück
  const haken = [...ERLEDIGT_HIER.values()], eingang = namenLesen(KAL_EINGANG, tok);
  eingang.then(liegengebliebenes);
  const direkt = { kalender: eingang.then(() => direktLesen("kalender", tok)), familie: direktLesen("familie", tok) };
  const wv = namenLesen(WIEDERVORLAGE, tok).then((l) => (l ? window.RB_TAGE?.wiedervorlagenAus(l) : undefined));
  const res = await fetch(`${GRAPH}/root:/${pfadTeile(CFG.ordner)}:/children?$select=id,name,file,eTag,lastModifiedDateTime,@microsoft.graph.downloadUrl&$top=50`, { headers: { Authorization: "Bearer " + tok } });
  if (res.status === 401) { LS.del("token"); return null; }
  if (!res.ok && res.status !== 404) throw new Error(`OneDrive ${res.status}`);
  const dateien = res.ok ? (await res.json()).value.filter((f) => f.file && /\.json$/i.test(f.name)) : [];
  const module = (await Promise.all(dateien.map(async (f) => {
    try {
      const j = await inhaltLesen(f);
      if (j && j.format === "rueb-ausbau" && Array.isArray(j.punkte)) return { ...j, _etag: f.eTag, _geaendert: f.lastModifiedDateTime };
      return j && j.format === "rueb-cockpit" && Array.isArray(j.eintraege) ? j : null;
    } catch { return vorher.find((m) => m.modul && m.modul + ".json" === f.name) || null; }   // Abruf gescheitert: letzter Stand dieses Geräts
  }))).filter(Boolean);
  const uebergabe = module.find((m) => m.modul === "kalender");
  for (const name of Object.keys(DIREKT)) {
    const datei = module.find((m) => m.modul === name), roh = await direkt[name];
    let neu = roh && DIREKT[name].rechnen(roh, datei, name === "kalender" ? await wv : undefined);
    if (neu) neu._direkt = true;
    else {   // Rückfall: Übergabedatei oder, falls neuer, was dieses Gerät zuletzt direkt gelesen hat
      const alt = vorher.find((m) => m.modul === name && m._direkt);
      neu = zeitVon(alt) > zeitVon(datei) ? alt : datei;
      if (neu) neu = { ...neu, _rueckfall: true };
    }
    if (datei) module[module.indexOf(datei)] = neu;   // gleicher Platz, sonst wechselt die Reihenfolge gleichzeitiger Einträge
    else if (neu) module.push(neu);
  }
  const kal = module.find((m) => m.modul === "kalender");
  hakenAbgleichen(haken, kal?._direkt && !kal._rueckfall ? ROH.kalender.daten : null, zeitVon(uebergabe), (await eingang)?.map((x) => x.name));
  return module;
}
// Befehle im Kalender-Eingang, die noch kein Kalender geholt hat (im Büro oder in Real Cash gesprochen, ohne Netz abgebrochen):
// jetzt übernehmen lassen (C39). Je Datei ein Versuch; nach 24 Stunden fragt der Kalender selbst nach (kern.js).
const VERSUCHT = new Set();
function liegengebliebenes(liste) {
  const neu = (liste || []).map((x) => x.name).filter((n) => {
    const m = /^(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d).* Sprache\.json$/.exec(n), alter = m && Date.now() - Date.parse(`${m[1]}:${m[2]}:${m[3]}Z`);
    return m && alter > 20e3 && alter < 24 * 3600e3 && !VERSUCHT.has(n);   // ganz frische Dateien hat gerade jemand in Arbeit
  });
  if (!neu.length) return;
  if (!window.RB_SPRACHE?.uebernehmen) {   // sprachbefehl.js (defer) kommt beim ersten Laden später
    if (document.readyState !== "complete") addEventListener("load", () => liegengebliebenes(liste), { once: true });
    return;
  }
  neu.forEach((n) => VERSUCHT.add(n));
  RB_SPRACHE.uebernehmen();
}
const merken = (module) => LS.set("cache", module.map(({ _rueckfall, ...m }) => m));

/* ---------- Auf der Startseite abgehakt ----------
   Der Haken liegt als Datei im Kalender-Eingang, bis ein Kalender ihn übernimmt (meist sofort im Hintergrund, C39). Bis dahin steht die Aufgabe
   in kalender-daten.json noch offen und bleibt hier ausgeblendet: { id, zeit, datum (Fälligkeit beim Abhaken), datei (im Eingang) }. */
const ERLEDIGT_HIER = new Map(LS.get("erledigtHier", []).map((x) => (typeof x === "string" ? { id: x, zeit: LS.get("erledigtHierZeit", 0) || 0 } : x)).filter((x) => x?.id).map((x) => [x.id, x]));
const hakenSichern = () => LS.set("erledigtHier", [...ERLEDIGT_HIER.values()].slice(-200));
function hakenAbgleichen(haken, roh, uebergabeZeit, eingang) {
  for (const h of haken) {
    const a = roh?.aufgaben.find((x) => x.id === h.id);
    // Übernommen: erledigt, weg oder (Wiederholung) auf den nächsten Tag weitergerückt
    let fertig = !!roh && (!a || !!a.erledigt || (h.datum !== undefined && (a.faellig || "") !== h.datum));
    // Haken nicht mehr im Eingang, Aufgabe trotzdem offen: wieder geöffnet oder Haken verworfen. Eine Minute Luft für OneDrive.
    if (!fertig && h.datei) fertig = !!eingang && !eingang.includes(h.datei) && Date.now() - h.zeit > 60000 && (!!roh || uebergabeZeit > h.zeit);
    else if (!fertig) fertig = uebergabeZeit > h.zeit;   // Haken aus der Zeit vor C221
    if (fertig && ERLEDIGT_HIER.get(h.id) === h) ERLEDIGT_HIER.delete(h.id);
  }
  if (haken.length) hakenSichern();
}

/* ---------- Anzeige ---------- */
const ERLEDIGBAR = new Set(["aufgabe", "todo"]);
let alleUeber = false;
// Kennzeichnung: Symbol je Art, Farbe je Bereich (vom Modul geliefert) bzw. je Modul, Kürzel je Person
const SYMBOL = {
  termin: '<path d="M4 6.5h16V20H4zM4 10.5h16M8.5 3.5v5M15.5 3.5v5"/>',
  aufgabe: '<circle cx="12" cy="12" r="8"/><path d="M8.5 12.2l2.3 2.3 4.7-4.8"/>',
  todo: '<path d="M4 13.5h4.5l1.5 2.5h4l1.5-2.5H20M4 13.5 6.5 5h11l2.5 8.5V19H4z"/>',
  zahlung: '<path d="M16.5 7.5a5.5 5.5 0 1 0 0 9M5 10.5h8M5 13.5h8"/>',
  hinweis: '<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17h.01"/>',
};
// Farbe = Person (Peter blau, Jana grün, beide blau-grün); ohne Person Farbe des Moduls (nicht blau/grün)
// Peter blau, Jana grün, beide blau-grün, Kinder gelb, Familie violett, Geburtstage pink, Rot nur für Überfälliges
// Farben als CSS-Variablen (index.html), mit eigenen Tönen für hell
const PERSON_FARBE = { "Peter": "var(--p-peter)", "Jana": "var(--p-jana)", "Peter & Jana": "var(--p-beide)", "Kinder": "var(--p-kinder)", "Familie": "var(--p-familie)" };
const GEBURTSTAG_FARBE = "var(--p-geb)";
const MODUL_FARBE = {};
const ART_TEXT = { termin: "Termin", aufgabe: "Aufgabe", todo: "Scan-To-Do", zahlung: "Zahlung", hinweis: "Hinweis" };
const istModul = (m) => m.format === "rueb-cockpit";
function gruppen(module) {
  const h = heute(), g = { ueber: [], heute: [], morgen: [], woche: [], spaeter: [], fremd: [] }, ich = person();
  for (const m of module.filter(istModul)) for (const e of m.eintraege) {
    const x = { ...e, modul: m };
    const ende = e.bis || e.datum;
    // Aufgaben, die allein der andere erledigt, zählen hier nicht (C237). Termine bleiben: die gehen beide an.
    if (ich && ERLEDIGBAR.has(e.art) && e.person !== ich && PERSONEN.includes(e.person)) { if (e.datum <= plusTage(h, 1)) g.fremd.push(x); }
    else if (e.datum < h && ERLEDIGBAR.has(e.art)) g.ueber.push(x);
    else if (ende < h) continue;                       // vergangene Termine und Zahlungen
    else if (e.datum <= h) g.heute.push(x);
    else if (e.datum === plusTage(h, 1)) g.morgen.push(x);
    else if (e.datum <= plusTage(h, 7)) g.woche.push(x);
    else g.spaeter.push(x);
  }
  const sort = (a, b) => (a.datum + (a.zeit || "")).localeCompare(b.datum + (b.zeit || ""));
  for (const k in g) g[k].sort(sort);
  return g;
}
function zeile(e) {
  const a = zeileLink(e);
  if (e.modul.modul !== "kalender" || e.art !== "aufgabe" || String(e.id).startsWith("wv:") || ERLEDIGT_HIER.has(e.id)) return a;
  return `<div class="e-mit-haken"><button type="button" class="e-haken" data-ab="${esc(e.id)}" data-datum="${esc(e.datum)}" data-titel="${esc(e.titel)}" aria-label="„${esc(e.titel)}“ erledigt"></button>${a}</div>`;
}
// Aufgaben öffnen im Kalender direkt ihre Leseansicht, nicht nur den Monat
const aufgabeLink = (id) => `kalender/#aufgabe=${encodeURIComponent(id)}`;
function zeileLink(e) {
  const sub = [datumKurz(e.datum) + (e.zeit ? " " + e.zeit : ""), e.betragText].filter(Boolean).map(esc).join(" · ");
  const href = e.link || (e.modul.modul === "kalender" && e.art === "aufgabe" && e.id ? aufgabeLink(e.id) : e.modul.link) || "#";
  const geb = /geburtstag/i.test(e.titel || "") && e.art !== "aufgabe";   // nur echte Geburtstage, keine Aufgaben „Geschenk zum Geburtstag“
  const farbe = geb ? GEBURTSTAG_FARBE : PERSON_FARBE[e.person] || MODUL_FARBE[e.modul.modul] || "var(--p-ohne)";
  const strich = e.person === "Peter & Jana" && !geb ? "var(--p-peter)" : farbe;
  const chips = `<span class="chip">${ART_TEXT[e.art] || esc(e.art)}</span>${geb ? `<span class="chip chip-person" style="--pf:${GEBURTSTAG_FARBE}">Geburtstag</span>` : ""}${e.bereich ? `<span class="chip">${esc(e.bereich)}</span>` : ""}${PERSON_FARBE[e.person] ? `<span class="chip chip-person" style="--pf:${PERSON_FARBE[e.person]}">${esc(e.person)}</span>` : ""}`;
  return `<a class="eintrag art-${esc(e.art)}" href="${esc(href)}" style="--bs:${strich}" title="${esc(e.modul.name)}">
    <svg class="e-symbol" viewBox="0 0 24 24" aria-hidden="true">${SYMBOL[e.art] || SYMBOL.hinweis}</svg>
    <span class="e-text">${esc(e.titel)}<span class="e-sub">${sub}</span><span class="etiketten">${chips}</span></span>
  </a>`;
}
/* ---------- Ausbauplan (Datei „rueb-ausbau“, pflegt Claude) ----------
   Nur unter „KI“, nicht mehr auf „Heute“ (C181). Alles ist klappbar und startet zugeklappt. Stand = Änderungszeit der Datei im OneDrive; „Als Nächstes“ entsteht aus den
   Wiedervorlagen, nicht aus dem Freitext „naechste“ der Datei, der veraltet (C197). */
/* Aufgeklappt bleibt etwas nur, solange man in der Ansicht ist (C255): Auffrischen und Abhaken ändern nichts, nach jedem
   Wechsel (Modul, Chat, Medien, KI, Mehr) ist wieder alles zu. Deshalb nur im Speicher der Seite, nicht mehr auf dem Gerät. */
let KLAPP = {};
LS.del("klapp");   // bis C253 dauerhaft gemerkt
const klapp = (k) => `data-klapp="${k}"${KLAPP[k] ? " open" : ""}`;
// Gruppen der Tagesliste (C151): offen, sobald man den Hinweis aufklappt, damit nichts Fälliges übersehen wird
const klappOffen = (k) => `data-klapp="${k}"${KLAPP[k] === false ? "" : " open"}`;
const tagGruppe = (k, titel, anzahl, inhalt, zusatz = "") => `<details class="gruppe tag-gruppe g-${k}" ${klappOffen("tag-" + k)}><summary><h2>${titel} <span>${anzahl}</span>${zusatz ? `<small>${zusatz}</small>` : ""}</h2></summary>${inhalt}</details>`;
document.addEventListener("toggle", (e) => {
  const k = e.target.dataset?.klapp; if (!k) return;
  KLAPP[k] = e.target.open;
}, true);
function allesZuklappen() {
  KLAPP = {}; hinweisOffen = false; alleUeber = false; pushOffen.clear();
  bereicheRender();
  document.querySelectorAll("main details[open]:not(#tag details)").forEach((d) => { d.open = false; });
  if (!gezeigt) return;
  const melden = [...document.querySelectorAll("#tag > .tag-meldung")];   // „Offline“ und „Erneut anmelden“ gelten weiter
  render(gezeigt); $("#tag").prepend(...melden);
}
const WER_TEXT = { Sie: "Ihre Schritte", Entscheidung: "Zu entscheiden", Claude: "Baut Claude" };
function ausbauHtml(a) {
  if (!a) return "";
  const h = heute(), offen = a.punkte.filter((p) => p.status !== "erledigt");
  if (!offen.length) return "";
  const faellig = offen.filter((p) => p.wiedervorlage && p.wiedervorlage <= h);
  const kommend = offen.filter((p) => p.wiedervorlage > h && p.status !== "zurückgestellt"), tag = kommend.map((p) => p.wiedervorlage).sort()[0];
  const punkt = (p) => `<li><span class="ab-titel">${esc(p.titel)}</span>${p.modul || p.art || p.status !== "offen" ? `<span>${[p.status !== "offen" && p.status, p.modul, p.art].filter(Boolean).map((c) => `<span class="ab-chip">${esc(c)}</span>`).join("")}</span>` : ""}${p.notiz || p.wiedervorlage ? `<span class="e-sub">${[p.wiedervorlage && "Wiedervorlage " + datumKurz(p.wiedervorlage), p.notiz].filter(Boolean).map(esc).join(" · ")}</span>` : ""}</li>`;
  const gruppe = (w) => { const l = offen.filter((p) => (WER_TEXT[p.wer] ? p.wer : "Sie") === w); return l.length ? `<details class="ab-gruppe" ${klapp("ausbau-" + w)}><summary>${WER_TEXT[w]} <span>${l.length}</span></summary><ol>${l.map(punkt).join("")}</ol></details>` : ""; };
  return `<details class="ausbau" ${klapp("ausbau")}><summary>Ausbauplan <span>${offen.length} offen · Stand ${esc(zeitDe(a._geaendert || a.stand))}</span></summary>
    ${tag ? `<p class="ab-naechste"><b>Als Nächstes, ${esc(datumKurz(tag))}:</b> ${kommend.filter((p) => p.wiedervorlage === tag).map((p) => esc(p.titel)).join(" · ")}</p>` : ""}
    ${faellig.length ? `<details class="ab-gruppe" ${klapp("ausbau-dran")}><summary>Jetzt dran <span>${faellig.length}</span></summary><ol>${faellig.map(punkt).join("")}</ol></details>` : ""}
    ${["Sie", "Entscheidung", "Claude"].map(gruppe).join("")}
  </details>`;
}
/* ---------- Bereich KI: Sprechen, Claude, Ausbauplan, Projektgedächtnis (nur lesen) ---------- */
let AUSBAU = null, GEDAECHTNIS = null;
const GEDAECHTNIS_ORDNER = "KI-Gedächtnis";
async function graphJson(url) {
  const tok = await AUTH.token();
  if (!tok) return null;
  const res = await fetch(url, { headers: { Authorization: "Bearer " + tok } });
  if (!res.ok) return null;
  return res.json();
}
const op = (p) => (window.ORDNER ? ORDNER.pfad(p) : p);  // Speicherort nach Ordner-Umzug (ordner.js)
const pfadTeile = (p) => op(p).split("/").map(encodeURIComponent).join("/");
async function textLaden(pfad) {
  const m = await graphJson(`${GRAPH}/root:/${pfadTeile(pfad)}?$select=id,name,@microsoft.graph.downloadUrl`);
  if (!m) return null;
  const r = await window.RB_LADEN.datei(m);
  return r.ok ? r.text() : null;
}
// Kleines Markdown: Überschriften, Listen, fett, Code; alles vorher maskiert
function md(text) {
  const inl = (z) => esc(z).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>");
  let html = "", liste = "";
  const zu = () => { if (liste) { html += `</${liste}>`; liste = ""; } };
  for (const roh of String(text || "").split(/\r?\n/)) {
    const z = roh.trimEnd();
    let m;
    if ((m = /^(#{1,3})\s+(.*)$/.exec(z))) { zu(); html += `<h${m[1].length}>${inl(m[2])}</h${m[1].length}>`; }
    else if ((m = /^\s*[-*•]\s+(.*)$/.exec(z))) { if (liste !== "ul") { zu(); html += "<ul>"; liste = "ul"; } html += `<li>${inl(m[1])}</li>`; }
    else if ((m = /^\s*\d+\.\s+(.*)$/.exec(z))) { if (liste !== "ol") { zu(); html += "<ol>"; liste = "ol"; } html += `<li>${inl(m[1])}</li>`; }
    else if (!z.trim()) zu();
    else { zu(); html += `<p>${inl(z)}</p>`; }
  }
  zu();
  return html;
}
async function gedaechtnisLaden() {
  const j = await graphJson(`${GRAPH}/root:/${pfadTeile(GEDAECHTNIS_ORDNER)}:/children?$select=name,folder,file,webUrl&$top=100`);
  const v = j?.value || [];
  GEDAECHTNIS = { projekte: v.filter((x) => x.folder).sort((a, b) => a.name.localeCompare(b.name, "de")), dateien: v.filter((x) => x.file && /\.md$/i.test(x.name)).sort((a, b) => b.name.localeCompare(a.name)) };
  kiRender();
}
/* Ausbauplan aktuell halten (C197): beim Öffnen von „KI“, beim Zurückkehren, sobald wieder Netz da ist und jede Minute,
   solange „KI“ offen ist. Erst nur die Kennung (eTag) abfragen, die Datei selbst nur laden, wenn sie sich geändert hat. */
let planLaeuft = null, planGeprueft = 0, planFehler = "";
function planRender() {
  const ziel = $("#ki-plan");
  if (!ziel) return;
  const info = planFehler ? `Nicht aktualisiert: ${planFehler}${AUSBAU ? " Angezeigt wird der letzte Stand." : ""}`
    : planGeprueft ? `Mit OneDrive abgeglichen ${zeitDe(new Date(planGeprueft).toISOString())}` : "Wird mit OneDrive abgeglichen …";
  ziel.innerHTML = `${ausbauHtml(AUSBAU) || `<h2>Ausbauplan</h2>${AUSBAU ? "<p>Keine offenen Punkte.</p>" : ""}`}
    <p class="ab-abgleich${planFehler ? " fehler" : ""}" role="status">${esc(info)}</p>${planFehler ? `<button type="button" class="knopf" id="plan-neu">Erneut laden</button>` : ""}`;
  $("#plan-neu")?.addEventListener("click", planAktualisieren);
}
const planUebernehmen = (neu) => { if (neu && !(AUSBAU?._geaendert > (neu._geaendert || ""))) AUSBAU = neu; };   // nie hinter einen neueren Stand zurück
function planAktualisieren() {
  planLaeuft ||= (async () => {
    try {
      const tok = await AUTH.token();
      if (!tok) throw new Error("Bitte unter „Start“ mit Microsoft anmelden.");
      await window.ORDNER?.klaeren(tok);
      const kopf = { headers: { Authorization: "Bearer " + tok }, cache: "no-store" };
      const res = await fetch(`${GRAPH}/root:/${pfadTeile(CFG.ordner + "/ausbau.json")}?$select=id,eTag,lastModifiedDateTime,@microsoft.graph.downloadUrl`, kopf);
      if (!res.ok) throw new Error(res.status === 404 ? "ausbau.json im OneDrive nicht gefunden." : `OneDrive meldet ${res.status}.`);
      const f = await res.json();
      if (!AUSBAU || !f.eTag || AUSBAU._etag !== f.eTag) {
        const d = await window.RB_LADEN.datei(f);
        if (!d.ok) throw new Error(`OneDrive meldet ${d.status}.`);
        const j = await d.json().catch(() => null);
        if (j?.format !== "rueb-ausbau" || !Array.isArray(j.punkte)) throw new Error("ausbau.json ist nicht lesbar.");
        AUSBAU = { ...j, _etag: f.eTag, _geaendert: f.lastModifiedDateTime };
        const c = LS.get("cache", null);
        if (Array.isArray(c)) LS.set("cache", [...c.filter((m) => m.format !== "rueb-ausbau"), AUSBAU]);
      }
      planGeprueft = Date.now(); planFehler = "";
    } catch (e) { planFehler = e instanceof TypeError || navigator.onLine === false ? "keine Verbindung." : e.message || String(e); }
    planLaeuft = null;
    planRender();
  })();
  return planLaeuft;
}
const planWennOffen = () => { if (!document.hidden && document.body.classList.contains("ansicht-ki")) planAktualisieren(); };
document.addEventListener("visibilitychange", planWennOffen);
addEventListener("online", planWennOffen);
setInterval(planWennOffen, 60 * 1000);
function kiRender() {
  const ziel = $("#ki");
  if (!ziel) return;
  const g = GEDAECHTNIS;
  ziel.innerHTML = `
  <div class="ki-karte">
    <h2>Eintragen per Sprache</h2>
    <p>Mikrofon antippen und sagen, zum Beispiel „Morgen 10 Uhr Zahnarzt für Jana“. Datum, Uhrzeit, Person und Wiederholung werden erkannt, Sie prüfen und sichern.</p>
    <div class="ki-knoepfe"><a class="knopf primaer" href="kalender/#sprechen">Neuer Eintrag per Sprache</a><a class="knopf" href="https://claude.ai/new" target="_blank" rel="noopener">Mit Claude besprechen</a></div>
  </div>
  <div class="ki-karte" id="ki-plan"></div>
  <div class="ki-karte gedaechtnis">
    <h2>Projektgedächtnis</h2>
    <p>Was Claude sich merkt: Stand, Regeln und offene Punkte je Projekt (OneDrive „${GEDAECHTNIS_ORDNER}“, nur lesen).</p>
    ${!g ? `<p>Wird geladen …</p>` : `${g.projekte.map((p) => `<details data-projekt="${esc(p.name)}"><summary>${esc(p.name)}</summary><div class="md">Wird geladen …</div></details>`).join("")}
      ${g.dateien.length ? `<details data-dateien><summary>Entscheidungen <span>${g.dateien.length}</span></summary>${g.dateien.map((d) => `<details data-datei="${esc(d.name)}"><summary>${esc(d.name.replace(/\.md$/i, ""))}</summary><div class="md">Wird geladen …</div></details>`).join("")}</details>` : ""}`}
  </div>`;
  planRender();
  ziel.querySelectorAll("details[data-projekt]").forEach((d) => d.addEventListener("toggle", async () => {
    if (!d.open || d.dataset.geladen) return;
    d.dataset.geladen = "1";
    const name = d.dataset.projekt, box = d.querySelector(".md");
    const [index, liste] = await Promise.all([textLaden(`${GEDAECHTNIS_ORDNER}/${name}/00 Index.md`).catch(() => null),
      graphJson(`${GRAPH}/root:/${pfadTeile(`${GEDAECHTNIS_ORDNER}/${name}`)}:/children?$select=name,file,webUrl&$top=100`).catch(() => null)]);
    const sitzungen = (liste?.value || []).filter((x) => x.file && x.name !== "00 Index.md").sort((a, b) => b.name.localeCompare(a.name));
    box.innerHTML = (index ? md(index) : "<p>Kein Index vorhanden.</p>") +
      (sitzungen.length ? `<h3>Dateien</h3><ul class="sitzungen">${sitzungen.map((x) => `<li><a href="${esc(x.webUrl)}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join("")}</ul>` : "");
  }));
  ziel.querySelectorAll("details[data-datei]").forEach((d) => d.addEventListener("toggle", async () => {
    if (!d.open || d.dataset.geladen) return;
    d.dataset.geladen = "1";
    const t = await textLaden(`${GEDAECHTNIS_ORDNER}/${d.dataset.datei}`).catch(() => null);
    d.querySelector(".md").innerHTML = t ? md(t) : "<p>Konnte nicht geladen werden.</p>";
  }));
}
/* ---------- Globale Suche (nur lesen): Kalender, Familie, Real Cash, Ausbauplan, Mails, Dateien im OneDrive ---------- */
const QUELLEN = { kalender: "Kalender App/kalender-daten.json", familie: "Familie App/familie-daten.json" };
let SUCHDATEN = null, SUCHE_ZEIT = 0;
async function jsonLaden(pfad) { const t = await textLaden(pfad).catch(() => null); try { return t ? JSON.parse(t) : null; } catch { return null; } }
async function suchdatenLaden() {
  if (SUCHDATEN && Date.now() - SUCHE_ZEIT < 120000) return SUCHDATEN;
  const [k, f] = await Promise.all([jsonLaden(QUELLEN.kalender), jsonLaden(QUELLEN.familie)]);
  const z = [];
  const dd = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "");
  for (const a of k?.aufgaben || []) if (!a.erledigt) z.push({ g: "Aufgaben", t: a.titel, s: [dd(a.faellig), a.person, a.bereich, a.notiz].filter(Boolean).join(" · "), u: a.id ? aufgabeLink(a.id) : "kalender/#aufgaben" });
  for (const t of k?.termine || []) z.push({ g: "Termine", t: t.titel, s: [dd(t.datum), t.zeit, t.ort, t.person, t.notiz].filter(Boolean).join(" · "), u: "kalender/#kalender" });
  for (const l of f?.listen || []) { z.push({ g: "Listen", t: l.name, s: `${l.punkte.filter((p) => !p.erledigt).length} offen`, u: "familie/#listen" }); for (const p of l.punkte) if (!p.erledigt) z.push({ g: "Listen", t: p.text, s: `auf „${l.name}“`, u: "familie/#listen" }); }
  for (const r of f?.routinen || []) z.push({ g: "Routinen", t: r.text, s: r.person || "", u: "gesundheit/vorsorge/#routinen" });
  for (const v of f?.vertraege || []) z.push({ g: "Verträge", t: v.name, s: [v.art, v.anbieter, v.vertragsnummer, v.kategorie, v.notiz].filter(Boolean).join(" · "), u: "familie/#geld" });
  for (const x of f?.gesundheit || []) z.push({ g: "Gesundheit", t: x.titel, s: [x.art, x.person, dd(x.datum), x.notiz].filter(Boolean).join(" · "), u: "gesundheit/vorsorge/" });
  for (const x of f?.wiki || []) z.push({ g: "Wiki", t: x.titel, s: (x.text || "").replace(/[#*]/g, "").slice(0, 80), u: "familie/#wiki", voll: x.text });
  for (const x of f?.karten || []) z.push({ g: "Kundenkarten", t: x.name, s: x.person || "", u: "familie/#karten" });
  // Real Cash: Pfad und Daten wie im Modul (gemeinsamer Gerätespeicher), nichts davon steht im Code
  const rc = await realcashLaden();
  const eu = (n) => Number(n || 0).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  for (const x of rc?.posten || []) z.push({ g: "Finanzen", t: x.bezeichnung || "Zahlung", s: [`${x.richtung === "Zugang" ? "+" : "−"}${eu(x.betrag)}`, x.rhythmus, x.konto, x.verursacher, x.notiz].filter(Boolean).join(" · "), u: "realcash/#plan" });
  for (const x of rc?.vermoegen || []) z.push({ g: "Finanzen", t: x.name || "Vermögen", s: [{ kredit: "Kredit", bauspar: "Bausparvertrag", immobilie: "Immobilie", depot: "Depot" }[x.typ] || x.typ, x.notiz].filter(Boolean).join(" · "), u: x.typ === "kredit" ? "realcash/#darlehen" : "realcash/#vermoegen" });
  // Private Darlehen (C257): Finanzen führt sie; was dort noch nicht übernommen ist, steht in der Familie-Datei
  const da = new Set([...(rc?.darlehen || []).map((x) => x.id), ...(rc?.einstellungen?.darlehenAusFamilie || [])]);
  // In Familie ist der Betrag freier deutscher Text („1.234,50“); Unlesbares wird gezeigt, wie es dasteht
  const betrag = (b) => { if (typeof b === "number") return eu(b); const s = String(b ?? "").replace(/−/g, "-").replace(/\s|€/g, ""), n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : /^-?\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s); return s && Number.isFinite(n) ? eu(n) : String(b ?? ""); };
  for (const x of [...(rc?.darlehen || []), ...(f?.darlehen || []).filter((y) => !da.has(y.id))]) z.push({ g: "Darlehen", t: x.bemerkung || "Darlehen", s: [x.person, dd(x.datum), betrag(x.betrag)].filter(Boolean).join(" · "), u: "realcash/#darlehen" });
  if (window.RB_CHAT) z.push(...(await RB_CHAT.suchdaten().catch((e) => { console.warn("Chat-Suche", e); return []; })));   // alle Monate (C96)
  for (const p of AUSBAU?.punkte || []) z.push({ g: "Ausbauplan", t: p.titel, s: [p.id, p.status, p.modul].filter(Boolean).join(" · "), u: "#ki" });
  SUCHDATEN = z; SUCHE_ZEIT = Date.now();
  return z;
}
async function realcashLaden() {
  let pfad = null, cache = null;
  try { pfad = JSON.parse(localStorage.getItem("rc.dateipfad") || "null"); } catch {}
  try { cache = JSON.parse(localStorage.getItem("rc.cache") || "null"); } catch {}
  if (pfad) { const d = await jsonLaden(pfad); if (d) return d; }
  return cache?.daten || null;   // offline oder ohne Pfad: letzter Stand, den Real Cash auf diesem Gerät hatte
}
// Mails: eigenes Zugriffstoken nur im Arbeitsspeicher, mit der Berechtigung, die das Büro schon hat; gelesen wird nur
let MAIL_TOKEN = null;
async function mailToken() {
  if (MAIL_TOKEN && Date.now() < MAIL_TOKEN.ablauf) return MAIL_TOKEN.access;
  const t = LS.get("token", null);
  if (!t?.refresh) return null;
  const res = await fetch(`${AUTH.basis()}/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CFG.clientId, scope: "openid profile offline_access Mail.ReadWrite", grant_type: "refresh_token", refresh_token: t.refresh }) });
  if (!res.ok) return null;
  const j = await res.json();
  MAIL_TOKEN = { access: j.access_token, ablauf: Date.now() + (j.expires_in - 60) * 1000 };
  return MAIL_TOKEN.access;
}
async function mailSuche(q) {
  const tok = await mailToken().catch(() => null);
  if (!tok) return [];
  const such = '"' + q.replace(/["\\]/g, " ").trim() + '"';
  const res = await fetch(`https://graph.microsoft.com/v1.0/me/messages?$search=${encodeURIComponent(such)}&$top=15&$select=subject,from,receivedDateTime,webLink,bodyPreview`, { headers: { Authorization: "Bearer " + tok } }).catch(() => null);
  if (!res?.ok) return [];
  const j = await res.json();
  return (j.value || []).map((m) => ({ g: "Mails", t: m.subject || "(ohne Betreff)", s: [m.from?.emailAddress?.name || m.from?.emailAddress?.address, m.receivedDateTime ? new Date(m.receivedDateTime).toLocaleDateString("de-DE") : "", (m.bodyPreview || "").slice(0, 70)].filter(Boolean).join(" · "), u: m.webLink || "scan-eingang/#post", extern: !!m.webLink, server: true }));
}
async function dateiSuche(q) {
  const j = await graphJson(`${GRAPH}/root/search(q='${encodeURIComponent(q.replace(/'/g, "''"))}')?$select=name,webUrl,lastModifiedDateTime,parentReference,file&$top=15`).catch(() => null);
  return (j?.value || []).filter((x) => x.file).map((x) => ({ g: "Dateien im OneDrive", t: x.name, s: [(x.parentReference?.path || "").replace(/^\/drive\/root:\/?/, ""), x.lastModifiedDateTime ? new Date(x.lastModifiedDateTime).toLocaleDateString("de-DE") : ""].filter(Boolean).join(" · "), u: x.webUrl, extern: true }));
}
// Treffer markieren: ein Durchgang über den Rohtext (sonst träfe ein kurzes Wort wie „a“ die eingefügten <mark>-Tags)
const hervor = (text, woerter) => {
  const w = woerter.filter((x) => x.length >= 2).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!w.length) return esc(text);
  const re = new RegExp(`(${w.join("|")})`, "ig");
  return String(text).split(re).map((teil, i) => (i % 2 ? `<mark>${esc(teil)}</mark>` : esc(teil))).join("");
};
let suchLauf = 0;
async function suchen(q) {
  const lauf = ++suchLauf, ziel = $("#treffer");
  q = q.trim();
  document.body.classList.toggle("sucht", q.length >= 2);
  ziel.hidden = q.length < 2;
  if (q.length < 2) { ziel.innerHTML = ""; return; }
  const woerter = q.toLowerCase().split(/\s+/).filter(Boolean);
  const passt = (x) => { const h = `${x.t} ${x.s} ${x.voll || ""}`.toLowerCase(); return woerter.every((w) => h.includes(w)); };
  const ORDNUNG = ["Aufgaben", "Termine", "Chat", "Mails", "Finanzen", "Listen", "Kundenkarten", "Verträge", "Fristen"];
  const rang = (g) => { const i = ORDNUNG.indexOf(g); return i < 0 ? 99 : i; };
  const zeigen = (liste, laeuft) => {
    const gruppen = {};
    for (const x of liste) (gruppen[x.g] = gruppen[x.g] || []).push(x);
    ziel.innerHTML = Object.entries(gruppen).sort((a, b) => rang(a[0]) - rang(b[0])).map(([g, l]) => `<div class="gruppe-t"><h2>${esc(g)} · ${l.length}</h2>${l.slice(0, 12).map((x) => `<a href="${esc(x.u)}"${x.extern ? ' target="_blank" rel="noopener"' : ""}>${hervor(x.t, woerter)}${x.s ? `<span>${hervor(x.s, woerter)}</span>` : ""}</a>`).join("")}</div>`).join("")
      || `<div class="gruppe-t"><p class="leer-t">${laeuft ? "Suche läuft …" : "Nichts gefunden."}</p></div>`;
  };
  try {
    const lokal = (await suchdatenLaden()).filter(passt);
    if (lauf !== suchLauf) return;
    zeigen(lokal, true);
    // Mails sucht der Server selbst (Betreff, Absender, Text); die Treffer stehen nicht noch einmal im Text-Filter
    const [mails, dateien] = await Promise.all([mailSuche(q), dateiSuche(q)]);
    if (lauf !== suchLauf) return;
    zeigen([...lokal, ...mails, ...dateien], false);
  } catch (e) { if (lauf === suchLauf) ziel.innerHTML = `<p class="fehler">Suche nicht möglich: ${esc(e.message || e)}</p>`; }
}
// Suchfeld steht immer unten über dem Menü (C183). Enter bestätigt und schließt die Tastatur; Feld leeren oder ein Reiter beendet die Suche
function sucheBeenden() {
  const feld = $("#suche");
  clearTimeout(suchen.t); feld.value = ""; feld.blur(); suchen("");
}
$("#suche").addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(suchen.t); suchen(e.target.value); e.target.blur(); } });
document.querySelectorAll(".reiter a").forEach((a) => a.addEventListener("click", sucheBeenden));
document.getElementById("suche")?.addEventListener("input", (e) => { clearTimeout(suchen.t); suchen.t = setTimeout(() => suchen(e.target.value), 300); });

/* ---------- Favoriten und Mehr ---------- */
const ZIELE = [
  ["sprechen", "Sprechen", "./#befehl"], ["aufgaben", "Aufgaben", "kalender/#aufgaben"], ["kalender", "Kalender", "kalender/#kalender"],
  ["listen", "Einkauf & Listen", "familie/#listen"], ["routinen", "Routinen", "gesundheit/vorsorge/#routinen"], ["vertraege", "Verträge", "scan-eingang/#vertraege"],
  ["karten", "Kundenkarten", "familie/#karten"], ["wiki", "Wiki", "familie/#wiki"], ["post", "Post", "scan-eingang/#post"],
  ["realcash", "Finanzen", "realcash/"], ["passwoerter", "Passwörter", "passwoerter/"], ["trading", "Trading", "trading/"], ["musik", "Musik", "./#musik"], ["medien", "Medien", "./#medien"], ["erinnerungen", "Erinnerungen", "./#erinnerungen"], ["chat", "Chat", "./#chat"], ["ki", "KI", "#ki"],
  ["steuer", "Steuer", "scan-eingang/#steuer"], ["euer", "EÜR", "scan-eingang/#euer"], ["darlehen", "Darlehen", "realcash/#darlehen"], ["gesundheit", "Vorsorge", "gesundheit/vorsorge/"], ["kraft", "Training", "gesundheit/#kraft"], ["laufen", "Laufen", "gesundheit/#laufen"], ["rauchfrei", "Rauchfrei", "gesundheit/vorsorge/#rauchfrei"],
  ["rcplan", "Plan", "realcash/#plan"], ["rckalender", "Kontenkalender", "realcash/#kalender"], ["vermoegen", "Vermögen", "realcash/#vermoegen"],
];
// Standard, solange auf dem Gerät nichts eigenes gewählt ist. Seit C237 für beide gleich und nur Unterbereiche:
// Kalender und Real Cash (Janas Wunsch vom 14.12.) stehen jetzt als große Kacheln oben, das Mikrofon neben der Suche.
const FAV_STANDARD = ["aufgaben", "listen", "karten", "vertraege"];
// „Scans“ ist in „Post“ aufgegangen (C150): eine gespeicherte Wahl wird zu „Post“, ohne doppelte Kachel
const favoriten = () => [...new Set(LS.get("favoriten", FAV_STANDARD).map((k) => (k === "scans" ? "post" : k)))];
function favoritenRender() {
  const f = favoriten();
  $("#favoriten").innerHTML = f.map((k) => ZIELE.find(([x]) => x === k)).filter(Boolean).map(([k, t, u]) => `<a data-fav="${esc(k)}" href="${esc(u)}"${/^https:/.test(u) ? ' target="_blank" rel="noopener"' : ""}>${esc(t)}</a>`).join("");
}
// „Alle Bereiche“ (C237): Verzeichnis unter den Kacheln. Seit C256 links das Modul, daneben seine Unterbereiche, in der Reihenfolge der Kacheln
const VERZEICHNIS = { "kalender/": ["kalender", "aufgaben"], "scan-eingang/": ["post", "vertraege", "steuer", "euer"], "realcash/": [["Übersicht", "realcash/#heute"], "rcplan", "rckalender", "vermoegen", "darlehen", "trading"],
  "familie/": ["listen", "karten", "wiki"], "gesundheit/": ["routinen", "kraft", "laufen", "gesundheit", "rauchfrei"], "#medien": ["musik", "erinnerungen", ["Filme & Serien", "./#dateien"]] };
function bereicheRender() {
  const box = $("#bereiche"), link = (z) => { const [t, u] = Array.isArray(z) ? z : ZIELE.find(([k]) => k === z).slice(1); return `<a href="${esc(u)}">${esc(t)}</a>`; };
  box.innerHTML = `<summary>Alle Bereiche</summary><div id="bereiche-liste">${[...document.querySelectorAll(".module a.modul")].map((m) => { const u = m.getAttribute("href");
    return `<div class="b-zeile" data-modul="${esc(u)}"><a class="b-modul" href="${esc(u)}">${esc(m.querySelector(".name").textContent)}</a><div class="b-ziele">${(VERZEICHNIS[u] || []).map(link).join("")}</div></div>`; }).join("")}</div>
    <p class="b-wink">Reihenfolge ändern: Modul festhalten und ziehen, hier oder oben bei den Kacheln.</p>`;
  box.open = false;
}
// Abmelden in allen Modulen: Anmeldedaten aller Module auf diesem Gerät löschen
const PRAEFIXE = ["rb.", "ka.", "se.", "fa.", "rc."];
function ueberallAbmelden() {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (PRAEFIXE.some((p) => k.startsWith(p)) && /\.(token|konto|pkce)$/.test(k)) localStorage.removeItem(k);
  }
  location.replace(location.pathname + "#heute"); location.reload();
}
/* ---------- Module und Favoriten durch Festhalten verschieben (C180) ----------
   Reihenfolge gilt je Gerät. Kurz tippen öffnet, wischen scrollt wie bisher; erst nach HALTEN ms ohne Bewegung
   wird verschoben. Umgehängt werden nur die Nachbarn, nie das gehaltene Element: sonst bricht die Berührung ab. */
const HALTEN = 400;
function ziehbar(kasten, sel, fertig) {
  let el = null, an = false, uhr = 0, bild = 0, x = 0, y = 0, x0 = 0, y0 = 0, gx = 0, gy = 0, klickSperre = 0;
  const alle = () => [...kasten.querySelectorAll(sel)], quer = () => getComputedStyle(kasten).display === "flex";
  const platz = () => { el.style.transform = ""; const r = el.getBoundingClientRect(); el.style.transform = `translate(${x - gx - r.left}px, ${quer() ? 0 : y - gy - r.top}px) scale(1.04)`; };
  const einordnen = () => {
    const l = alle(), i = l.indexOf(el), r = l.map((e) => e.getBoundingClientRect());
    let j = i;
    if (quer()) { while (j < l.length - 1 && x > (r[j + 1].left + r[j + 1].right) / 2) j++; while (j === i && j > 0 && x < (r[j - 1].left + r[j - 1].right) / 2) { j--; break; } }
    else { const k = r.findIndex((q, n) => n !== i && x >= q.left && x <= q.right && y >= q.top && y <= q.bottom);
      // Ungleich hohe Zeilen: erst tauschen, wenn der Finger danach auf dem eigenen Platz liegt, sonst springen beide hin und her
      if (k >= 0 && (k > i ? y >= r[k].bottom - r[i].height : y <= r[k].top + r[i].height)) j = k; }
    if (j > i) l.slice(i + 1, j + 1).forEach((e) => el.before(e));
    else if (j < i) l.slice(j, i).reverse().forEach((e) => el.after(e));
  };
  // Am Rand mitscrollen: Favoriten seitlich, Module mit der Seite
  const lauf = () => {
    if (!an) return;
    if (quer()) { const k = kasten.getBoundingClientRect(); if (x < k.left + 36) kasten.scrollLeft -= 6; else if (x > k.right - 36) kasten.scrollLeft += 6; }
    else { const unten = innerHeight - ($("#unten")?.offsetHeight || 0); if (y < 70) scrollBy(0, -7); else if (y > unten - 40) scrollBy(0, 7); }
    einordnen(); platz();
    bild = requestAnimationFrame(lauf);
  };
  const ende = (sichern) => {
    clearTimeout(uhr); cancelAnimationFrame(bild);
    if (an) {
      el.style.transform = ""; el.classList.remove("gezogen"); kasten.classList.remove("ordnen");
      klickSperre = Date.now() + 400;   // Loslassen darf das Modul nicht öffnen
      if (sichern) fertig(alle());
    }
    an = false; el = null;
  };
  kasten.addEventListener("pointerdown", (e) => {
    if (el || !e.isPrimary || e.button) return;
    const z = e.target.closest(sel); if (!z) return;
    el = z; x = x0 = e.clientX; y = y0 = e.clientY;
    uhr = setTimeout(() => {
      const r = el.getBoundingClientRect(); gx = x0 - r.left; gy = y0 - r.top; an = true;
      el.classList.add("gezogen"); kasten.classList.add("ordnen"); navigator.vibrate?.(15);
      lauf();
    }, HALTEN);
  });
  document.addEventListener("pointermove", (e) => {
    if (!el || !e.isPrimary) return;
    x = e.clientX; y = e.clientY;
    if (!an && Math.hypot(x - x0, y - y0) > 8) ende(false);   // wischen, nicht halten
  });
  document.addEventListener("pointerup", (e) => { if (el && e.isPrimary) ende(true); });
  document.addEventListener("pointercancel", (e) => { if (el && e.isPrimary) ende(true); });
  kasten.addEventListener("touchmove", (e) => { if (an) e.preventDefault(); }, { passive: false });
  kasten.addEventListener("contextmenu", (e) => { if (el || Date.now() < klickSperre) e.preventDefault(); });   // Link-Menü des Handys; Rechtsklick am PC bleibt
  kasten.addEventListener("dragstart", (e) => e.preventDefault());
  kasten.addEventListener("click", (e) => { if (Date.now() < klickSperre) { e.preventDefault(); e.stopPropagation(); } }, true);
}
{
  const kasten = $(".module"), schluessel = (a) => a.getAttribute("href");
  const ordnen = () => {
    const reihe = LS.get("modulReihe", []), rang = (a) => { const i = reihe.indexOf(schluessel(a)); return i < 0 ? reihe.length : i; };   // neue Module hinten
    if (reihe.length) kasten.append(...[...kasten.querySelectorAll("a.modul")].sort((a, b) => rang(a) - rang(b)));
  };
  ordnen(); bereicheRender();
  // Eine Reihenfolge für Kacheln und „Alle Bereiche“ (C256)
  ziehbar(kasten, "a.modul", (l) => { LS.set("modulReihe", l.map(schluessel)); const offen = $("#bereiche").open; bereicheRender(); $("#bereiche").open = offen; });
  ziehbar($("#bereiche"), ".b-zeile", (l) => { LS.set("modulReihe", l.map((z) => z.dataset.modul)); ordnen(); });
  ziehbar($("#favoriten"), "a", (l) => LS.set("favoriten", l.map((a) => a.dataset.fav)));
}
/* ---------- Wischen auf „Heute“ öffnet ein gewähltes Modul (C187, Richtungen getauscht und weich in C198) ----------
   Linkswisch = Kalender, Rechtswisch = Post, je Gerät unter „Mehr“ änderbar. Die Bewegung selbst steht in wischen.js. */
const WISCH_STANDARD = { links: "kalender", rechts: "post" };
const wischZiel = (r) => { const k = { ...WISCH_STANDARD, ...LS.get("wischen", {}) }[r]; return ZIELE.find(([x]) => x === k); };   // „aus“ = kein Ziel
window.RB_WISCHZIEL = (r) => { const z = wischZiel(r); return z ? { name: z[1], url: z[2] } : null; };
function wischWahlRender() {
  const feld = (r, t) => `<label>${t}<select data-wisch="${r}">${[["aus", "Aus"], ...ZIELE.filter(([, , u]) => !/^https:/.test(u))].map(([k, n]) => `<option value="${k}"${k === (wischZiel(r)?.[0] || "aus") ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
  $("#wisch-wahl").innerHTML = feld("rechts", "Nach rechts wischen") + feld("links", "Nach links wischen");
  $("#wisch-wahl").querySelectorAll("select").forEach((s) => s.addEventListener("change", () => LS.set("wischen", { ...LS.get("wischen", {}), [s.dataset.wisch]: s.value })));
}
// Favoriten wählen und sortieren: gewählte oben in ihrer Reihenfolge, mit Pfeilen verschiebbar
function favWahlRender() {
  const f = favoriten();
  const reihe = [...f.filter((k) => ZIELE.some(([x]) => x === k)), ...ZIELE.map(([k]) => k).filter((k) => !f.includes(k))];
  const titel = (k) => ZIELE.find(([x]) => x === k)[1];
  const box = $("#fav-wahl");
  box.innerHTML = reihe.map((k) => {
    const i = f.indexOf(k), an = i >= 0;
    return `<div class="fav-zeile"><label><input type="checkbox" value="${k}" ${an ? "checked" : ""}>${esc(titel(k))}</label>${an ? `<button type="button" class="fav-pfeil" data-hoch="${k}" aria-label="${esc(titel(k))} nach oben" ${i === 0 ? "disabled" : ""}>↑</button><button type="button" class="fav-pfeil" data-runter="${k}" aria-label="${esc(titel(k))} nach unten" ${i === f.length - 1 ? "disabled" : ""}>↓</button>` : ""}</div>`;
  }).join("");
  const sichern = (neu) => { LS.set("favoriten", neu); favoritenRender(); favWahlRender(); };
  box.querySelectorAll("input").forEach((x) => x.addEventListener("change", () => sichern(x.checked ? [...favoriten(), x.value] : favoriten().filter((k) => k !== x.value))));
  const schieben = (k, d) => { const n = favoriten(), i = n.indexOf(k), j = i + d; if (i < 0 || j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; sichern(n); };
  box.querySelectorAll("[data-hoch]").forEach((b) => b.addEventListener("click", () => schieben(b.dataset.hoch, -1)));
  box.querySelectorAll("[data-runter]").forEach((b) => b.addEventListener("click", () => schieben(b.dataset.runter, 1)));
}
function mehrRender() {
  const konto = LS.get("konto", null), an = !!LS.get("token", null), f = favoriten();
  $("#mehr").innerHTML = `<div class="mehr-karte"><h2>Dieses Gerät</h2><p>Wer nutzt dieses Gerät? Steuert Begrüßung und Ansicht.</p>
      ${geraetWahlHtml()}
      <div class="mehr-knoepfe" style="margin-top:10px"><button type="button" id="m-start">Starthilfe zeigen</button></div></div>
    <div class="mehr-karte"><h2>App-Version</h2><p>Updates kommen automatisch. Hier laden Sie die neueste Version sofort. Ihre Daten bleiben erhalten.</p>
      <div class="mehr-knoepfe"><button type="button" id="m-update">Neueste Version laden</button></div><p id="m-update-info" role="status" style="margin:10px 0 0">${esc(window.RB_UPDATE?.ergebnis?.() || "")}</p></div>
    <div class="mehr-karte"><h2>Konto</h2><p>${an ? `Angemeldet${konto?.name ? " als " + esc(konto.name) : ""}.` : "Nicht angemeldet."} Abmelden gilt für alle Module auf diesem Gerät.</p>
      <div class="mehr-knoepfe">${an ? `<button type="button" id="m-ab">Überall abmelden</button>` : ""}<button type="button" id="m-an">${an ? "Konto wechseln" : "Anmelden"}</button></div></div>
    <div class="mehr-karte" id="m-push"><h2>Push auf diesem Gerät</h2><p>Wird geprüft …</p></div>
    ${installKarte()}
    ${window.RB_SCHNELL ? schnellKarte() : ""}
    ${window.RB_XLS && an ? `<div class="mehr-karte" id="m-excel"></div>` : ""}
    <div class="mehr-karte"><h2>Favoriten</h2><p>Erscheinen auf „Start“ unten über dem Menü. Passen nicht alle nebeneinander, seitlich wischen. Zum Verschieben dort festhalten und ziehen.</p>
      <div class="fav-wahl" id="fav-wahl"></div></div>
    <div class="mehr-karte"><h2>Wischen auf „Start“</h2><p>Öffnet direkt ein Modul. Etwas neben dem Bildschirmrand ansetzen, der Rand gehört der Zurück-Geste des Handys.</p>
      <div class="wisch-wahl" id="wisch-wahl"></div></div>
    ${window.ORDNER ? (() => { const s = ORDNER.stand(); return `<div class="mehr-karte einrichtung"><h2>Speicherort im OneDrive</h2><p>${s.neu === s.gesamt ? `Alle ${s.gesamt} App-Ordner liegen unter „${esc(ORDNER.OBEN)}“.` : `${s.neu} von ${s.gesamt} App-Ordnern liegen unter „${esc(ORDNER.OBEN)}“. Noch am alten Ort: ${s.alt.map(esc).join(", ")}.`}</p></div>`; })() : ""}
    <div class="mehr-karte"><h2>Darstellung</h2><p>Gilt für die Startseite und alle Module auf diesem Gerät.</p>
      <div class="segment" id="m-thema" role="group" aria-label="Darstellung">${[["hell", "Hell"], ["dunkel", "Dunkel"], ["automatisch", "Wie System"]].map(([w, t]) => `<button type="button" data-thema="${w}" aria-pressed="${(window.RB_THEMA ? RB_THEMA.wert() : "automatisch") === w}">${t}</button>`).join("")}</div></div>`;
  favWahlRender(); wischWahlRender();
  $("#mehr").querySelectorAll("[data-thema]").forEach((b) => b.addEventListener("click", () => {
    window.RB_THEMA?.setzen(b.dataset.thema);
    $("#mehr").querySelectorAll("[data-thema]").forEach((x) => x.setAttribute("aria-pressed", x === b));
  }));
  $("#m-ab")?.addEventListener("click", () => { if (confirm("In allen Modulen auf diesem Gerät abmelden?")) ueberallAbmelden(); });
  $("#m-an").addEventListener("click", () => AUTH.anmelden());
  geraetWahlBinden($("#mehr"));
  $("#m-start").addEventListener("click", () => { LS.del("starthilfeFertig"); location.hash = "#heute"; starthilfeRender(); });
  $("#m-update").addEventListener("click", async (e) => {
    const k = e.target; k.disabled = true; k.textContent = "Wird geladen …";
    if (!window.RB_UPDATE?.manuell) return location.reload();
    if (!(await RB_UPDATE.manuell())) { k.disabled = false; k.textContent = "Neueste Version laden"; }
  });
  pushKarte();
  if ($("#m-excel")) RB_XLS.karte($("#m-excel"));
  $("#mehr").querySelectorAll("[data-schnell-kopie]").forEach((b) => b.addEventListener("click", async () => {
    const url = location.origin + b.dataset.schnellKopie;
    try { await navigator.clipboard.writeText(url); b.textContent = "Kopiert"; } catch { prompt("Link kopieren:", url); }
  }));
}
/* ---------- Schnellzugriff als eigene Symbole (C80) ---------- */
function schnellAnleitung() {
  if (istIos()) return istInstalliert()
    ? "„Link kopieren“, Safari öffnen, Link einfügen, dann Teilen → „Zum Home-Bildschirm“. Im neuen Symbol einmal anmelden."
    : "„Öffnen“, dann unten Teilen → „Zum Home-Bildschirm“. Im neuen Symbol einmal anmelden.";
  if (/android/i.test(navigator.userAgent)) return "Am schnellsten: Rüb-Symbol auf dem Startbildschirm lange drücken und den Eintrag auf den Startbildschirm ziehen. Oder „Link kopieren“, in Chrome öffnen, Menü → „Zum Startbildschirm hinzufügen“.";
  return `„Öffnen“, dort installieren: ${esc(installWeg().weg)}`;
}
function schnellKarte() {
  return `<div class="mehr-karte" id="m-schnell"><h2>Schnellzugriff als eigenes Symbol</h2><p>${schnellAnleitung()}</p>
    <ul class="schnell-liste">${RB_SCHNELL.map((x) => `<li><img src="${x.symbol}" alt="" width="36" height="36"><span><b>${esc(x.name)}</b><small>${esc(x.zweck)}</small></span>
      <a class="knopf-mini" href="${x.url}" target="_blank" rel="noopener">Öffnen</a><button type="button" class="knopf-mini" data-schnell-kopie="${x.url}">Link kopieren</button></li>`).join("")}</ul></div>`;
}
/* ---------- Push pro Person (C79) ---------- */
const PUSH_TEXT = {
  "nicht-eingerichtet": "Gezielte Nachrichten nur an Peter oder nur an Jana kommen, sobald der Push-Dienst eingerichtet ist. Bis dahin schickt Power Automate an beide Handys.",
  "nicht-unterstuetzt": "Dieser Browser kann keine Push-Nachrichten empfangen. Auf Android Chrome verwenden.",
  "ios-home": "Auf dem iPhone kommen Push-Nachrichten nur, wenn die App vom Home-Bildschirm geöffnet wird: In Safari Teilen → „Zum Home-Bildschirm“, dann von dort öffnen.",
  "gesperrt": "Mitteilungen sind für diese App gesperrt. In den Einstellungen des Handys für die Rüb-App wieder erlauben.",
};
function hinweisZeigen(t) {
  const b = $("#m-push"); if (!b) return;
  const z = b.querySelector(".push-info") || b.appendChild(Object.assign(document.createElement("p"), { className: "push-info" }));
  z.setAttribute("role", "status"); z.textContent = t;
}
/* Schieberegler je Modul und Unterpunkt (C174), gelten für dieses Gerät und die gewählte Person */
let pushOffen = new Set();   // aufgeklappte Gruppen, bleibt beim Neuzeichnen
const pushStand = (g) => { const n = g.punkte.filter(([k]) => RB_PUSH.istAn(k)).length; return !RB_PUSH.istAn(g.id) ? "Aus" : n === g.punkte.length ? "Alle an" : `${n} von ${g.punkte.length} an`; };
function pushSchalterHtml() {
  const regler = (k, name) => `<input type="checkbox" role="switch" class="schieber" data-push="${k}" aria-label="${esc(name)}">`;
  return `<div class="push-wahl">${RB_PUSH.arten.map((g) => g.punkte.length === 1
    ? `<label class="push-zeile"><span class="push-name">${esc(g.titel)}<small>${esc(g.punkte[0][1])}</small></span>${regler(g.id, `${g.titel}: ${g.punkte[0][1]}`)}</label>`
    : `<div class="push-zeile"><button type="button" class="push-auf" data-push-auf="${g.id}" aria-expanded="${pushOffen.has(g.id)}" aria-controls="push-${g.id}"><span class="push-name">${esc(g.titel)}<small data-push-stand="${g.id}"></small></span></button>${regler(g.id, g.titel)}</div>
      <div class="push-unter" id="push-${g.id}" ${pushOffen.has(g.id) ? "" : "hidden"}>${g.punkte.map(([k, t]) => `<label class="push-zeile"><span class="push-name">${esc(t)}</span>${regler(k, `${g.titel}: ${t}`)}</label>`).join("")}</div>`).join("")}</div>`;
}
function pushSchalterBinden(box) {
  const zeigen = () => {
    const aus = RB_PUSH.aus();
    box.querySelectorAll("[data-push]").forEach((x) => { const [g, p] = x.dataset.push.split("."); x.disabled = !!p && aus.includes(g); x.checked = !x.disabled && RB_PUSH.istAn(x.dataset.push); });
    box.querySelectorAll("[data-push-stand]").forEach((x) => { x.textContent = pushStand(RB_PUSH.arten.find((g) => g.id === x.dataset.pushStand)); });
  };
  const sichern = () => RB_PUSH.schalterSichern(() => AUTH.token()).then(() => hinweisZeigen("Gespeichert. Gilt spätestens nach einer Minute."),
    (e) => hinweisZeigen(`Noch nicht gespeichert: ${e.message} Die App versucht es beim nächsten Öffnen erneut.`));
  zeigen();
  box.querySelectorAll("[data-push]").forEach((x) => x.addEventListener("change", () => { RB_PUSH.schalten(x.dataset.push, x.checked); zeigen(); hinweisZeigen("Wird gespeichert …"); sichern(); }));
  box.querySelectorAll("[data-push-auf]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.pushAuf, auf = !pushOffen.has(k);
    if (auf) pushOffen.add(k); else pushOffen.delete(k);
    b.setAttribute("aria-expanded", auf); $("#push-" + k).hidden = !auf;
  }));
}
async function pushKarte() {
  const box = $("#m-push");
  if (!box || !window.RB_PUSH) { box?.remove(); return; }
  const st = await RB_PUSH.status(), wer = person();
  const kopf = "<h2>Push auf diesem Gerät</h2>";
  if (PUSH_TEXT[st]) { box.innerHTML = `${kopf}<p>${PUSH_TEXT[st]}</p>`; return; }
  if (st === "an") {
    box.innerHTML = `${kopf}<p>An: Nachrichten für <b>${esc(RB_PUSH.person())}</b> kommen auf dieses Gerät.</p>${pushSchalterHtml()}<div class="mehr-knoepfe"><button type="button" id="m-push-test">Testnachricht</button><button type="button" id="m-push-aus">Ausschalten</button></div>`;
    pushSchalterBinden(box);
    $("#m-push-test").addEventListener("click", async () => { try { const r = await RB_PUSH.test(await AUTH.token()); hinweisZeigen(r && r.ok ? "Testnachricht gesendet." : "Kein Gerät erreicht."); } catch (e) { hinweisZeigen(e.message); } });
    $("#m-push-aus").addEventListener("click", async () => { await RB_PUSH.abbestellen(await AUTH.token()).catch(() => {}); pushKarte(); });
    return;
  }
  box.innerHTML = `${kopf}<p>${wer ? `Nachrichten für ${esc(wer)} (Aufgaben, Kommentare, Erinnerungen) auf dieses Gerät schicken.` : "Erst oben wählen, wer dieses Gerät nutzt."}</p>${wer ? `<div class="mehr-knoepfe"><button type="button" id="m-push-an">Einschalten</button></div>` : ""}`;
  $("#m-push-an")?.addEventListener("click", async (ev) => {
    ev.target.disabled = true;
    let t = "Push ist an.";
    try { const tok = await AUTH.token(); if (!tok) throw new Error("Bitte zuerst anmelden."); await RB_PUSH.abonnieren(wer, tok); }
    catch (e) { t = e.message; }
    await pushKarte(); hinweisZeigen(t);
  });
}
function ansicht() {
  const ki = location.hash === "#ki", mehr = location.hash === "#mehr";
  document.body.classList.toggle("ansicht-ki", ki);
  document.body.classList.toggle("ansicht-mehr", mehr);
  const akt = ki ? "ki" : mehr ? "mehr" : "heute";
  document.querySelectorAll(".reiter a").forEach((a) => a.setAttribute("aria-current", a.dataset.ansicht === akt ? "page" : "false"));
  favoritenRender();
  if (mehr) mehrRender();
  if (ki) { kiRender(); planAktualisieren(); if (!GEDAECHTNIS) gedaechtnisLaden().catch((e) => console.warn("Gedächtnis", e)); }
}
addEventListener("hashchange", () => { allesZuklappen(); ansicht(); });

/* ---------- Person auf diesem Gerät und Starthilfe ---------- */
const PERSONEN = ["Peter", "Jana"];
const person = () => LS.get("person", "");
/* Gerätetyp (C220): „handy“ oder „laptop“, bestimmt nur die Auswahl und den Namen beim Push-Dienst. Ein Laptop ist keine
   eigene Person: rb.person bleibt Peter oder Jana. Ohne eigene Wahl wird der Typ erkannt. */
const GERAETE = [["handy", "Handy"], ["laptop", "Laptop"]];
const geraet = () => { const g = LS.get("geraet", ""); return g === "handy" || g === "laptop" ? g : istIos() || /android/i.test(navigator.userAgent) ? "handy" : "laptop"; };
const geraetWahlHtml = () => `<div class="segment geraet-wahl" role="group" aria-label="Wer nutzt dieses Gerät?">${PERSONEN.flatMap((n) => GERAETE.map(([g, t]) =>
  `<button type="button" data-person="${n}" data-geraet="${g}" aria-pressed="${person() === n && geraet() === g}">${n} · ${t}</button>`)).join("")}</div>`;
const geraetWahlBinden = (box) => box.querySelectorAll("[data-person]").forEach((b) => b.addEventListener("click", () => personSetzen(b.dataset.person, b.dataset.geraet)));
function personSetzen(n, g) {   // g fehlt (Chat): Gerätetyp bleibt
  LS.set("person", n);
  if (g && g !== LS.get("geraet", "")) {
    LS.set("geraet", g);
    if (window.RB_PUSH?.person()) RB_PUSH.schalterSichern(() => AUTH.token()).catch((e) => console.warn("Push-Gerät", e));   // Name des Geräts beim Push-Dienst nachziehen
  }
  document.body.classList.toggle("nutzer-jana", n === "Jana");
  starthilfeRender();
  if (location.hash === "#mehr") mehrRender();
  if (gezeigt) { render(gezeigt); abzeichen(gezeigt); }   // Zahlen gelten für die gewählte Person (C237)
}
const istInstalliert = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const istIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
/* Installieren je System und Browser (C101). Die Apps sind Web-Apps: gleiche Adresse, gleiche Daten, nur der Weg zum Symbol ist anders.
   Ergebnis: { system, weg, geht }; geht = false, wenn dieser Browser es nicht kann und ein anderer nötig ist. */
function installWeg(ua = navigator.userAgent, ios = istIos()) {
  const edge = /Edg(A|iOS)?\//.test(ua), firefox = /Firefox\/|FxiOS/.test(ua), samsung = /SamsungBrowser/.test(ua);
  const chrome = !edge && !samsung && /Chrome\//.test(ua);
  const chromeWeg = "In der Adresszeile rechts auf das Installieren-Symbol klicken. Fehlt es: Menü ⋮ → „Streamen, speichern und teilen“ → „Seite als App installieren“.";
  const edgeWeg = "In der Adresszeile rechts auf „App verfügbar“ klicken. Fehlt es: Menü ⋯ → „Apps“ → „Diese Website als App installieren“.";
  if (ios) return { system: "iPhone und iPad", geht: !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua), weg: "In Safari unten auf das Teilen-Symbol tippen, dann „Zum Home-Bildschirm“. Neues Safari (iOS 26): links in der Adresszeile auf ≡ oder rechts auf ⋯ tippen → „Teilen“ → nach unten wischen → „Zum Home-Bildschirm“ → „Als Web-App öffnen“ an → „Hinzufügen“." };
  if (/android/i.test(ua)) return { system: "Android", geht: true, weg: samsung ? "Samsung Internet: unten auf ≡ tippen → „Seite hinzufügen zu“ → „Startbildschirm“."
    : `${firefox ? "Firefox" : edge ? "Edge" : "Chrome"}: Menü öffnen → „App installieren“ oder „Zum Startbildschirm hinzufügen“.` };
  const system = /Windows/.test(ua) ? "Windows" : /Macintosh|Mac OS X/.test(ua) ? "Mac" : "Linux";
  if (edge) return { system, geht: true, weg: edgeWeg };
  if (chrome) return { system, geht: true, weg: chromeWeg };
  if (system === "Mac" && !firefox) {
    const v = Number(ua.match(/Version\/(\d+)/)?.[1] || 0);
    return v && v < 17 ? { system, geht: false, weg: "Dieses Safari ist dafür zu alt (nötig ist macOS 14 mit Safari 17). Die Seite in Chrome oder Edge öffnen und dort installieren." }
      : { system, geht: true, weg: "In Safari oben im Menü „Ablage“ → „Zum Dock hinzufügen“ → „Hinzufügen“." };
  }
  return { system, geht: false, weg: `Dieser Browser legt die App nicht als eigenes Symbol ab. Die Seite in ${system === "Windows" ? "Edge oder Chrome" : "Chrome oder Edge"} öffnen und dort installieren.` };
}
// Alle Wege zum Nachlesen, z. B. um ein anderes Gerät einzurichten (Mehr → Als App installieren)
const INSTALL_WEGE = [
  ["iPhone und iPad", installWeg("Safari", true).weg],
  ["Android", "Chrome: Menü ⋮ → „App installieren“ oder „Zum Startbildschirm hinzufügen“. Samsung Internet: ≡ → „Seite hinzufügen zu“ → „Startbildschirm“."],
  ["Windows", "Edge: " + installWeg("Windows Edg/1", false).weg + " Chrome: " + installWeg("Windows Chrome/1", false).weg],
  ["Mac", "Safari: Menü „Ablage“ → „Zum Dock hinzufügen“ (ab macOS 14). Chrome und Edge wie unter Windows."],
  ["Linux", "Chrome oder Edge wie unter Windows. Firefox kann es nicht."],
];
function installKarte() {
  const w = installWeg(), inst = istInstalliert();
  return `<div class="mehr-karte" id="m-install"><h2>Als App installieren</h2>
    <p>${inst ? "Auf diesem Gerät läuft die App bereits als eigenes Symbol." : `<b>${esc(w.system)}:</b> ${esc(w.weg)}`}</p>
    <details class="sh-wo"><summary>Anderes Gerät einrichten</summary><p>Dort im Browser <b>rueb-verwaltung.github.io</b> öffnen, dann:</p>
      <ul>${INSTALL_WEGE.map(([n, t]) => `<li><b>${n}</b>: ${esc(t)}</li>`).join("")}</ul></details></div>`;
}
function starthilfeRender() {
  const box = $("#start-hilfe");
  if (!box) return;
  const aus = LS.get("starthilfeFertig", false);
  document.body.classList.toggle("starthilfe-an", !aus);
  if (aus) { box.hidden = true; return; }
  const an = !!LS.get("token", null), inst = istInstalliert(), wer = person();
  const mitPush = !!(window.RB_PUSH && RB_PUSH.konfiguriert()), pushAn = !!(window.RB_PUSH && RB_PUSH.person());
  // iPhone: Home-Bildschirm geht nur aus Safari (QR-Code aus der Kamera öffnet Safari, Chrome/Firefox nicht)
  const fremdBrowser = istIos() && !inst && /CriOS|FxiOS|EdgiOS|OPiOS/i.test(navigator.userAgent);
  const schritt = (fertig, titel, inhalt) => `<li class="${fertig ? "fertig" : ""}"><span class="sh-haken" aria-hidden="true">${fertig ? "✓" : ""}</span><div><b>${titel}</b>${fertig ? "" : inhalt}</div></li>`;
  box.hidden = false;
  box.innerHTML = `<h2>Willkommen${wer ? ", " + esc(wer) : ""}</h2><p>${mitPush ? "Vier" : "Drei"} Schritte, dann ist alles eingerichtet.</p>${fremdBrowser ? `<p class="sh-warn"><b>Bitte in Safari öffnen.</b> Nur Safari kann die App auf den Home-Bildschirm legen: Adresse kopieren und in Safari einfügen.</p>` : ""}<ol class="sh-schritte">
    ${schritt(inst, istIos() || /android/i.test(navigator.userAgent) ? "Auf den Startbildschirm legen" : "Als App installieren", window.__rbInstall && !istIos()
      ? `<p>Hier tippen, dann im Fenster des Browsers bestätigen:</p><button type="button" class="knopf" id="sh-inst">Installieren</button>`
      : `<p>${esc(installWeg().weg)}</p>`)}
    ${schritt(an, "Einmal anmelden", istIos() && !inst
      ? `<p>Erst nach Schritt 1: die App über das neue Symbol auf dem Home-Bildschirm öffnen und dort anmelden (Safari und App merken sich die Anmeldung getrennt).</p>`
      : `<p>Mit dem gemeinsamen Familienkonto. Danach sind alle Module angemeldet.</p><button type="button" class="knopf" id="sh-an">Mit Microsoft anmelden</button>`)}
    ${schritt(!!wer, "Wer nutzt dieses Gerät?", geraetWahlHtml())}
    ${mitPush ? schritt(pushAn, "Mitteilungen erlauben", !inst && istIos()
      ? `<p>Geht auf dem iPhone erst in der App vom Home-Bildschirm (Schritt 1).</p>`
      : !an || !wer ? `<p>Nach Anmeldung und Auswahl oben.</p>`
      : `<p>Damit Erinnerungen und Zurufe für ${esc(wer)} auf dieses Gerät kommen. Danach „Erlauben“ tippen.</p><button type="button" class="knopf" id="sh-push">Mitteilungen einschalten</button><p class="sh-push-info" role="status"></p>`) : ""}
  </ol>
  <details class="sh-wo"><summary>Was finde ich wo?</summary><ul>
    <li><b>Start</b> (diese Seite): oben, was ansteht (antippen zeigt die Liste, Haken setzen hakt ab), darunter alle Module.</li>
    <li><b>Familie</b>: Einkaufsliste und Listen, Darlehen, Wiki.</li>
    <li><b>Gesundheit</b>: Routinen, Training, Laufen, Vorsorge, Rauchfrei.</li>
    <li><b>Kalender</b>: Termine und Aufgaben, Monat oder Woche; unter Aufgaben „Zuruf“ an den anderen.</li>
    <li><b>Büro</b>: Post und Scans ablegen, Steuer, Verträge. Aufgaben daraus landen im Kalender.</li>
    <li><b>Finanzen</b>: Geld, Konten, Darlehen und Immobilien.</li>
    <li><b>Mikrofon neben dem Suchfeld</b>: sprechen, z. B. „Milch und Brot auf die Einkaufsliste“ oder „Zahnarzt am Freitag um 10“.</li>
  </ul></details>
  <button type="button" class="knopf sh-fertig" id="sh-fertig">${an && wer && (pushAn || !mitPush) ? "Fertig" : "Später"} – ausblenden</button>`;
  $("#sh-an", box)?.addEventListener("click", () => AUTH.anmelden());
  $("#sh-inst", box)?.addEventListener("click", () => $("#inst-knopf")?.click());
  $("#sh-push", box)?.addEventListener("click", async (ev) => {
    ev.target.disabled = true;
    try { const tok = await AUTH.token(); if (!tok) throw new Error("Bitte zuerst anmelden."); await RB_PUSH.abonnieren(wer, tok); starthilfeRender(); pushKarte(); }
    catch (e) { ev.target.disabled = false; const i = $(".sh-push-info", box); if (i) i.textContent = e.message; }
  });
  geraetWahlBinden(box);
  $("#sh-fertig", box).addEventListener("click", () => { LS.set("starthilfeFertig", true); starthilfeRender(); });
}
document.body.classList.toggle("nutzer-jana", person() === "Jana");
if (window.RB_PUSH?.offen()) RB_PUSH.schalterSichern(() => AUTH.token()).catch((e) => console.warn("Push-Schalter", e));   // beim letzten Mal ohne Netz geändert

let gezeigt = null;   // zuletzt gezeigter Stand: Nach dem Abhaken nicht auf einen älteren zurückfallen
// Vergleich ohne Zeitstempel: Hat sich nichts geändert, bleibt die Liste beim Auffrischen unberührt
let gezeigtAbdruck = "";
const abdruckVon = (module) => JSON.stringify([heute(), [...ERLEDIGT_HIER.keys()], (module || []).filter(istModul).map(({ stand, ...m }) => m)]);
/* ---------- Hinweis statt Tagesliste (C237) ----------
   Die Startseite zeigt nur Zahlen und das Nächste. Die Liste liegt darunter und ist nach jedem Öffnen der App wieder zu,
   damit „Start“ nicht wie der Kalender aussieht; beim Auffrischen und Abhaken bleibt sie, wie sie ist. */
let hinweisOffen = false;
function hinweisHtml(g, zurufe, liste, fuss, daten) {
  if (!liste) return `<div class="h-leer"><span class="h-zahlen">${daten ? "Heute und morgen steht nichts an." : "Noch keine Daten. Öffnen Sie einmal den Kalender, danach erscheinen hier Ihre Aufgaben."}</span>${fuss}</div>`;
  const zahlen = [zurufe.length && `${zurufe.length} ${zurufe.length === 1 ? "Zuruf" : "Zurufe"}`, g.ueber.length && `<span class="h-ueber">${g.ueber.length} überfällig</span>`,
    g.heute.length && `${g.heute.length} heute`, g.morgen.length && `${g.morgen.length} morgen`].filter(Boolean).join(" · ");
  // Eine Zeile für das Nächste: Zuruf, dann Termin heute (der nächste, nicht ein vergangener), dann Aufgabe heute, dann morgen
  const jetzt = new Date().toTimeString().slice(0, 5), kommt = (e) => !e.zeit || e.zeit >= jetzt;
  const e = g.heute.find((x) => x.art === "termin" && x.zeit && kommt(x)) || g.heute.find((x) => x.art === "termin" && kommt(x)) || g.heute.find((x) => x.art !== "termin") || g.morgen.find((x) => x.art === "termin") || g.morgen[0];
  const z = zurufe[0], naechstes = z ? `${z.von ? `Zuruf von ${z.von}` : "Zuruf"}: ${z.titel}` : e ? `${g.heute.includes(e) ? "Heute" : "Morgen"}${e.zeit ? " " + e.zeit : ""}: ${e.titel}` : "";
  return `<details class="hinweis"${hinweisOffen ? " open" : ""}><summary><span class="h-text"><span class="h-zahlen">${zahlen}</span>${naechstes ? `<span class="h-naechstes">${esc(naechstes)}</span>` : ""}</span></summary><div class="h-liste">${liste}${fuss}</div></details>`;
}
// Stand in den Kacheln: nur, was zum Öffnen des Moduls Anlass gibt; keine Beträge auf der Startseite
function kachelStand(g) {
  const setzen = (id, t) => { const x = $(id); if (x) x.textContent = t; };
  const h = heute(), kommend = [...g.heute, ...g.morgen, ...g.woche, ...g.spaeter], termine = kommend.filter((e) => e.art === "termin");
  const anzahl = termine.filter((e) => e.datum <= h).length, zahlung = kommend.find((e) => e.modul.modul === "realcash" && e.art === "zahlung");
  setzen("#kalender-info", anzahl ? `${anzahl} ${anzahl === 1 ? "Termin" : "Termine"} heute` : termine[0] ? `Termin ${datumKurz(termine[0].datum)}` : "");
  setzen("#realcash-info", zahlung ? `Zahlung ${datumKurz(zahlung.datum)}` : "");
}
function render(module) {
  gezeigt = module; gezeigtAbdruck = abdruckVon(module);
  const ziel = $("#tag");
  if (module === null) {
    ziel.innerHTML = `<div class="tag-leer"><p>Die Tagesansicht zeigt Fälliges aus Kalender, Familie, Büro und Finanzen an einem Ort.</p>
      <button class="knopf" id="anmelden">Mit Microsoft anmelden</button></div>`;
    $("#anmelden").onclick = () => AUTH.anmelden();
    starthilfeRender();   // offene Willkommenskarte zeigt sonst keinen Anmeldeknopf mehr (C136)
    return;
  }
  const ausbau = module.find((m) => m.format === "rueb-ausbau");
  module = module.filter(istModul);
  const kal = module.find((m) => m.modul === "kalender");
  if (kal && ERLEDIGT_HIER.size) kal.eintraege = kal.eintraege.filter((e) => !ERLEDIGT_HIER.has(e.id));
  // Pinnwand: offene Zurufe an diese Person (oder an alle, solange keine Person gewählt ist)
  const ich = person();
  const zurufe = (kal?.zurufe || []).filter((z) => (!ich || z.an === ich || z.an === "Peter & Jana") && !ERLEDIGT_HIER.has(z.id));
  const zurufIds = new Set(zurufe.map((z) => z.id));
  if (kal) kal.eintraege = kal.eintraege.filter((e) => !zurufIds.has(e.id));
  const g = gruppen(module);
  const titel = { ueber: "Überfällig", heute: "Heute", morgen: "Morgen" };   // nicht weiter voraus als morgen (C141)
  let html = kal?._rueckfall ? `<p class="leise">Kalenderdaten gerade nicht lesbar. Stand der Aufgaben und Termine: ${esc(zeitDe(kal.stand))}.</p>` : "";
  const vorweg = html;
  if (zurufe.length) html += tagGruppe("pinnwand", "Zurufe an dich", zurufe.length, zurufe.map((z) => `<div class="e-mit-haken"><button type="button" class="e-haken" data-ab="${esc(z.id)}" data-datum="${esc(z.datum || "")}" data-titel="${esc(z.titel)}" aria-label="„${esc(z.titel)}“ erledigt"></button><a class="eintrag art-aufgabe" href="${esc(aufgabeLink(z.id))}" style="--bs:${PERSON_FARBE[z.von] || "var(--p-ohne)"}"><svg class="e-symbol" viewBox="0 0 24 24" aria-hidden="true">${SYMBOL.aufgabe || SYMBOL.hinweis}</svg><span class="e-text">${esc(z.titel)}<span class="e-sub">${esc([z.von ? "von " + z.von : "", z.datum ? "bis " + datumKurz(z.datum) : ""].filter(Boolean).join(" · "))}</span></span></a></div>`).join(""));
  const zurufHtml = html.slice(vorweg.length);
  let liste = zurufHtml;
  for (const k of ["ueber", "heute", "morgen"]) {
    if (!g[k].length) continue;
    const kurz = k === "ueber" && !alleUeber && g[k].length > 6;
    const l = kurz ? g[k].slice(0, 5) : g[k];
    const termine = g[k].filter((e) => e.art === "termin").length;   // zugeklappt sichtbar, damit kein Termin untergeht
    liste += tagGruppe(k, titel[k], g[k].length, `${l.map(zeile).join("")}${kurz ? `<button class="mehr" id="alle-ueber">Alle ${g[k].length} überfälligen zeigen</button>` : ""}`, termine ? `davon ${termine} ${termine === 1 ? "Termin" : "Termine"}` : "");
  }
  const danach = g.woche.length + g.spaeter.length;
  const fuss = (danach ? `<p class="leise"><a href="kalender/#kalender">${danach} weitere in den nächsten 14 Tagen</a></p>` : "")
    + (g.fremd.length ? `<p class="leise"><a href="kalender/#aufgaben">${g.fremd.length} ${g.fremd.length === 1 ? "Aufgabe" : "Aufgaben"} nur für ${esc(PERSONEN.find((n) => n !== ich))}, im Kalender ansehen</a></p>` : "");
  html = vorweg + hinweisHtml(g, zurufe, liste, fuss, module.length);
  kachelStand(g);
  planUebernehmen(ausbau);   // fehlt er (Abhaken, „Alle zeigen“, Ladefehler), bleibt der letzte Plan stehen
  planRender();
  ziel.innerHTML = html;
  $(".hinweis", ziel)?.addEventListener("toggle", (e) => { if (e.target.isConnected) hinweisOffen = e.target.open; });
  const mehr = $("#alle-ueber");
  if (mehr) mehr.onclick = () => { alleUeber = true; render(module); };
  ziel.querySelectorAll("[data-ab]").forEach((b) => b.addEventListener("click", async () => {
    if (!window.RB_SPRACHE) return;
    b.classList.add("an"); b.disabled = true;
    try {
      const datei = await RB_SPRACHE.abhaken(b.dataset.ab, b.dataset.titel);
      ERLEDIGT_HIER.set(b.dataset.ab, { id: b.dataset.ab, zeit: Date.now(), datum: b.dataset.datum, datei }); hakenSichern();
      const z = b.closest(".e-mit-haken"); z.classList.add("weg"); setTimeout(() => { if (gezeigt) { render(gezeigt); abzeichen(gezeigt); } }, 700);
    } catch (err) { b.classList.remove("an"); b.disabled = false; alert(err.message || err); }
  }));
  postZaehlen();
}
/* ---------- Version und Stand der gesamten App, oben rechts (C185) ----------
   Ohne Pflege von Hand: Version = Summe aller ?v= auf der Startseite und den Modulseiten (steigt mit jeder Änderung,
   LIVEBETRIEB.md Regel 4), Stand = jüngste Veröffentlichung davon. Die Startseite zählt so, wie sie gerade läuft.
   Ohne Netz bleibt der zuletzt ermittelte Wert stehen. */
const APP_SEITEN = ["kalender/", "scan-eingang/", "realcash/", "familie/", "passwoerter/", "trading/", "gesundheit/"];
const versionSumme = (doc) => [...doc.querySelectorAll("script[src], link[rel=stylesheet][href]")]
  .reduce((n, e) => n + Number((e.getAttribute("src") || e.getAttribute("href")).match(/[?&]v=(\d+)/)?.[1] || 0), 0);
function appStandZeigen() {
  const a = LS.get("appStand", null);
  if (a) $("#app-stand").innerHTML = `<span>Version ${esc(a.version)}</span><span>Stand ${esc(zeitDe(a.stand))}</span>`;
}
async function appStandLaden() {
  appStandZeigen();
  try {
    const seiten = await Promise.all(APP_SEITEN.map(async (s) => {
      const r = await fetch("/" + s, { cache: "no-cache" });
      if (!r.ok) throw new Error(s);
      return { v: versionSumme(new DOMParser().parseFromString(await r.text(), "text/html")), zeit: Date.parse(r.headers.get("last-modified")) || 0 };
    }));
    if (document.readyState === "loading") await new Promise((ok) => addEventListener("DOMContentLoaded", ok, { once: true }));   // sonst fehlen die letzten Skripte in der Summe
    LS.set("appStand", { version: seiten.reduce((n, s) => n + s.v, versionSumme(document)),
      stand: new Date(Math.max(Date.parse(document.lastModified) || 0, ...seiten.map((s) => s.zeit))).toISOString() });
    appStandZeigen();
  } catch { /* offline: letzter Wert bleibt */ }
}
appStandLaden();
document.addEventListener("visibilitychange", () => { if (!document.hidden) appStandLaden(); });
// Ungelesene Mails (Posteingang) – nutzt die Anmeldung des Scan-Eingangs, falls vorhanden
async function postZaehlen() {
  const ziel = $("#post-info");
  if (!ziel || !window.RB_SPRACHE) return;
  try {
    const tok = await RB_SPRACHE.token(["se."]);
    const r = await fetch("https://graph.microsoft.com/v1.0/me/mailFolders/inbox?$select=unreadItemCount", { headers: { Authorization: "Bearer " + tok } });
    if (!r.ok) return;
    const n = (await r.json()).unreadItemCount || 0;
    ziel.textContent = n ? `${n} ungelesen` : "";   // steht in der Kachel „Büro“ (C237)
  } catch { ziel.innerHTML = ""; }
}

if (document.readyState === "loading") addEventListener("DOMContentLoaded", postZaehlen, { once: true });   // sprachbefehl.js (defer) fehlt beim ersten Zeichnen noch
// Zahl am App-Symbol und im Fenstertitel: Überfälliges und Heute (aus allen Modulen)
function abzeichen(module) {
  const g = module ? gruppen(module) : null;
  const n = g ? g.ueber.length + g.heute.length : 0;
  document.title = (n ? `(${n}) ` : "") + (window.RB_SCHNELL_TITEL || "Rüb-Verwaltung");
  try {
    if (n && navigator.setAppBadge) navigator.setAppBadge(n);
    else if (navigator.clearAppBadge) navigator.clearAppBadge();
  } catch {}
}

// Von selbst aktuell bleiben: beim Zurückkehren in die App (höchstens alle 30 Sekunden), auch wenn der Browser die Seite aus dem
// Speicher holt, sobald wieder Netz da ist und jede Minute, solange sie offen ist. Neu gezeichnet wird nur, wenn sich etwas geändert hat.
let geladenUm = 0;
async function auffrischen() {
  if (document.hidden || Date.now() - geladenUm < 30000 || !LS.get("token", null)) return;
  geladenUm = Date.now();
  try { const m = await cockpitLaden(); if (m && abdruckVon(m) !== gezeigtAbdruck) { merken(m); render(m); abzeichen(m); } else if (m) merken(m); } catch { geladenUm = 0; }   // Stand bleibt stehen, nächstes Mal neu
}
document.addEventListener("visibilitychange", auffrischen);
addEventListener("pageshow", (e) => { if (e.persisted) { allesZuklappen(); auffrischen(); } });
addEventListener("online", auffrischen);
setInterval(() => { if (navigator.onLine !== false && !document.body.classList.contains("ansicht-ki")) auffrischen(); }, 60 * 1000);

// Aus einem Modul zurück, das im Rahmen lag (mantel.js): Die Startseite wurde nicht neu geladen, also gleich auffrischen
document.addEventListener("rb-heim", () => { allesZuklappen(); postZaehlen(); geladenUm = 0; auffrischen(); });

// Kalender hat im Hintergrund übernommen (C39): neuen Stand zeigen
document.addEventListener("rb-uebernommen", () => { geladenUm = 0; auffrischen(); });

async function start() {
  const ziel = $("#tag");
  try {
    await AUTH.rueckkehr();
    const vorher = LS.get("cache", null);
    if (vorher && (await AUTH.token().catch(() => "ohne-netz"))) { render(vorher); abzeichen(vorher); }
    else ziel.innerHTML = `<p class="leise">Lade …</p>`;
    const module = await cockpitLaden();
    if (module) merken(module);
    geladenUm = Date.now();
    render(module);
    abzeichen(module);
  } catch (e) {
    const vorher = LS.get("cache", null);
    if (vorher && (e instanceof TypeError || navigator.onLine === false)) {   // ohne Netz: letzter Stand, keine Anmeldung
      render(vorher); abzeichen(vorher);
      ziel.insertAdjacentHTML("afterbegin", `<p class="leise tag-meldung">Offline · letzter Stand. Eingaben in Kalender, Familie und Finanzen werden später nachgetragen.</p>`);
      addEventListener("online", () => start(), { once: true });
      return;
    }
    const fehler = `<p class="fehler tag-meldung">Tagesansicht nicht ${vorher ? "aktualisiert" : "verfügbar"}: ${esc(e.message || e)}</p><button class="knopf tag-meldung" id="anmelden">Erneut anmelden</button>`;
    if (vorher && LS.get("token", null)) { render(vorher); abzeichen(vorher); ziel.insertAdjacentHTML("afterbegin", fehler); }   // letzter Stand statt leerer Seite
    else ziel.innerHTML = fehler;
    $("#anmelden").onclick = () => AUTH.anmelden();
  }
}
ansicht();
starthilfeRender();
start();
// „überall suchen“ aus einem Modul (suchleiste.js, C188): Begriff übernehmen und gleich suchen
function sucheAusAdresse() {
  if (!location.hash.startsWith("#suche=")) return;
  let q = ""; try { q = decodeURIComponent(location.hash.slice(7)); } catch {}
  history.replaceState(history.state, "", location.pathname + "#heute");
  ansicht(); $("#suche").value = q; suchen(q);
}
sucheAusAdresse(); addEventListener("hashchange", sucheAusAdresse);

// C116: Zahl „Post: X ungelesen“ bleibt mit Outlook gleich – beim Zurückkehren und jede Minute, solange sichtbar
document.addEventListener("visibilitychange", () => { if (!document.hidden) postZaehlen(); });
setInterval(() => { if (!document.hidden && navigator.onLine !== false) postZaehlen(); }, 60 * 1000);
