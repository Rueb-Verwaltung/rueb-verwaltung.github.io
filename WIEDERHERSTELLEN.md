# Wiederherstellen und Nachbauen

Ziel: Die App lässt sich jederzeit aus diesen Repositories neu aufsetzen – und wenn sie oder Claude ausfällt,
geht die Arbeit mit Excel und der gewohnten Ordnerstruktur im OneDrive weiter.

## 1. Wo was liegt

| Teil | Ort | Inhalt |
|---|---|---|
| Code Startseite, Familie, Tests | GitHub `Rueb-Verwaltung/rueb-verwaltung.github.io` | Startseite (`/`), Familie (`/familie/`), gemeinsame Skripte, `tests/` |
| Code Kalender | GitHub `Rueb-Verwaltung/kalender` | `/kalender/` |
| Code Real Cash | GitHub `Rueb-Verwaltung/realcash` | `/realcash/` |
| Code Büro (Scan-Eingang) | GitHub `Rueb-Verwaltung/scan-eingang` | `/scan-eingang/`, inkl. Texterkennung in `vendor/` |
| Daten | OneDrive (Microsoft 365) | JSON-Dateien der Module, Excel-Dateien, Dokumente, Tages- und Monatssicherungen |
| Ausbauplan, Entscheidungen | OneDrive „Rüb-Verwaltung App“ | `Startseite/ausbau.json`, `KI-Gedächtnis/` |

Im Code stehen **keine persönlichen Daten**. Konkrete Pfade, Namen, Adressen, Nummern stehen nur im OneDrive.

## 2. Neu aufsetzen (ca. 30 Minuten)

1. **GitHub-Organisation** mit den vier Repositories (oben). GitHub Pages für `rueb-verwaltung.github.io` einschalten;
   die drei Modul-Repositories erscheinen dann unter `/kalender/`, `/realcash/`, `/scan-eingang/`.
   Ohne GitHub geht jeder statische Webserver (HTTPS nötig): alle vier Ordner unter einer Adresse ausliefern.
2. **App-Registrierung in Microsoft Entra** (Einzelmandant, „Single-page application“):
   Umleitungs-URIs = Adresse jedes Moduls (z. B. `https://<adresse>/kalender/`). Rechte (delegiert):
   `User.Read`, `Files.ReadWrite`, `Mail.ReadWrite` (nur Büro/Post), `offline_access`. **Kein Admin-Consent.**
   Client-ID und Mandant in den `config.js` der Module eintragen.
3. **OneDrive-Ordner** werden beim ersten Speichern selbst angelegt. Vorhandene Daten einfach im OneDrive lassen –
   die Apps lesen sie beim Start.
4. **Prüfen**: Testserver (`python3 -m http.server 8780` in einem Ordner, der die vier Repos so verlinkt wie die Webadresse)
   und alle Tests in `tests/` laufen lassen (`node tests/<name>.js`). Pflicht siehe `LIVEBETRIEB.md`.
5. **Handys**: Adresse öffnen, „Zum Home-Bildschirm“ (iPhone: Safari) bzw. „App installieren“ (Android/PC: Chrome oder Edge).

## 3. Weiterarbeiten ohne App

| Bereich | Ohne App |
|---|---|
| Kalender | `Kalender aktuell.ics` und die Einzelkalender in jedem Kalenderprogramm öffnen; `Aufgaben aktuell.xlsx` in Excel |
| Real Cash, Immobilien | Die bestehenden Excel-Dateien bleiben führend und werden von der App fortgeschrieben |
| Büro | Dokumente liegen fertig benannt in der gewohnten Ordnerstruktur; Scans im Scan-Ordner |
| Familie, Listen, Fristen | JSON im OneDrive ist lesbar; Monats-Export als Excel (Ausbauplan) |

## 4. Grundsätze (gelten für jeden neuen Code)

1. Bestehende Excel-Dateien werden **durch die App weitergeführt**, nicht ersetzt – gleiche Spalten, gleiche Ordner.
2. Ein **neues Objekt** (Wohnung, Vertrag, Konto …) bekommt automatisch Ordner und Excel nach dem bestehenden Schema.
3. Datenformat nur erweitern (siehe `LIVEBETRIEB.md`).
4. Jedes Modul ist **abspaltbar**: eigener Ordner im OneDrive, eigene Datei, eigenes Repository, Austausch nur über
   die Eingangsordner und die Übergabedateien (`rueb-vorschlag`, `rueb-cockpit`).
5. Läuft auf **iPhone, Android, Windows, Mac und Linux** im Browser bzw. als installierte Web-App; keine
   gerätespezifische Software nötig.
