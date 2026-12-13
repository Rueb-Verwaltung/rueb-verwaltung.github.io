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
