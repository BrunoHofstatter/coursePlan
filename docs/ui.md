# UI guide: "Usina", Noturno palette

Dec 3, 2026 · chosen by Bruno

This is the visual style and component guide for the app. `docs/design-decisions.md` says *what* the app does; this file says *how it looks and feels*. If they disagree, `design-decisions.md` wins and you ask Bruno.

**Reference mockup:** `public/ui-options/opus-5-5-b-noturno.html` (live at `https://brunohofstatter.github.io/coursePlan/ui-options/opus-5-5-b-noturno.html`). It's one self-contained HTML file with every screen, real curriculum data and working interactions. When this guide is unclear, open it on a phone and copy what it does. Its CSS is the exact source for every value below.

## The idea

A warm, tactile energy dashboard that is dark by default. It has low density and big touch targets, so one thing is in focus at a time.

- **Big hero card per semester.** The numbers that matter (credits, etapa after the semester, campus split) are large and at the top.
- **Chunky course cards.** You plan with one tap on a round button, and you open a course's details by tapping the card.
- **Slack is a battery.** Four cells, emptied as a course gets closer to crítica. Crítica has its own orange chip with a lightning bolt.
- **The overview is a bar chart of blocks.** Each course is a block whose height is its credits, so heavy and light semesters stand out.
- **Status is never colour alone.** Every state also has an icon, a fill or border style, and a text label (see [Status encoding](#status-encoding)).

## Foundations

### Colour tokens

Dark only (`color-scheme: dark`). Components use these tokens, never raw hex values. In Tailwind v4, declare them in `@theme` (e.g. `--color-bg: #101319;`) so they become utilities like `bg-bg`, `text-ink` and `border-pri`.

| Token | Value | Use |
|---|---|---|
| `bg` | `#101319` | Page background, chip background inside cards, sheet background |
| `card` | `#1a1f28` | Cards, stat boxes, list rows |
| `ink` | `#edf1f7` | Main text; outline of the "+" button and secondary buttons |
| `ink2` | `#aab3c2` | Secondary text, reasons, leads |
| `mute` | `#7a8495` | Hints, counts, small labels. Low contrast on `card`: never for anything the user must read to act |
| `line` | `#2a313d` | Hairlines, switch track (off), empty-state dashes |
| `pri` | `#3dd6b5` | **Planned**: card border, labels, check button, slack chip text, current semester in overview, switch (on), toast |
| `pri-soft` | `#143a34` | Planned card tint, slack chip background, "No plano" banner |
| `on-pri` | `#05201b` | Text and icons on `pri` |
| `hero1` → `hero2` | `#11554c` → `#0a2d2b` | Hero card gradient (160°) |
| `on-hero` | `#ffffff` | Text on the hero. Hero sub-boxes use `rgba(255,255,255,.1)` |
| `gauge` / `sun` | `#facc15` | **Warning** and highlight: credit gauge, active nav item, etapa-up chip, done check, current semester pip |
| `sun-2` | `#d4ad12` | Second stripe of warning hatching |
| `sun-soft` | `#2c2712` | Warning card / banner background |
| `sun-ink` | `#fbd97a` | Warning text on `sun-soft` |
| `on-sun` | `#15130a` | Text and icons on `sun` |
| `hot` | `#ff6b4a` | **Crítica** and missing prerequisites |
| `on-hot` | `#1f0a05` | Text and icons on `hot` (white fails contrast here) |
| `hot-soft` | `#3a1d17` | Missing-prerequisite rows, crítica slack card |
| `solid` / `on-solid` / `on-solid-mute` | `#242b37` / `#edf1f7` / `#9aa4b5` | Raised dark surfaces: credits pill, done-credits hero, graduation card, summary "Formatura" box |
| `cta` / `on-cta` | `#3dd6b5` / `#05201b` | Primary buttons ("Planejar em…", "Mover para…", "Marcar etapa inteira") |
| `done-bg` / `done-line` / `on-done` / `on-done-mute` | `#163f38` / `#3dd6b5` / `#edf1f7` / `#9fd8cb` | **Done** tiles and the "Feita" banner |
| `nav-bg` / `nav-fg` | `#1f2530` / `#8f99aa` | Bottom nav bar and its inactive items |
| `locked-bg` / `locked-line` / `locked-chip` | `#14181f` / `#323b49` / `rgba(255,255,255,.05)` | **Locked** cards; `locked-line` also for the sheet grab handle |
| `hatch` | `rgba(255,255,255,.03)` | Diagonal stripes on locked cards (135°, 6px on / 6px off) |
| `tape` | `#0b0d11` | Dark stripe of the warning "tape" |
| `scrim` | `rgba(0,0,0,.6)` | Behind the bottom sheet |
| `shadow` | `0 1px 0 rgba(255,255,255,.03), 0 10px 24px -16px rgba(0,0,0,.8)` | Cards, pills, stat boxes |
| `desk1` / `desk2` | `#12302c` / `#2a2410` | Desktop-only background glows (see [Layout](#layout)) |
| `top-bg` | `rgba(16,19,25,.92)` | Sticky header on desktop (≥1000px) |

**Etapa colours.** These are used only for overview blocks and their legend, with `on-blk` `#15130a` text:

| E1 | E2 | E3 | E4 | E5 | E6 | E7 | E8 | E9 | E10 |
|---|---|---|---|---|---|---|---|---|---|
| `#e8b4a0` | `#efbf86` | `#f2cf6b` | `#dcd77a` | `#b6d98a` | `#8fd1ae` | `#7fcbd0` | `#93b0e6` | `#b39de0` | `#dc9fc8` |

Colour roles are fixed: **mint = planned, yellow = warning, orange-red = crítica / missing**. Don't reuse these colours for unrelated decoration.

### Typography

Two Google Fonts: **Bricolage Grotesque** (display: 500, 700, 800) and **Figtree** (body: 400–700). Fallback is `system-ui, sans-serif`. Body text is 15px with line-height 1.35.

| Role | Font | Size / weight | Example |
|---|---|---|---|
| Hero semester | Bricolage | 52px / 800, letter-spacing −0.03em | `2027/1` |
| Big numbers | Bricolage | 46px / 800 (done credits), 28px (gauge) | `60 de 230` |
| Screen title | Bricolage | 28px / 800 | `1 coisa para ajeitar` |
| Sheet title | Bricolage | 26px / 700 | `Termodinâmica A` |
| Section heading | Bricolage | 19px / 700, with a count in Figtree 13px / 600 `mute` | `Disponíveis 1` |
| Course name on card | Figtree | 16px / 600 | |
| Lead / body | Figtree | 14–15px / 400, `ink2` | |
| Chip | Figtree | 12px / 600 | `6 créditos` |
| Status label | Figtree | 11px / 700, uppercase, letter-spacing .06em | `NO PLANO` |
| Nav label | Figtree | 11.5px / 600 | `Semestre` |

Use Bricolage for numbers and headings only. Never use it for running text.

### Shape, spacing, elevation

- **Radius:** cards 20px; hero, done-credits hero and bottom-sheet top corners 28px; stat boxes and tiles 14–16px; chips, pills, buttons and the nav are fully round (999px); overview blocks 8px.
- **Spacing:** 16px page gutter. 10px between cards, 6px between chips, 22px above section headings, 8px between tiles.
- **Touch targets:** at least 44px. The plan button is 48px round, the hero prev/next buttons 46px, nav items fill a quarter of the bar.
- **Elevation:** one shadow (`shadow` token). Locked cards have no shadow, because they're flat and inactive.

### Icons

Simple line icons on a 24px viewBox with round caps, stroke 2–3. The mockup's icons are hand-drawn copies of Lucide's, so `lucide-react` is a fine source:

check, plus, lock, zap (crítica), triangle-alert (warning), map-pin (campus), chevron-left / chevron-right, x, calendar (Semestre tab), chart-column (Caminho tab), circle-check (Feitas tab), graduation-cap.

### Motion

Keep motion short and functional, and turn it off under `prefers-reduced-motion`.

- Bottom sheet: slides up in 260ms, `cubic-bezier(.2,.8,.2,1)`; the scrim fades in 200ms.
- Switch knob, toast: 150–200ms.
- No animation on list changes or page switches.

## Layout

- **Mobile-first column:** on phones (under 700px), max width 460px, centred, 16px gutters. Leave 110px of bottom padding so the floating nav never covers content.
- **Top bar** (not sticky): a plan picker pill on the left ("⚡ Plano principal ▾", with the bolt in a `sun` circle) and the total credits done on the right ("60 cr feitos", a `solid` pill). Total credits done is always visible (design-decisions).
- **Bottom nav:** floating, 14px above the bottom (plus the safe area), max 428px wide, radius 26px, `nav-bg`. It has four tabs: **Semestre, Caminho, Feitas, Avisos**. The active tab is a `sun` pill with `on-sun` text. The Avisos tab shows a `hot` count badge when there are warnings.
- **Wider screens** use two extra breakpoints. Their rules live only in `min-width` media queries at the end of `src/index.css`, so the phone layout never changes. Check any change at 375px as well as on desktop.
- **Tablet (≥700px):** the page widens to at most 1120px, centred, with 24px gutters. The bottom nav still floats at the bottom. Two soft radial glows (`desk1` top-left, `desk2` bottom-right) sit on the background.
  - Semestre stays one column, centred, at most 600px wide. The "Deslize para os lados" hint is hidden.
  - Caminho: towers are 140px wide, and the summary boxes have a fixed width instead of stretching.
  - Feitas: the milestone boxes fill one row, and tiles are in 3 columns.
  - Avisos: warning cards flow into 2 balanced columns (CSS columns, at least 400px each), so there are no gaps under short cards.
  - Leads are capped at 68 characters per line.
- **Desktop (≥1000px):**
  - The **top bar becomes a sticky header** (`top-bg` background, extended to the window edges). The nav moves into its centre as a horizontal pill bar, with an icon and label side by side and the Avisos badge after the label. The plan pill stays on the left and the credits pill on the right. The nav keeps the same `nav-bg` bar and `sun` active pill.
  - **Semestre has two columns:** a 360px sticky side column with the hero, the warning strip and the "Mostrar todas" row, and on the right the course lists, with cards in a grid of at least 300px per card (2 across at full width).
  - **Feitas** shows etapas two side by side, with 3 tiles per row in each.
  - The toast sits 28px from the bottom, since there is no bottom nav.
- Bottom sheets keep their 460px width on every screen size.

## Status encoding

Every course state has a colour, a shape or icon, and a word. Use all three.

| State | Container | Button / mark | Label text |
|---|---|---|---|
| **Done** | `done-bg` fill, `done-line` border | `sun` circle with a check | "Feita" |
| **Planned** (this semester) | `pri` 2px border, `pri-soft` → `card` horizontal gradient | Filled `pri` round button with a check | "✓ NO PLANO" |
| **Available** | Plain `card`, shadow | Outlined round button with "+", 2px `ink` border | "DISPONÍVEL" |
| **Locked** | `locked-bg` with diagonal `hatch` stripes, 2px **dashed** `locked-line` border, no shadow, name in `ink2` | Dashed round button with a lock, disabled | "🔒 BLOQUEADA" plus the reason on its own line with a lock icon |
| **Warning** | `sun-soft` fill, 2px `sun` border | `cta`-filled round button with a check (still planned) | "⚠ NO PLANO, COM AVISO" plus the reason in `sun-ink`, bold |
| **Crítica** (slack 0) | (chip, not a container) | `hot` chip with a zap icon | "Crítica" |
| **Slack n > 0** | (chip) | `pri-soft` chip with a mini battery of n of 4 cells filled (4+ shows full) | "pode adiar n sem." |
| **Planned in another semester** | (chip) | Transparent chip with a dashed `mute` border | "está em 2027/2" |

In the overview, a block with a warning gets `sun` / `sun-2` diagonal stripes, an `ink` outline and a "⚠" before its name. A crítica block gets a small `hot` circle with a zap in its corner.

## Components

### Hero card (semester view)

A `hero1` → `hero2` gradient with radius 28px, a big soft shadow and a faint yellow glow in the top-right corner.

1. **Top row:** a round prev button (46px, translucent white), the centre block, and a round next button. The centre block holds "SEMESTRE" (12px uppercase, 75% opacity), the semester in 52px Bricolage, and pips: one per plan semester, with the current one a wider `sun` pill. Disabled buttons drop to 30% opacity.
2. **Stats row:**
   - On the left, a **credit gauge**: 92px ring, 9px stroke. The track is `rgba(255,255,255,.16)` and the arc is `gauge`, filled as credits / 30. The number goes in the middle with "créditos" under it.
   - On the right, two stacked translucent boxes.
   - **Ao concluir:** "Etapa 4" plus a chip. If the etapa goes up, the chip is `sun` and says "sobe da 3 ↑". Otherwise it's translucent and says "continua". The final semester shows "Formatura".
   - **Campus:** "2 no Vale, 2 no Centro" (omit a side that's zero) and a split bar under it. Vale is solid white, Centro is white hatched, so the two sides differ without colour.

Swiping left or right on the semester view (more than 70px, mostly horizontal) moves to the next or previous semester.

### Warning strip

A full-width button under the hero, shown whenever the plan has warnings. It has a `sun-soft` background, a 2px `sun` border, radius 16px, a `sun` circle with a triangle icon, and text like "Uma disciplina do plano perdeu um pré-requisito →". Tapping it opens Avisos.

### Course card

`[ body (tap → course sheet) | round button (tap → plan / unplan) ]`

- The body holds the status label, the course name, and a chip row: "6 créditos", "Etapa 3", "📍 Vale", then the slack chip and an optional "está em…" chip. Locked and warning cards add a reason line under the chips.
- Estágio and TCC have no campus chip.
- The round button is 48px with 10px right margin. Its look follows [Status encoding](#status-encoding).
- Every round button needs an `aria-label` ("Planejar Física IV-C em 2027/1", "Tirar … de 2027/1") and `aria-pressed`.

Order on the semester view:

1. **"Neste semestre · N · X cr"**: the planned courses, including any with warnings.
2. **"Disponíveis · N"**
3. **"Bloqueadas · N · ordem do currículo"**: only when "Mostrar todas" is on. Otherwise a centred `mute` footnote says how many are hidden.

Empty sections show a dashed placeholder card ("Nada planejado ainda. Escolha abaixo.").

### "Mostrar todas" switch

A row above the lists: a `mute` hint on the left ("Toque no + para planejar") and the switch on the right. The switch is a 48×28 track: `line` when off, `pri` when on, with a white knob and the label "Mostrar todas". Use a button with `aria-pressed`.

### Battery (slack)

Slack is shown **from the semester being looked at**: on a course card in 2027/1 it's how many semesters the course could still slip if taken in 2027/1. It appears on planned and available cards (not locked ones), in the course sheet's Folga card, and as the `hot` zap marker on crítica blocks in Caminho. Above 4 it reads "pode adiar 4+ sem.". When the plan isn't complete, the Folga card says slack is measured as if the rest were filled in by the auto-plan.


Four cells inside a rounded outline with a small terminal, drawn in `currentColor`. Empty cells are at 15–18% opacity.

- In a chip, the battery is about 12px tall.
- In the course sheet it's 40px tall, in `pri` (or `hot` when crítica).
- Crítica shows an empty battery in the sheet and the zap chip on cards.

### Bottom sheet (course sheet)

The course sheet opens from any course anywhere. It's a bottom sheet: full width up to 460px, max 90vh, scrolls inside, `bg` background, 28px top corners, over a `scrim`. A sticky grab handle (40×5, `locked-line`) sits at the top with a round close button (36px, `card`) on the right. Esc, the close button and tapping the scrim all close it. The sheet is a `dialog` with `aria-modal` and keeps focus inside while open.

Contents, top to bottom:

1. **Code**, 12px / 700 `mute`. Omit it for Estágio and TCC; never show the internal ids `ESTAGIO` / `TCC`.
2. **Name** in 26px Bricolage.
3. **Four stat boxes:** Créditos, Etapa, Campus, Oferta ("sempre" or "/1"). Estágio and TCC show their hours next to the 0 credits.
4. **Status banner:** an icon circle plus text, styled per state. Done uses `done-bg`; planned uses `pri-soft`; available uses `card` with an `ink` border; locked uses dashed `locked-bg`; warning uses `sun-soft` with a `sun` border. The text names the semester and, for locked or warning, the reason.
5. **Folga:** a card with the big battery and the plain-words sentence: "Pode adiar 2 semestres sem atrasar a formatura." or "Crítica: atrasar atrasa a formatura." Add a short explanation under it, e.g. "Dá para empurrar até 2028/2 sem mudar a data de formatura." This card uses `hot-soft` when crítica.
6. **Pré-requisitos "para 2027/2":** one row per requirement.
   - Met: a `pri` circle with a check, plus where it comes from ("Feita", "No plano em 2027/1").
   - Missing: a `hot-soft` row with an outlined `hot` circle with an x, plus "Falta · No mesmo semestre (2027/2)".
   - Credit requirements and offering-term rules are rows too ("62 créditos obrigatórios antes · Você terá 60 em 2027/1").
   - Rows for courses are tappable and open that course.
7. **"O que ela libera N":** direct unlocks as `card` chips, then "E depois, em cadeia:" with smaller outlined chips. All are tappable.
8. **CTA row:** round pill buttons, 15px / 700. Primary is `cta`, secondary is outlined in `ink`. Examples: "Planejar em 2027/1", "Tirar de 2027/2" + "Ir para 2027/2", "Editar em Feitas". A locked course shows a disabled "Bloqueada em 2027/1".

### Overview ("Caminho")

1. **Summary row:** three boxes for Semestres, Média ("24 cr") and **Formatura\*** (in a `solid` box).
2. **Towers:** a horizontal scroll with scroll-snap and 128px columns. Each tower has:
   - A header button with the semester (20px Bricolage 800) and credits. The current semester's header is filled `pri`. Tapping the header opens that semester.
   - Blocks stacked from the bottom, 3px apart. Each block's height is `max(26px, credits × 7px)` and its colour is its etapa colour. It shows the short name and the credits. Tapping a block opens the course sheet.
   - A footer chip: "→ etapa 5", in `sun` when the etapa goes up.
3. **Graduation card:** the last item in the scroll (170px, `solid`). It has a graduation-cap icon, "Formatura prevista", the semester in 34px, and **always** the note "Estimativa que conta só as disciplinas obrigatórias. Eletivas não entram na conta." If the plan is incomplete, show "Plano incompleto · faltam N" instead.
4. **Legend** under the scroll: what height, colour, zap and stripes mean, plus the E1–E10 colour chips.

### Done courses ("Feitas")

1. **Credits hero** (`solid`, 28px radius):
   - "Créditos obrigatórios feitos", then "60 de 230" in Bricolage.
   - A 14px progress bar in `sun` on translucent white, with tick marks at 62, 120, 160, 165 and 180.
   - Under it, a 2-column grid of milestone boxes: "62 · Eng. Econômica · faltam 2". A milestone that's been reached turns `sun` and says "✓ liberado".
2. **Lead:** "Toque em tudo o que você já passou. Vale para todos os planos e dá para mudar depois."
3. **Per etapa:**
   - A header with "Etapa 1" (19px Bricolage), "6 de 6 feitas", and a pill button on the right. It reads "Marcar etapa inteira" (`cta`), or "Desmarcar etapa" (outlined) when the whole etapa is done.
   - A **2-column grid of tiles**, at least 92px tall. Each tile has a check circle, the full name, and "6 cr · MAT01353" (no code for Estágio and TCC).
   - Done tiles use the done style and prefix "Feita ·". Not-done tiles are `card` with a `line` border and an empty `mute` circle.
   - Etapa 10 adds "Segurança do Trabalho: basta uma das duas."

### Plan warnings ("Avisos")

- **Title:** "1 coisa para ajeitar" / "N coisas para ajeitar".
- **Lead:** "Quando uma disciplina perde um pré-requisito, ela fica marcada com o motivo. Nada é apagado sem você mandar."
- **Warning card:** `sun-soft` fill, 2px `ink` border, 24px radius, with a 12px **tape** strip at the top (135° stripes, `tape` / `sun`, 10px each). Inside it:
  - "⚠ AVISO · 2027/2"
  - The course name in 22px Bricolage
  - The reason in `sun-ink`
  - **A cause diagram:** the missing prerequisites as dashed `sun` boxes (short name + semester), then "→", then the affected course. Under it, a line like "Pré-requisitos têm que vir num semestre anterior. Em 2028/1 já dá."
  - **Actions:** "Mover para 2028/1" (`cta`, shown only when the engine finds a valid semester) and "Ver disciplina" (outlined).
- **No warnings:** a `pri-soft` card with a check-circle icon: "Todas as disciplinas planejadas têm os pré-requisitos em dia."

### Auto-plan sheet

Opened from a **"⚡ Plano automático"** `cta` pill under the summary boxes on Caminho, with a `mute` hint beside it ("Completa o plano com as 23 que faltam."). Hidden once everything is done. It's a bottom sheet like the others.

1. **Title and lead:** "Plano automático"; the lead says nothing the student placed will move and that choosing an option creates a new plan.
2. **"Ajustes · salvos neste plano"** in a `formcard`. Rows (`setrow`) have a bold label, a small `ink2` explanation and the control on the right:
   - "Créditos por semestre" with a **stepper**: two 44px round outlined buttons (−/+) around the value in 20px Bricolage.
   - "Maximizar ordenamento" and "Créditos efetivos" with the standard switch.
   - A `mini` button "Ajustar semestres" expands one row per semester: the label in Bricolage, a "Travar"/"Travado" `mini` toggle (`sun` fill when locked, lock icon, `aria-pressed`) and a stepper for that semester's cap, whose value is `mute` while it just follows the plan's cap.
3. **"Opções"** (shows "calculando…" in the heading count while the cards catch up with a change). One card per option, as a button: Bricolage title, an "até N cr" chip, "Formatura **2030/1*** · 7 semestres", a one-line description, and a row of **mini bars**: one `pri` bar per semester, height ∝ credits, credits above and "E4" (etapa after it) below. With Maximizar ordenamento on, the fastest card adds a `hot` chip "+1 semestre pelo ordenamento" or a `pri-soft` chip "Ordenamento sem custo".
4. **Preview** (tapping a card): "← Voltar às opções", the option title, then one small card per semester with credits, "→ etapa N" and the courses as chips. Courses the student had placed have a dashed border; added ones are plain. A name field (default "Plano principal · Mais rápido") and the primary "Salvar como plano novo".
5. If the settings make the plan impossible, an `empty` card says so and suggests unlocking a semester or raising the cap.

### Toast

A short confirmation after every plan change, e.g. "Termodinâmica A no plano de 2027/1" or "Física IV no plano de 2027/1 (saiu de 2027/2)". It's a `pri` pill with `on-pri` text, 92px from the bottom, shown for about 1.8 seconds, with `role="status"`.

## Writing

- All UI text is in Brazilian Portuguese, short and plain. Address the student as "você".
- Use the wording from `design-decisions.md` and the mockup: "Ao concluir: etapa X", "mostrar todas", "Falta: Circuitos Elétricos I-C", "Precisa de 120 créditos (você terá 98)", "pode adiar 2 sem.", "Crítica: atrasar atrasa a formatura.", "Marcar etapa inteira".
- Semesters are always written `2027/1`. Credits are "6 créditos" in chips and "cr" in tight spots ("22 cr", "60 cr feitos").
- Use full official course names in lists, sheets and reasons. Short names ("Circuitos I", "Mat. Aplicada II") are only for tight spots: overview blocks, unlock-chain chips, toasts, the warning diagram. Short names belong in the curriculum data, not hard-coded in components.

## Accessibility checklist

- Every icon-only button has an `aria-label`. Toggles use `aria-pressed`. The active nav tab has `aria-current="page"`.
- Focus ring: a 3px `sun` outline with 2px offset, on `:focus-visible`.
- Text contrast is at least 4.5:1. Use `ink2` rather than `mute` for anything the user needs to read. Text on `hot` uses `on-hot`, not white.
- Status is never colour alone (see [Status encoding](#status-encoding)).
- Check every screen at 375px wide first.

## Not decided yet

- **Light theme:** the Índigo palette (`public/ui-options/opus-5-5-b-indigo.html`) uses the same tokens and is the candidate if a light mode is wanted later. Its token values are in that file's `:root` block.
- **Desktop sheets:** the course and plans sheets are still bottom sheets on desktop. A centred dialog or a side panel may fit better there.
- **Not mocked yet:** the plans list, compare plans, the flowchart, the progress screen, the end-of-semester prompt and export/import. Build them from the components above, and ask Bruno before inventing a new pattern.
