/* Passwörter – Tabelle aus Excel oder Word einlesen (eingefügter Text, bleibt auf dem Gerät).
   Reine Funktionen ohne DOM. */
"use strict";
window.TABELLE = (function () {
  // Text in Zeilen und Spalten zerlegen. Excel und Word trennen beim Kopieren mit Tabulator, CSV mit ; oder ,
  function zerlegen(text) {
    text = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    const erste = text.split("\n").find((z) => z.trim()) || "";
    const trenner = text.includes("\t") ? "\t" : (erste.match(/;/g) || []).length >= (erste.match(/,/g) || []).length ? ";" : ",";
    const zeilen = []; let zeile = [], i = 0;
    while (i <= text.length) {
      let wert = null;
      if (text[i] === '"') {
        // Anführungszeichen nur dann als Rahmen lesen, wenn sie das Feld sauber umschließen
        let j = i + 1, t = "";
        while (j < text.length) {
          if (text[j] === '"') { if (text[j + 1] === '"') { t += '"'; j += 2; continue; } break; }
          t += text[j++];
        }
        const danach = text[j + 1];
        const sauber = j < text.length && (danach === undefined || danach === trenner || danach === "\n");
        // Excel rahmt beim Kopieren Felder mit Umbruch; sonst gehört das Zeichen zum Passwort
        if (sauber && (trenner !== "\t" || (/\n/.test(t) && !/\t/.test(t)))) { wert = t; i = j + 1; }
      }
      if (wert === null) {
        let j = i;
        while (j < text.length && text[j] !== trenner && text[j] !== "\n") j++;
        wert = text.slice(i, j); i = j;
      }
      zeile.push(wert);
      if (text[i] === trenner) { i++; continue; }
      if (zeile.some((x) => x.trim())) zeilen.push(zeile);
      zeile = []; i++;
    }
    const breite = Math.max(0, ...zeilen.map((z) => z.length));
    return zeilen.map((z) => [...z, ...Array(breite - z.length).fill("")]);
  }

  const MUSTER = [
    ["passwort", /^(pass(wor[dt])?|kennwort|pw|pwd|pin|geheimzahl|zugangscode)(?![a-zäöü0-9])[^0-9]{0,20}$/i],
    ["nutzer", /benutzer|nutzer|user|login|anmelde|e-?mail|kennung|kunden-?n/i],
    ["url", /url|web|link|internet|adresse|homepage/i],
    ["notiz", /noti[zc]|note|bemerkung|hinweis|kommentar|info/i],
    ["bereich", /bereich|kategorie|gruppe|ordner|group|folder/i],
    ["titel", /name|titel|title|dienst|anbieter|portal|seite|konto|bezeichnung|firma|wo\b|was\b/i],
  ];
  // Spalten nach der Überschrift zuordnen; ohne Überschrift nach der üblichen Reihenfolge. Jedes Ziel nur einmal.
  function zuordnen(zeilen) {
    const kopf = zeilen[0] || [], ziele = kopf.map(() => ""), vergeben = new Set();
    kopf.forEach((k, i) => {
      if (k.length > 30) return;
      const m = MUSTER.find(([ziel, re]) => !vergeben.has(ziel) && re.test(k.trim()));
      if (m) { ziele[i] = m[0]; vergeben.add(m[0]); }
    });
    const ueberschrift = zeilen.length > 1 && vergeben.size >= 2 && vergeben.has("passwort") && !kopf.some((k) => /@|:\/\//.test(k));
    if (!ueberschrift) return { ueberschrift: false, ziele: kopf.map((_, i) => ["titel", "nutzer", "passwort", "url"][i] || "anhang") };
    return { ueberschrift: true, ziele: ziele.map((z) => z || "anhang") };
  }

  // Einträge bilden. Nicht zugeordnete Spalten („anhang“) landen in der Notiz, damit nichts verloren geht.
  function eintraege(zeilen, ziele, ueberschrift) {
    const kopf = ueberschrift ? zeilen[0] : [];
    return zeilen.slice(ueberschrift ? 1 : 0).map((z, n) => {
      const e = { titel: "", nutzer: "", passwort: "", url: "", notiz: "", bereich: "" }, extra = [];
      z.forEach((w, i) => {
        const ziel = ziele[i];
        if (!ziel || ziel === "weglassen" || !w.trim()) return;
        if (ziel === "anhang") extra.push(kopf[i]?.trim() ? `${kopf[i].trim()}: ${w.trim()}` : w.trim());
        else e[ziel] = ziel === "passwort" ? w : w.trim();   // Passwörter nie verändern
      });
      e.notiz = [e.notiz, ...extra].filter(Boolean).join("\n");
      if (!e.titel) e.titel = e.url.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0] || e.nutzer || `Ohne Namen ${n + 1}`;
      return e;
    });
  }
  return { zerlegen, zuordnen, eintraege };
})();
