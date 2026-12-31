# Phase B – Architektur

```
Browser (Website)        Operator-CLI        später: THE MALER OS · Handwerker-App · KI-Agenten
      │                       │                              │
      ▼                       │                              ▼
  web/ (HTTP, SSR, /api/v1)   │                        /api/v1 + Auth
      └──────────────┬────────┴──────────────────────────────┘
                     ▼
        modules/  inquiries · uploads · appointments (Regeln, Terminanfrage, Bestätigung)
                     ▼
        core/     domain · identity · events · catalog · ports · ai
                     ▼
        infra/    SQLite · Dateiablage · Webhook · Konfiguration
```

Regel: `core` und `modules` kennen weder HTTP noch Browser. Neue Oberflächen rufen dieselben
Services auf; neue Speicher implementieren `core/ports.ts`.

## Datenmodell

| Tabelle | Inhalt | Spätere Nutzung |
|---|---|---|
| `contacts` | Person/Firma | CRM |
| `inquiries` | Vorgangsnummer, Status, Projekt (JSON), Schätzung | Lead → Angebot → Auftrag |
| `appointments` | Terminwunsch (Tag, Fenster), Status, später feste Zeit (UTC), Kontakt, Anfrage, `assignee_id` | Kalender im OS |
| `documents` | Metadaten, Besitzer (`draft`/`inquiry`), Prüfstatus | Dokumentenverwaltung, Fotodoku |
| `drafts` | kurzlebige Upload-Sitzung (Token nur als Hash) | – |
| `events` | unveränderliche Historie ohne personenbezogene Inhalte | Audit, Automatisierung |

Das Projekt liegt bewusst als JSON vor: Die Felder werden sich mit Kalkulation und Auftragswesen
noch ändern. Feste Tabellen für Projekte/Aufträge entstehen mit dem OS.

## Erweiterungspunkte

| Baustein | Stand | Offen für Phase 2+ |
|---|---|---|
| Identitäten/Rechte | Rollen `public`, `operator`, `system`, `ai_agent`; jede Lese-/Schreibaktion nennt den Akteur | Benutzerkonten, Login, Mandanten |
| Kunden/Kontakte | ein Kontakt je Anfrage | Dubletten zusammenführen (erst nach Identitätsprüfung) |
| Projekte/Aufträge | Status `new → in_review → converted/closed` | Angebote, Aufträge, Baustellen |
| Dokumente | private Ablage | Virenscan, Objektspeicher, Zugriff mit Rechten |
| Kommunikation | Webhook mit Vorgangsnummer | E-Mail-Bestätigung, Nachrichtenverlauf |
| Ereignisse | Append-only-Tabelle | Outbox/Konsumenten |
| KI-Gateway | nur Schnittstelle (`core/ai.ts`): Agenten schlagen vor, Menschen geben frei | Implementierung, KI-Chat mit Transparenzhinweis |
| Integrationen | `Notifier`-Port | Buchhaltung, Kalender, DATEV usw. |

Bewusst **nicht** gebaut: Login, Admin-Oberfläche, KI-Chat, Message-Bus, ORM.

## Direkte Kontaktwege

**Telefon:** einzige Quelle ist `phone` in `config/company.json`; `callNumber()` prüft sie. Ohne gültige Nummer erscheint kein Anruf-Element.

**Termine:** `request → confirmed | declined`, `confirmed → cancelled` (auch direkt `requested → cancelled`).
- `modules/appointments/availability.ts` ist eine reine Regel (Wochentage, Vorlauf, Feiertage, Schließtage aus
  `config/appointments.json`). Sie behauptet nicht, dass jemand frei ist. Das OS ersetzt sie durch echte Verfügbarkeiten.
- Mehrere Kunden dürfen dasselbe Fenster wünschen. Doppelbelegung verhindert `confirm()`: Prüfung auf Überschneidung und
  Speichern laufen in einer Schreibtransaktion. Heute gilt ein gemeinsamer Kalender für den Betrieb.
- `assignee_id` ist vorbereitet und immer leer. Sobald es Mitarbeiterkonten gibt, muss die Überschneidung je Person gelten
  und „ganzer Betrieb“ (leer) weiterhin mit allen kollidieren.
- Tage sind Kalendertage in Europe/Berlin, feste Termine UTC-Zeitpunkte. Umrechnung nur in `core/time.ts`.
- Ein externer Kalenderdienst ist nicht angebunden. Vorher zu klären: Anbieter, Kosten, Auftragsverarbeitung, Drittland,
  Richtung der Synchronisierung, welche Kundendaten den Kalender erreichen dürfen.

## Bekannte Grenzen
- Rate-Limit und Upload-Zähler liegen im Speicher eines Prozesses (ein Server-Prozess vorausgesetzt).
- `node:sqlite` ist in Node 22 als experimentell markiert.
- Uploads werden je Datei (max. 10 MB) im Arbeitsspeicher verarbeitet, höchstens 8 gleichzeitig.
- Die Gesamtfläche in m² wird als ein Wert erfasst; bei mehreren Leistungen gibt es keine Schätzung.
