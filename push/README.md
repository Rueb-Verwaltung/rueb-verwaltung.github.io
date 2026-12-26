# Rüb Push (C79) – Push-Nachrichten pro Person

Zwei Kanäle:

| Kanal | Weg | Empfänger | Wofür |
|---|---|---|---|
| 1 | Power Automate (App „Power Automate“ auf dem Handy) | immer beide Handys (gemeinsames Konto) | Morgenhinweis, Mail-Eingang, Monatssicherung |
| 2 | Rüb Push (dieser Cloudflare Worker, Web Push) | nur die betroffene Person | Aufgaben füreinander, Kommentare, Erinnerungen vor Terminen |

Solange Kanal 2 nicht eingerichtet ist, läuft alles über Kanal 1 weiter (Kalender legt Meldungsdateien ab).
Ist Kanal 2 an, legt der Kalender keine Meldungsdatei mehr an; die Flows „Rüb Mitteilungen“ und „Rüb Erinnerung“ werden dann nicht gebraucht.

## Einrichtung (einmal, am PC, ca. 20 Minuten)

Stand 24.12.2026: Schritte 1 bis 7 erledigt, der Worker läuft unter `https://rueb-push.rueb-verwaltung.workers.dev`. Offen ist nur Schritt 8 je Handy.
Ein neues Schlüsselpaar (Schritt 4) macht alle angemeldeten Geräte ungültig; dann Schritte 4, 6 und 7 wiederholen und auf jedem Handy neu einschalten.

1. Kostenloses Cloudflare-Konto anlegen (S29), Node.js installiert.
2. In diesem Ordner: `npx wrangler login`
3. `npx wrangler kv namespace create PUSH` → ausgegebene `id` in `wrangler.toml` eintragen.
4. `node schluessel.mjs` → öffentlichen Schlüssel in `wrangler.toml` (VAPID_PUBLIC) eintragen; privaten Schlüssel nur hier eingeben:
   `npx wrangler secret put VAPID_PRIVATE_JWK`
5. Kennung des OneDrive als Geheimnis (Claude nennt sie Ihnen; nicht ins Repo):
   `npx wrangler secret put DRIVE_ID`
6. `npx wrangler deploy` → Adresse `https://rueb-push.<konto>.workers.dev` notieren.
7. Adresse und öffentlichen Schlüssel in `/push.js` (KONF) eintragen lassen (Claude), veröffentlichen.
8. Auf jedem Handy: Startseite → Mehr → „Push auf diesem Gerät“ → Einschalten → Testnachricht.
   iPhone: vorher in Safari Teilen → „Zum Home-Bildschirm“ und die App von dort öffnen (iOS 16.4 oder neuer).

## Schalter je Gerät (C174)

Startseite → Mehr → „Push auf diesem Gerät“: Schieberegler je Gruppe (Kalender-Meldungen, Kalender-Erinnerungen, Chat), aufklappbar je Unterpunkt. Standard alles an.

- Jede Nachricht trägt eine Kennung `art`, z. B. `meldung.zuruf`. Die Liste steht in `/push.js` (`ARTEN`). Neue Art: dort ergänzen und beim Senden mitgeben; `tests/push-c174-test.js` prüft, dass beides zusammenpasst.
- Gespeichert wird am Gerät im Worker nur Abgeschaltetes (`aus`), einzeln oder als ganze Gruppe. Gefiltert wird im Worker.
- Hat der Empfänger eine Art auf allen Geräten abgeschaltet, meldet `/senden` ihn unter `stumm`. Dann gibt es keinen Ersatz über Power Automate, und beim Zuruf sieht der Absender einen Hinweis.
- Ohne Kennung (Testnachricht, ältere App) wird immer gesendet.
- Der Flow „Rüb Erinnerung“ (Kanal 1) kennt die Schalter nicht. Solange er läuft, kommen abgeschaltete Erinnerungen weiter über Power Automate.

## Fernseher koppeln (C211)

Derselbe Worker vermittelt die Kopplung von Handy und TV-Seite (`/tv/`), Code in `tv.js`. Neu dafür: ein Durable Object `TvRaum`, es entsteht beim nächsten `npx wrangler deploy` von selbst (kostenloser Tarif reicht, keine neuen Geheimnisse).
Es liegen dort höchstens drei Minuten lang zwei verschlüsselte Verbindungstexte; den Schlüssel kennt nur, wer den Code auf dem Fernseher sieht. Fotos und Videos laufen nie über den Worker.

## Sicherheit und Daten

- Nur angemeldete Geräte des Familienkontos: Der Worker prüft jedes Token bei Microsoft (eigenes OneDrive = DRIVE_ID).
- Gespeichert in Cloudflare KV: Geräte-Abos (technische Adresse des Push-Dienstes, Person, abgeschaltete Arten) und die Erinnerungen der nächsten 14 Tage (Uhrzeit, Titel, Ort). Keine Finanz- oder Gesundheitsdaten.
- Nachrichten sind Ende-zu-Ende verschlüsselt (RFC 8291); Google/Apple sehen den Inhalt nicht.
- Kosten: im kostenlosen Tarif von Cloudflare (Cron jede Minute, Speicher wird nur bei Änderungen beschrieben, wenige Anfragen am Tag).

Tests: `tests/push-worker-test.mjs` (Verschlüsselung gegen Referenz http_ece, VAPID, Senden, Plan) und `tests/push-c79-test.js` (Startseite, Kalender, Android, iPhone).
