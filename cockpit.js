/* Rüb – Tagesansicht (Cockpit).
   Liest nur die Übergabedateien „Rüb Cockpit/*.json“ (Format „rueb-cockpit“ 1) aus dem eigenen OneDrive.
   Schreibt nichts. Kein gemeinsamer Code mit den Modulen: jedes Modul schreibt seine Datei selbst,
   die Startseite fügt sie nur zusammen. Fehlt ein Modul, fehlt nur seine Datei. */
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
    catch { LS.del("token"); return null; }
  },
};

/* ---------- Cockpit-Dateien lesen ---------- */
const GRAPH = "https://graph.microsoft.com/v1.0/me/drive";
async function cockpitLaden() {
  const tok = await AUTH.token();
  if (!tok) return null;
  const pfad = CFG.ordner.split("/").map(encodeURIComponent).join("/");
  const res = await fetch(`${GRAPH}/root:/${pfad}:/children?$select=name,file,@microsoft.graph.downloadUrl&$top=50`, { headers: { Authorization: "Bearer " + tok } });
  if (res.status === 404) return [];
  if (res.status === 401) { LS.del("token"); return null; }
  if (!res.ok) throw new Error(`OneDrive ${res.status}`);
  const dateien = (await res.json()).value.filter((f) => f.file && /\.json$/i.test(f.name) && f["@microsoft.graph.downloadUrl"]);
  const module = await Promise.all(dateien.map(async (f) => {
    try {
      const j = await (await fetch(f["@microsoft.graph.downloadUrl"])).json();
      if (j && j.format === "rueb-ausbau" && Array.isArray(j.punkte)) return j;
      return j && j.format === "rueb-cockpit" && Array.isArray(j.eintraege) ? j : null;
    } catch { return null; }
  }));
  return module.filter(Boolean);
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
  const h = heute(), g = { ueber: [], heute: [], morgen: [], woche: [], spaeter: [] };
  for (const m of module.filter(istModul)) for (const e of m.eintraege) {
    const x = { ...e, modul: m };
    const ende = e.bis || e.datum;
    if (e.datum < h && ERLEDIGBAR.has(e.art)) g.ueber.push(x);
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
  const sub = [datumKurz(e.datum) + (e.zeit ? " " + e.zeit : ""), e.betragText].filter(Boolean).map(esc).join(" · ");
  const href = e.link || e.modul.link || "#";
  const geb = /geburtstag/i.test(e.titel || "");
  const farbe = geb ? GEBURTSTAG_FARBE : PERSON_FARBE[e.person] || MODUL_FARBE[e.modul.modul] || "var(--p-ohne)";
  const strich = e.person === "Peter & Jana" && !geb ? "var(--p-peter)" : farbe;
  const chips = `<span class="chip">${ART_TEXT[e.art] || esc(e.art)}</span>${geb ? `<span class="chip chip-person" style="--pf:${GEBURTSTAG_FARBE}">Geburtstag</span>` : ""}${e.bereich ? `<span class="chip">${esc(e.bereich)}</span>` : ""}${PERSON_FARBE[e.person] ? `<span class="chip chip-person" style="--pf:${PERSON_FARBE[e.person]}">${esc(e.person)}</span>` : ""}`;
  return `<a class="eintrag art-${esc(e.art)}" href="${esc(href)}" style="--bs:${strich}" title="${esc(e.modul.name)}">
    <svg class="e-symbol" viewBox="0 0 24 24" aria-hidden="true">${SYMBOL[e.art] || SYMBOL.hinweis}</svg>
    <span class="e-text">${esc(e.titel)}<span class="e-sub">${sub}</span><span class="etiketten">${chips}</span></span>
  </a>`;
}
/* ---------- Ausbauplan (Datei „rueb-ausbau“, pflegt Claude) ----------
   Fällige Wiedervorlagen stehen oben, der ganze Plan aufklappbar unten. */
const WER_TEXT = { Sie: "Ihre Schritte", Entscheidung: "Zu entscheiden", Claude: "Baut Claude" };
function ausbauHtml(a) {
  if (!a) return "";
  const h = heute(), offen = a.punkte.filter((p) => p.status !== "erledigt");
  if (!offen.length) return "";
  const faellig = offen.filter((p) => p.wiedervorlage && p.wiedervorlage <= h);
  const punkt = (p) => `<li><span class="ab-titel">${esc(p.titel)}</span>${p.notiz || p.wiedervorlage ? `<span class="e-sub">${[p.wiedervorlage && "Wiedervorlage " + datumKurz(p.wiedervorlage), p.notiz].filter(Boolean).map(esc).join(" · ")}</span>` : ""}</li>`;
  const gruppe = (w) => { const l = offen.filter((p) => p.wer === w); return l.length ? `<h3>${WER_TEXT[w]} <span>${l.length}</span></h3><ol>${l.map(punkt).join("")}</ol>` : ""; };
  return `${faellig.length ? `<section class="gruppe g-ausbau"><h2>Ausbauplan · jetzt dran <span>${faellig.length}</span></h2><ol class="ausbau-faellig">${faellig.map(punkt).join("")}</ol></section>` : ""}
  <details class="ausbau"><summary>Ausbauplan <span>${offen.length} offen · Stand ${esc(zeitDe(a.stand))}</span></summary>
    ${a.naechste ? `<p class="ab-naechste"><b>Nächster Schritt:</b> ${esc(a.naechste)}</p>` : ""}
    ${["Sie", "Entscheidung", "Claude"].map(gruppe).join("")}
  </details>`;
}
function render(module) {
  const ziel = $("#tag");
  if (module === null) {
    ziel.innerHTML = `<div class="tag-leer"><p>Die Tagesansicht zeigt Fälliges aus Kalender, Scan-Eingang und Real Cash an einem Ort.</p>
      <button class="knopf" id="anmelden">Mit Microsoft anmelden</button></div>`;
    $("#anmelden").onclick = () => AUTH.anmelden();
    return;
  }
  const ausbau = module.find((m) => m.format === "rueb-ausbau");
  module = module.filter(istModul);
  const g = gruppen(module);
  const titel = { ueber: "Überfällig", heute: "Heute", morgen: "Morgen", woche: "Nächste 7 Tage", spaeter: "Bis 14 Tage" };
  let html = ausbauHtml(ausbau).split("<details")[0];
  let leer = true;
  for (const k of ["ueber", "heute", "morgen", "woche", "spaeter"]) {
    if (!g[k].length) continue;
    leer = false;
    const kurz = k === "ueber" && !alleUeber && g[k].length > 6;
    const liste = kurz ? g[k].slice(0, 5) : g[k];
    html += `<section class="gruppe g-${k}"><h2>${titel[k]} <span>${g[k].length}</span></h2>${liste.map(zeile).join("")}${kurz ? `<button class="mehr" id="alle-ueber">Alle ${g[k].length} überfälligen zeigen</button>` : ""}</section>`;
  }
  if (leer) html += `<p class="leise">${module.length ? "Nichts fällig in den nächsten 14 Tagen." : "Noch keine Daten. Öffnen Sie einmal den Kalender, danach erscheinen hier Ihre Aufgaben."}</p>`;
  const alt = (m) => Date.now() - new Date(m.stand) > 2 * 864e5;
  html += `<p class="stand">${module.map((m) => `<span class="${alt(m) ? "alt" : ""}">${esc(m.name)}: Stand ${esc(zeitDe(m.stand))}${alt(m) ? " – bitte Modul öffnen" : ""}</span>`).join("")}</p>`;
  const plan = ausbauHtml(ausbau);
  if (plan.includes("<details")) html += "<details" + plan.split("<details")[1];
  ziel.innerHTML = html;
  const mehr = $("#alle-ueber");
  if (mehr) mehr.onclick = () => { alleUeber = true; render(module); };
}

// Zahl am App-Symbol und im Fenstertitel: Überfälliges und Heute (aus allen Modulen)
function abzeichen(module) {
  const g = module ? gruppen(module) : null;
  const n = g ? g.ueber.length + g.heute.length : 0;
  document.title = (n ? `(${n}) ` : "") + "Rüb-Verwaltung";
  try {
    if (n && navigator.setAppBadge) navigator.setAppBadge(n);
    else if (navigator.clearAppBadge) navigator.clearAppBadge();
  } catch {}
}

// Beim Zurückkehren in die App neu laden (höchstens alle 2 Minuten)
let geladenUm = 0;
document.addEventListener("visibilitychange", async () => {
  if (document.hidden || Date.now() - geladenUm < 120000 || !LS.get("token", null)) return;
  try { const m = await cockpitLaden(); geladenUm = Date.now(); if (m) { LS.set("cache", m); render(m); abzeichen(m); } } catch {}
});

async function start() {
  const ziel = $("#tag");
  try {
    await AUTH.rueckkehr();
    const vorher = LS.get("cache", null);
    if (vorher && (await AUTH.token())) { render(vorher); abzeichen(vorher); }
    else ziel.innerHTML = `<p class="leise">Lade …</p>`;
    const module = await cockpitLaden();
    if (module) LS.set("cache", module);
    geladenUm = Date.now();
    render(module);
    abzeichen(module);
  } catch (e) {
    ziel.innerHTML = `<p class="fehler">Tagesansicht nicht verfügbar: ${esc(e.message || e)}</p><button class="knopf" id="anmelden">Erneut anmelden</button>`;
    $("#anmelden").onclick = () => AUTH.anmelden();
  }
}
start();
