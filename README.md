# Rüb

Startseite der Rüb-Apps: https://rueb-verwaltung.github.io/

- Nur Links zu den Modulen. Keine Anmeldung, keine Daten, kein Service Worker.
- Jedes Modul ist eine eigene App mit eigenem Repo, eigener Datendatei im OneDrive und eigener Anmeldung:
  - Real Cash: https://rueb-verwaltung.github.io/realcash/
  - Scan-Eingang: https://rueb-verwaltung.github.io/scan-eingang/
- Regel für die Trennbarkeit: Module teilen keinen Code und lesen nicht die Daten eines anderen Moduls. Verbindungen nur über eigene Übergabedateien, die ein Modul schreibt und das andere nur liest.
- Neues Modul: eine Kachel in `index.html` ergänzen.

## Tagesansicht (Cockpit)

Die Startseite liest nach der Anmeldung (nur Leserecht `Files.Read`) alle Dateien im OneDrive-Ordner `Rüb Cockpit/` und zeigt Überfälliges, Heute und die nächsten 14 Tage. Sie schreibt nichts.

Jedes Modul schreibt seine eigene Datei, z. B. `Rüb Cockpit/kalender.json`. Format „rueb-cockpit“, Version 1:

```json
{ "format": "rueb-cockpit", "version": 1, "modul": "kalender", "name": "Kalender",
  "link": "https://rueb-verwaltung.github.io/kalender/", "stand": "2026-12-13T20:00:00Z",
  "eintraege": [ { "id": "…", "art": "aufgabe|termin|todo|zahlung|hinweis", "titel": "…",
                   "datum": "JJJJ-MM-TT", "bis": "JJJJ-MM-TT", "zeit": "HH:MM", "erinnerung": "JJJJ-MM-TTTHH:MM:SSZ", "person": "Peter",
                   "bereich": "…", "betragText": "−212,00 €", "link": "…" } ] }
```

Fehlt eine Datei, fehlt nur dieses Modul in der Ansicht. Die Module bleiben dadurch voneinander unabhängig.

## Ausbauplan

`Rüb Cockpit/ausbau.json` (Format `rueb-ausbau` 1: `naechste`, `punkte[]` mit `id`, `titel`, `wer` = Sie/Entscheidung/Claude, `status`, `wiedervorlage`, `notiz`). Fällige Wiedervorlagen stehen oben, der ganze Plan aufklappbar unten.

## Design

Farben und Kennzeichnung nach der Verbund-Designregel im Kalender-Repo (`DESIGN.md`): Farbe = Person, Rot nur für Überfälliges, keine Seitenstreifen, hell/dunkel nach System.

## Vorschläge (Format „rueb-vorschlag“ 1)

Claude oder andere Module legen Vorschläge als JSON-Datei in einen Eingang-Ordner. Das Modul zeigt sie als Karte; übernommen wird nur per Knopf, danach löscht das Modul die Datei.

```json
{ "format": "rueb-vorschlag", "version": 1, "sammlung": "routinen", "von": "Claude", "titel": "Aus Routinen.docx", "eintraege": [ { "text": "10 Min Stille", "wann": "taeglich", "zeit": "morgen" } ] }
```

| Eingang | sammlung | Felder je Eintrag |
|---|---|---|
| `Kalender App/Eingang` | `eintraege` | titel, datum, zeit, person, bereich, notiz, mitHaken (false = Termin) |
| `Familie App/Eingang` | `listen`, `routinen`, `vertraege`, `darlehen`, `zaehler`, `fristen`, `tagebuch`, `maengel`, `wiki` | wie im Modul |

## Familie (`/familie/`)

Listen, Routinen (täglich, Wochentag, erste 2 Arbeitstage im Monat), Verträge mit errechnetem Kündigungstermin, Darlehen, Haus (Fristen, Zähler mit Foto, Mängel mit Foto, Bautagebuch), Wiki (ohne Passwörter). Daten: `Familie App/familie-daten.json`, Fotos: `Familie App/Fotos`. Übergabe an die Startseite: `Rüb Cockpit/familie.json` (Kündigungsfristen und Fristen der nächsten 60 Tage).

## Teilen-Menü

Die installierte App erscheint im Teilen-Menü (Android/Chrome). Geteilte Dateien gehen an `scan-eingang/teilen`; der Service Worker (`sw.js` bzw. `scan-eingang/sw.js`, Logik in `scan-eingang/teilen-sw.js`) legt sie kurz im Browser-Cache ab, der Scan-Eingang lädt sie nach der Anmeldung nach `Scans` hoch. iPhone: Safari bietet Teilen-Ziele für Web-Apps nicht an.

## Passwörter

Bewusst kein eigener Passwortmanager im Verbund (öffentlicher Code, kein Sicherheitsaudit, kein Autofill). Empfehlung: Bitwarden Families auf dem EU-Server (`vault.bitwarden.eu`), Notfallzugriff gegenseitig für Peter und Jana. Die Startseite verlinkt nur.

## Datenerhalt ab Go-Live

Code-Änderungen dürfen Inhalte (Aufgaben, Termine, Listen, Status) nie verändern oder verlieren. Berechnungen und Anzeige dürfen jederzeit korrigiert werden, weil abgeleitete Werte nicht gespeichert werden.

1. **Nur ergänzen:** Felder werden hinzugefügt, nie umbenannt oder gelöscht. Beim Bearbeiten werden Einträge mit `Object.assign` geändert, nicht neu aufgebaut, damit unbekannte Felder erhalten bleiben.
2. **Datenformat:** `DATENFORMAT` in `speicher.js` zählt nur hoch, wenn sich der Aufbau ändert. Findet eine ältere App eine neuere Datei, speichert sie nicht und bittet um Neuladen.
3. **Tagessicherung:** Vor dem ersten Speichern einer Sitzung wird der bisherige Stand nach `<Datenordner>/Sicherung/<Name>-JJJJ-MM-TT.json` kopiert (Real Cash: neben die Datendatei).
4. **Test vor jedem Push:** `tests/datenerhalt-test.js` im Repo der Startseite (Kalender und Familie: Zusatzfelder bleiben, Sicherung entsteht, neuere Datei wird nicht überschrieben).

## Speicherort im OneDrive

Alle App-Ordner liegen unter „Rüb-Verwaltung App“ (Unterordner Startseite, Kalender, Familie, Real Cash, Büro, Büro/Steuer, KI-Gedächtnis). Der Code nennt weiter die alten Pfade (z. B. „Kalender App/…“); `/ordner.js` lenkt sie um, sobald der neue Ordner existiert. Jeder Ordner wird einzeln geprüft, angelegt oder verschoben wird nichts. Test: `tests/ordner-test.js` im Repo der Startseite.

## Sprachbefehle (Stand Kalender 2.7 / Familie 0.5)

| Gesagt | Wirkung |
|---|---|
| „Was steht heute an?“ · „Was ist heute los?“ | liest die heutigen Einträge aus `kalender.json`/`familie.json` (Rüb Cockpit) für die eigene Person vor (speechSynthesis, de-DE), dazu Überfälliges und offene Zurufe; nichts wird gespeichert |
| „Frist Steuererklärung bis 31. Juli“ · „… muss bis Ende Februar bezahlt sein“ | Familie → Haus → Fristen (Datum: heute/morgen, „in 2 Wochen“, 31.7., „31. Juli 2027“, „Ende Juli“; ohne erkanntes Datum wird nicht gespeichert) |
| „Vertrag Handy Telekom 25 Euro monatlich“ | Familie → Geld → Verträge (Laufzeit und Kündigungsfrist dort ergänzen) |
| „Zählerstand Strom 12.345“ | Stand mit heutigem Datum beim passenden Zähler; gibt es keinen eindeutigen, wird ein neuer Zähler angelegt (Sammlung `staende` im Familie-Eingang) |
