# Bibliotheken des Passwort-Moduls

Unverändert aus den npm-Paketen übernommen. Die Prüfsummen stehen als `integrity` in `../index.html`; stimmt eine Datei nicht, lädt der Browser sie nicht.

| Datei | Paket | Lizenz | SHA-384 |
|---|---|---|---|
| kdbxweb.min.js | kdbxweb 2.1.1 (KeePass-Format KDBX 4, aus dem Projekt KeeWeb) | MIT | 0Y3bHDd08H+t0Rqvpg4kiFHWoibOiIbza8kSLcuGD96EUk5bq6tR6lpw1tHmxX3C |
| argon2.umd.min.js | hash-wasm 4.13.0 (nur Argon2) | MIT | ucC4sxuigvSaLeyhcJawckwyUdeGYHVtI5thKde7BmbSVGOVAfMvEilREY/G+pHi |

`npm audit` meldet für kdbxweb Lücken in `@xmldom/xmldom`. Dieser Baustein ist in der Datei nicht enthalten: Im Browser wird der eingebaute XML-Parser benutzt.

Aktualisieren nur bewusst: neue Fassung laden, Prüfsummen ersetzen, `tests/passwoerter-c172-test.js` laufen lassen.
