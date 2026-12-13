# Rüb

Startseite der Rüb-Apps: https://rueb-verwaltung.github.io/

- Nur Links zu den Modulen. Keine Anmeldung, keine Daten, kein Service Worker.
- Jedes Modul ist eine eigene App mit eigenem Repo, eigener Datendatei im OneDrive und eigener Anmeldung:
  - Real Cash: https://rueb-verwaltung.github.io/realcash/
  - Scan-Eingang: https://rueb-verwaltung.github.io/scan-eingang/
- Regel für die Trennbarkeit: Module teilen keinen Code und lesen nicht die Daten eines anderen Moduls. Verbindungen nur über eigene Übergabedateien, die ein Modul schreibt und das andere nur liest.
- Neues Modul: eine Kachel in `index.html` ergänzen.
