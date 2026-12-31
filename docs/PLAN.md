# Phase A – Bestandsaufnahme und Umsetzungsplan

Stand: 2026-12-30

## Bestandsaufnahme

| Punkt | Befund |
|---|---|
| Repository | `Wertcheck/THEMALER` (auf GitHub **öffentlich**), leer: kein Commit, kein HEAD, kein Diff |
| Branch | `ccr-6883376b-5k0yjn` (unborn) |
| Bestehende Struktur / Technologien | keine |
| Agentic-Coding-Konfiguration | **keine** (`CLAUDE.md`, `AGENTS.md`, `.claude/`, Projekt-Agents, Commands, Skills fehlen) |
| `/role` | im Auftrag erwähnt, aber nicht vorhanden |
| Referenzen | Desktop/Mobile-Mockup und PDF „The $10K Checklist“ (nur als Upload, nicht im Repo) |
| Fremde Arbeit | keine |

**Fehlende Kompetenzen:** Es gibt keine projektspezifischen Rollen für Recht, Sicherheit, UX oder QA.
Ersatz: Implementierung durch die Hauptinstanz; unabhängige Prüfung durch frisch gestartete
`general-purpose`-Agenten ohne Vorwissen aus der Implementierung.
**Korrektur durch den Auftraggeber (2026-12-30):** Die Struktur wird im Projekt selbst aufgebaut, siehe `docs/AGENTIC.md`.

## Rahmenbedingungen

- Keine Commits, kein Push, kein Release, keine Bereitstellung.
- Keine Paketinstallation. Folge: **null Laufzeit- und Entwicklungsabhängigkeiten**;
  genutzt wird nur, was die Umgebung mitbringt (Node 22, TypeScript, Playwright/Chromium, ffmpeg, Python mit Pillow/numpy).
- Keine erfundenen Unternehmensdaten, Preise, Bewertungen, Zusicherungen.

## Stack

| Entscheidung | Grund |
|---|---|
| Node 22 `http`, TypeScript (Type Stripping, kein Build) | keine Abhängigkeiten, kleine Angriffsfläche |
| Serverseitig gerendertes HTML, natives CSS/JS | SEO, Ladezeit, kein Framework-Lock-in |
| `node:sqlite` hinter Repository-Schnittstelle | lokal lauffähig, später gegen PostgreSQL tauschbar |
| Versionierte HTTP-API `/api/v1` | dieselbe Schnittstelle für Website, OS und App |
| Domänenlogik in `src/core`, `src/modules` | keine Geschäftslogik nur im Frontend |

## Reihenfolge

1. Agentic-Coding-Grundlage (`docs/AGENTIC.md`), Assets (Wortmarke, Schriften, Bilder des Inhabers).
2. Core, Anfrage-Modul, Uploads, Persistenz, API.
3. Seite, Wizard, Slider, Rechtstexte-Gerüst.
4. Tests (Unit, Integration, Browser), Accessibility- und Performance-Messung.
5. Unabhängige Reviews, Korrekturen, Abschlussbericht.
