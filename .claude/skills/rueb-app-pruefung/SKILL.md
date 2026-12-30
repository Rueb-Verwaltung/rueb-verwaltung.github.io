---
name: rueb-app-pruefung
description: Prüfliste für Codeänderungen an der Rüb-App vor dem Livestellen. Nutzen, wenn JavaScript zu Speichern, Laden, Offline oder Sicherung geändert wird, wenn eine gemeinsam genutzte Datei geändert wird oder wenn ein Knopf nicht tut, was er soll. Nicht für reine Texte, Farben, Fragen oder Arbeiten ohne Code.
---

# Rüb-App: Prüfung vor dem Livestellen

Ergänzt LIVEBETRIEB.md (gilt immer, hier nicht wiederholt). Nur den Teil anwenden, der zur Änderung passt.
Nur die geänderten Stellen und ihre Aufrufer prüfen, nicht die ganze App. Ohne Unteragenten.

## A. Auswirkung – bei gemeinsam genutzten Dateien
Vor dem Ändern mit `git grep` in allen vier Repos feststellen, wer die Datei lädt (`index.html`, `sw.js`). Nicht aus Ordnernamen schließen.

1. Welche Module laden sie? Fehlt ein Repo in der Sitzung: als „ungeprüft“ melden.
2. Gibt es Zwillinge, die gleich bleiben müssen? `nachholen.js` in Kalender, Familie, Real Cash. `ergaenzen.js` in Kalender und Scan-Eingang ist derzeit ebenfalls gleich.
   Gleicher Name heißt nicht gleicher Inhalt: `speicher.js`, `ordnerbaum.js` und `verbund.js` unterscheiden sich je Modul.
3. Ändern sich gespeicherte Daten? Wie kommt man zum alten Stand zurück?
4. Welche Tests decken jedes betroffene Modul ab?

Nach dem Ändern: tatsächlichen Diff mit dieser Liste vergleichen. Mehr geändert als geplant: begründen oder zurücknehmen.

## B. Stille Fehler – bei Speichern, Laden, Offline, Sicherung
Jedes leere `catch {}`, `.catch(() => {})`, `.catch(() => null)` und jede nicht geprüfte `res.ok` in den geänderten Stellen einordnen:

- **In Ordnung:** Verlust ist folgenlos (Zwischenspeicher, Vorschaubild, Komfort).
- **Fehler:** Eingaben, Sicherung oder Kollisionshinweis gehen verloren, ohne dass der Nutzer es erfährt.
- **Fehler:** „Konnte nicht geladen werden“ sieht aus wie „nichts vorhanden“.

Vor dem Melden belegen, dass der Fall eintreten kann. Kein theoretischer Befund.

## C. Klickweg – wenn ein Knopf nicht tut, was er soll
1. Alle Aufrufe im Klick der Reihe nach verfolgen: Was liest, setzt und löscht jeder?
2. Hebt ein späterer Aufruf einen früheren auf?
3. Können Serverantworten in anderer Reihenfolge eintreffen?
4. Entspricht der Endzustand der Beschriftung?

## D. Abschluss
- Jeder behobene Fehler bekommt einen Test, der mit dem alten Code durchfällt und mit dem neuen besteht.
- „Bestanden“ nur nach tatsächlichem Lauf. Nicht Getestetes ausdrücklich nennen.
- Ausgabe: höchstens fünf Befunde, je eine Zeile mit Datei:Zeile, Folge und Vorschlag. Keine Befunde: ein Satz.

Angeregt durch ECC (github.com/affaan-m/ECC, MIT-Lizenz): change-impact, module-regression, silent-failure-hunter, click-path-audit, ai-regression-testing. Eigene Fassung, kein ECC-Code.
