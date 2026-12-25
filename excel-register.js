/* Excel-Register (C111): Jede Excel im OneDrive ist der App bekannt und einem Modul zugeordnet.
   - Register liegt NUR im OneDrive („Rüb-Verwaltung App/Startseite/excel-register.json“), weil Pfade Adressen enthalten.
   - Einmal am Tag sucht die Startseite nach Excel-Dateien, die noch nicht im Register stehen (Sicherungsordner „0 Sicherung …“
     ausgenommen), schlägt ein Modul vor und zeigt sie unter Mehr › Excel-Dateien zur Bestätigung.
   - Nur lesen: Die Suche verändert, verschiebt oder öffnet keine Datei.
   Abspaltbar: braucht nur AUTH.token(). */
(function () {
  const GRAPH = "https://graph.microsoft.com/v1.0/me/drive";
  const DATEI = "Rüb-Verwaltung App/Startseite/excel-register.json";
  const AUSGENOMMEN = /(^|\/)0 Sicherung[^/]*(\/|$)/i;
  // Zuordnung nur nach allgemeinen Ordnerwörtern – keine Namen, keine Adressen im Code
  const REGELN = [
    [/(^|\/)Rüb-Verwaltung App\//i, "App", "app"],
    [/\/KI\/(Copilot|Microsoft Copilot)/i, "Kopie", "kopie"],
    [/überholt|\/Archiv\/|Abgeschlossene|\/Weiterbildungen\/|\/Vorlagen\//i, "Archiv", "archiv"],
    [/Bauvorhaben/i, "Immobilien · Bau", "fuehrend"],
    [/\/Finanzen\/\d+ [^/]+\/.*\.xls/i, "Immobilien", "fuehrend"],   // nummerierter Objektordner („1 <Objekt>“)
    [/\/Immobilien\/|Betriebskosten|Nebenkosten|\/Mieter\/|Staffelmiete|Kaution|\/Miete\/|Einkaufskalkulation|Mietobjekt/i, "Immobilien", "fuehrend"],
    [/\/Real Cash\//i, "Real Cash", "fuehrend"],
    [/\/Steuern\/|Einkommensteuer|Steuererklärung|Doppelte Haushaltsführung/i, "Steuer", "fuehrend"],
    [/\/Unternehmen\/|Buchhaltung|Kassenbuch|PV-Anlage/i, "Buchhaltung", "fuehrend"],
    [/\/Banken\/|Bauspar|Trade Republic|Wertpapiere|Krypto|Edelmetall|Vermögenswirksam|Darlehen|Sammelgegenst|\/Vermögen\/|Einnahmen/i, "Vermögen (Real Cash)", "fuehrend"],
    [/Versicherung|Mitgliedschaften|Vertrag|Verträge/i, "Verträge", "fuehrend"],
  ];
  function zuordnen(pfad) {
    const p = "/" + String(pfad || "");
    const eltern = /\/0 Andere Personen\//i.test(p);
    for (const [re, modul, rolle] of REGELN) if (re.test(p)) return { modul: eltern && rolle === "fuehrend" ? "Andere Personen · " + modul : modul, rolle, sicher: true };
    return { modul: eltern ? "Andere Personen" : "Familie & Sonstiges", rolle: "fuehrend", sicher: false };
  }
  const istExcel = (n) => /\.(xlsx|xlsm|xls)$/i.test(n || "");
  const pfadAus = (item) => decodeURIComponent(((item.parentReference && item.parentReference.path) || "").replace(/^\/drive\/root:\/?/, "")) + "/" + item.name;

  async function api(url, opt = {}) {
    const tok = await AUTH.token(); if (!tok) throw new Error("Nicht angemeldet");
    const res = await fetch(url.startsWith("http") ? url : GRAPH + url, { ...opt, headers: { Authorization: "Bearer " + tok, ...(opt.headers || {}) } });
    if (res.status === 404) return null;
    if (!res.ok) throw Object.assign(new Error(`OneDrive ${res.status}`), { status: res.status });
    return res.status === 204 ? {} : res.json();
  }
  const dateiUrl = () => `${GRAPH}/root:/${(window.ORDNER ? ORDNER.pfad(DATEI) : DATEI).split("/").map(encodeURIComponent).join("/")}`;
  async function laden() {
    await window.ORDNER?.klaeren(await AUTH.token());
    const meta = await api(`${dateiUrl()}?$select=id,eTag,@microsoft.graph.downloadUrl`);
    if (!meta) return { reg: { format: "rueb-excel-register", version: 1, stand: "", dateien: {} }, etag: null };
    const res = await window.RB_LADEN.datei(meta); if (!res.ok) throw new Error(`Register laden: ${res.status}`);
    const reg = await res.json();
    return { reg, etag: meta.eTag };
  }
  async function speichern(reg, etag) {
    reg.stand = new Date().toISOString();
    const tok = await AUTH.token();
    const res = await fetch(`${dateiUrl()}:/content`, { method: "PUT", body: JSON.stringify(reg, null, 1),
      headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json", ...(etag ? { "If-Match": etag } : {}) } });
    if (res.status === 412) throw new Error("Register wurde inzwischen geändert – bitte neu laden.");
    if (!res.ok) throw new Error(`Register speichern: ${res.status}`);
    return (await res.json()).eTag;
  }
  // Alle Excel-Dateien finden (Suche im OneDrive), unbekannte ins Register als „neu“
  async function suchen(fortschritt) {
    const { reg, etag } = await laden();
    const bekannt = reg.dateien || (reg.dateien = {});
    const gefunden = [];
    let url = `/root/search(q='xls')?$select=id,name,file,lastModifiedDateTime&$top=200`;
    for (let seite = 0; url && seite < 20; seite++) {
      const j = await api(url); if (!j) break;
      for (const it of j.value || []) if (it.file && istExcel(it.name)) gefunden.push(it);
      url = j["@odata.nextLink"]; fortschritt && fortschritt(gefunden.length);
    }
    let neu = 0;
    for (const it of gefunden) {
      if (bekannt[it.id]) { bekannt[it.id].geaendert = it.lastModifiedDateTime; continue; }
      const voll = await api(`/items/${encodeURIComponent(it.id)}?$select=id,name,parentReference,lastModifiedDateTime`);
      if (!voll) continue;
      const pfad = pfadAus(voll);
      if (AUSGENOMMEN.test(pfad)) continue;
      bekannt[it.id] = { pfad, name: it.name, ...zuordnen(pfad), geaendert: it.lastModifiedDateTime, status: "neu", gefunden: new Date().toISOString() };
      neu++;
    }
    const neuEtag = await speichern(reg, etag);
    try { localStorage.setItem("rb.xlscan", new Date().toISOString().slice(0, 10)); } catch {}
    return { reg, etag: neuEtag, neu };
  }
  const offen = (reg) => Object.entries((reg && reg.dateien) || {}).filter(([, d]) => d.status === "neu");
  async function bestaetigen(zuordnungen) {   // { id: modul }
    const { reg, etag } = await laden();
    for (const [id, modul] of Object.entries(zuordnungen)) if (reg.dateien[id]) Object.assign(reg.dateien[id], { modul, status: "zugeordnet", bestaetigt: new Date().toISOString() });
    await speichern(reg, etag);
    return reg;
  }
  const MODULE = ["Immobilien", "Immobilien · Bau", "Real Cash", "Vermögen (Real Cash)", "Steuer", "Buchhaltung", "Verträge", "Familie & Sonstiges", "Archiv", "Kopie", "App"];
  window.RB_EXCEL = { zuordnen, laden, suchen, offen, bestaetigen, MODULE, faellig: () => { try { return localStorage.getItem("rb.xlscan") !== new Date().toISOString().slice(0, 10); } catch { return true; } } };
})();
