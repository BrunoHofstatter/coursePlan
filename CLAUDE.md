# Planejador de Semestres — Engenharia de Energia UFRGS

A static website where Engenharia de Energia students at UFRGS mark the courses they've done, plan future semesters and (later) auto-plan a path to graduation. Built by Bruno (product decisions) with AI coding agents (implementation).

## Read first

- `docs/design-decisions.md`: what the app does and every product rule. It is the source of truth. If the code and the doc disagree, ask Bruno; don't silently pick one.
- `docs/ui.md`: visual style and component guide ("Usina" layout, Noturno dark palette). Read it before building or changing any UI. Its reference mockup is `public/ui-options/opus-5-5-b-noturno.html`; when the guide is unclear, match the mockup.

## Stack

- Vite + React + TypeScript, Tailwind CSS v4, Vitest.
- Static site on GitHub Pages at `https://brunohofstatter.github.io/coursePlan/`. No backend, no accounts. Everything is stored on the device.
- `.github/workflows/deploy.yml` tests, builds and deploys on every push to `main`.

## Commands

- `npm run dev`: local dev server
- `npm test`: run tests once (`npm run test:watch` to watch)
- `npm run build`: type-check and build into `dist/`
- `npm run lint`: oxlint

## Layout

- `src/data/`: curriculum data only. `types.ts` is the generic model (degree → version → courses); `energia.ts` is the Engenharia de Energia data. A new degree is a new data file, not new code.
- `src/engine/` (phase 2): pure planning rules (prerequisites, credit requirements, offering terms, alternatives, etapa, warnings, semester dates). No React, no storage, no `Date.now()` inside rules: pass "today" in. Every rule has tests.
- UI code goes elsewhere in `src/` and calls the engine. UI components never reimplement a rule.

## Conventions

- All UI text is in Brazilian Portuguese. Code, identifiers and comments are in English.
- Mobile-first: design and check every screen at phone width (~375px) before desktop.
- Colours, fonts, radii and status styles come from the tokens in `docs/ui.md`. No raw hex values in components, and status is never shown by colour alone.
- Saved data carries a schema version and the curriculum version. Any change to the saved shape needs a migration, because real users keep data in their browsers.
- Credit requirements always use official credits. `classCredits` is only for the auto-plan's "effective credits" cap option.
- After launch, work on short-lived feature branches and merge into `main` with a PR, because `main` is what's live.

## Data notes

- Estágio and TCC have no official course code. Their `code` (`ESTAGIO`, `TCC`) is an internal id flagged `noOfficialCode`; never show it in the UI.
