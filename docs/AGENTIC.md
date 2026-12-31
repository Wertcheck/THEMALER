# Agentic-Coding-Grundlage

## Aufbau
| Ort | Inhalt |
|---|---|
| `CLAUDE.md` | verbindliche Projektregeln, in jeder Sitzung geladen |
| `.claude/rules/` | Regeln, die beim Lesen/Bearbeiten passender Pfade geladen werden |
| `.claude/agents/` | fünf spezialisierte Agenten |
| `.claude/skills/` | vier Abläufe |
| `.claude/settings.json` | Rückfrage- und Verbotsregeln (keine Freigaben) |
| `tools/check-agentic.mjs` | Konsistenzprüfung, läuft in `npm test` |

## Rollen
Die **Hauptsitzung ist Lead** (Architekturverantwortung, Delegation, Bewertung der Findings, Bericht).
Ein eigener Orchestrator-Agent wäre redundant.

| Agent | Verantwortet | Darf ändern | Grenze |
|---|---|---|---|
| `themaler-architect` | Datenmodell, API, Modulgrenzen | nein (nur Lesewerkzeuge) | entscheidet nicht über Fachfragen des Inhabers |
| `themaler-web-engineer` | Seiten, Design, Wizard-UI, A11y, Ladezeit | ja | keine Geschäftslogik |
| `themaler-backend-engineer` | Domäne, API, Uploads, Persistenz | ja | keine Preise/Daten erfinden |
| `themaler-qa-reviewer` | Funktion, UX, A11y, Performance, SEO | nein (per Anweisung) | behebt nicht selbst |
| `themaler-security-privacy-reviewer` | Sicherheit, Datenschutz, Rechtstexte | nein (per Anweisung) | keine Rechtsfreigabe |

Die Reviewer haben Bash, um zu testen. „Nur lesen“ ist dort eine Anweisung, keine technische Sperre.

## Abläufe
`themaler-feature` → `themaler-verify` → `themaler-review`. `themaler-content-release` startet nur ein Mensch.

## Freigaben (nur durch den Inhaber)
Commit · Push · Pull Request · Release · Deployment · Installation oder neue Abhängigkeit ·
Preise · Unternehmensdaten · Bewertungen · Rechtstexte · Löschen echter Daten · kostenpflichtige Dienste.

## Git-Schutz
`ask`/`deny` in `.claude/settings.json` sind Leitplanken auf Befehlstext (z. B. umgehbar mit
`git -C … push`), keine Sicherheitsgrenze. Verbindlich ist die Regel in `CLAUDE.md`; zusätzlich
empfohlen: Branch-Schutz für `main` auf GitHub.

## QA-Anforderungen
Typprüfung, Unit-, Integrations- und Browsertests grün; keine offenen Critical/High-Findings;
LCP < 2 s unter den Profilen in `tools/measure-performance.cjs`; Statusbegriffe verwenden.

## Erweiterung
| Wenn | dann |
|---|---|
| THE MALER OS beginnt | Regeln für Auth/Mandanten; Agent nur bei eigenem Fachprofil |
| Handwerker-App beginnt | `themaler-app-engineer` und Pfadregel für den App-Ordner |
| Corporate LLM beginnt | `themaler-ai-engineer`; Pflichtregeln zu Freigaben, Audit, Datenzugriff |

Die späteren **Produkt-Agenten** (Vertrieb, Kalkulation, Einkauf, Buchhaltung …) sind Teil der
Software zur Laufzeit und gehören nicht nach `.claude/`.
