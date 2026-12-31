# Qualitätsstandard der Website

Grundlage: „The $10K Checklist“ (Metics Media, Vorgabe des Inhabers). Verbindlich für jede Änderung an der Website.
Ein Punkt gilt nur mit Nachweis als erfüllt. Status: IMPLEMENTIERT · GETESTET · BESTANDEN · NICHT GETESTET · OFFEN.
Automatische Nachweise: `npm test`, `npm run test:e2e` (vor allem `tests/e2e/quality.test.ts`), `tools/measure-performance.cjs`.
Gestaltung lässt sich nicht automatisch messen: Dort steht „geprüft durch“ statt eines Tests.

## 1. Point of View – eine Haltung, keine Vorlage
Leitidee: **Die Seite wird gestrichen.** Typografie, Fotos und Bewegung kommen aus dem Malerhandwerk.

| Abnahmekriterium | Umsetzung | Nachweis | Status |
|---|---|---|---|
| Eine Leitidee, überall wiedererkennbar | Rollenstrich deckt Titelwort und Beispielbilder auf; Vorher/Nachher; Farbrolle im Abschlussbereich | Design-Prüfung | IMPLEMENTIERT |
| Aufeinanderfolgende Bereiche unterscheiden sich im Aufbau | Raster, Vollbild-Vergleich, großes Bild mit vier kleinen, farbiges Ablauf-Feld, vier Aussagen über die volle Breite, Vollbild-Abschluss | Design-Prüfung | IMPLEMENTIERT |
| Der Wizard ist die eine Hauptaktion | Im ersten Bild sichtbar; Kopf-Button erscheint erst, wenn der Wizard aus dem Bild ist | Test „the whole first step is visible on load“ | BESTANDEN bei 14 von 15 Größen; Telefon quer (844 × 390) passt nicht |

## 2. Typography
| Abnahmekriterium | Umsetzung | Nachweis | Status |
|---|---|---|---|
| Ein Schriftpaar, weder Inter noch Roboto | Archivo (schmal, extrafett) und Instrument Sans, lokal | `public/css/site.css` | IMPLEMENTIERT |
| Größe und Gewicht tragen die Rangfolge | h1 > Abschnittstitel > Untertitel > Text, stufenlos skaliert | Design-Prüfung | IMPLEMENTIERT |
| Keine abgeschnittenen Beschriftungen ab 320 px | Umbruch statt Abschneiden | Test „labels fit their controls in every step“ | BESTANDEN |

## 3. Color System
| Abnahmekriterium | Umsetzung | Nachweis | Status |
|---|---|---|---|
| Drei bis fünf Farben, als Variablen | Off-White, Creme, Schwarz, Grau, Gelb `#FFB900` | `:root` in `site.css` | IMPLEMENTIERT |
| Gelb nur als Fläche oder Linie, nie als Schrift auf hellem Grund (1,6 : 1) | Hauptaktion, Auswahl, Ziffern, kurze Linien, Farbstrich unter „Qualität“; Schrift darauf schwarz (etwa 11 : 1) | Design-Prüfung | IMPLEMENTIERT |
| Kontrast mindestens 4,5 : 1, großer Text 3 : 1 | alle Seiten, alle Schritte, Fehler, Erfolg, Kalender | Test „contrast: every visible text“ | BESTANDEN |
| Text auf dem Rollenfoto mindestens 4,5 : 1 | hellster Bildpunkt unter dem Text, elf Breiten von 320 bis 1920 px | Test „the words over the roller picture“ | BESTANDEN |

Das Gelb der Oberfläche entspricht dem Klebeband und der Farbrolle auf den Fotos des Inhabers.

## 4. Visual Hierarchy
| Abnahmekriterium | Umsetzung | Nachweis | Status |
|---|---|---|---|
| Pro Ansicht eine Hauptaktion | „Projekt planen“ im Wizard, sonst „Projekt anfragen“ | Tests für Kopf-Button und Wizard-Button | BESTANDEN |
| Die Navigation zeigt, wo man ist | schwarze Linie folgt der Leseposition | Test „the menu shows the place“ | BESTANDEN |
| Rhythmus durch Abstand | Abschnittsabstand 48–100 px, stufenlos | Design-Prüfung | IMPLEMENTIERT |

## 5. Imagery
| Abnahmekriterium | Umsetzung | Nachweis | Status |
|---|---|---|---|
| Keine Stockbilder, ein Bildstil | nur Bilder des Inhabers | `assets/source/` | IMPLEMENTIERT |
| Nichts wird als echtes Projekt ausgegeben | „Symbolbild“/„Visualisierung“ an Vergleich und Beispielen; im Hero auf Wunsch des Inhabers entfernt | `web.md`, `config/content.json` | IMPLEMENTIERT |
| Scharf in Anzeigegröße | Hero, Vergleich, Farbrolle, Akzentwand | Sichtprüfung | vier kleine Beispielbilder zu klein: OFFEN, Originale ab 1200 px nötig |
| Rechte geklärt | – | – | OFFEN (Herstellerschriftzug auf der Leiter, KI-Kennzeichnung) |

## 6. Motion
| Abnahmekriterium | Umsetzung | Nachweis | Status |
|---|---|---|---|
| Bewegung erklärt etwas | Rollenstrich = Fertigwerden; Schrittwechsel = Richtung; Vergleich zeigt einmal, dass er beweglich ist | Design-Prüfung | IMPLEMENTIERT |
| Keine Animationsbibliothek | CSS plus `public/js/motion.js` | `package.json` ohne Abhängigkeiten | IMPLEMENTIERT |
| `prefers-reduced-motion` vollständig | keine Bewegung, nichts bleibt verborgen | Test „reduced motion“ | BESTANDEN |
| Ohne JavaScript bleibt alles lesbar | verborgen wird nur durch das Skript | Test „without JavaScript“ | BESTANDEN |
| Bewegung verschiebt kein Layout | nur Maske, Transform, Deckkraft | Test „motion“: Verschiebung unter 0,05 inklusive Laden | BESTANDEN |
| Rückmeldung bei Laden, Fehler, Erfolg | Upload, Senden, Kalender | Wizard- und Termintests | BESTANDEN |

## 7. Mobile First
| Abnahmekriterium | Umsetzung | Nachweis | Status |
|---|---|---|---|
| Eigenes Layout statt Verkleinerung | Wizard ragt ins Foto, Leistungen als Liste, Beispiele zum Wischen, senkrechter Ablauf, eigener Ausschnitt der Farbrolle | Design-Prüfung | IMPLEMENTIERT |
| Kein seitliches Scrollen von 320 bis 1920 px | – | Test „no horizontal overflow“ | BESTANDEN |
| Bedienflächen 44 px, nie unter 24 px | – | Test „touch targets“ | BESTANDEN |
| Beim Schrittwechsel ist der neue Schritt im Blick | Karte rückt unter den Kopf | Test „the button of every step is in view“ | BESTANDEN |
| Echte Geräte, Safari, Firefox | – | – | NICHT GETESTET |

## 8. Invisible Quality
| Abnahmekriterium | Umsetzung | Nachweis | Status |
|---|---|---|---|
| Hauptinhalt unter 2 s | LCP Desktop 0,34 s; Mobilprofil (1,6 Mbit/s, 150 ms, CPU 4×) 1,45 s | `tools/measure-performance.cjs`, Median aus 5, lokal | BESTANDEN lokal; echtes Netz NICHT GETESTET |
| CLS unter 0,1 | 0,007 / 0,043 | wie oben | BESTANDEN lokal |
| Tastatur: alles erreichbar, Fokus sichtbar und nie verdeckt | vorwärts, rückwärts, geringe Höhe, Menü, Dialog | drei Tests „keyboard“ | BESTANDEN |
| Semantik: eine h1, keine Sprünge, benannte Bereiche | – | Test „structure“ | BESTANDEN |
| Fehler werden angesagt und zugeordnet | `role="alert"`, `aria-describedby` | Test „errors without a text field“ | BESTANDEN; Screenreader NICHT GETESTET |
| Hoher Kontrast (Windows) | Auswahl bleibt erkennbar | Test „high contrast mode“ | BESTANDEN |
| Eigene Meta-Angaben je Seite | Titel, Beschreibung, Open Graph | Test „structure“ | BESTANDEN |
| axe, Lighthouse | – | – | NICHT GETESTET (Installation nicht freigegeben) |

Ziel ist WCAG 2.2 AA. Eine Konformität wird nicht behauptet; dafür fehlt eine Prüfung mit Hilfsmitteln.

## Offene Punkte
1. Originale der vier kleinen Beispielbilder, Bildrechte.
2. Echte Geräte, Safari, Firefox, Screenreader.
3. Zurück-Taste nach erfolgreichem Absenden braucht mehrere Schritte.
4. Telefon, E-Mail und Anschrift: Die runden Tasten in der Fußzeile öffnen bis dahin einen Hinweis.
5. Kontaktdaten bleiben nach einer Anfrage im Terminformular vorausgefüllt, bis die Seite neu geladen wird.
6. Aussagen aus der Vorlage des Inhabers („zuverlässig, sauber und termingerecht“, „Zuverlässige Termine“) sind Werbeaussagen, die der Betrieb einhalten muss.

## Unabhängige Prüfungen dieser Runde
| Prüfung | Befunde | Stand |
|---|---|---|
| Design, QA, Sicherheit (erste Runde) | 0 kritisch, 4 hoch | Hoch behoben |
| Sicherheit/Datenschutz (Nachprüfung) | 0 kritisch, 0 hoch, 3 mittel, 9 niedrig | behoben bis auf Werbeaussagen und Punkt 5 |
| QA/Design (Nachprüfung, gelbe Fassung) | 0 kritisch, 0 hoch, 3 mittel, 8 niedrig | behoben bis auf Marken im Hero-Bild und Werbeaussagen; Abschnittsaufbau teilweise |

Die Korrekturen nach der Nachprüfung sind nur durch eigene Tests abgesichert.
