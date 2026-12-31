# HTTP-API `/api/v1`

JSON, UTF-8. Fehler: `{ "error": { "code", "message", "fields"? } }`.
Schreibende Aufrufe aus fremder Browser-Herkunft werden abgelehnt.

| Methode | Pfad | Zweck | Antwort |
|---|---|---|---|
| GET | `/health` | Betriebsprüfung | `{status}` |
| GET | `/catalog` | Leistungen, Auswahlwerte, Upload-Limits | Katalog |
| POST | `/estimates` | `{services[], areaSqm, condition}` | `{available, estimate}` |
| POST | `/drafts` | `{}` → Upload-Sitzung (24 h) | `201 {draftId, token}` |
| PUT | `/drafts/{id}/files` | Rohbytes; `Authorization: Bearer`, `X-File-Name` (URL-kodiert) | `201 {id,name,bytes,mediaType}` |
| DELETE | `/drafts/{id}/files/{fileId}` | Datei entfernen | `204` |
| POST | `/inquiries` | Anfrage; mit `draftId` + Bearer idempotent | `201` bzw. `200 {reference, estimate}` |
| GET | `/appointments/availability` | wählbare Tage und Zeitfenster | siehe unten |
| POST | `/appointments` | Terminanfrage | `201` bzw. bei Wiederholung `200 {reference, status: "requested"}` |

Zahlen dürfen deutsch geschrieben sein: `"1.250,5"` und `"1.250"` gelten als über tausend, `"84,5"` und `"84.5"` nicht.

Wiederholtes Senden mit demselben Entwurf: gleicher Inhalt liefert dieselbe Vorgangsnummer mit `duplicate: true`;
geänderter Inhalt liefert `409 already_received` mit der Nummer in der Meldung. Eine weitere Anfrage braucht dann einen neuen Entwurf.

Felder von `POST /inquiries`: `services[]`, `propertyType`, `rooms?`, `areaSqm?`, `dimensions?`,
`condition`, `finish?`, `requirements?`, `postalCode`, `city`, `street?`, `timeframe`,
`customerType`, `company?` (Pflicht bei `business`), `name`, `email`, `preferredChannel`,
`phone?` (Pflicht bei `phone`), `siteVisit?` (von der Website nicht mehr genutzt, dort gibt es die Terminanfrage), `draftId?`, `fileIds?` (nur diese Dateien der Sitzung werden übernommen). Bei `siteVisit: true` sind
`services`, `propertyType`, `condition` optional.

Limits je IP und Stunde: Schätzung 60, Sitzung 20, Upload 60, Entfernen 60, Anfrage 8, Verfügbarkeit 120, Terminanfrage 8.

## Termine

`GET /appointments/availability` → `{mode, timeZone, types[], windows[{id,label,from,to}], days[{date, windows[]}]}`.

- `mode: "request"`: Tage und Fenster sind **wählbare Wünsche, keine freien Termine**. Später kann `mode: "booking"`
  mit einem zusätzlichen Feld für konkrete Uhrzeiten folgen. Clients müssen unbekannte Modi ablehnen.
- `date` ist ein Kalendertag in `Europe/Berlin` (`JJJJ-MM-TT`), kein Zeitpunkt. Nicht genannte Tage sind nicht wählbar.

`POST /appointments`: `type`, `date`, `window`, `name`, `email`, `phone`, `postalCode` (nur und Pflicht bei `site_visit`),
`requestKey` (zufällig, 22–64 Zeichen `[A-Za-z0-9_-]`), `inquiryReference?`.
Gleicher Schlüssel und gleicher Inhalt liefert dieselbe Vorgangsnummer; gleicher Schlüssel mit anderem Inhalt `409`.
`inquiryReference` wird nur bei übereinstimmender E-Mail-Adresse verknüpft; die Antwort verrät das nicht.
Abgeschaltet oder in Produktion nicht freigegeben: `503 appointments_off`.

Lesende Zugriffe auf Anfragen und Termine gibt es bewusst **nicht** über HTTP, solange keine Anmeldung existiert.
