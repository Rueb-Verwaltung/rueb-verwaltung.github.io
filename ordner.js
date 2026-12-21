/* Rüb – Speicherorte im OneDrive.
   Alle App-Ordner ziehen unter „Rüb-Verwaltung App“ um. Die Module kennen weiter die alten Pfade;
   ORDNER.pfad() lenkt sie auf den neuen Ort um, sobald es ihn gibt. Geprüft wird je Ordner einzeln,
   deshalb läuft alles vor, während und nach dem Umzug. Angelegt oder verschoben wird hier nichts.
   Wird von allen Modulen vor ihren eigenen Skripten geladen (gleiche Adresse, gemeinsamer Speicher). */
(function () {
  const OBEN = "Rüb-Verwaltung App";
  // C139: Der Ordner darf verschoben oder umbenannt werden. Gemerkt wird seine feste OneDrive-Kennung;
  // ohne Kennung (neues Gerät) wird an den bekannten Orten gesucht.
  const ORTE = [OBEN, `Rüb/${OBEN}`];
  // [alter Pfad, Unterordner unter OBEN, Kontrolldatei] – längere Pfade zuerst.
  // Kontrolldatei: umgelenkt wird erst, wenn sie am neuen Ort liegt (Daten wirklich umgezogen, nicht nur Ordner angelegt).
  const UMZUG = [
    ["Scans/_Scan-Eingang", "Büro", "status.json"],
    ["Scans", "Büro/Scans"],                                 // Zielordner des ScanSnap; „_Offen“ zieht mit um
    ["Steuer App", "Büro/Steuer"],
    ["Rüb Cockpit", "Startseite"],
    ["Kalender App", "Kalender"],
    ["Familie App", "Familie"],
    ["Real Cash App", "Real Cash"],
    ["KI-Gedächtnis", "KI-Gedächtnis"],
  ];
  const SCHL = "rueb.ordner";
  const FEHLT = `Der Ordner „${OBEN}“ wurde im OneDrive nicht gefunden (gelöscht oder nicht erreichbar). Damit keine leeren Daten entstehen, wird nichts geladen und nichts gespeichert.`;
  let karte = {}, basis = OBEN, kennung = "", oberste = null, geprueft = 0, laeuft = null;
  try { const g = JSON.parse(localStorage.getItem(SCHL) || "{}"); karte = g.karte || {}; basis = g.basis || OBEN; kennung = g.kennung || ""; oberste = g.oberste || null; } catch {}

  // Hauptordner, in dem der App-Ordner liegt (z. B. „Rüb“), leer = oberste Ebene
  const wurzel = () => basis.split("/").slice(0, -1).join("/");
  // Logischen (alten) Pfad auf den tatsächlichen Ort abbilden
  function pfad(p) {
    p = String(p || "").replace(/^\/+/, "");
    if (p === OBEN || p.startsWith(OBEN + "/")) return basis + p.slice(OBEN.length);
    // Der genaueste passende Eintrag entscheidet: Daten unter „Scans/_Scan-Eingang“ folgen nie dem Scans-Ordner allein
    for (const [alt] of UMZUG) {
      if (p === alt || p.startsWith(alt + "/")) return karte[alt] ? karte[alt] + p.slice(alt.length) : p;
    }
    // Alle Ordner wurden gemeinsam in einen Hauptordner gelegt: gemerkte Pfade („Rüb, Jana & Peter/Belege“) dorthin umlenken.
    // Was es auf der obersten Ebene wirklich gibt, bleibt dort.
    const w = wurzel(), erster = p.split("/")[0];
    if (w && oberste && erster && erster !== w.split("/")[0] && !oberste.includes(erster)) return w + "/" + p;
    return p;
  }

  const adresse = (z) => `/me/drive/root:/${z.split("/").map(encodeURIComponent).join("/")}?$select=id`;
  async function stapel(tok, anfragen) {
    const res = await fetch("https://graph.microsoft.com/v1.0/$batch", {
      method: "POST",
      headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" },
      body: JSON.stringify({ requests: anfragen.map(([id, url]) => ({ id, method: "GET", url })) }),
    });
    if (!res.ok) return null;
    const st = {};
    for (const r of (await res.json()).responses || []) st[r.id] = r;
    // Nur eindeutige Antworten zählen; bei Störungen bleibt die bisherige Karte
    return anfragen.every(([id]) => st[id]?.status === 200 || st[id]?.status === 404) ? st : null;
  }
  // Welche Ordner liegen unter diesem Ort? (ein $batch-Aufruf)
  async function untersuchen(tok, ort) {
    const st = await stapel(tok, [["0", adresse(ort)],
      ...UMZUG.map(([, n], i) => [String(i + 1), adresse(`${ort}/${n}`)]),
      ...UMZUG.map(([, n, k], i) => k ? ["k" + i, adresse(`${ort}/${n}/${k}`)] : null).filter(Boolean),
      ...(ort.includes("/") ? [["oben", "/me/drive/root/children?$select=name&$top=200"]] : [])]);
    if (!st) return null;
    const neu = {};
    UMZUG.forEach(([alt, n, k], i) => { if (st[i + 1].status === 200 && (!k || st["k" + i].status === 200)) neu[alt] = `${ort}/${n}`; });
    return { oben: Array.isArray(st.oben?.body?.value) ? st.oben.body.value.map((x) => x.name) : null, da: st["0"].status === 200, id: st["0"].body?.id || "", neu };
  }
  // Verschobenen Ordner wiederfinden: über die Kennung, sonst an den bekannten Orten
  async function suchen(tok) {
    const orte = ORTE.filter((o) => o !== basis);
    const st = await stapel(tok, [...orte.map((o, i) => [String(i), adresse(o)]),
      ...(kennung ? [["id", `/me/drive/items/${encodeURIComponent(kennung)}?$select=id,name,parentReference`]] : [])]);
    if (!st) return null;
    const d = st.id?.status === 200 && st.id.body;
    if (d && d.name && d.parentReference?.path) {
      let eltern = d.parentReference.path.split("root:")[1] || "";
      try { eltern = decodeURIComponent(eltern); } catch {}
      return `${eltern}/${d.name}`.replace(/^\/+/, "");
    }
    return orte.find((_, i) => st[i].status === 200) || "";
  }
  async function pruefen(tok) {
    let ort = basis, u = await untersuchen(tok, ort);
    if (!u) return;
    if (!u.da) {
      const wo = await suchen(tok);
      if (wo === null) return;
      if (wo) { ort = wo; u = await untersuchen(tok, ort); if (!u) return; }
      else if (kennung || Object.keys(karte).length) throw new Error(FEHLT);   // war schon einmal da: nie still neu anfangen
    }
    karte = u.neu; basis = ort; kennung = u.id || kennung; oberste = u.oben;
    try { localStorage.setItem(SCHL, JSON.stringify({ stand: Date.now(), karte, basis, kennung, oberste })); } catch {}
  }
  // Höchstens einmal je Minute nachsehen
  async function klaeren(tok) {
    if (!tok || Date.now() - geprueft < 60e3) return;
    laeuft ||= pruefen(tok).then(() => { geprueft = Date.now(); }, (e) => { if (e.message === FEHLT) throw e; geprueft = Date.now(); }).finally(() => { laeuft = null; });
    return laeuft;
  }
  const stand = () => ({ neu: Object.keys(karte).length, gesamt: UMZUG.length, alt: UMZUG.filter(([a]) => !karte[a]).map(([a]) => a) });

  window.ORDNER = { get OBEN() { return basis; }, get WURZEL() { return wurzel(); }, UMZUG, pfad, klaeren, stand };
})();
