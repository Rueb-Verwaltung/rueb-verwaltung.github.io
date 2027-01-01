/* Rüb-Verbund: Sprachbefehl auf jeder Seite (Mikrofon-Knopf unten links).
   „Milch und Brot auf die Einkaufsliste“ · „Morgen 10 Uhr Zahnarzt für Jana“ · „Steuererklärung erledigt“
   Ablauf: Sprechen (oder tippen) → Vorschau „Verstanden: …“ → Speichern. Gespeichert wird als Datei im Eingang
   des Ziel-Moduls (Format rueb-vorschlag, „sofort“); das Modul übernimmt sie beim nächsten Öffnen ohne Rückfrage.
   Die Module bleiben dadurch getrennt: dieses Skript kennt nur die Eingang-Ordner. */
(function () {
  "use strict";
  if (window.RB_SPRACHE) return;
  var KONTO = { clientId: "d6c8954f-e242-407e-a7d3-45919bc259c7", tenantId: "6340eda6-50c9-41ee-97fc-6651dae5e2a6" };
  var EINGANG = { familie: "Familie App/Eingang", kalender: "Kalender App/Eingang" };
  var MELDUNGEN = "Rüb Cockpit/Meldungen";  // Power Automate schickt jede Datei als Push
  var HUB = new URL("/", location.href).href;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  /* ---------- Verstehen ---------- */
  function gross(s) { s = String(s || "").trim(); return s.charAt(0).toUpperCase() + s.slice(1); }
  // Datum aus gesprochenem Text (C38): heute/morgen/übermorgen, „in 2 Wochen“, 31.7.(2027), „31. Juli (2027)“, „Ende Juli“
  var MONATE = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function datumAus(s, jetzt) {
    var h = jetzt ? new Date(jetzt) : new Date(); h = new Date(h.getFullYear(), h.getMonth(), h.getDate());
    s = String(s || "").toLowerCase().replace(/^(?:zum|den|am)\s+/, "").trim();
    var plus = function (n, e) { var d = new Date(h); if (e === "m") d.setMonth(d.getMonth() + n); else d.setDate(d.getDate() + n * (e === "w" ? 7 : 1)); return d; };
    if (s === "heute") return iso(h);
    if (s === "morgen") return iso(plus(1));
    if (s === "übermorgen") return iso(plus(2));
    var zahlwort = { ein: 1, eine: 1, einen: 1, einem: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwölf: 12 };
    var m = /^in\s+(\d+|[a-zäöü]+)\s+(tag|tagen|woche|wochen|monat|monaten)$/.exec(s);
    if (m) { var n = /\d/.test(m[1]) ? +m[1] : zahlwort[m[1]]; if (n) return iso(plus(n, m[2][0] === "w" ? "w" : m[2][0] === "m" ? "m" : "t")); }
    var jahrWahl = function (tag, mon, jahr) {
      if (jahr) { jahr = +jahr; if (jahr < 100) jahr += 2000; return new Date(jahr, mon, tag); }
      var d = new Date(h.getFullYear(), mon, tag); if (d < h) d = new Date(h.getFullYear() + 1, mon, tag); return d;
    };
    var gueltig = function (d, tag, mon) { return d.getDate() === tag && d.getMonth() === mon ? iso(d) : null; };
    m = /^(\d{1,2})\.\s*(\d{1,2})\.?(?:\s*(\d{2,4}))?$/.exec(s);
    if (m) return gueltig(jahrWahl(+m[1], +m[2] - 1, m[3]), +m[1], +m[2] - 1);
    m = /^(\d{1,2})\.?\s+([a-zä]+)(?:\s+(\d{4}))?$/.exec(s);
    if (m && MONATE.indexOf(m[2]) >= 0) return gueltig(jahrWahl(+m[1], MONATE.indexOf(m[2]), m[3]), +m[1], MONATE.indexOf(m[2]));
    m = /^ende\s+([a-zä]+)(?:\s+(\d{4}))?$/.exec(s);
    if (m && MONATE.indexOf(m[1]) >= 0) { var mo = MONATE.indexOf(m[1]); var e = jahrWahl(1, mo, m[2]); return iso(new Date(e.getFullYear(), mo + 1, 0)); }
    return null;
  }
  // C60: Wochentag oder Datum → nächstes Vorkommen (heute zählt mit)
  var WTAGE = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
  function tagAus(s, jetzt) {
    s = String(s || "").toLowerCase().replace(/^(?:am|zum|den|nächsten|kommenden)\s+/, "").trim();
    var i = WTAGE.indexOf(s);
    if (i >= 0) { var h = jetzt ? new Date(jetzt) : new Date(); h = new Date(h.getFullYear(), h.getMonth(), h.getDate()); var d = new Date(h); d.setDate(h.getDate() + ((i - h.getDay() + 7) % 7)); return iso(d); }
    return datumAus(s, jetzt);
  }
  function tagText(isoDatum) { var d = new Date(+isoDatum.slice(0, 4), +isoDatum.slice(5, 7) - 1, +isoDatum.slice(8, 10)); return WTAGE[d.getDay()].charAt(0).toUpperCase() + WTAGE[d.getDay()].slice(1) + ", " + isoDatum.slice(8, 10) + "." + isoDatum.slice(5, 7) + "."; }
  // „Freitag 10 Uhr“ · „morgen um 14:30“ · „15 Uhr“ → { datum, zeit }
  function zeitpunktAus(s, jetzt) {
    s = String(s || "").toLowerCase().trim(); var zeit = null;
    var z = /(?:um\s+)?(\d{1,2})(?:[:.](\d{2})(?:\s*uhr)?|\s*uhr(?:\s+(\d{1,2}))?)/.exec(s);
    if (z && +z[1] < 24) { zeit = ("0" + z[1]).slice(-2) + ":" + (z[2] || (z[3] ? ("0" + z[3]).slice(-2) : "00")); s = s.replace(z[0], "").trim(); }
    s = s.replace(/\s+um$/, "").replace(/,$/, "").trim();
    return { datum: s ? tagAus(s, jetzt) : null, zeit: zeit };
  }
  // „jeden Montag Altpapier“ · „abends Zähne putzen“ · „täglich morgens Vitamin D“
  function routineAus(s) {
    var w = "taeglich", wt = "täglich", zt = "morgen", ztt = "morgens", m;
    s = " " + String(s || "").trim() + " ";
    m = /\s(?:jeden\s+|immer\s+)?(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)s?\s/i.exec(s);
    if (m) { w = ["so", "mo", "di", "mi", "do", "fr", "sa"][WTAGE.indexOf(m[1].toLowerCase())]; wt = m[1].toLowerCase() + "s"; s = s.replace(m[0], " "); }
    m = /\s(?:an\s+den\s+|am\s+|zum\s+)?(?:monatsanfang|anfang\s+(?:des|jedes)\s+monats|ersten\s+(?:zwei|2)\s+arbeitstage(?:n)?(?:\s+im\s+monat)?)\s/i.exec(s);
    if (m) { w = "monatsanfang"; wt = "Monatsanfang"; s = s.replace(m[0], " "); }
    m = /\s(?:täglich|jeden\s+tag)\s/i.exec(s); if (m) s = s.replace(m[0], " ");
    m = /\s(morgens|früh|am\s+morgen|abends|am\s+abend|mittags|tagsüber|nachmittags)\s/i.exec(s);
    if (m) { var k = m[1].toLowerCase(); zt = /abend/.test(k) ? "abend" : /morgen|früh/.test(k) ? "morgen" : "tag"; ztt = zt === "abend" ? "abends" : zt === "morgen" ? "morgens" : "tagsüber"; s = s.replace(m[0], " "); }
    return { text: s.replace(/\s+/g, " ").trim(), wann: w, wannText: wt, zeit: zt, zeitText: ztt };
  }
  var RE_BETRAG = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?\s*(?:€|euro)/i;
  function betragAus(s) { var m = RE_BETRAG.exec(s || ""); return m ? Number(m[1].replace(/\./g, "") + (m[2] ? "." + m[2] : "")) : null; }
  // Ziele für „Öffne …“ (Seitenwechsel in allen Modulen)
  var ZIELE = [
    [/^(?:die\s+)?(?:startseite|übersicht|cockpit|home)$/, "", "Startseite"],
    [/^(?:den\s+|die\s+)?(?:kalender|termine)$/, "kalender/#kalender", "Kalender"],
    [/^(?:die\s+)?(?:aufgaben|to-?dos?)$/, "kalender/#aufgaben", "Aufgaben"],
    [/^(?:die\s+)?(?:einkaufsliste|einkauf|listen?)$/, "familie/#listen", "Listen"],
    [/^(?:die\s+)?(?:routinen?)$/, "gesundheit/vorsorge/#routinen", "Routinen"],
    [/^(?:die\s+)?(?:verträgen?|vertrag|versicherungen)$/, "scan-eingang/#vertraege", "Verträge"],
    [/^(?:die\s+|das\s+)?(?:darlehen|leihgaben)$/, "familie/#geld", "Darlehen"],
    [/^(?:die\s+|das\s+)?(?:zählern?|zählerständen?|fristen|haus)$/, "familie/#haus", "Haus"],
    [/^(?:die\s+)?(?:gesundheit)$/, "gesundheit/", "Gesundheit"],
    [/^(?:die\s+)?(?:vorsorge)$/, "gesundheit/vorsorge/", "Vorsorge"],
    [/^(?:das\s+)?(?:wiki)$/, "familie/#wiki", "Wiki"],
    [/^(?:die\s+)?familie$/, "familie/", "Familie"],
    [/^(?:real\s*cash|das\s+konto|finanzen|geld)$/, "realcash/#heute", "Real Cash"],
    [/^(?:den\s+)?(?:plan|finanzplan)$/, "realcash/#plan", "Real Cash Plan"],
    [/^(?:das\s+)?vermögen$/, "realcash/#vermoegen", "Vermögen"],
    [/^(?:das\s+)?(?:büro|scan-?eingang|scans?|eingang)$/, "scan-eingang/#eingang", "Büro"],
    [/^(?:die\s+)?post$/, "scan-eingang/#post", "Post"],
    [/^(?:die\s+)?steuer(?:n|erklärung)?$/, "scan-eingang/#steuer", "Steuer"],
  ];
  // Deutliche Hinweise auf einen Kalendereintrag; ohne sie wird nicht still ein Termin angelegt
  var RE_ZEITWORT = /\b\d{1,2}:\d{2}\b|(?:^|[^a-zäöüß0-9])(?:heute|morgen|übermorgen|heute\s+abend|morgens|vormittags|mittags|nachmittags|abends|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|wochenende|uhr|termin|aufgabe|erinner\w*|nächste\w*\s+woche|januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember)(?=$|[^a-zäöüß0-9])|\d{1,2}\.\d{1,2}\.?/i;
  /* ---------- C95: gesprochene Sprache glätten ----------
     Höflichkeit und Füllwörter weg, Zahlwörter und „halb/viertel“ in Uhrzeiten, damit Kalender & Co. es sicher lesen. */
  var ZAHL = { null: 0, eins: 1, ein: 1, eine: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12,
    dreizehn: 13, vierzehn: 14, fünfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20, einundzwanzig: 21, zweiundzwanzig: 22, dreiundzwanzig: 23 };
  var ZAHL_RE = "(\\d{1,2}|" + Object.keys(ZAHL).sort(function (a, b) { return b.length - a.length; }).join("|") + ")";
  function zahlVon(w) { return /^\d+$/.test(w) ? +w : ZAHL[String(w).toLowerCase()]; }
  function glaetten(text) {
    var t = " " + String(text || "").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "") + " ", vorher;
    do {
      vorher = t;
      t = t.replace(/^\s(?:bitte|hey|hallo|hi|ok(?:ay)?|also|äh+m?|ähm|so|claude|rüb)[,]?\s/i, " ")
        .replace(/^\s(?:kannst du|könntest du|würdest du|kannst|bitte)\s+(?:mir\s+|uns\s+)?(?:bitte\s+)?/i, " ")
        .replace(/^\s(?:ich\s+(?:möchte|will|würde gern(?:e)?|hätte gern(?:e)?)|wir\s+(?:möchten|wollen))\s+/i, " ");
    } while (t !== vorher);
    t = t.replace(/\s(?:bitte|danke(?:\s+schön)?)\s*$/i, " ");
    // „Trag mir (bitte) einen Termin ein: …“ → „Termin …“ · „… eintragen/notieren/in den Kalender“ weg
    t = t.replace(/^\s(?:trag(?:e)?|schreib(?:e)?|setz(?:e)?|leg(?:e)?|mach(?:e)?|plan(?:e)?)\s+(?:mir\s+|uns\s+)?(?:bitte\s+)?(?:einen?\s+|eine\s+)?(?:neuen?\s+)?(termin|aufgabe|eintrag|erinnerung|to-?do)?\s*(?:ein|an|auf)?\s*[:,]?\s/i, function (m, w) { return w && !/eintrag/i.test(w) ? " " + w + " " : " "; })
      .replace(/\s(?:bitte\s+)?(?:eintragen|einplanen|notieren|vormerken|aufschreiben|(?:in\s+den|im|zum)\s+kalender(?:\s+(?:eintragen|setzen|aufnehmen))?)\s*$/i, " ");
    // „viertel nach fünf“ → 5:15 · „viertel vor fünf“/„dreiviertel fünf“ → 4:45 · „halb fünf“ bleibt für den Kalender
    t = t.replace(new RegExp("\\sviertel\\s+nach\\s+" + ZAHL_RE + "(?:\\s+uhr)?\\s", "i"), function (m, z) { return " " + zahlVon(z) + ":15 "; })
      .replace(new RegExp("\\s(?:viertel\\s+vor|dreiviertel)\\s+" + ZAHL_RE + "(?:\\s+uhr)?\\s", "i"), function (m, z) { var n = (zahlVon(z) + 23) % 24; return " " + n + ":45 "; })
      .replace(new RegExp("\\s" + ZAHL_RE + "\\s+uhr(?:\\s+" + ZAHL_RE + ")?\\s", "gi"), function (m, a, b) { var h = zahlVon(a), mi = b != null ? zahlVon(b) : 0; return h == null || h > 23 ? m : " " + h + (mi ? ":" + ("0" + mi).slice(-2) : "") + " uhr "; })
      .replace(/\s(\d{1,2})\s+uhr\s+(\d{2})\s/i, " $1:$2 uhr ");
    // „3 Uhr“ / „viertel nach drei“ meint im Alltag nachmittags (1–5 Uhr → 13–17 Uhr), außer „morgens/früh/nachts“
    if (!/\s(?:morgens|früh|frühmorgens|nachts|in\s+der\s+nacht)\s/i.test(t)) t = t.replace(/\s([1-5])(:\d{2})?(\s+uhr)?(?=\s)/gi, function (m, h, mi, u) { return (mi || u) ? " " + (+h + 12) + (mi || "") + (u || "") : m; });
    return t.replace(/\s+/g, " ").trim();
  }
  // Wortkatalog: woran erkannt wird, wohin ein Satz gehört
  var W_TERMIN = /(?:^|[^a-zäöüß0-9])(?:termin\w*|arzt|ärztin|zahnarzt|hausarzt|kinderarzt|frauenarzt|augenarzt|physio\w*|praxis|friseur\w*|frisör\w*|haare\s+schneiden|besprechung|meeting|telefonat|videocall|call|treffen|verabredung|date|essen\s+gehen|abendessen|mittagessen|frühstück\s+mit|geburtstag\w*|feier|party|fest|grillen|elternabend|elterngespräch|elternsprechtag|schulfest|kita|training|turnier|spiel|probe|kino|theater|konzert|ausflug|urlaub|reise|flug|zug|abfahrt|werkstatt|tüv|inspektion|reifenwechsel|hochzeit|taufe|kommunion|konfirmation|beerdigung|notar|behörde|amt|rathaus|bank|steuerberater|handwerker|besichtigung|übergabe|abnahme|bauamt|sprechstunde|impfung|vorsorge|massage)(?=$|[^a-zäöüß0-9])/i;
  var W_AUFGABE = /(?:^|[^a-zäöüß0-9])(?:aufgabe|to-?do|erledig\w*|erinner\w*|nicht\s+vergessen|denk\w*\s+an|anrufen|zurückrufen|telefonieren|bezahlen|überweisen|kündigen|beantragen|abholen|wegbringen|zurückbringen|reparieren|putzen|aufräumen|ausmisten|mähen|gießen|schreiben|schicken|senden|bestellen|buchen|reservieren|prüfen|klären|unterschreiben|ausfüllen|einreichen|abgeben|vereinbaren|ausmachen|waschen|tanken|backen|kochen|vorbereiten|packen|wechseln|erneuern|verlängern)(?=$|[^a-zäöüß0-9])/i;
  var W_KAUF = /^(?:(?:wir|ich)\s+(?:brauche[n]?|benötige[n]?)(?:\s+noch)?|(?:wir\s+haben|ich\s+habe|es\s+gibt)\s+(?:kein(?:e|en)?|keine\s+mehr|nichts\s+mehr)|(?:noch\s+)?kauf(?:e|en)?|besorg(?:e|en)?|einkaufen:?|mitbringen:?)\s+(.+?)(?:\s+mehr)?$/i;
  var W_KAUF_HINTEN = /^(.+?)\s+(?:kaufen|besorgen|einkaufen|mitbringen|holen)(?:\s+gehen)?$/i;
  function typVon(t) {
    if (/^\s*(?:neuer\s+)?termin\b/i.test(t)) return "termin";
    if (/^\s*(?:neue\s+)?(?:aufgabe|to-?do|erinner)/i.test(t)) return "aufgabe";
    if (W_AUFGABE.test(t)) return "aufgabe";
    if (W_TERMIN.test(t) || /\b\d{1,2}(?::\d{2})?\s*uhr\b|\b\d{1,2}:\d{2}\b/i.test(t)) return "termin";
    return "aufgabe";
  }
  function eintragVorschau(t, typ) {
    var z = zeitpunktAus((/(?:^|\s)(heute|übermorgen|morgen|(?:nächsten\s+|am\s+)?(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)|\d{1,2}\.\s*\d{1,2}\.?(?:\s*\d{2,4})?|\d{1,2}\.?\s+(?:januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember))(?=$|[\s,.])/i.exec(t) || ["", ""])[1].replace(/^(?:nächsten|am)\s+/i, "") + " " + ((/\b\d{1,2}(?::\d{2})?\s*uhr\b|\b\d{1,2}:\d{2}\b/i.exec(t) || [""])[0]));
    var wann = [z.datum ? tagText(z.datum) : "", z.zeit ? z.zeit + " Uhr" : ""].filter(Boolean).join(", ");
    return (typ === "termin" ? "Termin" : "Aufgabe") + ": „" + gross(t.replace(/^(?:neuer\s+|neue\s+)?(?:termin|aufgabe|to-?do)\s*[:,]?\s*/i, "")) + "“" + (wann ? " · " + wann : "") + " – Kalender öffnet den Eintrag zum Bestätigen";
  }
  function verstehen(text) {
    var t = glaetten(text);
    var m;
    // Hilfe
    if (/^(?:hilfe|was kannst du|welche befehle(?: gibt es)?|befehle)$/i.test(t)) return { art: "hilfe", text: "Ich zeige, was ich kann" };
    // Öffnen: „Öffne Real Cash“ · „Zeig mir die Einkaufsliste“ · „Geh zu den Verträgen“
    m = /^(?:öffne|zeig(?:e)?(?:\s+mir)?|geh(?:e)?\s+(?:zu(?:r|m)?|in\s+(?:den|die|das))|wechsel(?:e)?\s+(?:zu(?:r|m)?|in\s+(?:den|die|das)))\s+(.+)$/i.exec(t);
    if (m) {
      var z = m[1].toLowerCase().replace(/^(?:mir\s+)?(?:die|den|das|der|zu|zur|zum)\s+/, "").trim();
      for (var i = 0; i < ZIELE.length; i++) if (ZIELE[i][0].test(z)) return { art: "oeffnen", ziel: ZIELE[i][1], text: "Öffne „" + ZIELE[i][2] + "“" };
    }
    // Fragen, die vorgelesen werden
    // C60: „Was ist am Freitag?“ · „Was steht am 20. Dezember an?“ · „Was ist übermorgen?“
    m = /^was\s+(?:steht|ist|habe ich|hab ich|haben wir)\s+(?:(?:am|an dem)\s+)?(übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|\d{1,2}\.\s*\d{1,2}\.?(?:\s*\d{2,4})?|\d{1,2}\.?\s+[a-zä]+(?:\s+\d{4})?)(?:\s+an|\s+los|\s+vor)?$/i.exec(t);
    if (m) { var tag = tagAus(m[1]); if (tag) return { art: "vorlesen", wann: { tag: tag }, text: "Ich lese vor, was am " + tagText(tag) + " ansteht" }; }
    if (/^was\s+(?:steht|ist|habe ich|haben wir)\s+morgen(?:\s+an|\s+los|\s+vor)?$/i.test(t)) return { art: "vorlesen", wann: "morgen", text: "Ich lese vor, was morgen ansteht" };
    if (/^was\s+(?:steht|ist|habe ich|haben wir)\s+(?:diese|in dieser|die)\s+woche(?:\s+an|\s+los|\s+vor)?$/i.test(t)) return { art: "vorlesen", wann: "woche", text: "Ich lese vor, was in den nächsten 7 Tagen ansteht" };
    if (/(?:wie\s*viel|wieviel)\s+(?:geld\s+)?(?:muss|soll|brauche ich|brauchen wir)|heute\s+mindestens|wie\s+steh(?:t|en)\s+(?:es\s+um\s+)?(?:das\s+konto|real\s*cash|unser(?:e)?\s+(?:geld|finanzen)|die\s+finanzen)|kontostand\s*\?*$/i.test(t))
      return { art: "frage", was: "realcash", text: "Ich lese „Heute mindestens“ aus Real Cash vor" };
    if (/^(?:was\s+(?:liegt|ist|gibt es)\s+(?:neu(?:es)?\s+)?im\s+büro|(?:gibt es\s+)?neue\s+post|was\s+ist\s+in\s+der\s+post)(?:\s+an)?$/i.test(t)) return { art: "frage", was: "buero", text: "Ich lese vor, was im Büro liegt" };
    m = /^was\s+steht\s+auf\s+(?:der|die|meiner|unserer)\s+([a-zäöüß]+?)-?liste$/i.exec(t);
    if (m) return { art: "frage", was: "liste", liste: gross(m[1]), text: "Ich lese die Liste „" + gross(m[1]) + "“ vor" };
    // Real Cash: Einmalzahlung (C59) – öffnet das ausgefüllte Formular, gespeichert wird erst nach Bestätigung
    m = /^(?:einmal(?:ige)?\s*zahlung|einmalig(?:e)?(?:\s+(?:ausgabe|einnahme|zahlung))?|einmalige\s+(?:ausgabe|einnahme)|(?:geplante\s+)?(?:ausgabe|einnahme|eingang|gutschrift|erstattung))[:,]?\s+(.+)$/i.exec(t);
    if (m && betragAus(m[1]) != null) {
      var roh = m[1], rein = /^(?:einnahme|eingang|gutschrift|erstattung)|einmalige\s+einnahme|einmalig\s+einnahme/i.test(t) || /\b(?:eingang|einnahme|gutschrift|bekomme|bekommen)\b/i.test(roh);
      var datum = null, dm = /\b(?:am|zum|bis|ab)\s+(.+?)$/i.exec(roh.replace(RE_BETRAG, "").trim()) || /\bim\s+([a-zä]+(?:\s+\d{4})?)$/i.exec(roh.replace(RE_BETRAG, "").trim());
      if (dm) {
        datum = datumAus(dm[1]);
        if (!datum && /^[a-zä]+(?:\s+\d{4})?$/i.test(dm[1])) datum = rein ? datumAus("ende " + dm[1]) : datumAus("1. " + dm[1]);
      }
      var bez = gross(roh.replace(RE_BETRAG, "").replace(/\b(?:am|zum|bis|ab|im)\s+.+$/i, "").replace(/\b(?:eingang|einnahme|ausgabe|ohne datum|termin offen)\b/gi, "").replace(/\s+/g, " ").trim());
      var bet = betragAus(roh);
      return { art: "einmalzahlung", bezeichnung: bez || (rein ? "Eingang" : "Ausgabe"), betrag: bet, richtung: rein ? "Zugang" : "Abgang", datum: datum,
        text: (rein ? "Einmaliger Eingang" : "Einmalige Ausgabe") + " „" + (bez || "?") + "“ " + bet.toLocaleString("de-DE") + " € " + (datum ? "am " + datum.split("-").reverse().join(".") : "ohne Termin") + " – Real Cash öffnet das Formular zum Bestätigen" };
    }
    // Real Cash: echter Kontostand „Kontostand Giro 3.450 Euro“
    m = /^(?:echter\s+)?kontostand(?:\s+(?:auf\s+dem\s+|vom\s+)?([a-zäöüß-]+))?[:,]?\s+(?:ist\s+)?(?:minus\s+)?(\d.*)$/i.exec(t);
    if (m && betragAus(m[2] + (/€|euro/i.test(m[2]) ? "" : " €")) != null) {
      var kb = betragAus(m[2] + (/€|euro/i.test(m[2]) ? "" : " €")) * (/minus/i.test(t) ? -1 : 1);
      return { art: "kontostand", konto: m[1] || "", betrag: kb, text: "Echter Kontostand" + (m[1] ? " " + gross(m[1]) : "") + ": " + kb.toLocaleString("de-DE") + " € – Real Cash öffnet die Eingabe zum Bestätigen" };
    }
    // Vorlesen (C38): „Was steht heute an?“ · „Was ist heute los?“ · „Lies mir den Tag vor“
    if (/^(?:was\s+(?:steht|ist|habe ich|haben wir)\s+(?:heute\s+)?(?:an|los|vor)|was\s+steht\s+an|lies\s+(?:mir\s+)?(?:den\s+tag|heute)\s+vor|tagesüberblick)(?:\s+heute)?$/i.test(t))
      return { art: "vorlesen", text: "Ich lese vor, was heute ansteht" };
    // Frist (C38): „Frist Steuererklärung bis 31. Juli“ · „Steuererklärung muss bis Ende Juli erledigt sein“
    m = /^frist(?:\s+für)?[:,]?\s+(.+?)\s+bis\s+(.+)$/i.exec(t) || /^(.+?)\s+muss\s+bis\s+(.+?)\s+(?:erledigt|fertig|abgegeben|bezahlt|eingereicht)(?:\s+sein)?$/i.exec(t);
    if (m) {
      var fd = datumAus(m[2]);
      return { art: "frist", titel: gross(m[1]), datum: fd, text: fd ? "Frist „" + gross(m[1]) + "“ bis " + fd.split("-").reverse().join(".") + " (Familie → Haus)" : "Frist „" + gross(m[1]) + "“ – Datum nicht erkannt, bitte z. B. „bis 31. Juli“ sagen" };
    }
    // Vertrag (C38): „Vertrag Handy Telekom 25 Euro monatlich“ · „Neuer Vertrag Haftpflicht 89 € jährlich“
    m = /^(?:neuer\s+)?vertrag[:,]?\s+(.+)$/i.exec(t);
    if (m) {
      var rest = m[1], betrag = betragAus(rest);
      var iv = /vierteljährlich|im quartal|pro quartal/i.test(rest) ? "quartal" : /halbjährlich/i.test(rest) ? "halbjahr" : /jährlich|im jahr|pro jahr/i.test(rest) ? "jahr" : "monat";
      var name = gross(rest.replace(/(\d+(?:[.,]\d{1,2})?)\s*(?:€|euro)/i, "").replace(/\b(?:monatlich|im monat|pro monat|vierteljährlich|im quartal|pro quartal|halbjährlich|jährlich|im jahr|pro jahr)\b/gi, "").replace(/\s+/g, " ").trim());
      if (name) return { art: "vertrag", name: name, betrag: betrag, intervall: iv, text: "Vertrag „" + name + "“" + (betrag != null ? ", " + betrag.toLocaleString("de-DE") + " € " + { monat: "monatlich", quartal: "vierteljährlich", halbjahr: "halbjährlich", jahr: "jährlich" }[iv] : "") + " (Büro → Verträge; Bereich und Frist dort ergänzen)" };
    }
    // Zählerstand (C38): „Zählerstand Strom 12345“ · „Zählerstand Wasser 345,6 Kubikmeter“
    m = /^z(?:ä|ae)hlerstand(?:\s+(?:für|vom|von))?\s+(.+?)[:,]?\s+(\d[\d.]*(?:,\d+)?)\s*(?:kwh|kilowattstunden|m³|kubikmeter|liter)?$/i.exec(t);
    if (m) return { art: "zaehlerstand", zaehler: gross(m[1]), wert: m[2], text: "Zählerstand „" + gross(m[1]) + "“: " + m[2] + " (heute, Familie → Haus)" };
    // Liste: „Milch und Brot auf die Einkaufsliste (setzen)“ · „Einkaufsliste: Milch, Brot“ · „Schreib Milch auf die Einkaufsliste“
    m = /^(?:(?:schreib|setz|pack|trag)e?\s+)?(.+?)\s+(?:auf|in|zur|zu)\s+(?:die|der|den|meine|unsere|unserer)?\s*([a-zäöüß]+?)-?liste(?:\s+(?:setzen|schreiben|packen|hinzufügen|eintragen))?$/i.exec(t)
      || (function () { var x = /^([a-zäöüß]+?)-?liste:?\s+(.+)$/i.exec(t); return x ? [x[0], x[2], x[1]] : null; })();
    if (m) {
      var liste = gross(m[2].replace(/s$/, "")) || "Einkauf";
      var punkte = m[1].split(/\s*,\s*|\s+und\s+/i).map(gross).filter(Boolean);
      return { art: "liste", liste: liste, punkte: punkte, text: punkte.join(", ") + " → Liste „" + liste + "“" };
    }
    // Zuruf: „Sag Peter, bitte Müll rausbringen“ · „Sag Jana, sie soll morgen das Paket holen“ · „Zuruf an Peter: …“
    m = /^(?:sag(?:e)?|zuruf an|nachricht an)\s+(peter|jana)\b[,:]?\s*(?:(?:er|sie|du)\s+soll(?:st|te)?\s+|dass\s+(?:er|sie)\s+)?(?:bitte\s+)?(.+)$/i.exec(t);
    if (m && m[2]) {
      var an = gross(m[1].toLowerCase()), was = gross(m[2].replace(/\s+soll(?:st|te)?$/i, ""));
      return { art: "zuruf", an: an, sprache: was, text: "Zuruf an " + an + ": „" + was + "“ (wird eine Aufgabe für " + an + ", mit Mitteilung)" };
    }
    // C60 Kalender: „Verschiebe Zahnarzt auf Freitag 10 Uhr“ · „Zahnarzt auf Montag verschieben“ (Kalender öffnet den Eintrag, Sichern tippt der Mensch)
    m = /^(?:verschieb(?:e)?|verleg(?:e)?)\s+(?:den\s+|die\s+|das\s+)?(?:termin\s+|aufgabe\s+)?(.+?)\s+(?:auf|nach|zum|zu)\s+(.+)$/i.exec(t) || /^(?:den\s+|die\s+|das\s+)?(?:termin\s+|aufgabe\s+)?(.+?)\s+(?:auf|nach)\s+(.+?)\s+(?:verschieben|verlegen)$/i.exec(t);
    if (m) {
      var ziel = zeitpunktAus(m[2]);
      if (ziel.datum || ziel.zeit) return { art: "verschieben", titel: m[1], datum: ziel.datum, zeit: ziel.zeit, text: "„" + gross(m[1]) + "“ verschieben auf " + [ziel.datum ? tagText(ziel.datum) : "", ziel.zeit ? ziel.zeit + " Uhr" : ""].filter(Boolean).join(", ") + " (Kalender, zum Bestätigen)" };
    }
    // C60 Kalender: „Lösche Termin Zahnarzt“ · „Termin Zahnarzt absagen“ (Löschen nur nach Rückfrage im Kalender)
    m = /^(?:lösch(?:e)?|entfern(?:e)?|streich(?:e)?)\s+(?:den\s+|die\s+|das\s+)?(?:termin|aufgabe|eintrag)\s+(.+)$/i.exec(t) || /^(?:den\s+|die\s+|das\s+)?(?:termin|aufgabe|eintrag)\s+(.+?)\s+(?:löschen|absagen|streichen|entfernen)$/i.exec(t) || /^sag(?:e)?\s+(?:den\s+|die\s+|das\s+)?(?:termin\s+)?(.+?)\s+ab$/i.exec(t);
    if (m && !/liste/i.test(m[1])) return { art: "loeschen", titel: m[1], text: "„" + gross(m[1]) + "“ löschen (Kalender fragt vorher nach)" };
    // C60 Familie: „Neue Routine jeden Montag Altpapier“ · „Routine abends Zähne putzen“
    m = /^(?:neue\s+|lege\s+(?:eine\s+)?)?routine(?:\s+an)?:?\s+(.+)$/i.exec(t);
    if (m) { var r = routineAus(m[1]); if (r.text) return { art: "routine", routine: r.text, wann: r.wann, zeit: r.zeit, text: "Neue Routine „" + gross(r.text) + "“ · " + r.wannText + " · " + r.zeitText + " (Familie, zum Bestätigen)" }; }
    // C60 Büro: „Post von Stadtwerke erledigt“ · „Archiviere die Mail von Telekom“ (Büro fragt vorher nach)
    m = /^(?:die\s+)?(?:post|mail|e-mail|email)\s+(?:von|vom|der|des|zu|zur|zum|wegen|über)\s+(.+?)\s+(?:ist\s+)?(?:erledigt|archivieren|archiviert|ablegen)$/i.exec(t) || /^archivier(?:e)?\s+(?:die\s+)?(?:post|mail|e-mail|email)\s+(?:von|vom|der|des|zu|zur|zum|wegen|über)\s+(.+)$/i.exec(t);
    if (m) return { art: "posterledigt", suche: m[1], text: "E-Mail „" + m[1] + "“ archivieren (Büro → Post, mit Rückfrage)" };
    // Abhaken: „Steuererklärung erledigt“ · „Hake Müll rausbringen ab“
    m = /^(?:die\s+|der\s+|das\s+)?(.+?)\s+(?:ist\s+|sind\s+)?(?:erledigt|abhaken|abgehakt|fertig|gemacht)$/i.exec(t) || /^hak(?:e)?\s+(.+?)\s+ab$/i.exec(t);
    if (m) return { art: "abhaken", titel: m[1], text: "„" + m[1] + "“ abhaken (Aufgaben, Listen, Routinen)" };
    // C95 Einkauf: „Wir brauchen Milch und Eier“ · „Kauf Brot“ · „Milch kaufen“ (ohne Datum → Einkaufsliste; mit Datum → Aufgabe im Kalender)
    m = W_KAUF.exec(t) || W_KAUF_HINTEN.exec(t);
    if (m && !RE_ZEITWORT.test(t)) {
      var ware = m[1].replace(/^(?:noch\s+|bitte\s+|mal\s+)/i, "").replace(/\s+(?:ein|im\s+laden|beim\s+einkaufen)$/i, "");
      var stuecke = ware.split(/\s*,\s*|\s+und\s+|\s+sowie\s+/i).map(gross).filter(Boolean);
      if (stuecke.length) return { art: "liste", liste: "Einkauf", punkte: stuecke, text: stuecke.join(", ") + " → Liste „Einkauf“ (Familie öffnet zum Bestätigen)" };
    }
    // sonst: Eintrag im Kalender (Datum, Uhrzeit, Person liest der Kalender wie bei der Schnelleingabe)
    if (!t) return null;
    if (RE_ZEITWORT.test(t) || W_TERMIN.test(t) || W_AUFGABE.test(t)) { var typ = typVon(t); return { art: "eintrag", typ: typ, sprache: t, text: eintragVorschau(t, typ) }; }
    return { art: "unklar", sprache: t, text: "Nicht sicher verstanden: „" + t + "“. Mit dem Knopf öffnet der Kalender einen neuen Eintrag damit – oder „Nochmal“. Beispiele: „Termin übermorgen Friseur 17 Uhr“, „Milch auf die Einkaufsliste“, „Hilfe“." };
  }

  /* ---------- Anmeldung: vorhandene Anmeldung eines Moduls mit Schreibrecht nutzen ---------- */
  var PRAEFIXE = ["fa.", "ka.", "se."];
  function lies(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function token(nur) {
    var gueltig = (nur || PRAEFIXE).map(function (p) { return [p, lies(p + "token")]; }).filter(function (x) { return x[1]; });
    var frisch = gueltig.filter(function (x) { return x[1].access && Date.now() < x[1].ablauf; })[0];
    if (frisch) return Promise.resolve(frisch[1].access);
    var mitRefresh = gueltig.filter(function (x) { return x[1].refresh; })[0];
    if (!mitRefresh) return Promise.reject(new Error("Bitte einmal Kalender oder Familie öffnen und anmelden."));
    var body = new URLSearchParams({ client_id: KONTO.clientId, grant_type: "refresh_token", refresh_token: mitRefresh[1].refresh, scope: "openid profile offline_access Files.ReadWrite" });
    return fetch("https://login.microsoftonline.com/" + KONTO.tenantId + "/oauth2/v2.0/token", { method: "POST", body: body })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (!j.access_token) throw new Error("Anmeldung abgelaufen. Bitte ein Modul öffnen und neu anmelden.");
        var alt = mitRefresh[1];
        localStorage.setItem(mitRefresh[0] + "token", JSON.stringify(Object.assign({}, alt, { access: j.access_token, refresh: j.refresh_token || alt.refresh, ablauf: Date.now() + (j.expires_in - 60) * 1000 })));
        return j.access_token;
      });
  }
  function ordnerKlar(tok) { return Promise.resolve(window.ORDNER && ORDNER.klaeren ? ORDNER.klaeren(tok) : null).catch(function () {}).then(function () { return tok; }); }
  function eingangName() { return new Date().toISOString().replace(/[:.]/g, "-") + " Sprache.json"; }
  function ablegen(ordner, inhalt, name) {
    return token().then(ordnerKlar).then(function (tok) {
      var pfad = ((window.ORDNER ? ORDNER.pfad(ordner) : ordner) + "/" + (name || eingangName())).split("/").map(encodeURIComponent).join("/");
      return fetch("https://graph.microsoft.com/v1.0/me/drive/root:/" + pfad + ":/content", {
        method: "PUT", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify(inhalt),
      }).then(function (r) { if (!r.ok) throw new Error("Speichern im OneDrive fehlgeschlagen (" + r.status + ")"); });
    });
  }
  /* ---------- Kalender übernimmt sofort (C39) ----------
     Der Kalender wird kurz unsichtbar geladen und holt den Eingang selbst ab (kalender/app.js, STILL). Nur er schreibt in seine
     Daten; klappt es nicht, bleibt die Datei liegen und wird wie bisher beim nächsten Öffnen übernommen. Immer nur ein Rahmen. */
  var still = null, nochmal = false, stillUhr = null, GRENZE = 60000;
  function uebernehmen() {
    if (/^\/kalender\//.test(location.pathname) || navigator.onLine === false) return;   // im Kalender: rb-sprachbefehl
    if (still) { nochmal = true; return; }
    clearTimeout(stillUhr);
    stillUhr = setTimeout(function () {   // kurz sammeln: mehrere Haken hintereinander, ein Durchgang
      if (still) { nochmal = true; return; }
      still = document.createElement("iframe");
      still.name = "rb-still"; still.title = "Kalender übernimmt"; still.tabIndex = -1; still.inert = true; still.setAttribute("aria-hidden", "true");
      still.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;z-index:-1";
      still.src = "/kalender/#aufgaben";
      document.body.appendChild(still);
      stillUhr = setTimeout(stillEnde, GRENZE);
    }, 1200);
  }
  function stillEnde() {
    clearTimeout(stillUhr);
    if (still) { still.remove(); still = null; }
    if (nochmal) { nochmal = false; uebernehmen(); }
  }
  addEventListener("message", function (e) {
    if (e.origin !== location.origin || !still || e.source !== still.contentWindow || !e.data || e.data.rb !== "kalender-still") return;
    if (e.data.was === "uebernommen") document.dispatchEvent(new CustomEvent("rb-uebernommen", { detail: e.data }));
    if (e.data.was === "fertig") stillEnde();
  });
  function wer() { return lies("ka.ich") || lies("fa.ich") || lies("rb.person") || ""; }

  /* ---------- Vorlesen: „Was steht heute an?“ (C38) ---------- */
  // Ein Modul in älterer Fassung bindet laden.js noch nicht ein: dann hier nachladen
  if (!window.RB_LADEN) { var ls = document.createElement("script"); ls.src = "/laden.js?v=1"; document.head.appendChild(ls); }
  // Datei über ihren Pfad lesen (laden.js, C208); null, wenn es sie nicht gibt
  function dateiLesen(datei) {
    var pfad = (window.ORDNER ? ORDNER.pfad(datei) : datei).split("/").map(encodeURIComponent).join("/");
    var opt = { token: function (abgelehnt) { return window.RB_LADEN.token(abgelehnt).then(function (t) { return t || token(); }); } };
    return window.RB_LADEN.abruf("https://graph.microsoft.com/v1.0/me/drive/root:/" + pfad + "?$select=id,@microsoft.graph.downloadUrl", opt)
      .then(function (r) { return r.ok ? r.json() : null; }).then(function (m) { return m && window.RB_LADEN.datei(m, opt); }).then(function (r) { return r && r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function cockpitLesen(datei) {
    return dateiLesen("Rüb Cockpit/" + datei);
  }
  /* Kalender und Familie frisch aus den Moduldaten (C221), gerechnet mit dem Baustein des Moduls; geht das nicht, gilt die Übergabedatei */
  var DIREKT = {
    "kalender.json": { daten: "Kalender App/kalender-daten.json", baustein: "RB_TAGE", skript: "/kalender/tagesdaten.js?v=1" },
    "familie.json": { daten: "Familie App/familie-daten.json", baustein: "RB_TAGE_FAMILIE", skript: "/familie/tagesdaten.js?v=1" },
  };
  function bausteinLaden(d) {
    if (window[d.baustein]) return Promise.resolve(window[d.baustein]);
    return new Promise(function (fertig) {
      var s = document.createElement("script"); s.src = d.skript;
      s.onload = s.onerror = function () { fertig(window[d.baustein] || null); };
      document.head.appendChild(s);
    });
  }
  function frischLesen(datei) {
    var d = DIREKT[datei];
    if (!d) return cockpitLesen(datei);
    return Promise.all([cockpitLesen(datei), Promise.race([dateiLesen(d.daten), new Promise(function (ok) { setTimeout(ok, 4000, null); })]), bausteinLaden(d)]).then(function (x) { return (x[1] && x[2] && x[2].ausDaten(x[1], x[0])) || x[0]; });
  }
  function fuerMich(e, ich) { return !ich || !e.person || e.person === ich || e.person === "Peter & Jana" || e.person === "Familie"; }
  var HILFE = "Ich kann: Seiten öffnen („Öffne Real Cash“, „Zeig die Einkaufsliste“). Vorlesen („Was steht heute an?“, „… morgen“, „… diese Woche“, „Was ist am Freitag?“, „Wie viel muss heute aufs Konto?“, „Was liegt im Büro?“, „Was steht auf der Einkaufsliste?“). Eintragen – öffnet immer das Formular zum Bestätigen („Termin übermorgen Friseur 17 Uhr“, „Morgen Steuerberater anrufen“, „Aufgabe Reifen wechseln bis Freitag“, „Wir brauchen Milch und Eier“, „Milch auf die Einkaufsliste“, „Sag Jana, …“, „Frist … bis 31. Juli“, „Vertrag … 25 Euro monatlich“, „Zählerstand Strom 12.345“). Real Cash („Einmalzahlung Einbehalt Küche 500 Euro“, „Eingang Tantieme 10.000 Euro am 30. April“, „Kontostand Giro 3.450 Euro“). Abhaken („Müll rausbringen erledigt“). Kalender („Verschiebe Zahnarzt auf Freitag 10 Uhr“, „Lösche Termin Zahnarzt“ – immer mit Bestätigung). Familie („Neue Routine jeden Montag Altpapier“). Post („Post von Stadtwerke erledigt“ – archiviert nach Rückfrage).";
  // Auftrag an ein anderes Modul: über sessionStorage (gleicher Tab), das Modul führt ihn beim Laden aus
  function auftrag(daten, ziel) {
    if (daten) { daten.zeit = Date.now(); sessionStorage.setItem("rb.auftrag", JSON.stringify(daten)); }
    var url = new URL(ziel, HUB);
    if (daten && location.pathname === url.pathname) { document.dispatchEvent(new CustomEvent("rb-auftrag")); if (url.hash && location.hash !== url.hash) location.hash = url.hash; return Promise.resolve({ weiter: true }); }
    if (!(window.RB_MANTEL && RB_MANTEL.oeffnen(url.href))) location.href = url.href;
    return Promise.resolve({ weiter: true });
  }
  function euro(n) { return Math.round(n).toLocaleString("de-DE") + " Euro"; }
  function fragen(b) {
    return token().then(ordnerKlar).then(function (tok) {
      if (b.was === "realcash") return cockpitLesen("realcash.json").then(function (d) {
        var k = d && d.kennzahlen;
        if (!k) return { gelesen: "Real Cash hat noch keine Zahlen geliefert. Bitte Real Cash einmal öffnen." };
        var t = "Heute mindestens " + euro(k.marke) + " auf " + k.konto + ". Laut Plan " + euro(k.stand) + ", also " + euro(Math.abs(k.abstand)) + (k.abstand >= -0.5 ? " über" : " unter") + " der Marke.";
        if (k.einmal > 0.5) t += " Davon Einmalzahlungen " + euro(k.einmal) + ".";
        if (k.ist) t += " Echter Stand am " + k.ist.datum.split("-").reverse().slice(0, 2).join(".") + ".: " + euro(k.ist.betrag) + ".";
        return { gelesen: t };
      });
      if (b.was === "buero") return cockpitLesen("scan-eingang.json").then(function (d) {
        var e = (d && d.eintraege) || [];
        if (!e.length) return { gelesen: "Im Büro liegt nichts Neues." };
        return { gelesen: (e.length === 1 ? "Im Büro liegt eine Sache: " : "Im Büro liegen " + e.length + " Sachen. ") + e.slice(0, 3).map(function (x) { return x.titel; }).join(". ") + "." };
      });
      if (b.was === "liste") {
        return dateiLesen("Familie App/familie-daten.json").then(function (d) {
            var n = b.liste.toLowerCase(), l = ((d && d.listen) || []).filter(function (x) { var y = String(x.name).toLowerCase(); return y.indexOf(n) === 0 || n.indexOf(y) === 0; })[0];
            if (!l) return { gelesen: "Eine Liste „" + b.liste + "“ gibt es nicht." };
            var offen = (l.punkte || []).filter(function (p) { return !p.erledigt; }).map(function (p) { return p.text; });
            return { gelesen: offen.length ? "Auf der Liste " + l.name + ": " + offen.join(", ") + "." : "Die Liste " + l.name + " ist leer." };
          });
      }
      return { gelesen: "" };
    }).then(function (r) { if (r.gelesen) sprechen(r.gelesen); return r; });
  }
  function tagesText(daten, ich, jetzt, wann) {
    var j = jetzt || new Date(), tage = wann === "woche" ? 7 : 1, ab = new Date(j.getFullYear(), j.getMonth(), j.getDate() + (wann === "morgen" ? 1 : 0));
    var amTag = wann && wann.tag;
    if (amTag) {
      ab = new Date(+amTag.slice(0, 4), +amTag.slice(5, 7) - 1, +amTag.slice(8, 10));
      if (amTag === iso(j)) wann = undefined;   // heute: normaler Tagesüberblick
      else if (ab - new Date(j.getFullYear(), j.getMonth(), j.getDate()) > 14 * 864e5) return "Für den " + tagText(amTag) + " kenne ich nur die nächsten 14 Tage. Bitte im Kalender nachsehen.";
      else if (amTag < iso(j)) return "Der " + tagText(amTag) + " liegt in der Vergangenheit.";
    }
    var bisIso = iso(new Date(ab.getFullYear(), ab.getMonth(), ab.getDate() + tage - 1));
    if (wann === "morgen" || wann === "woche" || amTag && wann) {
      var liste = [];
      daten.forEach(function (d) { (d && d.eintraege || []).forEach(function (e) { if (fuerMich(e, ich) && e.datum >= iso(ab) && e.datum <= bisIso) liste.push(e); }); });
      liste.sort(function (a, b) { return (a.datum + (a.zeit || "99")).localeCompare(b.datum + (b.zeit || "99")); });
      var WT = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
      var zeitText = function (e) { return e.zeit ? (e.zeit.slice(3) === "00" ? +e.zeit.slice(0, 2) + " Uhr" : +e.zeit.slice(0, 2) + " Uhr " + +e.zeit.slice(3)) + ": " : ""; };
      var kopf = amTag ? "Am " + tagText(amTag) : wann === "morgen" ? "Morgen" : "In den nächsten 7 Tagen";
      if (!liste.length) return kopf + " steht nichts Festes an.";
      var out = [(amTag ? kopf + " " : wann === "morgen" ? "Morgen, " + WT[ab.getDay()] + ", " : "In den nächsten 7 Tagen ") + (liste.length === 1 ? "steht eine Sache an." : "stehen " + liste.length + " Sachen an.")], tag0 = "";
      liste.forEach(function (e) {
        if (wann === "woche" && e.datum !== tag0) { tag0 = e.datum; var dd = new Date(+e.datum.slice(0, 4), +e.datum.slice(5, 7) - 1, +e.datum.slice(8, 10)); out.push(WT[dd.getDay()] + ":"); }
        out.push(zeitText(e) + e.titel + (e.betragText ? ", " + e.betragText : "") + ".");
      });
      return out.join(" ");
    }
    var h = iso(j), heute = [], ueber = 0, zurufe = [];
    daten.forEach(function (d) {
      (d && d.eintraege || []).forEach(function (e) {
        if (!fuerMich(e, ich) || e.bereich === "Feiertag" && e.datum !== h) return;
        if (e.datum === h) heute.push(e); else if (e.ueberfaellig) ueber++;
      });
      (d && d.zurufe || []).forEach(function (z) { if (z.an === ich || z.an === "Peter & Jana") zurufe.push(z); });
    });
    heute.sort(function (a, b) { return (a.zeit || "99").localeCompare(b.zeit || "99"); });
    var wt = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"][(jetzt || new Date()).getDay()];
    var teile = [(ich ? "Hallo " + ich + ". " : "") + "Heute, " + wt + ", " + (heute.length ? (heute.length === 1 ? "steht eine Sache an." : "stehen " + heute.length + " Sachen an.") : "steht nichts Festes an.")];
    heute.forEach(function (e) { teile.push((e.zeit ? (e.zeit.slice(3) === "00" ? +e.zeit.slice(0, 2) + " Uhr" : +e.zeit.slice(0, 2) + " Uhr " + +e.zeit.slice(3)) + ": " : "") + e.titel + (e.betragText ? ", " + e.betragText : "") + "."); });
    if (ueber) teile.push(ueber === 1 ? "Eine Aufgabe ist überfällig." : ueber + " Aufgaben sind überfällig.");
    if (zurufe.length) teile.push(zurufe.length === 1 ? "Ein offener Zuruf: " + zurufe[0].titel + "." : zurufe.length + " offene Zurufe.");
    return teile.join(" ");
  }
  function sprechen(text) {
    if (!window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text); u.lang = "de-DE"; u.rate = 1;
      var stimme = (speechSynthesis.getVoices() || []).filter(function (v) { return /^de(-|_|$)/i.test(v.lang); })[0];
      if (stimme) u.voice = stimme;
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function vorlesen(wann) {
    return token().then(ordnerKlar).then(function (tok) {
      return Promise.all(["kalender.json", "familie.json", "realcash.json"].map(function (f) { return frischLesen(f); }));
    }).then(function (daten) {
      var text = tagesText(daten, wer(), null, wann);
      sprechen(text);
      return { gelesen: text };
    });
  }
  /* Push-Dienst (C79/C174): push.js laden nur Startseite und Kalender selbst, sonst hier bei Bedarf */
  function pushDienst() {
    if (window.RB_PUSH) return Promise.resolve(window.RB_PUSH);
    return new Promise(function (ja, nein) {
      var s = document.createElement("script"); s.src = "/push.js?v=4";
      s.onload = function () { if (window.RB_PUSH) ja(window.RB_PUSH); else nein(new Error("Push-Dienst nicht geladen")); }; s.onerror = function () { nein(new Error("Push-Dienst nicht geladen")); };
      document.head.appendChild(s);
    });
  }
  // Zuruf gezielt an die Person; nur wenn das nicht klappt, als Datei für Power Automate. Ergebnis: true = hat Zurufe abgeschaltet
  function zurufMelden(an, von, text) {
    return pushDienst().then(function (P) {
      return token().then(function (tok) { return P.senden(tok, { an: [an], art: "meldung.zuruf", titel: text, link: HUB + "kalender/#aufgaben" }); })
        .then(function (r) { return P.erledigt(r, [an]) ? { stumm: P.stumm(r, [an]) } : null; });
    }).catch(function () { return null; }).then(function (r) {
      if (r) return r.stumm;
      return ablegen(MELDUNGEN, { format: "rueb-meldung", version: 1, an: an, von: von || "?", text: text, link: HUB + "kalender/#aufgaben", zeit: new Date().toISOString() }).then(function () { return false; });
    });
  }
  function ausfuehren(b) {
    var basis = { format: "rueb-vorschlag", version: 1, von: wer() || "Sprache", sofort: true, titel: "Sprachbefehl" };
    if (b.art === "vorlesen") return vorlesen(b.wann);
    if (b.art === "frage") return fragen(b);
    if (b.art === "hilfe") return Promise.resolve({ gelesen: HILFE });
    if (b.art === "oeffnen") return auftrag(null, b.ziel);
    if (b.art === "einmalzahlung") return auftrag({ modul: "realcash", art: "einmalzahlung", bezeichnung: b.bezeichnung, betrag: b.betrag, richtung: b.richtung, datum: b.datum }, "realcash/#plan");
    if (b.art === "kontostand") return auftrag({ modul: "realcash", art: "kontostand", konto: b.konto, betrag: b.betrag }, "realcash/#kalender");
    if (b.art === "verschieben") return auftrag({ modul: "kalender", art: "verschieben", titel: b.titel, datum: b.datum, uhrzeit: b.zeit }, "kalender/#aufgaben");
    if (b.art === "loeschen") return auftrag({ modul: "kalender", art: "loeschen", titel: b.titel }, "kalender/#aufgaben");
    if (b.art === "routine") return auftrag({ modul: "familie", art: "routine", text: b.routine, wann: b.wann, tageszeit: b.zeit }, "gesundheit/vorsorge/#routinen");
    if (b.art === "posterledigt") return auftrag({ modul: "buero", art: "posterledigt", suche: b.suche }, "scan-eingang/#post");
    // C95: Einträge öffnen das passende Formular vorausgefüllt – gespeichert wird erst mit „Sichern“
    if (b.art === "unklar" || b.art === "eintrag") return auftrag({ modul: "kalender", art: "neu", sprache: b.sprache, typ: b.typ || "aufgabe" }, "kalender/#kalender");
    if (b.art === "frist") return auftrag({ modul: "familie", art: "frist", titel: b.titel, datum: b.datum || "" }, "familie/#haus");
    if (b.art === "vertrag") return auftrag({ modul: "buero", art: "vertrag", name: b.name, betrag: b.betrag != null ? String(b.betrag) : "", intervall: b.intervall }, "scan-eingang/#vertraege");
    if (b.art === "zaehlerstand") { var h = new Date(); return ablegen(EINGANG.familie, Object.assign(basis, { sammlung: "staende", eintraege: [{ zaehler: b.zaehler, wert: b.wert, datum: iso(h) }] })); }
    if (b.art === "liste") return auftrag({ modul: "familie", art: "liste", liste: b.liste, punkte: b.punkte }, "familie/#listen");
    if (b.art === "abhaken") { var x = Object.assign(basis, { sammlung: "abhaken", eintraege: [{ titel: b.titel }] }); return Promise.all([ablegen(EINGANG.kalender, x), ablegen(EINGANG.familie, x)]).then(function () { uebernehmen(); }); }
    if (b.art === "zuruf") {
      // Mitteilung sofort (nicht erst, wenn der Kalender geöffnet wird); der Kalender meldet dann nicht noch einmal
      var von = wer(), selbst = von === b.an;
      var meldung = selbst ? Promise.resolve() : zurufMelden(b.an, von, "Zuruf von " + (von || "?") + ": " + b.sprache).catch(function () { selbst = true; });
      return meldung.then(function (stumm) { return ablegen(EINGANG.kalender, Object.assign(basis, { titel: "Zuruf", sammlung: "eintraege", eintraege: [{ sprache: b.sprache, person: b.an, von: von, zuruf: true, gemeldet: !selbst }] })).then(function () { uebernehmen(); return stumm ? { zusatz: b.an + " hat Zuruf-Mitteilungen abgeschaltet." } : null; }); });
    }
    return auftrag({ modul: "kalender", art: "neu", sprache: b.sprache, typ: b.typ || "aufgabe" }, "kalender/#kalender");
  }

  /* ---------- Oberfläche ---------- */
  var css = document.createElement("style");
  css.textContent = [
    "#rb-mikro{position:fixed;left:16px;bottom:calc(var(--nav-h,0px) + var(--werkzeug-h,0px) + env(safe-area-inset-bottom,0px) + 16px);z-index:50;width:56px;height:56px;border-radius:50%;border:1px solid var(--linie,#444);background:var(--flaeche-2,#2a2a2a);color:var(--text,#f2f2ef);box-shadow:0 4px 16px rgba(0,0,0,.35);display:grid;place-items:center;cursor:pointer}",
    "#rb-mikro svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}",
    "#rb-sprache{border:0;border-radius:18px;padding:0;width:min(520px,calc(100vw - 24px));background:var(--flaeche,#1c1c1c);color:var(--text,#f2f2ef);font:16px/1.4 system-ui,sans-serif}",
    "#rb-sprache::backdrop{background:rgba(0,0,0,.55)}",
    "#rb-sprache form{padding:18px}#rb-sprache h2{margin:0 0 10px;font-size:18px}",
    "#rb-sprache textarea{width:100%;min-height:70px;box-sizing:border-box;border-radius:12px;border:1px solid var(--linie,#444);background:var(--grund,#111);color:inherit;font:inherit;padding:10px}",
    "#rb-sprache .rb-vers{margin:12px 0;padding:12px;border-radius:12px;background:var(--flaeche-2,#262626);min-height:22px}",
    "#rb-sprache .rb-hinweis{color:var(--text-2,#aaa);font-size:13px;margin:6px 0 0}",
    "#rb-sprache .rb-leiste{display:flex;gap:8px;margin-top:12px}#rb-sprache .rb-leiste button{flex:1 1 0;min-height:48px;border-radius:12px;border:1px solid var(--linie,#444);background:var(--flaeche-2,#262626);color:inherit;font:600 16px system-ui,sans-serif}",
    "#rb-sprache .rb-leiste .rb-ok{background:var(--text,#f2f2ef);color:var(--grund,#111);border:0}#rb-sprache .rb-an{outline:2px solid #e5484d}",
    /* C117: unübersehbar, ob das Gerät gerade zuhört */
    ".rb-ohr{display:flex;align-items:center;gap:12px;margin:0 0 12px;padding:12px;border-radius:14px;background:var(--flaeche-2,#262626);font:600 16px/1.3 system-ui,sans-serif}",
    ".rb-ohr i{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:#8a8a8a;color:#fff}",
    ".rb-ohr i svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}",
    ".rb-ohr small{display:block;font-weight:400;font-size:13px;color:var(--text-2,#aaa)}",
    ".rb-ohr[data-z=an],.rb-ohr[data-z=spricht]{background:#e5484d;color:#0b0b0b}.rb-ohr[data-z=an] small,.rb-ohr[data-z=spricht] small{color:#0b0b0b}",
    ".rb-ohr[data-z=an] i,.rb-ohr[data-z=spricht] i{background:#fff;color:#e5484d;animation:rb-puls 1.1s ease-in-out infinite}",
    ".rb-ohr[data-z=spricht] i{animation-duration:.5s}",
    ".rb-ohr[data-z=fehler]{outline:2px solid #e5484d}",
    "@keyframes rb-puls{0%,100%{box-shadow:0 0 0 0 rgba(255,255,255,.7)}50%{box-shadow:0 0 0 12px rgba(255,255,255,0)}}",
    "@media (prefers-reduced-motion:reduce){.rb-ohr i{animation:none!important}}",
    "#rb-mikro.rb-an{background:#e5484d;color:#fff;border-color:#e5484d;animation:rb-puls 1.1s ease-in-out infinite}",
    "#rb-diktatfenster{border:0;border-radius:18px;padding:18px;width:min(480px,calc(100vw - 24px));background:var(--flaeche,#1c1c1c);color:var(--text,#f2f2ef);font:16px/1.4 system-ui,sans-serif}#rb-diktatfenster::backdrop{background:rgba(0,0,0,.55)}",
    "#rb-diktatfenster h2{margin:0 0 10px;font-size:18px}#rb-diktatfenster .rb-gehoert{min-height:24px;padding:10px 12px;border-radius:12px;background:var(--grund,#111);margin-bottom:12px}",
    "#rb-diktatfenster .rb-leiste{display:flex;gap:8px}#rb-diktatfenster .rb-leiste button{flex:1 1 0;min-height:48px;border-radius:12px;border:1px solid var(--linie,#444);background:var(--flaeche-2,#262626);color:inherit;font:600 16px system-ui,sans-serif}#rb-diktatfenster .rb-ok{background:var(--text,#f2f2ef)!important;color:var(--grund,#111)!important;border:0!important}",
  ].join("");
  document.head.appendChild(css);

  var knopf = document.createElement("button");
  knopf.type = "button"; knopf.id = "rb-mikro"; knopf.setAttribute("aria-label", "Sprachbefehl");
  knopf.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
  var dlg = document.createElement("dialog");
  dlg.id = "rb-sprache";
  var OHR = '<div class="rb-ohr" data-z="aus" role="status" aria-live="assertive"><i>' + '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>' + '</i><span><b class="rb-ohr-t">Mikrofon aus</b><small class="rb-ohr-u">„Nochmal“ startet es neu – oder tippen.</small></span></div>';
  dlg.innerHTML = '<form method="dialog"><h2>Was soll ich tun?</h2>' + OHR +
    '<textarea id="rb-text" placeholder="z. B. Milch und Brot auf die Einkaufsliste"></textarea>' +
    '<div class="rb-vers" id="rb-vers" aria-live="polite"></div>' +
    '<p class="rb-hinweis">Beispiele: „Termin übermorgen Friseur 17 Uhr“ · „Wir brauchen Milch und Eier“ · „Morgen Steuerberater anrufen“ · „Was steht heute an?“ · „Öffne Real Cash“ · „Hilfe“ zeigt alle Befehle</p>' +
    '<div class="rb-leiste"><button type="button" id="rb-zu">Abbrechen</button><button type="button" id="rb-nochmal">Nochmal</button><button type="button" class="rb-ok" id="rb-ok">Speichern</button></div></form>';
  function einbauen() { (document.getElementById("suche-feld") || document.body).appendChild(knopf); document.body.appendChild(dlg); }
  if (document.body) einbauen(); else document.addEventListener("DOMContentLoaded", einbauen);

  var feld = function () { return dlg.querySelector("#rb-text"); };
  var LESEN = { vorlesen: 1, frage: 1, hilfe: 1 };
  function knopfText(b) { return !b ? "Speichern" : LESEN[b.art] ? (b.art === "hilfe" ? "Anzeigen" : "Vorlesen") : b.art === "oeffnen" ? "Öffnen" : b.art === "einmalzahlung" || b.art === "kontostand" ? "Weiter zu Real Cash" : b.art === "verschieben" || b.art === "loeschen" ? "Weiter zum Kalender" : b.art === "routine" || b.art === "liste" || b.art === "frist" || b.art === "vertrag" ? "Weiter zu Familie" : b.art === "posterledigt" ? "Weiter zur Post" : b.art === "eintrag" || b.art === "unklar" ? "Weiter zum Kalender" : "Speichern"; }
  var befehl = null, erkennung = null;
  var AUTO_WEITER = { eintrag: 1, liste: 1, frist: 1, vertrag: 1, routine: 1, verschieben: 1, oeffnen: 1, einmalzahlung: 1, kontostand: 1 };
  var RANG = { unklar: 0, abhaken: 1, eintrag: 2 };
  function bestesHoeren(r) {
    var best = r[0].transcript, wert = -1;
    for (var j = 0; j < r.length; j++) {
      var b = verstehen(r[j].transcript), w = !b ? -1 : b.art in RANG ? RANG[b.art] : 3;
      if (w > wert) { wert = w; best = r[j].transcript; }
    }
    return best;
  }
  function zeigen() {
    befehl = verstehen(feld().value);
    dlg.querySelector("#rb-vers").textContent = befehl ? "Verstanden: " + befehl.text : "…";
    dlg.querySelector("#rb-ok").textContent = knopfText(befehl);
  }
  /* C117: Zuhören mit eindeutiger Anzeige. „Ich höre zu“ erst, wenn das Mikrofon wirklich läuft (onaudiostart);
     startet es nicht (z. B. Telefonat belegt das Mikrofon), sagt die Anzeige das nach 3 Sekunden. */
  function ohrSetzen(ohr, z, titel, unter) {
    if (!ohr) return;
    ohr.dataset.z = z; ohr.querySelector(".rb-ohr-t").textContent = titel; ohr.querySelector(".rb-ohr-u").textContent = unter || "";
  }
  var FEHLER = {
    "not-allowed": ["Mikrofon nicht erlaubt", "In den Browser-Einstellungen das Mikrofon für diese Seite freigeben – oder tippen."],
    "service-not-allowed": ["Spracherkennung gesperrt", "Der Browser erlaubt sie hier nicht – bitte tippen."],
    "audio-capture": ["Mikrofon belegt oder nicht gefunden", "Läuft gerade ein Telefonat oder nutzt eine andere App das Mikrofon? Danach „Nochmal“."],
    "no-speech": ["Nichts gehört", "„Nochmal“ tippen und gleich danach sprechen."],
    "network": ["Keine Verbindung zur Spracherkennung", "Sie braucht Internet. Bitte tippen oder später nochmal."],
    "aborted": ["Mikrofon aus", ""],
  };
  function zuhoeren(ohr, beiText, beiEnde) {
    if (!SR) { ohrSetzen(ohr, "fehler", "Spracheingabe gibt es in diesem Browser nicht", "Bitte tippen."); return null; }
    var e = new SR(), lief = false, fehler = null;
    e.lang = "de-DE"; e.interimResults = true; e.maxAlternatives = 5; e.continuous = false;
    ohrSetzen(ohr, "start", "Mikrofon startet …", "Noch nicht sprechen.");
    var wache = setTimeout(function () { if (!lief) { fehler = "audio-capture"; ohrSetzen(ohr, "fehler", FEHLER["audio-capture"][0], FEHLER["audio-capture"][1]); try { e.abort(); } catch (x) {} } }, 3000);
    var an = function () { if (lief) return; lief = true; clearTimeout(wache); knopf.classList.add("rb-an"); ohrSetzen(ohr, "an", "Ich höre zu – jetzt sprechen", "Das Mikrofon ist an."); try { navigator.vibrate && navigator.vibrate(40); } catch (x) {} };
    e.onaudiostart = an; e.onstart = function () { setTimeout(an, 150); };
    e.onspeechstart = function () { an(); ohrSetzen(ohr, "spricht", "Höre Sie …", "Einfach weitersprechen."); };
    e.onresult = function (ev) { an(); beiText(ev); };
    e.onerror = function (ev) { fehler = ev.error; var f = FEHLER[ev.error] || ["Nicht verstanden", "Bitte „Nochmal“ oder tippen."]; if (ev.error !== "aborted") ohrSetzen(ohr, "fehler", f[0], f[1]); };
    e.onend = function () {
      clearTimeout(wache); knopf.classList.remove("rb-an");
      if (!fehler) ohrSetzen(ohr, "aus", "Mikrofon aus", "„Nochmal“ startet es neu – oder tippen.");
      if (beiEnde) beiEnde(fehler);
    };
    try { e.start(); } catch (x) { clearTimeout(wache); ohrSetzen(ohr, "fehler", "Mikrofon startet nicht", "Bitte „Nochmal“ oder tippen."); return null; }
    return e;
  }
  function hoeren() {
    var ohr = dlg.querySelector(".rb-ohr");
    try { if (erkennung) erkennung.abort(); } catch (e) {}
    dlg.querySelector("#rb-vers").textContent = "…";
    var fertig = false;
    erkennung = zuhoeren(ohr, function (e) {
      // C95: von mehreren Hörvarianten die nehmen, die am klarsten verstanden wird
      var t = "";
      for (var i = 0; i < e.results.length; i++) t += bestesHoeren(e.results[i]);
      feld().value = t.trim(); zeigen();
      fertig = e.results.length && e.results[e.results.length - 1].isFinal;
    }, function () {
      // Öffnet nur ein Formular (nichts wird gespeichert): nach kurzer Anzeige von selbst weiter
      if (fertig && befehl && AUTO_WEITER[befehl.art] && dlg.open) {
        var b = befehl; dlg.querySelector("#rb-vers").textContent = "Verstanden: " + b.text + " · öffnet gleich …";
        setTimeout(function () { if (dlg.open && befehl === b) dlg.querySelector("#rb-ok").click(); }, 1400);
      }
    });
  }
  /* C117: Diktat für ein einzelnes Feld (z. B. Ablageordner im Büro). Ergebnis: gesprochener Text oder null. */
  function diktat(opt) {
    opt = opt || {};
    return new Promise(function (fertigMit) {
      var d = document.createElement("dialog"); d.id = "rb-diktatfenster";
      d.innerHTML = "<h2></h2>" + OHR + '<div class="rb-gehoert" aria-live="polite"></div><div class="rb-leiste"><button type="button" data-a="zu">Abbrechen</button><button type="button" data-a="nochmal">Nochmal</button><button type="button" class="rb-ok" data-a="ok">Übernehmen</button></div>';
      d.querySelector("h2").textContent = opt.titel || "Sprechen";
      document.body.appendChild(d); d.showModal();
      var text = "", e = null, ohr = d.querySelector(".rb-ohr"), gehoert = d.querySelector(".rb-gehoert"), ok = d.querySelector("[data-a=ok]");
      gehoert.textContent = opt.hinweis || "";
      var los = function () {
        try { e && e.abort(); } catch (x) {}
        text = "";
        e = zuhoeren(ohr, function (ev) {
          var t = ""; for (var i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript;
          text = t.trim(); gehoert.textContent = text;
        }, function (f) { if (!f && text && opt.sofort) schliessen(text); });
      };
      var schliessen = function (wert) { try { e && e.abort(); } catch (x) {} if (d.open) d.close(); d.remove(); fertigMit(wert); };
      d.addEventListener("cancel", function (ev) { ev.preventDefault(); schliessen(null); });
      d.querySelector("[data-a=zu]").addEventListener("click", function () { schliessen(null); });
      d.querySelector("[data-a=nochmal]").addEventListener("click", los);
      ok.addEventListener("click", function () { if (!text) { if (window.RB_HINWEIS) window.RB_HINWEIS("Noch nichts gehört. Bitte sprechen oder „Nochmal“ tippen."); return; } schliessen(text); });
      los();
    });
  }
  knopf.addEventListener("click", function () { feld().value = ""; zeigen(); dlg.showModal(); hoeren(); });
  dlg.addEventListener("input", zeigen);
  dlg.addEventListener("close", function () { try { erkennung && erkennung.abort(); } catch (e) {} });
  dlg.querySelector("#rb-zu").addEventListener("click", function () { dlg.close(); });
  dlg.querySelector("#rb-nochmal").addEventListener("click", function () { feld().value = ""; zeigen(); hoeren(); });
  dlg.querySelector("#rb-ok").addEventListener("click", function () {
    if (!befehl || (befehl.art === "frist" && !befehl.datum)) { feld().focus(); if (window.RB_HINWEIS) window.RB_HINWEIS(befehl ? "Es fehlt das Datum, z. B. „bis 31. Juli“." : "Bitte erst sagen oder eintippen, was zu tun ist.", feld()); return; }
    var b = befehl, ok = dlg.querySelector("#rb-ok");
    ok.disabled = true; ok.textContent = LESEN[b.art] ? "Lädt …" : "Speichert …";
    ausfuehren(b).then(function (erg) {
      // Seitenwechsel läuft: das Blatt ohne „Zurück“ schließen, sonst bricht history.back() den Wechsel ab (gemeinsam.js)
      if (erg && erg.weiter) { dlg.rbPerZurueck = true; dlg.close(); return; }
      if (erg && erg.gelesen != null) { dlg.querySelector("#rb-vers").textContent = erg.gelesen; return; }
      dlg.close(); melden("Gespeichert: " + b.text + (erg && erg.zusatz ? " " + erg.zusatz : ""));
      document.dispatchEvent(new CustomEvent("rb-sprachbefehl", { detail: b }));
    }, function (err) { dlg.querySelector("#rb-vers").textContent = err.message || String(err); })
      .then(function () { ok.disabled = false; ok.textContent = knopfText(befehl); });
  });
  function melden(t) {
    var m = document.createElement("div");
    m.textContent = t; m.setAttribute("role", "status");
    m.style.cssText = "position:fixed;left:12px;right:12px;bottom:calc(var(--nav-h,0px) + var(--werkzeug-h,0px) + 84px);z-index:9998;box-sizing:border-box;min-height:48px;padding:12px 52px 12px 16px;border-radius:12px;background:#f2f2ef;color:#111;font:500 15px system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35)";
    document.body.appendChild(m);
    if (window.RB_MELDUNG) RB_MELDUNG.zeigen(m, { dauer: RB_MELDUNG.dauer(t) }); else setTimeout(function () { m.remove(); }, 3500);
  }
  // #befehl (Kurzbefehl) oder Schnellzugriff „Sprechen“ (?app=sprechen, C80): Mikrofon gleich starten; ?app bleibt für „Zum Home-Bildschirm“
  if (location.hash === "#befehl" || /[?&]app=sprechen/.test(location.search)) { history.replaceState(history.state, "", location.pathname + location.search); setTimeout(function () { knopf.click(); }, 300); }
  // Ergebnis: Name der Datei im Kalender-Eingang; solange sie dort liegt, hat noch kein Kalender den Haken übernommen
  function abhaken(id, titel) {
    var name = eingangName();
    return ablegen(EINGANG.kalender, { format: "rueb-vorschlag", version: 1, von: wer() || "Startseite", sofort: true, titel: "Abgehakt auf der Startseite", sammlung: "abhaken", eintraege: [{ id: id, titel: titel }] }, name).then(function () { uebernehmen(); return name; });
  }
  window.RB_SPRACHE = { verstehen: verstehen, token: token, abhaken: abhaken, uebernehmen: uebernehmen, datumAus: datumAus, tagesText: tagesText, auftrag: auftrag, diktat: diktat, kannHoeren: !!SR };
})();
