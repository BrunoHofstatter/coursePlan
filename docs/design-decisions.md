# Planejador de Semestres — Engenharia de Energia UFRGS: Design Decisions

Dec 2, 2026 · @Bruno da Silva Hofstatter

## Context

A free website where Engenharia de Energia students at UFRGS mark the courses they've done, plan their next semesters, and let an auto-planner suggest paths to graduation. It's built by Bruno for himself and his classmates.

- **Why:** the official curriculum is a list of etapas, but real paths differ. For example, Estatística (Etapa 3) was taken in Bruno's second semester. Students currently work out prerequisites, credit requirements and ordenamento by hand.
- **Users:** Energia students, mostly on phones. Design mobile-first, because mobile is where the UI problems show up.
- **Language:** all UI in Brazilian Portuguese.
- **Hosting:** a static site on GitHub Pages, no custom domain, no backend, no accounts. This is the same kind of setup as Jogando com Lógica.
- **How it gets built:** this doc captures design decisions only, not technical choices. An AI coding agent (t3code) implements it, and Bruno makes the product decisions.

## Scope

Version 1 covers one degree, mandatory courses only, with the auto-planner included.

|  | Decision |
| --- | --- |
| **In v1** | Engenharia de Energia only; all mandatory courses (Etapas 1–10, including Estágio, TCC and the Segurança do Trabalho alternative pair); done courses; multiple plans; semester view; overview; course sheet; interactive flowchart; progress and credits; etapa / ordenamento per semester; plan warnings; slack per course; auto-plan; campus tags; export, import and share link |
| **Maybe later** | Other UFRGS degrees (keep the curriculum data generic so a second degree is just new data); elective courses; "what if I fail X" mode; a "risky course" marker; app name |
| **Not now** | Workload / difficulty warnings; a minimum credits per semester setting; personal notes on courses; an "in progress" course state |
| **Out of scope, ever** | Class times and timetable clashes (horários) |

The graduation estimate only counts mandatory courses, since electives are left out. The app must say this clearly wherever it shows a graduation semester.

## Core concepts and rules

Done courses are set once and shared by every plan. Each plan is a separate, editable future built on top of them.

**Done courses**

- The first thing a new user does is mark every course they've already passed.
- There is no "in progress" state. Courses you're taking now go in the plan's first semester, which is the current semester.
- Done courses are global, not per plan. Changing them updates every plan, and any plan that breaks shows warnings.
- Marking a course done takes it out of every plan (it can't be both done and planned). A toast says so.

**Plans**

- A user can have several plans. They can create, rename, duplicate and delete them.
- Every plan starts at a semester the user chooses, labelled with real dates (2027/1, 2027/2, …).
- **Plans grow automatically.** There's always one empty semester after the last one with courses. Planning something there creates the next empty one, and empty semesters at the end disappear on their own. There's no "add semester" button. The semester view can also step up to 4 empty semesters past the last one, so a student can leave a gap (exchange, a semester off) or reach a once-a-year course's next offering.
- A first visit creates one empty plan, "Plano principal", starting at the first open semester, and opens on the done-courses screen.
- **Start-semester options drop past semesters automatically.** From August 1, that year's /1 is no longer offered. From January 1, the previous year's /2 is no longer offered. On 2 Dec 2026 the first option is 2026/2, and from 1 Jan 2027 it's 2027/1.
- **When a semester ends,** a dismissible banner on the semester screen offers: "2026/2 terminou — marcar disciplinas feitas?". Tapping it opens the confirmation sheet, which names the active plan (and lets the user switch which plan they actually followed if several had courses in that semester). Confirmed courses become done, and that semester is removed from the plans. The user unchecks any course they failed, and the plan warnings take over from there.
  - The sheet lists the chosen plan's courses for that semester, pre-checked, plus any other courses that other plans had there, unchecked, and summarizes approved vs. to-replan counts before confirming. Confirming with zero courses approved asks for a second tap. Confirming removes the semester from every plan. Courses that weren't confirmed simply go back to unplanned.
  - "Lembrar depois" snoozes the banner for 7 days (saved on the device), while keeping an "Encerrar 2026/2" entry reachable if the user wants to resolve it sooner. A finished semester with no courses in any plan is dropped without asking.
- **Semester numbering:** an optional student-level setting lets the user indicate which semester of the degree they entered (e.g. "Qual semestre é 2026/2?"), labelling every semester across all plans as "4º sem · 2026/2", "5º sem · 2027/1", etc. When unset, semesters are numbered relative to the plan ("1º sem", "2º sem", …).
- **Undo:** every state-changing action (marking/unmarking done, planning/unplanning/moving, applying an auto-plan, closing a semester) shows a toast with a "Desfazer" button that restores the previous state across all plans. Unmarking a full etapa asks for confirmation first.
- The planner assumes every planned course is passed when it checks later semesters.

**Prerequisites**

- A course can be taken once all its prerequisite courses are done or planned in an earlier semester. A course can't be taken in the same semester as its prerequisite.
- **Credit requirements** (Eng. Econômica 62, the Segurança pair 120, Estágio 160, Gestão Ambiental 165, Pré-TCC 180) count official mandatory credits from courses done or planned in earlier semesters.
- Course offering frequency is enforced: a course offered only once a year can only be planned in those semesters. Which courses those are is listed under Data still needed.

**Credits**

- Total credits done is always visible.
- Each semester shows its own credit total.
- **Effective credits option:** Projeto Integrador I, II and III are officially 8 credits but have only 2 credits of class. An option counts them as 2. This affects **only the auto-plan's credit cap**. Credit requirements always use the official numbers.

**Etapa and ordenamento**

- The student's etapa is the lowest etapa that still has a mandatory course not done. All of Etapas 1–2 done means Etapa 3, even with some Etapa 3+ courses done early.
- For Etapa 10, one course from the Segurança do Trabalho pair is enough.
- Each semester card shows "Ao concluir: etapa X", saying whether the student goes up or stays.
- Etapa is the first ordenamento criterion and the only one shown. The other criteria depend on grades relative to other students, so they can't be calculated.

**Alternatives (Segurança do Trabalho)**

- ENG03055 and MED05011 count as "one of the two". Marking either one as done or planned satisfies the requirement, and the other drops out of lists.

**Campus**

- Every course has a campus tag (Vale or Centro). Bruno or the agent fills these in.

**Curriculum versioning**

- Curriculum data carries a version. Plans and done courses record which version they use, so a future curriculum change doesn't break existing plans silently.
- The data model is generic (degree → version → courses), so another degree can be added later as data only.

## Features and screens

The main flow: mark done courses, create a plan, then fill it one semester at a time, with an overview and an auto-plan alongside.

**1. Done courses (setup)**

- Starts with a clear prompt explaining that only passed courses go here (in-progress courses belong in the current semester of the plan), plus a handoff button ("Pronto, planejar 2026/2 →").
- Total credits done (and done plus planned) is shown at the top, flagging pending Estágio/TCC when official credits reach 230. Credit-requirement milestones are not shown on this screen.
- The full curriculum grouped by etapa, with search by name/code and tap-to-mark tiles. Quick actions like "marcar etapa inteira" help; fully completed etapas collapse into a single expandable row, and "desmarcar etapa" asks for confirmation.

**2. Plans list**

- Lives in a bottom sheet opened from the plan pill in the top bar. No extra nav tab.
- Each plan card shows its name, start semester, and aligned boxes for graduation semester (or "Revisar N avisos" when broken), number of semesters, average credits and peak semester credits (`Máx`) for direct comparison.
- Actions: new plan (choose start semester), plus rename, duplicate and delete inside a compact menu per plan.
- Deleting asks for confirmation. The last plan can't be deleted.
- Student-level semester numbering and Export / import (showing backup date and plan names before replacing) live at the bottom of the same sheet.

**3. Semester view** (one semester of one plan)

- Header: semester number + label (tagged "Atual" on the current open term), credits planned, "Ao concluir: etapa X", and a campus summary ("3 no Vale, 2 no Centro", or "Sem aulas presenciais" when only Estágio/TCC). A compact sticky bar keeps semester and credits visible while scrolling.
- **Available courses** are listed by default. Each row shows credits (or hours for Estágio/TCC), etapa, campus and slack. Courses already planned in a later semester show a move action instead of a plain "+".
- A **"mostrar todas"** toggle sits at the bottom right after Available courses, paired with the count of hidden locked courses, to show locked courses greyed out in curriculum order.
- A locked course says why it's locked, for example "Falta: Circuitos I" or "Precisa de 120 créditos (você terá 98)".
- Tap to mark a course as planned for this semester. Move to the previous or next semester with buttons, tappable pips/picker, or an interactive horizontal swipe.

**4. Course sheet** (opens from any course, anywhere)

- Name, credits (or hours), official etapa, campus, and offering term **only when not offered every semester**.
- Status banner is shown only when non-obvious (warning, locked, done, or planned in another semester); omitted for normal available or planned-here courses.
- Section order: **Pré-requisitos** (with have/missing marks; tapping opens the prerequisite at its latest valid earlier semester) → **O que ela libera** (direct unlocks only; tapping opens at its earliest valid later semester) → **Folga** (explained in plain words, including when a semester is already past the slack limit or when warnings hide slack).
- Drilling into prerequisites or unlocks maintains an in-sheet back stack, and browser/phone Back closes sheets or pops one level cleanly.
- Sticky bottom CTA with a **"Mover para…"** semester picker for planned courses, earliest-valid-semester shortcut for locked courses, and an alternative swap action for Segurança do Trabalho.

**5. Overview** (the "bigger view")

- Every semester of the plan side by side, with semester number, planned courses, credits, the etapa reached, and the graduation semester at the end (or "Revisar N avisos" when the plan has warnings).
- On phones, semesters scroll sideways as columns and open on the active semester. No critical ⚡ badges on blocks, and no text legend (keep only the E1–E10 colour chips).

**6. Interactive flowchart**

- Rebuilt from scratch, covering all mandatory courses. The old image was missing courses.
- Colour shows each course's status from the done courses and the selected plan: done, planned (with its semester), available now, or locked. The plan can be switched.
- Tapping a course highlights its prerequisite chain and what it unlocks.

**7. Progress**

- Mandatory credits done (and done plus planned) live in the credits hero at the top of the done-courses screen ("Feitas"): a solid fill for done and a hatched fill for done plus the open plan. No separate screen.

**8. Plan warnings**

- If done courses change, or a course is moved so its prerequisites are no longer met, the affected courses are flagged with the reason. Nothing is deleted silently.
- A plan with warnings never displays a valid graduation date until resolved.
- Missing-prerequisite boxes on Avisos are tappable with direct recovery actions (plan earlier or inspect/mark done), and credit/offering-term warnings show actionable guidance too.
- Going over the credit cap while planning by hand is allowed. The cap only applies to the auto-plan.

**9. Saving and sharing**

- Everything is stored on the device (with PWA manifest + `navigator.storage.persist()` + gentle backup nudges to guard against iOS Safari eviction). There are no accounts.
- **Export / import** a file for backup or moving to another device. Importing replaces everything after a confirmation showing backup date and plan names, and explicitly warns if browser storage is blocked.
- **Share link:** a friend opens the plan read-only and can save a copy as one of their own plans.

**Build order note (Dec 3, 2026).** The first release (the core) has everything above except slack, the interactive flowchart and the share link. Slack needs the same minimum-graduation calculation as the auto-plan, so it ships with it. Until then, the graduation estimate is the plan's last semester once every mandatory course is placed, and "Plano incompleto · faltam N" before that.

## Auto-plan

The auto-plan fills the rest of a plan around what the user already chose and suggests a few paths to graduation. The student can **apply an option to the current plan** (protected by Undo) or **save it as a new plan**. Plans remember which courses were auto-added so the student can tweak settings and recalculate later around their manual placements.

**Inputs (set on the auto-plan screen)**

- **Credit cap per semester:** one default for the plan (for example 28) that the user can edit, plus optional overrides on individual semesters, such as a lighter semester for research or an internship.
- **Lock semesters:** pick semesters the auto-plan must not add anything to, for example "next semester is already final".
- **Último semestre só para Etapa 10** toggle (**on by default**): holds remaining Etapa 10 requirements (TCC, Estágio, Segurança do Trabalho) exclusively for the final semester, with no Etapa 1–9 courses sharing it.
- **Maximizar ordenamento** toggle (preserved across balanced and +1 semester options as well).
- **Effective credits** toggle, which counts the Projetos Integradores as 2 credits for the cap (and displays the cap unit consistently in bars and previews, noting official credits where they differ).

**Fixed rules**

- Courses the user placed by hand are never moved. The auto-plan only adds courses around them.
- Respects prerequisites, credit requirements, course offering semesters, the cap, and locked semesters.
- Estágio can share a semester with courses. Its 0 credits don't count toward the cap.
- TCC goes in the last semester of an auto-plan. In manual planning it can go anywhere it's allowed.
- One course of the Segurança pair is enough.

**Options shown as cards**

- **Mais rápido:** the fewest semesters to graduate.
- **Mais rápido, equilibrado:** the same graduation semester, with credits spread evenly instead of packed into the early semesters.
- **+1 semestre:** one extra semester with lighter loads.
- With **Maximizar ordenamento** on, the plan finishes the lowest incomplete etapa as early as possible, even if that costs a semester. The cards show that trade-off.
- Each card shows the graduation semester, credits per semester, and the etapa reached each semester. Tapping it opens a preview before the plan is saved.

**How the minimum is found**

- Two limits set it: the longest remaining prerequisite chain (for example, from 2027/1: Eq. Diferenciais II → Mat. Aplicada II → Circuitos II → Conv. I → Conv. II → Análise SEP → Planejamento), and remaining credits divided by the cap. Graduation is the later of the two.
- When more courses are available than the cap allows, courses with the longest chain still ahead of them get priority.
- **Algorithm (Dec 3, 2026):** a greedy heuristic, as Bruno chose; an exact search can come later if testing shows it's worth it. Ties between equally urgent courses are broken two ways (heavier first, most dependents first) and the shorter result wins. In a sweep of 400 random students (random progress, caps 18–32, both start terms) it reached the lower limit in about 80% of cases and was never more than one semester above it. Some of those cases may be where the limit itself can't be reached, so the real gap is at most that.

**Slack per course**

- For every remaining course: how many semesters it can be delayed without delaying graduation, measured against the plan's current graduation semester and cap.
- 0 = **crítica**. Shown on course rows and in the course sheet, so manual planning stays on track.
- **Built (Dec 3, 2026):** when the plan isn't complete, slack is measured against the fastest auto-plan completion of it. It's shown from the semester being looked at (a course seen in an earlier semester has more room). It's measured by re-running the auto-plan with the course held back, so the cap, credit requirements and once-a-year offerings all count.
- **Auto-plan settings are saved per plan** (cap, per-semester caps, locked semesters, the two toggles), keyed by semester so they survive a semester ending. Slack uses the same settings. A new plan made from an option keeps them.

## Data still needed

The agent should ask Bruno for these before or during implementation.

- [x] **Course offering semesters:** Intro à Eng. de Energia and Projeto Integrador I–III only in the term matching their etapa (odd → /1, even → /2). Everything else every semester.
- [x] **Campus tags:** Vale for Cálculo I–II, all Físicas, Química, Álgebra Linear, Intro à Programação, Eq. Diferenciais II, Cálculo Numérico, Mat. Aplicada II and Materiais Elétricos e Magnéticos. Everything else Centro. Estágio and TCC have no campus.
- [x] **Course codes for Estágio and TCC:** they have no official code. The app uses the internal ids `ESTAGIO` and `TCC` and shows no code for them. TCC is 45h.
- [x] **Full curriculum data:** the source is the UFRGS curriculum screenshots, Etapas 1–10, with codes, credits, hours and prerequisites. These are already transcribed in Bruno's "College / UFRGS — Persistent Context" doc (Curriculum tab).
- [ ] **App name:** to be decided later.
