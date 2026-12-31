# THE MALER – Abschlussbericht Phase 1 (Stand 2026-12-30)

**Kurzfazit:** Website, Angebots-Wizard und Anfrage-API sind implementiert und in Chromium getestet.
**Nicht startklar für den öffentlichen Betrieb:** Unternehmensangaben, Rechtstexte, Hosting und mehrere Freigaben fehlen.
Der Quellcode ist nicht committet. Veröffentlicht wurde mit Freigabe nur eine statische Vorschau (Branch `gh-pages`). Es wurde kein Paket installiert.

Statusbegriffe: IMPLEMENTIERT · GETESTET · BESTANDEN · NICHT GETESTET · OFFEN

## 1. Implementierte Funktionen

| Funktion | Status |
|---|---|
| Startseite: Kopf mit Wortmarke, Hero, Leistungen, Vorher/Nachher, Projektbeispiele, Ablauf, Qualität, FAQ, Abschluss, Fuß | BESTANDEN (Chromium) |
| Wizard in 6 Schritten im Hero, eigener Button „Vor-Ort-Termin vereinbaren“, Zusammenfassung mit „Ändern“ | BESTANDEN |
| Datei-Upload mit Fortschritt, Grenzen, Fehlermeldungen, Entfernen | BESTANDEN |
| Preislogik, konfigurierbar; ohne freigegebene Werte wird kein Preis gezeigt | BESTANDEN |
| Vorher/Nachher-Slider (Maus, Touch, Tastatur) | BESTANDEN, mit dem Bildpaar des Inhabers |
| Anfrage-API `/api/v1`, Speicherung, Referenznummer | BESTANDEN |
| Verwaltung per Kommandozeile (auflisten, Status, löschen, Löschlauf) | IMPLEMENTIERT, teilweise GETESTET |
| Benachrichtigung per Webhook | IMPLEMENTIERT, gegen echten Empfänger NICHT GETESTET |
| Impressum, Datenschutz, weitere Rechtsseiten | Gerüst IMPLEMENTIERT, Inhalte OFFEN |
| Kompakter erster Schritt, beim Laden vollständig sichtbar; genau ein Button führt weiter („Projekt planen“, danach das nächste Ziel) und bleibt im Wizard sichtbar | BESTANDEN bei 13 Bildschirmgrößen; Telefon quer passt nicht vollständig |
| Terminanfrage: Icon in der Menüleiste, Kalender, Zeitfenster, Kontakt, Eingangsbestätigung | BESTANDEN; Freigabe der Regeln OFFEN |
| Termine verwalten per Kommandozeile, Schutz vor Doppelbelegung beim Bestätigen | GETESTET |
| Anruf-Icon in der Menüleiste, Nummer zentral in `config/company.json` | BESTANDEN mit Testnummer; ohne Nummer öffnet es den Hinweis „noch nicht erreichbar“. Echte Nummer OFFEN |
| Kundenstimmen | werden nur mit echten Einträgen gezeigt; OFFEN |
| KI-Chat | nicht gebaut, nur Schnittstelle vorbereitet |

## 2. Architektur und Erweiterbarkeit

- `src/core` (Domäne, Rechte, Ports) → `src/modules` (Geschäftslogik) → `src/infra`, `src/web`. Details: `ARCHITECTURE.md`, `API.md`.
- Keine npm-Abhängigkeiten. Node 22, TypeScript ohne Build, serverseitiges HTML, natives CSS/JS.
- THE MALER OS und die Handwerker-App können dieselbe API und dieselben Module nutzen; dafür fehlen noch Anmeldung und Rollen an der HTTP-Schicht.
- KI-Agenten haben im Rechtemodell keine Schreibrechte; sie dürfen nur vorschlagen.
- Agentic-Coding-Grundlage: `CLAUDE.md`, 5 Rollen, 4 Skills, 3 Regeln, Freigaberegeln (`AGENTIC.md`).
  Formatprüfung BESTANDEN; eine frische Claude-Code-Instanz lädt alle Rollen und Skills.
  Architektur-, QA- und Sicherheitsrolle liefen bei der Kontakt- und Terminerweiterung unter ihrem Namen.

## 3. Design und UX

- Creme, Tiefschwarz, Grau, Gelb `#FFB900` als Akzentfläche (Schrift darauf schwarz). Archivo (schmal, extrabold) und Instrument Sans, lokal eingebunden.
- Mobil eigens gestaltet; auf kleinen oder niedrigen Bildschirmen wird das Bild verkleinert oder ausgeblendet, damit das Formular sichtbar ist.
- Abweichung vom Mockup: Der Wizard steht rechts neben dem Bild, weil er sonst den Maler verdecken würde.
- Buttons haben eine gemeinsame Höhe (48 px), Rundung und Schrift (Archivo, kräftig, schmal) mit Zuständen für Hover, Fokus, Druck und deaktiviert.
- Anruf und Termin sind auf Wunsch des Inhabers nur Icons in der Menüleiste; weitere Zugänge stehen im mobilen Menü und in der Fußzeile.
- Bewegung folgt einer Idee (Farbe wird aufgetragen), ohne Bibliothek, mit vollständigem `prefers-reduced-motion`. Kriterien und Nachweise: `QUALITY.md`.
- Fußzeile und Abschlussbereich nach der Vorlage des Inhabers.
- **Hero-Bild, Farbrolle und Vorher/Nachher-Paar stammen vom Inhaber, die übrigen Bilder aus der Collage.** Meine gerenderten Bilder und der Renderer sind entfernt.

## 4. Wizard und Datenverarbeitung

Schritte: Leistung → Projekt → Fotos/Dokumente → Ort und Zeitraum → Kontakt → Prüfen und Senden.

- Uploads liegen in einer 24-Stunden-Sitzung mit geheimem Schlüssel; beim Senden werden nur die noch gelisteten Dateien übernommen.
- Der Server prüft alle Eingaben erneut, prüft den Dateityp am Inhalt und entfernt Metadaten aus JPEG, PNG und WebP (nicht aus HEIC und PDF).
- Anfragen werden strukturiert gespeichert (SQLite, hinter einer austauschbaren Schnittstelle).
- Ein erneutes Senden derselben Sitzung erzeugt keine zweite Anfrage; geänderte Angaben werden gemeldet statt verschluckt.
- Während des Sendens ist nichts änderbar. „1.000 m²“ wird als tausend gelesen.

## 5. Datenschutz und Sicherheit

IMPLEMENTIERT und automatisiert GETESTET (Teile davon): strikte CSP, Sicherheits-Header, keine Cookies und kein Tracking, keine Drittanbieter-Aufrufe, Upload-Grenzen und Kontingente, Ratenbegrenzung, Löschlauf (Standard 180 Tage), Startsperre im Produktivbetrieb bei fehlenden Pflichtangaben.

Nicht vorhanden: Virenscan, TLS/Hosting, Datensicherung, automatische Löschung bei Status `converted`. Keine Rechtskonformität wird zugesichert (`LEGAL-PRIVACY.md`).

## 6. Testergebnisse

| Prüfung | Ergebnis |
|---|---|
| TypeScript-Prüfung | BESTANDEN |
| Unit- und Integrationstests | 63 von 63 BESTANDEN |
| Browsertests (Chromium, Desktop und Telefon-Emulation) | 77 von 77 BESTANDEN |
| Desktop-Profil 10 Mbit/s, 40 ms (Median aus 5) | FCP 276 ms, LCP 344 ms, CLS 0,007, 281 KB |
| Mobil-Profil 1,6 Mbit/s, 150 ms, CPU 4× (Median aus 5) | FCP 704 ms, LCP 1452 ms, Laden 1720 ms, CLS 0,043, 261 KB |

Die Messungen liefen lokal ohne echtes Netz, Server und TLS.

NICHT GETESTET: Firefox, Safari, echte Geräte, Screenreader, axe, Lighthouse, Reverse Proxy, echter Webhook, große Kamerafotos und HEIC.

## 7. Unabhängige Prüfungen

Durchgeführt von Agenten ohne Vorwissen aus der Umsetzung. Sie ersetzen keine anwaltliche oder externe Sicherheitsprüfung.

| Prüfung | Befunde | Stand |
|---|---|---|
| Sicherheit/Datenschutz 1 | 0 kritisch, 4 hoch, 6 mittel, mehrere niedrig | behoben |
| Sicherheit/Datenschutz 2 (Nachprüfung) | 1 neuer hoher, 2 mittlere, 7 niedrige | hoher und entfernte-Datei-Problem behoben; Rest teils offen (8) |
| QA/UX/Barrierefreiheit/Recht | 5 hoch, 10 mittel, mehrere niedrig | überwiegend behoben; Bildmaterial und Rechtsfragen offen |
| Termine und Kontakt: Sicherheit/Datenschutz | 0 kritisch, 0 hoch, 2 mittel, 6 niedrig | behoben; Löschfrist des Ereignisprotokolls offen |
| Termine, Kontakt, neues Layout: QA | 0 kritisch, 3 hoch, 5 mittel, 3 niedrig | behoben, mit eigenen Tests |
| $10K-Checkliste, zwei Runden (Design, QA, Sicherheit) | 0 kritisch, 4 hoch, danach 0 hoch und 6 mittel | siehe `QUALITY.md` |
| Nachprüfung Wizard/Layout | 2 hoch, 1 mittel, 1 niedrig | behoben, mit eigenen Tests |

**Die letzten Korrekturen (nach der jeweils letzten Prüfung) sind nur durch eigene Tests abgesichert, nicht unabhängig nachgeprüft.**

## 8. Offene Befunde und Risiken

1. Uploads lassen sich von wenigen Netzen aus blockieren (Kontingent, tröpfelnde Verbindungen); Anfragen ohne Datei funktionieren weiter. Keine Warnung außer dem Log.
2. Große Uploads auf sehr langsamen Leitungen können am 120-Sekunden-Limit scheitern (NICHT GETESTET).
3. Ohne JavaScript ist keine Anfrage möglich; solange Telefon und E-Mail fehlen, gibt es keine Alternative.
4. Das interne Ereignisprotokoll (ohne Kontakt- und Termindaten) wird nicht automatisch gelöscht. Terminanfragen sind auf 8 pro Stunde und Netz begrenzt, verteilter Spam bleibt möglich.
5. Vorher/Nachher: als Symbolbild gekennzeichnet; bei einem echten Kundenprojekt `beforeAfter.kind` auf `project` setzen.
6. Unbestätigte Aussagen auf der Seite, bitte prüfen: „Persönlich geprüft“, Vor-Ort-Beratung, Festhalten von Leistungsumfang und Material, gemeinsame Abnahme, saubere Baustelle, Untergrundprüfung, die gesamte Leistungsliste, „zuverlässig, sauber und termingerecht“, „Zuverlässige Termine“.
7. Die Bilder wirken KI-erzeugt und zeigen Personal in THEMALER-Kleidung sowie ein Leiterhersteller-Schriftzug („euroline“): Nutzungsrechte und Kennzeichnung klären.
8. Das GitHub-Repository ist öffentlich.
9. `.claude/settings.json` hilft gegen Versehen, ist aber keine Sicherheitsgrenze.

## 9. Benötigte Angaben und Freigaben

- Firma, Rechtsform, Vertretung, Anschrift, Telefon, E-Mail, Register- und USt-Angaben, Handwerkskammer und Handwerksrolle, Aussage zur Verbraucherstreitbeilegung, Texte zu Hosting, Dienstleistern und Datensicherung (`privacy`), ggf. Berufshaftpflicht (`config/company.json`). Ohne sie startet der Produktivbetrieb nicht.
- Bestätigung: Meisterbetrieb? Kostenloser Kostenvoranschlag? Vor-Ort-Beratung? Beide ersten Angaben sind abgeschaltet.
- Preise, falls eine Schätzung erscheinen soll (`config/pricing.json`).
- Hosting-Anbieter, Domain, Auftragsverarbeiter, Webhook-Ziel, Sicherungskonzept, Aufbewahrungsfrist.
- Anwaltliche Prüfung: Impressum (DDG), Datenschutz (DSGVO, TDDDG), Verbraucherrecht und Widerruf, „Kostenvoranschlag“ (§ 632 BGB), VOB/B-Verwendung, BFSG, KI-Transparenz.
- Echte Fotos, Referenzen und Kundenstimmen mit Einwilligung.

**Für Anruf und Termin zusätzlich:**
- Bestätigte Telefonnummer (`phone`).
- Terminregeln bestätigen, dann `approved: true` (`config/appointments.json`): Mo–Fr, 08–12 und 12–17 Uhr, ein Tag Vorlauf, 60 Tage voraus, Löschung nach 90 Tagen sind Vorschläge.
- Ein Server: GitHub Pages ist statisch und kann weder Projekt- noch Terminanfragen annehmen.
- Wer Kunden über bestätigte Termine informiert: Das System verschickt keine Nachrichten.

## 10. Empfehlung für Phase 2

1. Zuerst Phase 1 live bringen: Angaben, Rechtsprüfung, Hosting mit TLS, Sicherung, Virenscan, Benachrichtigung.
2. Danach THE MALER OS als kleinen Kern: Anmeldung mit Rollen, Anfrageliste, Statusbearbeitung, Löschen.
3. Dann Angebot und Termin, anschließend die Handwerker-App; Corporate LLM erst, wenn echte, rechtlich nutzbare Daten vorliegen.
