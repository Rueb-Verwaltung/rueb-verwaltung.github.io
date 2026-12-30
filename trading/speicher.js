/* Trading – Speichern im OneDrive: „Rüb-Verwaltung App/Trading/trading-daten.json“.
   Regeln aus LIVEBETRIEB.md: If-Match, Tagessicherung, unbekannte Felder bleiben, neuere Datenversion nie überschreiben. */
"use strict";
window.SPEICHER = (function () {
  const PFAD = "Rüb-Verwaltung App/Trading", DATEI = PFAD + "/trading-daten.json", SICHERUNG = PFAD + "/Sicherung", VERSION = 1;
  const CLIENT = "d6c8954f-e242-407e-a7d3-45919bc259c7", TENANT = "6340eda6-50c9-41ee-97fc-6651dae5e2a6", LAUFWERK = "https://graph.microsoft.com/v1.0/me/drive";
  const fehler = (text, art) => Object.assign(new Error(text), { art });
  async function netz(adresse, opt = {}) {
    const ab = new AbortController(), uhr = setTimeout(() => ab.abort(), 30000);
    try { return await fetch(adresse, { ...opt, signal: ab.signal }); } catch { throw fehler("Keine Verbindung.", "netz"); } finally { clearTimeout(uhr); }
  }
  let TOKEN = null;
  async function token() {
    if (TOKEN && Date.now() < TOKEN.ablauf) return TOKEN.access;
    const alle = ["rb.", "ka.", "se.", "fa.", "rc."].map((p) => { try { return JSON.parse(localStorage.getItem(p + "token")); } catch { return null; } }).filter((t) => t && t.refresh).sort((a, b) => (b.ablauf || 0) - (a.ablauf || 0));
    for (const refresh of new Set(alle.map((t) => t.refresh))) {
      const res = await netz(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: CLIENT, scope: "openid profile offline_access Files.ReadWrite", grant_type: "refresh_token", refresh_token: refresh }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.access_token) { TOKEN = { access: j.access_token, ablauf: Date.now() + (j.expires_in - 60) * 1000 }; return TOKEN.access; }
      if (res.status >= 500 || res.status === 429) throw fehler("Microsoft antwortet gerade nicht.", "netz");
    }
    throw fehler("Bitte zuerst auf der Startseite anmelden.", "anmelden");
  }
  const url = (p) => `${LAUFWERK}/root:/${ORDNER.pfad(p).split("/").filter(Boolean).map(encodeURIComponent).join("/")}`;
  async function ruf(adresse, { method = "GET", body, headers = {} } = {}) {
    const res = await netz(adresse, { method, body, cache: "no-store", headers: { Authorization: "Bearer " + await token(), ...headers } });
    if (res.status === 404) return null;
    if (res.status === 401) { TOKEN = null; throw fehler("Bitte zuerst auf der Startseite anmelden.", "anmelden"); }
    if (res.status === 412 || res.status === 409) throw fehler("Inzwischen geändert.", "konflikt");
    if (!res.ok) throw fehler(`OneDrive-Fehler (${res.status}). Es wurde nichts gespeichert.`);
    return res.json();
  }
  async function ordnerSicher(p) {
    if (await ruf(`${url(p)}?$select=id`)) return;
    const teile = p.split("/"), name = teile.pop(), eltern = teile.join("/");
    if (eltern !== "Rüb-Verwaltung App") await ordnerSicher(eltern);
    try { await ruf(`${url(eltern)}:/children`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }) }); } catch (e) { if (e.art !== "konflikt") throw e; }
  }
  const leer = () => ({ version: VERSION, ...REGEL.STANDARD, echt: false, trades: [] });
  // Ergebnis { daten, etag, text }. Fehlt die Datei sicher (404), beginnt sie leer; jeder andere Fehler wird gemeldet, nie als leer gezeigt.
  async function laden() {
    await ORDNER.klaeren(await token());
    if (!ORDNER.stand().neu) throw fehler("Der App-Ordner im OneDrive wurde nicht gefunden. Es wurde nichts geändert.");
    const m = await ruf(`${url(DATEI)}?select=id,eTag,@microsoft.graph.downloadUrl`);
    if (!m) return { daten: leer(), etag: null, text: "" };
    const res = await RB_LADEN.datei(m, { netz, token: (alt) => { if (alt) TOKEN = null; return token(); } });
    if (!res.ok) throw fehler(`Die Trades konnten nicht geladen werden (${res.status}).`);
    const text = await res.text(); let daten;
    try { daten = JSON.parse(text); } catch { throw fehler("Die Datei „trading-daten.json“ ist beschädigt. Es wird nichts überschrieben."); }
    if (!daten || !Array.isArray(daten.trades)) throw fehler("Die Datei „trading-daten.json“ ist unvollständig. Es wird nichts überschrieben.");
    return { daten: { ...leer(), ...daten }, etag: m.eTag, text };
  }
  const JS = { "Content-Type": "application/json" };
  let gesichert = "";
  async function sichern(text) {
    const tag = new Date().toLocaleDateString("sv"); if (!text || gesichert === tag) return;
    await ordnerSicher(SICHERUNG);
    try { await ruf(`${url(`${SICHERUNG}/trading-${tag}.json`)}:/content?@microsoft.graph.conflictBehavior=fail`, { method: "PUT", body: text, headers: JS }); } catch (e) { if (e.art !== "konflikt") throw e; }
    gesichert = tag;
  }
  // Immer auf dem frisch geladenen Stand ändern; bei einem Konflikt neu laden und erneut anwenden
  async function aendern(mutator) {
    for (let versuch = 0; ; versuch++) {
      const s = await laden();
      if ((s.daten.version || 1) > VERSION) throw fehler("Diese App ist älter als die Daten. Bitte neu laden.");
      mutator(s.daten);
      await sichern(s.text); if (!s.etag) await ordnerSicher(PFAD);
      try {
        const m = await ruf(`${url(DATEI)}:/content${s.etag ? "" : "?@microsoft.graph.conflictBehavior=fail"}`, { method: "PUT", body: JSON.stringify(s.daten, null, 1), headers: { ...JS, ...(s.etag ? { "If-Match": s.etag } : {}) } });
        if (!m) throw fehler("Der Ordner wurde im OneDrive nicht gefunden. Es wurde nichts gespeichert.");
        return s.daten;
      } catch (e) { if (e.art !== "konflikt" || versuch >= 3) throw e; }
    }
  }
  return { laden, aendern };
})();
