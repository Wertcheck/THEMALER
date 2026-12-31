# Phase D – Recht, Datenschutz, Sicherheit

**Dies ist keine Rechtsberatung und keine Zusicherung von Rechtskonformität.**
Alles hier muss vor der Veröffentlichung anwaltlich geprüft werden.

## Technisch umgesetzt
- Keine Cookies, kein Tracking, keine Drittanbieter-Ressourcen, Schriften lokal. Deshalb kein Consent-Banner.
  Sobald nicht notwendiges Tracking dazukommt: Einwilligung vor dem Laden (§ 25 TDDDG).
- Datensparsamkeit: Straße und Telefon freiwillig; keine IP-Adressen in Datenbank oder Anwendungslog.
- Uploads: Typprüfung am Inhalt, Größen- und Mengenlimits, Zufallsnamen, Ablage außerhalb des Webroots,
  keine Auslieferung über HTTP, Entfernen von GPS-/Kameradaten bei JPG, PNG, WebP.
- Löschkonzept: verwaiste Uploads nach 24 h; alle Anfragen außer `converted` nach
  `inquiryRetentionDays` seit dem letzten Statuswechsel (Vorschlag 180, **zu bestätigen**); Einzellöschung per CLI.
  Für `converted` gibt es **keine** automatische Löschung.
- Terminanfragen: nur Terminart, Wunschtag, Fenster, Name, E-Mail, Telefon, bei Besichtigung die PLZ. Kein externer Dienst.
  Löschung `retentionDays` (Vorschlag 90, **zu bestätigen**) nach Termin, Wunschtag oder letzter Bearbeitung, je nachdem, was später liegt.
  Wird eine Projektanfrage auf Verlangen gelöscht, gehen verknüpfte Termine mit; nicht verknüpfte findet `npm run inquiries -- find <E-Mail>` und sind einzeln zu löschen.
- Ereignisprotokoll: ohne Kontakt- und Termindaten, aber mit zufälliger Vorgangskennung und Bearbeiter. **Löschfrist OFFEN**, vom Inhaber festzulegen.
- Jede Oberfläche nennt den Termin eine unverbindliche Anfrage, bis ein Mensch ihn bestätigt.
- Schätzungen sind als unverbindlich gekennzeichnet und erscheinen nur bei freigegebenen Preisen.
- Strenge CSP, Sicherheits-Header, Herkunftsprüfung, Rate-Limit, Honeypot.

## Offene Voraussetzungen (vor Veröffentlichung)
| Thema | Was fehlt |
|---|---|
| Impressum (§ 5 DDG) | alle Unternehmensdaten, Vertretung, Register/USt-ID falls vorhanden |
| Handwerksrecht | Maler- und Lackiererhandwerk ist zulassungspflichtig (HwO Anlage A): Eintragung in die Handwerksrolle und Kammerangaben bestätigen |
| Weitere Gewerke | ob Boden-/Oberflächenbeschichtungen vollständig vom eingetragenen Gewerk gedeckt sind |
| „Meisterbetrieb“, „kostenlos“ | nur aktivieren (`claims`), wenn zutreffend und belegbar |
| Qualitätsversprechen | die vier Aussagen unter „Warum THEMALER?“ betrieblich bestätigen |
| Datenschutz | Verantwortlicher, Hosting, Server-Logs, Auftragsverarbeiter (Art. 28), ggf. Drittlandtransfer, Verzeichnis (Art. 30), TOM, ggf. Datenschutzbeauftragter |
| Speicherdauer | Fristen bestätigen; handels-/steuerrechtliche Fristen für Aufträge; Löschen auch in Backups |
| Termine | Rechtsgrundlage und Frist bestätigen; Telefon als Pflichtangabe auch bei Besichtigung prüfen; Verträge bei Hausbesuchen: Widerrufsrecht (§ 312b BGB) |
| VSBG § 36 | Erklärung zur Verbraucherschlichtung |
| Verträge | AGB (falls gewünscht), Widerrufsbelehrung für Fernabsatz/außerhalb der Geschäftsräume (§§ 312 ff., 355 BGB), Verbraucherbauvertrag (§ 650i BGB) bei Bedarf |
| VOB/B, VOB/C | nur bei wirksamer Einbeziehung; gegenüber Verbrauchern besonders problematisch |
| Kostenanschlag | Vergütungsfrage (§ 632 Abs. 3 BGB) und Überschreitung (§ 649 BGB) in Angebotsvorlagen regeln; Bezeichnung „Kostenvoranschlag“ bestätigen |
| Preisangaben (PAngV) | Darstellung der Spanne prüfen, sobald Preise aktiviert werden |
| Barrierefreiheit (BFSG) | Anwendbarkeit prüfen (Ausnahme für Kleinstunternehmen bei Dienstleistungen) |
| KI (AI Act Art. 50) | Herkunft der Bilder klären; KI-erzeugte, realistisch wirkende Bilder entsprechend kennzeichnen |
| Bildrechte / Marken | Nutzungsrechte an den gelieferten Bildern; sichtbare Fremdmarke (GRACO) |
| Markenname | Recherche zu „THEMALER“ / „THE MALER“ |

## Nicht umgesetzte Schutzmaßnahmen
- Kein Virenscan (`scanStatus = not_scanned`). Hochgeladene Dateien vor dem Öffnen prüfen.
- HEIC- und PDF-Metadaten bleiben erhalten.
- Keine Verschlüsselung im Ruhezustand durch die Anwendung (Datenträgerverschlüsselung vorsehen).
- Keine Backups; kein TLS (Reverse Proxy).

## Offen aus den unabhängigen Prüfungen (Stand 2026-12-30)

- Das Upload-Kontingent ist mit wenigen Netzen erschöpfbar; Anfragen ohne Datei bleiben möglich. Es gibt keine Betreiber-Warnung außer dem Log.
- Langsam tröpfelnde Uploads aus mehreren Netzen können die acht Upload-Plätze bis zum Zeitlimit belegen.
- Restfälle im SQLite-WAL: Der Name einer einzeln entfernten Datei kann bis zum nächsten Löschlauf dort stehen.
- Juristisch zu klären: Ereignisprotokoll mit pseudonymen Kennungen ohne Frist; erneutes Setzen eines Status startet die Frist neu; Metadaten in HEIC/PDF; BFSG-Anwendbarkeit; Wortlaut „Kostenvoranschlag“ (§ 632 BGB).
