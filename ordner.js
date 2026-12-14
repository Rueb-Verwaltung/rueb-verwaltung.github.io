/* Rüb – Speicherorte im OneDrive.
   Alle App-Ordner ziehen unter „Rüb-Verwaltung App“ um. Die Module kennen weiter die alten Pfade;
   ORDNER.pfad() lenkt sie auf den neuen Ort um, sobald es ihn gibt. Geprüft wird je Ordner einzeln,
   deshalb läuft alles vor, während und nach dem Umzug. Angelegt oder verschoben wird hier nichts.
   Wird von allen Modulen vor ihren eigenen Skripten geladen (gleiche Adresse, gemeinsamer Speicher). */
(function () {
  const OBEN = "Rüb-Verwaltung App";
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
  let karte = {}, geprueft = 0, laeuft = null;
  try { karte = JSON.parse(localStorage.getItem(SCHL) || "{}").karte || {}; } catch {}

  // Logischen (alten) Pfad auf den tatsächlichen Ort abbilden
  function pfad(p) {
    p = String(p || "").replace(/^\/+/, "");
    // Der genaueste passende Eintrag entscheidet: Daten unter „Scans/_Scan-Eingang“ folgen nie dem Scans-Ordner allein
    for (const [alt] of UMZUG) {
      if (p === alt || p.startsWith(alt + "/")) return karte[alt] ? karte[alt] + p.slice(alt.length) : p;
    }
    return p;
  }

  // Einmal je Minute höchstens: nachsehen, welche neuen Ordner es schon gibt (ein $batch-Aufruf)
  async function pruefen(tok) {
    const ziele = [OBEN, ...UMZUG.map(([, n]) => `${OBEN}/${n}`)];
    const kontrolle = UMZUG.map(([, n, k], i) => k ? [i, `${OBEN}/${n}/${k}`] : null).filter(Boolean);
    const res = await fetch("https://graph.microsoft.com/v1.0/$batch", {
      method: "POST",
      headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" },
      body: JSON.stringify({ requests: [...ziele.map((z, i) => [String(i), z]), ...kontrolle.map(([i, z]) => ["k" + i, z])].map(([id, z]) => ({ id, method: "GET",
        url: `/me/drive/root:/${z.split("/").map(encodeURIComponent).join("/")}?$select=id` })) }),
    });
    if (!res.ok) return;
    const st = {};
    for (const r of (await res.json()).responses || []) st[r.id] = r.status;
    // Nur eindeutige Antworten zählen; bei Störungen bleibt die bisherige Karte
    if ([...ziele.map((_, i) => String(i)), ...kontrolle.map(([i]) => "k" + i)].some((id) => st[id] !== 200 && st[id] !== 404)) return;
    const neu = {};
    UMZUG.forEach(([alt, , k], i) => { if (st[i + 1] === 200 && (!k || st["k" + i] === 200)) neu[alt] = ziele[i + 1]; });
    karte = neu;
    localStorage.setItem(SCHL, JSON.stringify({ stand: Date.now(), karte }));
  }
  async function klaeren(tok) {
    if (!tok || Date.now() - geprueft < 60e3) return;
    laeuft ||= pruefen(tok).catch(() => {}).finally(() => { geprueft = Date.now(); laeuft = null; });
    return laeuft;
  }
  const stand = () => ({ neu: Object.keys(karte).length, gesamt: UMZUG.length, alt: UMZUG.filter(([a]) => !karte[a]).map(([a]) => a) });

  window.ORDNER = { OBEN, UMZUG, pfad, klaeren, stand };
})();
