# THE MALER – Website (Phase 1)

Website mit Angebots-Wizard, Anfrage-API und der Grundlage für THE MALER OS.

## Voraussetzungen
Node.js ≥ 22.18. Keine npm-Abhängigkeiten, kein Build-Schritt.

## Befehle
| Befehl | Zweck |
|---|---|
| `npm start` / `npm run dev` | Server auf http://127.0.0.1:3000 |
| `npm test` | Unit- und Integrationstests |
| `npm run test:e2e` | Browser-Tests (braucht global installiertes Playwright + Chromium) |
| `npm run typecheck` | TypeScript-Prüfung (braucht `typescript` und `@types/node`) |
| `npm run inquiries -- list` | Anfragen ansehen, bearbeiten, löschen |
| `npm run inquiries -- find <E-Mail>` | alle Anfragen und Termine einer Person (Auskunft, Löschung) |
| `npm run appointments -- list` | Terminanfragen ansehen, bestätigen (`confirm <Nr> <JJJJ-MM-TT> <HH:MM> <Minuten>`), ablehnen, absagen, löschen |
| `npm run images` | Bilder neu erzeugen (ffmpeg) |

## Umgebungsvariablen
| Name | Bedeutung |
|---|---|
| `NODE_ENV=production` | aktiviert HSTS, Indexierung und die Startsperre |
| `PORT`, `HOST` | Standard `3000`, `127.0.0.1` |
| `DATA_DIR` | Datenbank und Uploads (Standard `./var`, nicht im Git) |
| `TRUST_PROXY` | in Produktion Pflicht (`0` oder `1`); `1` hinter eigenem Reverse Proxy, der `X-Forwarded-For` setzt |
| `NOTIFY_WEBHOOK_URL` | erhält bei neuer Projekt- oder Terminanfrage nur die Vorgangsnummer |

## Kontaktwege einschalten
- **Anrufen:** bestätigte Nummer in `config/company.json` als `phone` eintragen. Alle Anruf-Buttons erscheinen dann von selbst.
- **Termine:** `config/appointments.json` prüfen (Terminarten, Wochentage, Zeitfenster, Vorlauf, Schließtage, Löschfrist) und
  `approved` auf `true` setzen. Ohne Freigabe ist die Terminanfrage nur in der Entwicklung sichtbar.
- Das System verschickt keine Nachrichten an Kunden. Bestätigungen gibt der Betrieb persönlich weiter.

## Vor der Veröffentlichung
In Produktion startet der Server nur, wenn `config/company.json` vollständig ist, die Rechtstexte
freigegeben sind und eine Benachrichtigung konfiguriert ist. Siehe `docs/LEGAL-PRIVACY.md`.
Der Server terminiert kein TLS; davor gehört ein Reverse Proxy.

## Dokumentation
`docs/PLAN.md` · `docs/ARCHITECTURE.md` · `docs/API.md` · `docs/LEGAL-PRIVACY.md` · `docs/ABSCHLUSSBERICHT.md`
