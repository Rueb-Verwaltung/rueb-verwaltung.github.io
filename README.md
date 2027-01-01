# Rüb

Startseite der Rüb-Apps: https://rueb-verwaltung.github.io/

- Nur Links zu den Modulen. Keine Anmeldung, keine Daten, kein Service Worker.
- Jedes Modul ist eine eigene App mit eigenem Repo, eigener Datendatei im OneDrive und eigener Anmeldung:
  - Real Cash: https://rueb-verwaltung.github.io/realcash/
  - Scan-Eingang: https://rueb-verwaltung.github.io/scan-eingang/
- Regel für die Trennbarkeit: Verbindungen zwischen Modulen laufen über eigene Übergabedateien, die ein Modul schreibt und das andere nur liest. Ausnahme (C221): Startseite und Vorlesen lesen Kalender und Familie direkt und benutzen dafür den Rechenbaustein des Moduls (`kalender/tagesdaten.js`, `familie/tagesdaten.js`).
- Neues Modul: eine Kachel in `index.html` ergänzen.

## Tagesansicht (Cockpit)

Die Startseite liest nach der Anmeldung (nur Leserecht `Files.Read`) alle Dateien im OneDrive-Ordner `Rüb Cockpit/` und zeigt Überfälliges, Heute und Morgen (Späteres nur als Anzahl mit Link zum Kalender). Sie schreibt nichts.

Jedes Modul schreibt seine eigene Datei, z. B. `Rüb Cockpit/kalender.json`. Format „rueb-cockpit“, Version 1:

```json
{ "format": "rueb-cockpit", "version": 1, "modul": "kalender", "name": "Kalender",
  "link": "https://rueb-verwaltung.github.io/kalender/", "stand": "2026-12-13T20:00:00Z",
  "eintraege": [ { "id": "…", "art": "aufgabe|termin|todo|zahlung|hinweis", "titel": "…",
                   "datum": "JJJJ-MM-TT", "bis": "JJJJ-MM-TT", "zeit": "HH:MM", "erinnerung": "JJJJ-MM-TTTHH:MM:SSZ", "person": "Peter",
                   "bereich": "…", "betragText": "−212,00 €", "link": "…" } ] }
```

Fehlt eine Datei, fehlt nur dieses Modul in der Ansicht. Die Module bleiben dadurch voneinander unabhängig.

**Kalender und Familie direkt (C221).** Die Übergabedatei entsteht nur, wenn die App selbst speichert oder geöffnet wird. Ändert ein anderes Gerät oder Claude die Moduldaten, wäre sie veraltet. Deshalb gilt:

- Startseite und Vorlesen lesen `kalender-daten.json` und `familie-daten.json` direkt (nur lesen) und rechnen mit `kalender/tagesdaten.js` bzw. `familie/tagesdaten.js`. Dieselben Dateien rechnen auch die Übergabedatei im Modul. Regeln nur dort ändern und `?v=` an allen Stellen hochzählen (Modul, Startseite, `DIREKT` in `sprachbefehl.js`).
- Wiedervorlagen kommen auf der Startseite aus dem Ordner „Wiedervorlage“, sonst aus der letzten `kalender.json`.
- Rückfall: Übergabedatei oder der letzte direkt gelesene Stand dieses Geräts, je nachdem, was neuer ist, mit Hinweis über der Liste. Ohne Netz der gespeicherte Stand.
- Die Übergabedateien werden weiter geschrieben (Power Automate, Real Cash, Rückfall).
- Aufgefrischt wird beim Öffnen, beim Zurückkehren (höchstens alle 30 Sekunden), sobald wieder Netz da ist und jede Minute, solange die Startseite offen ist. Geladen wird eine Datei nur bei neuer Kennung (eTag), neu gezeichnet nur bei Änderung.
- Auf der Startseite Abgehaktes bleibt ausgeblendet, bis die Kalenderdaten den Haken enthalten oder die Datei im Kalender-Eingang weg ist.
- Büro und Real Cash kommen weiter nur aus ihren Übergabedateien.

## Ausbauplan

`Rüb Cockpit/ausbau.json` (Format `rueb-ausbau` 1: `naechste`, `punkte[]` mit `id`, `titel`, `wer` = Sie/Entscheidung/Claude, `status`, `wiedervorlage`, `notiz`). Anzeige nur unter „KI“. Solange „KI“ offen ist, gleicht die Startseite den Plan jede Minute mit OneDrive ab (dazu beim Öffnen und beim Zurückkehren) und nennt die Uhrzeit des Abgleichs oder den Fehler. „Als Nächstes“ entsteht aus der nächsten `wiedervorlage`; das Feld `naechste` wird nicht mehr angezeigt.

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

Im Eingang des Kalenders liegt daneben das Format `rueb-ergaenzung` 1 (C204): Es ergänzt eine bestehende Aufgabe über ihre `id`, statt eine neue anzulegen. Aufbau siehe `ergaenzen.js` im Kalender.

## Familie (`/familie/`)

Listen, Routinen je Person (seit C253 unter Gesundheit › Routinen, Daten weiter hier; täglich, Wochentag, erste 2 Arbeitstage im Monat; Ansicht „Meine“/„Alle“, neue und übernommene Routinen gehören der Person des Geräts), Darlehen (Verträge führt seit C102 das Büro; die alte Liste erscheint nur, wenn noch Einträge darin stehen), Haus (Fristen, Zähler mit Foto, Mängel mit Foto, Bautagebuch), Wiki (ohne Passwörter). Daten: `Familie App/familie-daten.json`, Fotos: `Familie App/Fotos`. Übergabe an die Startseite: `Rüb Cockpit/familie.json` (Kündigungsfristen und Fristen der nächsten 60 Tage).

### Kundenkarten (ab Familie 0.7)
- `familie/#karten` zeigt alle Kundenkarten an einem Ort. Ein Tipp zeigt den Code groß auf weißem Grund, und der Bildschirm bleibt an.
- Code-Arten: Code 128, EAN-13 (mit Prüfziffer) und QR. Die Strichcodes erzeugt `familie/karten.js` selbst, QR-Codes kommen aus `familie/lib/qrcode.js` (qrcode-generator 2.0.4, MIT).
- Die Kartennummern stehen in der Familien-Datei im OneDrive (Sammlung `karten`). Auf dem Gerät liegt eine Kopie, damit die Karten an der Kasse auch ohne Empfang starten. Im Repo stehen keine Nummern.
- Coupons, die man aktivieren muss, bleiben in den Händler-Apps.

## Teilen-Menü

Die installierte App erscheint im Teilen-Menü (Android/Chrome). Geteilte Dateien gehen an `scan-eingang/teilen`; der Service Worker (`sw.js` bzw. `scan-eingang/sw.js`, Logik in `scan-eingang/teilen-sw.js`) legt sie kurz im Browser-Cache ab, der Scan-Eingang lädt sie nach der Anmeldung nach `Scans` hoch. iPhone: Safari bietet Teilen-Ziele für Web-Apps nicht an.

## Passwörter

Eigenes Modul `passwoerter/` (C172, Entscheidung vom 23.12.2026: kein externer Dienst).

- **Datei:** ein gemeinsamer Tresor `Rüb-Verwaltung App/Passwörter/Familie.kdbx` im OneDrive, KeePass-Format KDBX 4 (AES-256, Argon2id 64 MB). Er lässt sich auch ohne die App mit jedem KeePass-Programm öffnen. Tagesstände liegen unter `Sicherung/`.
- **Verschlüsselung** nur auf dem Gerät, mit unveränderten Bibliotheken (`passwoerter/lib/LIESMICH.md`). Das Hauptpasswort wird nirgends gespeichert und lässt sich nicht zurücksetzen.
- **Speichern:** Jede neue Fassung wird vor dem Hochladen probeweise geöffnet. Hat ein anderes Gerät inzwischen gespeichert, wird dessen Stand geladen und die eigene Änderung darauf neu angewendet. Haben beide dasselbe Feld geändert, hält die App an.
- **Abschottung:** strenge Content-Security-Policy, keine fremden Skripte, kein Diktat, kein `innerHTML`, automatische Sperre. Auf dieser Seite keine weiteren Skripte einbinden.
- **Grenzen:** kein automatisches Ausfüllen (kann eine Web-App nicht), nur mit Netz. Alle Module teilen sich eine Adresse: Wer Code auf `main` bringt, könnte das Hauptpasswort beim Eintippen abgreifen. Das GitHub-Konto braucht deshalb Zwei-Faktor-Anmeldung.

## Datenerhalt ab Go-Live

Code-Änderungen dürfen Inhalte (Aufgaben, Termine, Listen, Status) nie verändern oder verlieren. Berechnungen und Anzeige dürfen jederzeit korrigiert werden, weil abgeleitete Werte nicht gespeichert werden.

1. **Nur ergänzen:** Felder werden hinzugefügt, nie umbenannt oder gelöscht. Beim Bearbeiten werden Einträge mit `Object.assign` geändert, nicht neu aufgebaut, damit unbekannte Felder erhalten bleiben.
2. **Datenformat:** `DATENFORMAT` in `speicher.js` zählt nur hoch, wenn sich der Aufbau ändert. Findet eine ältere App eine neuere Datei, speichert sie nicht und bittet um Neuladen.
3. **Tagessicherung:** Vor dem ersten Speichern einer Sitzung wird der bisherige Stand nach `<Datenordner>/Sicherung/<Name>-JJJJ-MM-TT.json` kopiert (Real Cash: neben die Datendatei).
4. **Test vor jedem Push:** `tests/datenerhalt-test.js` im Repo der Startseite (Kalender und Familie: Zusatzfelder bleiben, Sicherung entsteht, neuere Datei wird nicht überschrieben).

## Speicherort im OneDrive

Alle App-Ordner liegen unter „Rüb-Verwaltung App“ (Unterordner Startseite, Kalender, Familie, Real Cash, Büro, Büro/Scans = Zielordner des ScanSnap, Büro/Steuer, KI-Gedächtnis). Der Code nennt weiter die alten Pfade (z. B. „Kalender App/…“); `/ordner.js` lenkt sie um, sobald der neue Ordner existiert. Jeder Ordner wird einzeln geprüft, angelegt oder verschoben wird nichts. Test: `tests/ordner-test.js` im Repo der Startseite.

## Sprachbefehle (Stand Kalender 2.7 / Familie 0.5)

| Gesagt | Wirkung |
|---|---|
| „Was steht heute an?“ · „Was ist heute los?“ | liest die heutigen Einträge aus Kalender und Familie (direkt aus den Moduldaten, sonst aus `kalender.json`/`familie.json`) für die eigene Person vor (speechSynthesis, de-DE), dazu Überfälliges und offene Zurufe; nichts wird gespeichert |
| „Frist Steuererklärung bis 31. Juli“ · „… muss bis Ende Februar bezahlt sein“ | Familie → Haus → Fristen (Datum: heute/morgen, „in 2 Wochen“, 31.7., „31. Juli 2027“, „Ende Juli“; ohne erkanntes Datum wird nicht gespeichert) |
| „Vertrag Handy Telekom 25 Euro monatlich“ | Büro → Verträge (Formular vorausgefüllt; Bereich und Frist dort ergänzen) |
| „Zählerstand Strom 12.345“ | Stand mit heutigem Datum beim passenden Zähler; gibt es keinen eindeutigen, wird ein neuer Zähler angelegt (Sammlung `staende` im Familie-Eingang) |
| „Öffne Real Cash“ · „Zeig mir die Einkaufsliste“ · „Geh zu den Verträgen“ | wechselt in das Modul/den Bereich (Startseite, Kalender, Aufgaben, Listen, Routinen, Verträge, Haus, Gesundheit, Wiki, Real Cash, Plan, Vermögen, Büro, Post, Steuer) |
| „Was steht morgen an?“ · „… diese Woche“ | liest Kalender, Familie und Real-Cash-Zahlungen für den Zeitraum vor |
| „Wie viel muss heute aufs Konto?“ | liest `kennzahlen` aus `realcash.json` vor (Marke, Planstand, Abstand, Einmalzahlungen, echter Stand) |
| „Was liegt im Büro?“ · „Was steht auf der Einkaufsliste?“ | liest `scan-eingang.json` bzw. die offenen Punkte der Liste (nur lesend aus `familie-daten.json`) vor |
| „Einmalzahlung Einbehalt Küche 500 Euro“ · „Eingang Tantieme 10.000 Euro am 30. April“ | öffnet Real Cash mit ausgefülltem Formular (Auftrag über `sessionStorage` „rb.auftrag“); gespeichert wird erst nach Bestätigung |
| „Kontostand Giro 3.450 Euro“ | öffnet in Real Cash die Eingabe „Echter Kontostand“ vorausgefüllt |
| „Was ist am Freitag?“ · „Was steht am 24. Dezember an?“ | liest einen bestimmten Tag vor (nur die nächsten 14 Tage, aus den Übergabedateien) |
| „Verschiebe Zahnarzt auf Freitag 10 Uhr“ · „Elternabend auf morgen 19:30 verschieben“ | öffnet im Kalender den passenden Eintrag mit neuem Datum/Uhrzeit; gespeichert wird erst mit „Sichern“ |
| „Lösche Termin Zahnarzt“ · „Termin … absagen“ | öffnet den Eintrag und stellt die Löschen-Rückfrage des Kalenders |
| „Neue Routine jeden Montag abends Altpapier“ | öffnet in Familie das Routine-Formular vorausgefüllt (Person = Gerät) |
| „Post von Stadtwerke erledigt“ · „Archiviere die Mail von Telekom“ | Büro → Post: ein Treffer → Rückfrage, dann archivieren; mehrere → Liste gefiltert |
| „Hilfe“ | zeigt alle Befehle |

Was nicht sicher erkannt wird und keinen Zeitbezug hat, wird nicht mehr still zum Kalendereintrag: Das Fenster sagt „Nicht sicher verstanden“, der Knopf „Als Aufgabe speichern“ bleibt als bewusste Wahl.

## Familie: Briefe an Mieter (C27)

Haus → „Briefe an Mieter“: Neue Staffel (Erinnerung bei Staffelmiete, § 557a BGB), Mieterhöhung (gesperrt bei Staffel- oder Indexmiete), Anschreiben zur Nebenkostenabrechnung, Ablesetermin. Die App prüft Fristen und Grenzen (§§ 558, 558a, 558b, 556 Abs. 3, 560 Abs. 4 BGB) und warnt, blockiert aber nicht. Der Brief lässt sich kopieren oder drucken (als PDF sichern). „Merken“ legt die Angaben in der Familien-Datei im OneDrive ab (`vorlagenWerte`). Im Code stehen keine Mieterdaten. Keine Rechtsberatung.

## Familie: Angebotsvergleich Handwerker (C28)

Haus → „Angebote“: Angebote je Gewerk erfassen (+ → Angebot). Die App rechnet einen Wertungspreis (brutto nach Nachlass und Skonto plus Eventual- und Stundenlohnposten), rechnet die Positionen nach, zeigt Lücken quer über alle Angebote und markiert Risiken: Gewährleistung unter 5 Jahren (§ 634a BGB, VOB/B 4 Jahre), Vorauszahlung, abgelaufene Bindefrist, weniger als drei Angebote. Die Empfehlung nimmt das günstigste Angebot ohne rote Punkte. Bindefristen offener Angebote erscheinen auf der Startseite. Daten liegen in der Familien-Datei im OneDrive (`angebote`).

## Chat (C96)

Eigenes Modul (`chat.js`), geöffnet auf der Startseite unter `#chat`. Stufe 1: Peter und Jana, Text, Fotos, Videos, GIFs und Ton.

| Was | Wo im OneDrive |
|---|---|
| Nachrichten (führend, Format `rueb-chat` 1) | `Rüb-Verwaltung App/Chat/Nachrichten/JJJJ-MM.json` |
| Medien (C168), unverändert | `Rüb-Verwaltung App/Chat/Medien/JJJJ-MM/JJJJ-MM-TT HH-MM Name Datei.jpg` |
| Tagessicherung | `Rüb-Verwaltung App/Chat/Sicherung/` |
| Archiv als lesbarer Text, je Monat eine Datei | `KI-Gedächtnis/Familien-Chat/JJJJ-MM - Familien-Chat.md` |

- Es wird nur angehängt. Bearbeiten und Löschen gibt es nicht, damit das Archiv vollständig bleibt.
- Das Archiv entsteht nach jedem Senden neu aus den Nachrichten. Von Hand geändert wird dort nichts.
- Suche: im Chat (alle Monate), auf der Startseite (Gruppe „Chat“), über OneDrive und durch Claude.
- Ohne Netz warten Nachrichten auf dem Gerät (`rb.chatAusgang`) und werden genau einmal nachgetragen.
- Abgleich alle 10 Sekunden, solange der Chat offen ist, sonst jede Minute auf der Startseite.
- Mitteilungen laufen über Rüb Push, eine je Nachricht. Nur der Ersatzweg über den Flow „Rüb Mitteilungen“ meldet höchstens einmal in 2 Minuten.
- Das Eingabefeld ist bewusst `contenteditable`, kein `textarea`: Android-Tastaturen geben GIFs und Sticker nur so weiter. Eingefügter Text wird ohne Formatierung übernommen.
- Medien: bis 10 je Nachricht, je höchstens 250 MB, nur mit Netz. Über 4 MB in Teilstücken von 5 MB. Die Nachricht trägt `medien[]` (`art` bild/gif/video/ton, `datei`, `breite`, `hoehe`); ohne Text steht z. B. „2 Fotos“ und `ohneText`. Großansicht über `RB_MEDIEN`. Im Archiv steht der Verweis auf die Datei.
- Tests: `tests/chat-c96-test.js`, `tests/chat-medien-c168-test.js`.

## Großansicht für Fotos und Videos (C118, C203, C205)

Gemeinsamer Betrachter `medien.js` für Startseite, Familie, Kalender und Büro. Er liest nur.

- **Original (C205):** Zuerst steht die Vorschau von Microsoft, dann ersetzt das Original sie an gleicher Stelle und in gleicher Zoomstufe. Geladen wird nur das Original des offenen Fotos (bis 80 MB), beim Weiterblättern wird es abgebrochen und freigegeben. Vorgeladen werden weiter nur Vorschauen.
- **Hinweis „Vorschau“:** Das Gerät kann das Format nicht anzeigen (z. B. HEIC auf Android, TIFF) oder das Original war nicht abrufbar.
- **„Original sichern“:** unveränderte Datei mit ihrem Namen, auf dem iPhone über das Teilen-Menü, sonst als Download. Ist der Tipp nach langem Laden abgelaufen, steht am Knopf „Jetzt sichern“. Über 200 MB oder bei gesperrtem Abruf erscheint ein Link, über den der Browser selbst lädt.
- **Abruf:** Die Download-Adresse von OneDrive wird ohne Anmeldekopf geholt. Mit Kopf stellt der Browser eine Vorabfrage, die OneDrive ablehnt.
- **Kacheln:** Die Ordnerliste bestellt die Größe `c480x480` gleich mit. Microsoft beschreibt das nur für einzelne Dateien; lehnt OneDrive es ab, nimmt die App wie früher `medium` (176 px).
- Test: `tests/original-c205-test.js`.

## Musik (C91, C216)

Medien › Musik spielt die eigenen Lieder aus dem OneDrive (`Musik` und `To Do/Musik`). `musik.js` ist der Player, C216 ergänzt Suche, Lieblingslieder, Playlists, Interpreten und
„Lieder bearbeiten“ (Tags wie in Mp3tag). Alles mit PRIVAT im Namen bleibt außen vor.

| Datei im Repo | Aufgabe |
| --- | --- |
| `id3.js` | Tags in MP3 lesen und schreiben (ID3v2.2 bis 2.4, ID3v1). Unbekannte Felder bleiben erhalten |
| `musik-bestand.js` | Bestand abgleichen, speichern, Playlists, Vorschläge, Protokoll |
| `musik-werkstatt.js` | Oberfläche |

| Datei unter `Rüb-Verwaltung App/Musik/` | Format | Inhalt |
| --- | --- | --- |
| `bestand.json` | `rueb-musik-bestand` 1 | alle Lieder mit Tags, jederzeit neu erzeugbar |
| `sammlung.json` | `rueb-musik-sammlung` 1 | Lieblingslieder und Playlists (zum Beispiel Sport, Karaoke), führend, nicht in der MP3-Datei; Tageskopien unter `Sicherung/` |
| `vorschlaege.json` | `rueb-musik-vorschlaege` 1 | Änderungen, die Claude vorschlägt |
| `protokoll.json` | `rueb-musik-protokoll` 1 | was wann geändert wurde, mit den alten Werten (für „Zurücknehmen“) |

Die App schreibt dazu `KI-Gedächtnis/Musik/Bestand.md` als lesbaren Überblick.

**Regeln:** Fertig (grüner Haken) ist ein Lied mit Titel, Interpret, Cover, Kommentar, Album und Album-Interpret; fehlt davon etwas, steht es rot dabei. Jahr, Genre, Track und Komponist sind nur ein orangener Hinweis. Liegt ein Lied im Ordner oder in der Playlist „Cover & Remix“ oder „Games & TV“, ist der Album-Interpret nicht nötig, in „Games & TV“ ist auch der Kommentar nur ein Hinweis (`PFLICHT`, `ZUSATZ`, `AUSNAHME` in `musik-bestand.js`). Dateiname = Titel, Gäste als „ft.“ beim Interpreten, Kommentar „Original“ oder „Download“.

**Vorschlag:** `{ id | lied, felder, playlists, name, cover, ziel, von, am, grund, status }`. `lied` ist der Dateiname, `playlists` sind Namen wie `["Sport"]`, `name` der neue Name ohne Endung, `cover` ist `{ datei }` (Bild im selben Ordner),
`{ id }` oder `{ mb }` (Kennung einer Veröffentlichung bei MusicBrainz; die App lädt das Bild erst beim „Übernehmen“ vom Cover Art Archive), `status` ist `offen`, `übernommen` oder `verworfen`. Geschrieben wird erst nach „Übernehmen“ in der App.
`ziel` ist freiwillig (C225): ein vorhandener Ordner mit vollem Pfad wie `Musik/Fertig/Alphabetisch/A-C`, unter `Musik` oder `To Do/Musik`. Die App legt keinen Ordner an: Gibt es ihn nicht, steht „Ordner … nicht gefunden“ in der Liste, das Lied bleibt liegen und die übrigen
Änderungen gelten (gibt es keine, bleibt der Vorschlag offen). Liegt im Ziel schon eine Datei mit dem Namen, wird nichts überschrieben: Tags werden gespeichert, das Lied bleibt am alten Ort und der Vorschlag offen.
Die Liste ist nach dem heutigen Ordner der Lieder gruppiert, jeder Ordner hat einen eigenen Haken. Sie zeigt das vorgeschlagene Cover als kleines Bild. „Alle“ nimmt für einen Probelauf alle Haken auf einmal weg.

**Übernehmen vieler Lieder (C226):** gilt für alles, was Lieder speichert (Vorschläge, Aktionen, Formular, Zurücknehmen).
- *Anzeige:* Stand, Balken und Restzeit stehen in der Fußleiste `.mw-unten`, dort wo getippt wurde, danach auch das Ergebnis. „Anhalten“ lässt laufende Lieder fertig werden, der Rest bleibt offen. Wer die Ansicht verlässt, findet den Stand unter „Lieder bearbeiten“ wieder.
- *Tempo:* 4 Lieder gleichzeitig, am Handy 2, zusammen höchstens 120 bzw. 40 MB Musikdateien. Cover kommen im Voraus, jedes nur einmal, höchstens 6 bzw. 3 auf Vorrat; nach 45 Sekunden ohne Antwort bleiben nur die Lieder mit diesem Cover offen. Reines Verschieben lädt nichts herunter. Graph-`$batch` ist dafür bewusst nicht im Einsatz.
- *Bitte um Pause (429, 503):* `Retry-After` gilt für alle Anfragen des Moduls, bis 5 Minuten; danach zunächst halb so viele Lieder gleichzeitig.
- *Vermerken:* Bestand, Protokoll, Playlists und Status folgen je etwa 10 fertige Lieder und nie gleichzeitig, der Überblick `Bestand.md` etwa alle 100 Lieder und am Ende. „Übernommen“ ist nur, was wirklich geschrieben ist. Fehlt nach einem Abbruch der Vermerk, bleibt das Lied in der Liste, und erneutes „Übernehmen“ holt ihn nach.
- *Gleicher Zielname:* Solche Lieder laufen nacheinander, das erste gewinnt, das zweite bleibt offen.
- *Zurücknehmen* umfasst den ganzen Lauf, solange die App offen ist. Alte Cover liegen dafür im Zwischenspeicher des Browsers (`musik-alt-…`), nicht im Arbeitsspeicher.
- *Neu laden:* Beim Speichern lädt sich die App nicht neu (`gemeinsam.js`), beim Schließen warnt der Browser. Das iPhone zeigt diese Warnung nicht.

**Liedtext:** steht nur in der MP3-Datei (Eintrag `USLT`, wie bei Mp3tag), `bestand.json` merkt sich nur `text: true`. Die App lädt ihn erst beim Umschalten von Cover auf „Liedtext“ oder im Formular.
Zeilen mit Zeit wie `[01:23.4]` (LRC) laufen mit. Texte trägt der Nutzer selbst ein; sie kommen nicht ins Repo, ins KI-Gedächtnis oder ins Protokoll.

**Musikwünsche (C238):** Medien › Musik › „Musikwünsche“ hat zwei Felder, Lied und Interpret, und schreibt direkt in `Musik/Musikwünsche.xlsx` (Tabelle `Musikwuensche`, Spalten `Lied` und `Interpret`). Die Excel ist die einzige Liste, die App hält keine Kopie.
Liegt das Lied schon in der Musik, fragt die App vor dem Eintragen nach. Gemeldet wird „steht jetzt in der Excel“ erst nach erneutem Lesen. Test: `tests/musik-wuensche-c238-test.js`.

**Playlists:** Unter „Playlists“ eine leere Liste anlegen und über „Lieder auswählen“ aus allen Liedern an- und abwählen, mit Suche (C223). Geschrieben wird gesammelt bei „Speichern“, die Musikdateien bleiben unberührt.

**Schutz:** Es ändert sich nur der ID3-Kopf. Vor dem Hochladen wird geprüft, dass die Tondaten Byte für Byte gleich sind; gespeichert wird mit `If-Match`. Bearbeiten geht nur bei MP3.

**Internet:** MusicBrainz und Cover Art Archive werden nur auf Knopfdruck gefragt, gesendet werden nur Titel und Interpret.

Tests: `tests/musik-werkstatt-c216-test.js` und `tests/musik-tempo-c226-test.js` (brauchen ffmpeg). Mit `MESSEN=1` misst der zweite nur die Dauer.

## Trading (C247)

`trading/`: feste Umkehrregel auf den Nasdaq 100, Einsatzrechner und Tagebuch. Handelt nie selbst. Regel in `trading/regel.js`, Daten im OneDrive unter „Rüb-Verwaltung App/Trading“. Tageskurse liefert der Cloudflare-Worker `kurse/` (`npx wrangler deploy` in diesem Ordner). Test: `tests/trading-c247-test.js`.
