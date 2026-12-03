import type { Course, Term } from '../data/types'
import { getCourse, type CurriculumIndex } from './curriculum'
import { DEFAULT_PLAN_SETTINGS, type Plan } from './model'
import { trimPlan } from './plans'
import { checkCourse, createContext, hasAnywhere } from './rules'
import { addSemesters, semesterDiff, termOf } from './semesters'

// The auto-plan: fills a plan around the courses the student placed by hand.
//
// It's a greedy list scheduler. Semester by semester it adds every course that is allowed there
// (prerequisites, credit requirements, offering term), most urgent first, until the credit cap is
// reached. "Most urgent" = the longest chain of semesters still ahead of the course, so the critical
// path never waits. With no cap this is exactly as-soon-as-possible scheduling, which is optimal; with
// a cap it's a heuristic, checked in tests against the two lower limits from the design doc.

export const DEFAULT_CAP = DEFAULT_PLAN_SETTINGS.cap
/** Semesters the scheduler will try before giving up. */
const HORIZON = 30

export interface AutoPlanSettings {
  /** Credit cap per semester. */
  cap: number
  /** Per-semester caps, by semester index (e.g. a lighter semester for research). */
  capOverrides?: Record<number, number>
  /** Semester indexes the auto-plan must not add anything to. */
  locked?: number[]
  /** Finish the lowest incomplete etapa as early as possible, even if it costs a semester. */
  maximizeOrdenamento?: boolean
  /** Count courses at their class credits (Projetos Integradores as 2) for the cap only. */
  effectiveCredits?: boolean
}

/** The plan's saved settings (or the defaults) as scheduler settings, with semesters as indexes. */
export function settingsForPlan(plan: Plan): AutoPlanSettings {
  const saved = plan.settings ?? DEFAULT_PLAN_SETTINGS
  const capOverrides: Record<number, number> = {}
  for (const [semester, cap] of Object.entries(saved.capOverrides)) {
    const i = semesterDiff(plan.start, semester)
    if (i >= 0) capOverrides[i] = cap
  }
  return {
    cap: saved.cap,
    capOverrides,
    locked: saved.locked.map((s) => semesterDiff(plan.start, s)).filter((i) => i >= 0),
    maximizeOrdenamento: saved.maximizeOrdenamento,
    effectiveCredits: saved.effectiveCredits,
  }
}

export interface ScheduleOptions {
  /** Extra uniform cap on top of the settings (used to balance loads). */
  capLimit?: number
  /** Earliest semester index for some courses (used to measure slack). */
  notBefore?: ReadonlyMap<string, number>
  /** How to order courses that are equally urgent. */
  tieBreak?: TieBreak
}

/** Orders for equally urgent courses. `bestSchedule` tries them all and keeps the shortest result. */
export const TIE_BREAKS = ['heavier', 'dependents'] as const
export type TieBreak = (typeof TIE_BREAKS)[number]

export interface Schedule {
  /** Course codes per semester: the plan's own courses plus the added ones. Trailing empties trimmed. */
  semesters: string[][]
  /** False when some mandatory course couldn't be placed within the horizon. */
  complete: boolean
  /** Courses the scheduler added (not placed by the student). */
  added: Set<string>
}

/** Credits that count toward the cap. */
export function capCredits(course: Course, effective: boolean | undefined): number {
  return effective && course.classCredits !== undefined ? course.classCredits : course.credits
}

function nextTerm(t: Term): Term {
  return t === 1 ? 2 : 1
}

/**
 * Semesters needed from taking `code` in a semester of term `t` until every course that depends on
 * it is done, honouring once-a-year offerings. 1 for a course nothing depends on.
 */
export function chainLength(index: CurriculumIndex, code: string, t: Term, memo = new Map<string, number>()): number {
  const key = `${code}@${t}`
  const cached = memo.get(key)
  if (cached !== undefined) return cached
  let longest = 0
  for (const d of index.dependents.get(code) ?? []) {
    // The dependent can start next semester if it's offered then, otherwise a year later.
    const gap = d.offeredIn.includes(nextTerm(t)) ? 1 : 2
    const dTerm = gap === 1 ? nextTerm(t) : t
    longest = Math.max(longest, gap - 1 + chainLength(index, d.code, dTerm, memo))
  }
  memo.set(key, 1 + longest)
  return 1 + longest
}

/** Mandatory courses still to place: not done, not in the plan, one per uncovered alternative group. */
function coursesToPlace(index: CurriculumIndex, done: ReadonlySet<string>, plan: Plan): Course[] {
  const ctx = createContext(index, done, plan)
  const out: Course[] = []
  const groups = new Set<string>()
  for (const c of index.courses) {
    if (hasAnywhere(ctx, c.code)) continue
    const group = index.groupOf.get(c.code)
    if (group) {
      if (groups.has(group.id) || group.courses.some((code) => hasAnywhere(ctx, code))) continue
      groups.add(group.id)
    }
    out.push(c)
  }
  return out
}

/** Fills `plan` with the remaining mandatory courses. The plan's own courses never move. */
export function schedule(
  index: CurriculumIndex,
  done: Iterable<string>,
  plan: Plan,
  settings: AutoPlanSettings,
  options: ScheduleOptions = {},
): Schedule {
  const doneSet = new Set(done)
  const locked = new Set(settings.locked ?? [])
  const semesters = trimPlan(plan).semesters.map((s) => [...s])
  const lastFixed = semesters.length - 1
  const remaining = new Map(coursesToPlace(index, doneSet, plan).map((c) => [c.code, c]))
  const added = new Set<string>()
  const memo = new Map<string, number>()
  const weight = (c: Course) => capCredits(c, settings.effectiveCredits)
  const capAt = (i: number) => Math.min(settings.capOverrides?.[i] ?? settings.cap, options.capLimit ?? Infinity)

  for (let i = 0; i < HORIZON && remaining.size > 0; i++) {
    while (semesters.length <= i) semesters.push([])
    if (locked.has(i)) continue
    const ctx = createContext(index, doneSet, { ...plan, semesters })
    const term = termOf(addSemesters(plan.start, i))
    let load = semesters[i].reduce((sum, code) => sum + weight(getCourse(index, code)), 0)
    const cap = capAt(i)

    const allowed = (c: Course) =>
      (options.notBefore?.get(c.code) ?? 0) <= i && checkCourse(ctx, c.code, i).ok

    const candidates = [...remaining.values()].filter((c) => !c.mustBeLast && allowed(c))
    const urgency = (c: Course) => chainLength(index, c.code, term, memo)
    const dependents = (c: Course) => index.dependents.get(c.code)?.length ?? 0
    const tie = (a: Course, b: Course) => {
      // Heavier first packs semesters better and reaches credit requirements sooner.
      if ((options.tieBreak ?? 'heavier') === 'heavier') return weight(b) - weight(a) || dependents(b) - dependents(a)
      return dependents(b) - dependents(a)
    }
    candidates.sort(
      (a, b) =>
        (settings.maximizeOrdenamento ? a.etapa - b.etapa : 0) ||
        urgency(b) - urgency(a) ||
        tie(a, b) ||
        index.order.get(a.code)! - index.order.get(b.code)!,
    )
    for (const c of candidates) {
      const w = weight(c)
      // A course heavier than the cap still goes in an otherwise empty semester, so the plan can finish.
      if (load + w > cap && !(load === 0 && semesters[i].length === 0)) continue
      semesters[i].push(c.code)
      remaining.delete(c.code)
      added.add(c.code)
      load += w
    }

    // "Last" courses (TCC) go in once nothing else is left, in the final semester.
    const othersLeft = [...remaining.values()].some((c) => !c.mustBeLast)
    if (!othersLeft && i >= lastFixed) {
      for (const c of [...remaining.values()]) {
        if (!c.mustBeLast || !allowed(c)) continue
        semesters[i].push(c.code)
        remaining.delete(c.code)
        added.add(c.code)
      }
    }
  }

  return { semesters: trimPlan({ ...plan, semesters }).semesters, complete: remaining.size === 0, added }
}

/**
 * `schedule` with each tie-break order, keeping the shortest complete result (the first on a tie).
 * In a sweep of 400 random students this reached the lower limit in about 80% of cases and was never
 * more than one semester above it (where the limit itself may not be reachable).
 */
export function bestSchedule(
  index: CurriculumIndex,
  done: Iterable<string>,
  plan: Plan,
  settings: AutoPlanSettings,
  options: Omit<ScheduleOptions, 'tieBreak'> = {},
): Schedule {
  const doneSet = new Set(done)
  let best: Schedule | null = null
  for (const tieBreak of TIE_BREAKS) {
    const s = schedule(index, doneSet, plan, settings, { ...options, tieBreak })
    const better = !best || (s.complete && (!best.complete || s.semesters.length < best.semesters.length))
    if (better) best = s
  }
  return best!
}

export interface LowerBound {
  /** Semesters forced by prerequisite chains and offerings alone (no cap). */
  chain: number
  /** Semesters forced by credits left ÷ cap (ignoring overrides and locked semesters). */
  credits: number
}

/** The two limits that set the minimum (design doc → How the minimum is found), as semester counts. */
export function lowerBound(index: CurriculumIndex, done: Iterable<string>, plan: Plan, settings: AutoPlanSettings): LowerBound {
  const doneSet = new Set(done)
  const uncapped = schedule(index, doneSet, plan, { ...settings, cap: Infinity, capOverrides: undefined, locked: undefined })
  const ctx = createContext(index, doneSet, plan)
  let credits = 0
  for (const c of coursesToPlace(index, doneSet, plan)) credits += capCredits(c, settings.effectiveCredits)
  // Credits the student already planned count against the cap too.
  for (const codes of plan.semesters) for (const code of codes) {
    if (!ctx.done.has(code)) credits += capCredits(getCourse(index, code), settings.effectiveCredits)
  }
  return { chain: uncapped.semesters.length, credits: Math.ceil(credits / settings.cap) }
}

export type OptionKind = 'fastest' | 'balanced' | 'extra'

export interface AutoPlanOption {
  kind: OptionKind
  /** The filled plan (same id, name and start as the input; the UI saves it as a new plan). */
  plan: Plan
  /** Courses the auto-plan added. */
  added: Set<string>
  /** Index of the graduation semester (the last one). */
  graduation: number
  /** The biggest load in cap credits among semesters the auto-plan added to. */
  maxLoad: number
}

export interface AutoPlanResult {
  /** Option cards, in order: Mais rápido, Mais rápido equilibrado, +1 semestre. Duplicates removed. */
  options: AutoPlanOption[]
  /** False when not even the fastest attempt could place everything (e.g. too many locked semesters). */
  feasible: boolean
  lowerBound: LowerBound
  /**
   * With Maximizar ordenamento on: graduation index of the fastest plan without it, so the cards can
   * show what ordenamento costs. Undefined when the toggle is off.
   */
  graduationWithoutOrdenamento?: number
}

function toOption(kind: OptionKind, plan: Plan, s: Schedule, index: CurriculumIndex, settings: AutoPlanSettings): AutoPlanOption {
  let maxLoad = 0
  s.semesters.forEach((codes) => {
    if (!codes.some((c) => s.added.has(c))) return
    maxLoad = Math.max(maxLoad, codes.reduce((sum, c) => sum + capCredits(getCourse(index, c), settings.effectiveCredits), 0))
  })
  return { kind, plan: { ...plan, semesters: s.semesters }, added: s.added, graduation: s.semesters.length - 1, maxLoad }
}

/**
 * The smallest uniform cap that still finishes by `target`, and its schedule. Spreading the load
 * this way keeps every semester close to the average instead of packing the early ones.
 */
function lightestWithin(
  index: CurriculumIndex,
  done: ReadonlySet<string>,
  plan: Plan,
  settings: AutoPlanSettings,
  target: number,
): Schedule | null {
  // No uniform limit below the average load can finish in time, so start there.
  let total = 0
  for (const c of coursesToPlace(index, done, plan)) total += capCredits(c, settings.effectiveCredits)
  for (const codes of plan.semesters) for (const code of codes) {
    if (!done.has(code)) total += capCredits(getCourse(index, code), settings.effectiveCredits)
  }
  const from = Math.max(1, Math.floor(total / (target + 1)))
  for (let limit = from; limit <= settings.cap; limit++) {
    const s = bestSchedule(index, done, plan, settings, { capLimit: limit })
    if (s.complete && s.semesters.length - 1 <= target) return s
  }
  return null
}

const sameSchedule = (a: Plan, b: Plan) => JSON.stringify(a.semesters) === JSON.stringify(b.semesters)

/** The option cards for the auto-plan screen. */
export function autoPlan(index: CurriculumIndex, done: Iterable<string>, plan: Plan, settings: AutoPlanSettings): AutoPlanResult {
  const doneSet = new Set(done)
  const bound = lowerBound(index, doneSet, plan, settings)
  const fastest = bestSchedule(index, doneSet, plan, settings)
  const graduationWithoutOrdenamento = settings.maximizeOrdenamento
    ? bestSchedule(index, doneSet, plan, { ...settings, maximizeOrdenamento: false }).semesters.length - 1
    : undefined
  if (!fastest.complete) return { options: [], feasible: false, lowerBound: bound, graduationWithoutOrdenamento }

  const g = fastest.semesters.length - 1
  const options = [toOption('fastest', plan, fastest, index, settings)]
  const balanced = lightestWithin(index, doneSet, plan, settings, g)
  if (balanced) options.push(toOption('balanced', plan, balanced, index, settings))
  const extra = lightestWithin(index, doneSet, plan, settings, g + 1)
  if (extra && extra.semesters.length - 1 === g + 1) options.push(toOption('extra', plan, extra, index, settings))

  const unique = options.filter((o, k) => options.findIndex((p) => sameSchedule(p.plan, o.plan)) === k)
  return { options: unique, feasible: true, lowerBound: bound, graduationWithoutOrdenamento }
}
