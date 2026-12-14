# Power Automate für Rüb-Verwaltung

Die Flows laufen bei Microsoft, unabhängig von den Apps und von Claude. Sie lesen nur die Übergabedateien in `Rüb-Verwaltung App/Startseite/` bzw. das Postfach.
Pfade gelten seit dem Ordnerumzug am 14.12.2026 (alles unter `Rüb-Verwaltung App`). Bestehende Flows mit `Rüb Cockpit` oder `Scans` im Pfad umstellen, sonst legen sie die alten Ordner neu an.
Vorher einmal: App **Power Automate** aufs Handy, mit dem gemeinsamen Konto anmelden, Benachrichtigungen erlauben.

| Flow | Auslöser | Ergebnis |
|---|---|---|
| Rüb Monatssicherung | 1. des Monats | Kopien der Datendateien |
| Rüb Morgenhinweis | täglich 06:45 | Push: was heute fällig/überfällig ist |
| **Rüb Erinnerung** | alle 15 Minuten | Push vor Einträgen mit Uhrzeit |
| **Rüb Mail-Eingang** | jede neue E-Mail | PDF-Anhänge nach `Büro/Scans`, Zeile im Mail-Protokoll |
| **Rüb Mitteilungen** | neue Datei in `Rüb-Verwaltung App/Startseite/Meldungen` | Push: neue Aufgabe für den anderen, Kommentar, erledigt |

---

## Rüb Erinnerung (Push vor Terminen)

Der Kalender schreibt zu jedem Eintrag mit Uhrzeit das Feld `erinnerung` (UTC, Standard 30 Minuten vorher, im Eintrag unter „Ort, Erinnerung, Notiz“ änderbar).

1. **Erstellen → Geplanter Cloud-Flow**, Name `Rüb Erinnerung`, alle **15 Minuten**. Unter „Erweiterte Optionen“ Startzeit auf eine volle Viertelstunde setzen (z. B. heute 00:00), Zeitzone Berlin.
2. **OneDrive for Business → Dateiinhalt mithilfe des Pfads abrufen**, umbenennen in `Kalender`.
   Pfad `/Rüb-Verwaltung App/Startseite/kalender.json`, Inhaltstyp ableiten **Nein**.
3. **Verfassen**, umbenennen in `Jetzt`, **fx**:
   ```
   formatDateTime(utcNow(), 'yyyy-MM-ddTHH:mm:ssZ')
   ```
4. **Verfassen**, umbenennen in `Bis`, **fx**:
   ```
   formatDateTime(addMinutes(utcNow(), 15), 'yyyy-MM-ddTHH:mm:ssZ')
   ```
5. **Array filtern**, umbenennen in `Jetzt_faellig`.
   Von **fx**: `json(base64ToString(body('Kalender')?['$content']))?['eintraege']`
   Bedingung → „Im erweiterten Modus bearbeiten“:
   ```
   @and(not(empty(item()?['erinnerung'])), greaterOrEquals(item()?['erinnerung'], outputs('Jetzt')), less(item()?['erinnerung'], outputs('Bis')))
   ```
6. **Auf alle anwenden**, Eingabe **fx** `body('Jetzt_faellig')`, darin
   **Benachrichtigungen → Mobile Benachrichtigung an mich senden**:
   - Text **fx**: `concat(item()?['zeit'], ' · ', item()?['titel'], if(empty(item()?['ort']), '', concat(' · ', item()?['ort'])))`
   - Link `https://rueb-verwaltung.github.io/kalender/`, Bezeichnung `Öffnen`
7. Speichern → Testen. Zum Test im Kalender einen Eintrag in 40 Minuten anlegen.

Hinweis: Die Datei enthält die nächsten 14 Tage und wird bei jeder Änderung im Kalender neu geschrieben. Wird der Kalender länger als 14 Tage nicht geöffnet, fehlen spätere Wiederholungen.

---

## Rüb Mail-Eingang (jede neue E-Mail, ohne Kennzeichnen)

Ablage: `Rüb-Verwaltung App/Büro/Scans` (wird vom Scan-Eingang erkannt). Protokoll: `Rüb-Verwaltung App/Büro/Mail-Protokoll.xlsx`, Tabelle `Mails` (liegt bereit).

1. **Erstellen → Automatisierter Cloud-Flow**, Name `Rüb Mail-Eingang`, Trigger **Office 365 Outlook → Wenn eine neue E-Mail eingeht (V3)**.
   Ordner **Posteingang**, Anlagen einschließen **Ja**, Nur mit Anlage **Nein**.
2. **Excel Online (Business) → Zeile in eine Tabelle einfügen**.
   Ort OneDrive for Business, Datei `/Rüb-Verwaltung App/Büro/Mail-Protokoll.xlsx`, Tabelle `Mails`:
   - Eingang **fx** `convertFromUtc(triggerOutputs()?['body/receivedDateTime'], 'W. Europe Standard Time', 'yyyy-MM-dd HH:mm')`
   - Von: dynamischer Inhalt **Von**
   - Adresse: dynamischer Inhalt **Von** (Adresse), falls angeboten, sonst leer lassen
   - Betreff: dynamischer Inhalt **Betreff**
   - Anhang **fx** `if(triggerOutputs()?['body/hasAttachments'], 'ja', 'nein')`
3. **Auf alle anwenden**, Eingabe dynamischer Inhalt **Anlagen**, umbenennen in `Anhang`. Darin **Bedingung** (erweiterter Modus):
   ```
   @and(not(items('Anhang')?['isInline']), endsWith(toLower(items('Anhang')?['name']), '.pdf'))
   ```
   Zweig **True**: **OneDrive for Business → Datei erstellen**
   - Ordnerpfad `/Rüb-Verwaltung App/Büro/Scans`
   - Dateiname **fx** `concat(formatDateTime(triggerOutputs()?['body/receivedDateTime'], 'yyyy-MM-dd'), ' ', items('Anhang')?['name'])`
   - Dateiinhalt **fx** `base64ToBinary(items('Anhang')?['contentBytes'])`
4. Nach der Schleife: **Office 365 Outlook → Outlook-Kategorie zuweisen**, Nachrichten-ID dynamischer Inhalt **Nachrichten-ID**, Kategorie `Scan-Eingang`.
   So zeigt die App „Aus Outlook holen“ diese Mail als „schon übernommen“ und nichts kommt doppelt.
5. Speichern → Testen: sich selbst eine Mail mit PDF schicken.

Nur PDFs werden abgelegt, damit Logos und Newsletter-Bilder nicht im Eingang landen. Fotos oder Mails ohne PDF holen Sie bei Bedarf in der App über „Aus Outlook holen“.

---

## Rüb Mitteilungen (Aufgaben füreinander, Kommentare, erledigt)

Der Kalender legt für jede Meldung eine kleine Datei in `Rüb-Verwaltung App/Startseite/Meldungen` ab (Format `rueb-meldung` 1: `an`, `von`, `text`, `link`). Der Flow schickt sie als Push und löscht die Datei.

1. **Erstellen → Automatisierter Cloud-Flow**, Name `Rüb Mitteilungen`, Trigger **OneDrive for Business → Wenn eine Datei erstellt wird (nur Eigenschaften)**, Ordner `/Rüb-Verwaltung App/Startseite/Meldungen`.
   (Den Ordner legt der Kalender bei der ersten Meldung an. Vorher einmal eine Aufgabe für den anderen anlegen.)
2. **OneDrive for Business → Dateiinhalt abrufen**, umbenennen in `Meldung`, Datei: dynamischer Inhalt **Bezeichner**, Inhaltstyp ableiten **Nein**.
3. **Verfassen**, umbenennen in `M`, **fx**: `json(base64ToString(body('Meldung')?['$content']))`
4. **Benachrichtigungen → Mobile Benachrichtigung an mich senden**
   - Text **fx**: `concat('Für ', outputs('M')?['an'], ': ', outputs('M')?['text'])`
   - Link **fx**: `outputs('M')?['link']`, Bezeichnung `Öffnen`
5. **OneDrive for Business → Datei löschen**, Datei: dynamischer Inhalt **Bezeichner** (aus dem Trigger).
6. Speichern → Testen: als Peter eine Aufgabe mit Person „Jana“ anlegen.

Grenze: Bei einem gemeinsamen Microsoft-Konto kommt der Push auf **alle** angemeldeten Handys. Darum beginnt der Text mit „Für Jana:“ bzw. „Für Peter:“. Gezielt nur an eine Person geht es erst mit getrennten Konten.
