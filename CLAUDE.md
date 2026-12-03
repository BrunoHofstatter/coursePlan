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
- `src/engine/`: pure planning rules. No React, no storage, no `Date.now()` inside rules: pass "today" in. Every rule has tests.
  - `semesters.ts`: semester labels and dates (which semesters are open or over).
  - `curriculum.ts`: lookups built once from a curriculum (order, dependents, alternatives, credits needed).
  - `rules.ts`: a `PlanContext` (curriculum + done courses + one plan) and every rule on it: prerequisites, credit requirements, offering terms, etapa, warnings, rows for the semester view, plan summary.
  - `plans.ts`: pure operations on plans and app data (plan/unplan, create, duplicate, end of semester).
  - `autoplan.ts`: the auto-plan. A greedy scheduler (longest remaining chain first, cap, locked semesters, fixed courses never move), the lower limits, and the option cards (fastest, balanced, +1 semester).
  - `slack.ts`: slack per course, measured by re-running the scheduler with the course held back.
- `src/storage/`: localStorage and backup files. Saved data carries `schemaVersion` and `curriculumVersion`; `parseSaved` validates, migrates and cleans anything loaded or imported. Each schema version that an older open tab could overwrite gets its own key (`planejador-semestres:v2`); older keys are only read once to migrate, never written or deleted.
- `src/ui/`: React. `state.ts` (reducer + persistence), `text.ts` (Portuguese wording for engine results), `curriculum.ts` (the curriculum index, React-free so the worker can use it), `slack.ts` (slack seen from a semester, and its wording), `useSlack.ts` + `slack.worker.ts` (slack computed in a Web Worker so taps never wait; computed directly in tests), `components/`, `screens/` (the four tabs), `sheets/` (course, plans, auto-plan, end of semester). `src/App.tsx` wires them together.
- UI components never reimplement a rule: they call the engine and format the result.
- `src/index.css`: design tokens from `docs/ui.md` in Tailwind's `@theme`, then component classes ported from the reference mockup (same class names). Reuse those classes; use Tailwind utilities for one-off layout.
- Tests: engine and storage tests run in Node; `src/App.test.tsx` runs smoke tests of the main flows in jsdom.

## Conventions

- All UI text is in Brazilian Portuguese. Code, identifiers and comments are in English.
- Mobile-first: design and check every screen at phone width (~375px) before desktop.
- Colours, fonts, radii and status styles come from the tokens in `docs/ui.md`. No raw hex values in components, and status is never shown by colour alone.
- Saved data carries a schema version and the curriculum version. Any change to the saved shape needs a migration, because real users keep data in their browsers.
- Credit requirements always use official credits. `classCredits` is only for the auto-plan's "effective credits" cap option.
- After launch, work on short-lived feature branches and merge into `main` with a PR, because `main` is what's live.

## Data notes

- Estágio and TCC have no official course code. Their `code` (`ESTAGIO`, `TCC`) is an internal id flagged `noOfficialCode`; never show it in the UI.
