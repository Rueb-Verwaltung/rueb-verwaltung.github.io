# Livebetrieb – Regeln für Änderungen am Code

Die Apps (Startseite, Familie, Kalender, Real Cash, Scan-Eingang) laufen im Alltag mit echten Daten im OneDrive.
Am Code wird weiter gearbeitet, während die App benutzt wird. Damit dabei keine Daten verloren gehen, gilt:

## Was die Apps selbst schützt

| Schutz | Wirkung |
|---|---|
| ETag beim Speichern (If-Match) | Hat ein anderes Gerät inzwischen gespeichert, wird neu geladen und die Änderung erneut angewendet – nichts wird überschrieben. |
| Tagessicherung | Vor dem ersten Speichern am Tag liegt der bisherige Stand in `…/Sicherung/<Name>-JJJJ-MM-TT.json` (Real Cash: neben der Datei). Zusätzlich hält OneDrive Vorversionen. |
| Unbekannte Felder bleiben | Daten werden immer als Ganzes geladen und zurückgeschrieben; Felder, die eine App nicht kennt, bleiben erhalten. |
| Neuere Datenversion | Findet eine ältere App eine Datei mit höherer `version`, speichert sie nicht (Hinweis: neu laden). |
| Datenwächter (`nachholen.js`) | Letzte Prüfung vor jedem Schreiben: Fehlt ein Bereich, wird eine Liste (≥ 3) plötzlich leer, fehlen > 25 Einträge und mehr als die Hälfte oder schrumpft die Datei auf < ⅓, wird **nicht** gespeichert. Der Versuch bleibt auf dem Gerät (`rb.gestoppt`). Gewollte Sammellöschung nur über `DATENWAECHTER.erlauben(…)`. |
| Offline | Eingaben ohne Netz werden auf dem Gerät gehalten und später zusammengeführt; vor dem Nachtragen eine Sicherung. |
| Automatisches Update | Neue Version lädt erst, wenn kein Formular offen, kein Feld in Bearbeitung ist und keine Lieder gespeichert werden (C226). |

## Regeln beim Programmieren

1. **Datenformat nur erweitern.** Neue Felder ja; nie umbenennen, nie löschen, nie den Typ ändern. Muss es doch sein: `DATENFORMAT`/`version` hochzählen und Umwandlung beim Laden (alt → neu) einbauen.
2. **Nie die ganze Datei neu aufbauen**, immer im Mutator von `speichern(…)` ändern (Kopie des geladenen Stands).
3. **Vor jedem Push alle Tests** in `tests/` laufen lassen (Testserver auf Port 8780, siehe Kopf der Testdateien). Pflicht: `datenerhalt-test.js`, `datenwaechter-test.js`, `nachholen-test.js`. Kein Push bei FEHL.
4. **Versionen hochzählen**: geänderte Datei → `?v=` in `index.html` und Cache-Name in `sw.js`, sonst läuft auf den Handys die alte Fassung weiter. Daraus entsteht auch die Versionsnummer oben rechts auf der Startseite (Summe aller `?v=` in Startseite und Modulen, C185); von Hand ist nichts zu pflegen. **Seit C196 Pflicht ohne Ausnahme:** Dateien mit `?v=` kommen sofort aus dem Speicher des Handys (`sw-schnell.js`). Ohne neue Nummer sehen die Handys die Änderung erst bis zu eine Stunde und ein weiteres Öffnen später.
5. **`nachholen.js` ist in allen Modulen gleich** (Kalender, Familie, Real Cash) – nur gemeinsam ändern; `nachholen-test.js` prüft das. Startseite und Büro laden die Fassung der Familie: `?v=` dort mit hochzählen (`sicherung-ausfall-c245-test.js` prüft das).
6. **Keine persönlichen Daten im Repo** (Namen der Kinder, Adressen, Konto-/Kartennummern, Postfächer, Registrierungsnummern). Testdaten sind erfunden.
7. **Wiederherstellen**: Tagessicherung oder OneDrive-Versionsverlauf der Datei; Real Cash schreibt Claude nie selbst.
8. **Inhalte aus dem OneDrive nur über `laden.js` holen** (`RB_LADEN.datei`, `.bild`, `.strom`; C208). Microsoft schafft die Adressen ohne Anmeldung (`@microsoft.graph.downloadUrl`) ab 01.04.2027 ab; sie sind nur noch der Rückfall. Neue Adressen nie direkt abrufen. Prüfen mit `ohne-adressen-c208-test.js` (alle Module ganz ohne alte Adressen) und `laden-c208-test.js`. Wird `laden.js` geändert: `?v=` in allen `index.html` **und** in allen `sw.js` (importScripts) hochzählen.
