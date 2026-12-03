import type { Course, Term } from '../data/types'
import { getCourse, type CurriculumIndex } from './curriculum'
import { DEFAULT_PLAN_SETTINGS, type Plan } from './model'
import { trimPlan } from './plans'
import { checkCourse, createContext, etapaAfter, hasAnywhere, planWarnings, remainingCourses } from './rules'
import { addSemesters, semesterDiff, termOf } from './semesters'

// The auto-plan: fills a plan around the courses the student placed by hand.
//
// It's a greedy list scheduler. Semester by semester it adds every course that is allowed there
// (prerequisites, credit requirements, offering term), most urgent first, until the credit cap is
// reached. "Most urgent" = the longest chain of semesters still ahead of the course, so the critical
// path never waits. With no cap this is exactly as-soon-as-possible scheduling, which is optimal; with
// a cap it's a heuristic, checked in tests against the two lower limits from the design doc.
// Every result is validated against the real rules before it's offered.

export const DEFAULT_CAP = DEFAULT_PLAN_SETTINGS.cap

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
  /** Reserve the final semester exclusively for remaining Etapa 10 items (TCC, Estágio, Segurança). */
  reserveEtapa10?: boolean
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
    reserveEtapa10: saved.reserveEtapa10,
  }
}

export interface ScheduleOptions {
  /** Extra uniform cap on top of the settings (used to balance loads). */
  capLimit?: number
  /** Earliest semester index for some courses (used to measure slack). */
  notBefore?: ReadonlyMap<string, number>
  /** Courses the scheduler must not use (e.g. the other course of an alternative group). */
  exclude?: ReadonlySet<string>
  /** How to order courses that are equally urgent. */
  tieBreak?: TieBreak
}

/** Orders for equally urgent courses. `bestSchedule` tries them all and keeps the best result. */
export const TIE_BREAKS = ['heavier', 'dependents'] as const
export type TieBreak = (typeof TIE_BREAKS)[number]

export interface Schedule {
  /** Course codes per semester: the plan's own courses plus the added ones. Trailing empties trimmed. */
  semesters: string[][]
  /** Every mandatory course is placed. */
  complete: boolean
  /** Courses that break a rule where they are (usually the student's own placements). */
  problems: string[]
  /** Complete and without problems: safe to offer. */
  ok: boolean
  /** Courses the scheduler added (not placed by the student). */
  added: Set<string>
}

/** Credits that count toward the cap. */
export function capCredits(course: Course, effective: boolean | undefined): number {
  return effective && course.classCredits !== undefined ? course.classCredits : course.credits
}

function isReservedForLast(course: Course, settings: AutoPlanSettings): boolean {
  return course.mustBeLast === true || (settings.reserveEtapa10 === true && course.etapa === 10)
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
function coursesToPlace(index: CurriculumIndex, done: ReadonlySet<string>, plan: Plan, exclude?: ReadonlySet<string>): Course[] {
  const ctx = createContext(index, done, plan)
  const out: Course[] = []
  const groups = new Set<string>()
  for (const c of index.courses) {
    if (hasAnywhere(ctx, c.code) || exclude?.has(c.code)) continue
    const group = index.groupOf.get(c.code)
    if (group) {
      if (groups.has(group.id) || group.courses.some((code) => hasAnywhere(ctx, code))) continue
      groups.add(group.id)
    }
    out.push(c)
  }
  return out
}

/** The cap of semester `i` under the settings (and an extra uniform limit). */
function capAt(settings: AutoPlanSettings, i: number, limit = Infinity): number {
  return Math.min(settings.capOverrides?.[i] ?? settings.cap, limit)
}

/**
 * Courses in `semesters` that break a rule: prerequisites, credit requirements and offering terms
 * where they are, and "last" courses (TCC) that aren't in the final semester.
 */
export function scheduleProblems(index: CurriculumIndex, done: ReadonlySet<string>, plan: Plan, semesters: string[][]): string[] {
  const ctx = createContext(index, done, { ...plan, semesters })
  const problems: string[] = []
  const last = semesters.length - 1
  semesters.forEach((codes, i) => {
    for (const code of codes) {
      if (done.has(code)) continue
      const bad = !checkCourse(ctx, code, i).ok || (getCourse(index, code).mustBeLast && i !== last)
      if (bad && !problems.includes(code)) problems.push(code)
    }
  })
  return problems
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
  const remaining = new Map(coursesToPlace(index, doneSet, plan, options.exclude).map((c) => [c.code, c]))
  const added = new Set<string>()
  const memo = new Map<string, number>()
  const weight = (c: Course) => capCredits(c, settings.effectiveCredits)
  // Enough semesters for any schedule that can exist: past the student's own courses and the locked
  // semesters, plus two per remaining course (a once-a-year course can wait a year).
  const lockedAhead = [...locked].filter((i) => i > lastFixed).length
  const horizon = lastFixed + 1 + lockedAhead + 2 * remaining.size + 4
  const notBefore = (c: Course) => options.notBefore?.get(c.code) ?? 0
  // Prerequisites of courses the student placed must come before them: each gets a deadline
  // (the latest semester it can go in) and is scheduled ahead of everything else when it's due.
  const deadline = new Map<string, number>()
  const setDeadline = (code: string, by: number) => {
    if (!remaining.has(code) || (deadline.get(code) ?? Infinity) <= by) return
    deadline.set(code, by)
    for (const p of getCourse(index, code).prerequisites) setDeadline(p, by - 1)
  }
  semesters.forEach((codes, f) => {
    for (const code of codes) for (const p of getCourse(index, code).prerequisites) setDeadline(p, f - 1)
  })
  const due = (c: Course) => deadline.get(c.code) ?? Infinity

  for (let i = 0; i < horizon && remaining.size > 0; i++) {
    while (semesters.length <= i) semesters.push([])
    if (locked.has(i)) continue
    const ctx = createContext(index, doneSet, { ...plan, semesters })
    const term = termOf(addSemesters(plan.start, i))
    let load = semesters[i].reduce((sum, code) => sum + weight(getCourse(index, code)), 0)
    const cap = capAt(settings, i, options.capLimit)

    const allowed = (c: Course) => notBefore(c) <= i && checkCourse(ctx, c.code, i).ok
    const candidates = [...remaining.values()].filter((c) => !isReservedForLast(c, settings) && allowed(c))
    const urgency = (c: Course) => chainLength(index, c.code, term, memo)
    const dependents = (c: Course) => index.dependents.get(c.code)?.length ?? 0
    // A once-a-year course that's offered now would otherwise wait a whole year.
    const annual = (c: Course) => (c.offeredIn.length === 1 ? 1 : 0)
    const tie = (a: Course, b: Course) => {
      // Heavier first packs semesters better and reaches credit requirements sooner.
      if ((options.tieBreak ?? 'heavier') === 'heavier') return weight(b) - weight(a) || dependents(b) - dependents(a)
      return dependents(b) - dependents(a)
    }
    candidates.sort(
      (a, b) =>
        due(a) - due(b) ||
        (settings.maximizeOrdenamento ? a.etapa - b.etapa || annual(b) - annual(a) : 0) ||
        urgency(b) - urgency(a) ||
        tie(a, b) ||
        index.order.get(a.code)! - index.order.get(b.code)!,
    )
    for (const c of candidates) {
      const w = weight(c)
      if (load + w > cap) continue
      semesters[i].push(c.code)
      remaining.delete(c.code)
      added.add(c.code)
      load += w
    }

    // "Last" courses (TCC, and when `reserveEtapa10` is on, all remaining Etapa 10 items) go in once
    // nothing else is left. With `reserveEtapa10`, they get their own final semester without Etapa 1–9.
    const othersLeft = [...remaining.values()].some((c) => !isReservedForLast(c, settings))
    const hasEarlierEtapaHere =
      settings.reserveEtapa10 === true && semesters[i].some((code) => getCourse(index, code).etapa !== 10)
    if (!othersLeft && i >= lastFixed && !hasEarlierEtapaHere) {
      // Place non-mustBeLast Etapa 10 items first, then mustBeLast (TCC) so TCC stays in the final term.
      const lastCandidates = [...remaining.values()]
        .filter((c) => isReservedForLast(c, settings) && allowed(c))
        .sort((a, b) => Number(a.mustBeLast === true) - Number(b.mustBeLast === true) || index.order.get(a.code)! - index.order.get(b.code)!)
      for (const c of lastCandidates) {
        const w = weight(c)
        if (load + w > cap) continue
        semesters[i].push(c.code)
        remaining.delete(c.code)
        added.add(c.code)
        load += w
      }
    }
  }

  const trimmed = trimPlan({ ...plan, semesters }).semesters
  const complete = remaining.size === 0 && remainingCourses(createContext(index, doneSet, { ...plan, semesters: trimmed })).length === 0
  const problems = scheduleProblems(index, doneSet, plan, trimmed)
  return { semesters: trimmed, complete, problems, ok: complete && problems.length === 0, added }
}

/** Etapa after each semester (11 once everything is done), for comparing ordenamento. */
function etapaProfile(index: CurriculumIndex, done: ReadonlySet<string>, plan: Plan, s: Schedule): number[] {
  const ctx = createContext(index, done, { ...plan, semesters: s.semesters })
  return s.semesters.map((_, i) => etapaAfter(ctx, i) ?? 11)
}

/** Positive when `a` reaches higher etapas earlier than `b`. */
function compareProfiles(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 11
    const bv = b[i] ?? 11
    if (av !== bv) return av - bv
  }
  return 0
}

/**
 * `schedule` with each tie-break order, keeping the best valid result: the shortest, or with
 * Maximizar ordenamento on, the one that moves up etapas soonest (then the shortest).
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
  let bestProfile: number[] = []
  for (const tieBreak of TIE_BREAKS) {
    const s = schedule(index, doneSet, plan, settings, { ...options, tieBreak })
    if (!best || (s.ok && !best.ok)) {
      best = s
      if (settings.maximizeOrdenamento) bestProfile = etapaProfile(index, doneSet, plan, s)
      continue
    }
    if (!s.ok) continue
    if (settings.maximizeOrdenamento) {
      const profile = etapaProfile(index, doneSet, plan, s)
      const byEtapa = compareProfiles(profile, bestProfile)
      if (byEtapa > 0 || (byEtapa === 0 && s.semesters.length < best.semesters.length)) {
        best = s
        bestProfile = profile
      }
    } else if (s.semesters.length < best.semesters.length) {
      best = s
    }
  }
  return best!
}

export interface LowerBound {
  /** Semesters forced by prerequisite chains and offerings alone (no cap). */
  chain: number
  /** Semesters needed to fit the credits left under the caps (with overrides and locked semesters). */
  credits: number
}

/** Load in cap credits of a set of courses. */
export function loadOf(index: CurriculumIndex, codes: string[], settings: Pick<AutoPlanSettings, 'effectiveCredits'>): number {
  return codes.reduce((sum, c) => sum + capCredits(getCourse(index, c), settings.effectiveCredits), 0)
}

/** The two limits that set the minimum (design doc → How the minimum is found), as semester counts. */
export function lowerBound(index: CurriculumIndex, done: Iterable<string>, plan: Plan, settings: AutoPlanSettings): LowerBound {
  const doneSet = new Set(done)
  const uncapped = schedule(index, doneSet, plan, { ...settings, cap: Infinity, capOverrides: undefined, locked: undefined })
  const toPlace = coursesToPlace(index, doneSet, plan)
  const nonReserved = settings.reserveEtapa10 ? toPlace.filter((c) => !isReservedForLast(c, settings)) : toPlace
  const hasReserved = settings.reserveEtapa10 === true && nonReserved.length < toPlace.length
  const toAdd = nonReserved.reduce((sum, c) => sum + capCredits(c, settings.effectiveCredits), 0)
  // Room for added courses, semester by semester, until it covers what's left.
  const locked = new Set(settings.locked ?? [])
  let room = 0
  let credits = Math.max(plan.semesters.length, toAdd > 0 ? 1 : 0)
  for (let i = 0; i < plan.semesters.length; i++) {
    if (!locked.has(i)) room += Math.max(0, capAt(settings, i) - loadOf(index, plan.semesters[i], settings))
  }
  if (room < toAdd) {
    for (let i = plan.semesters.length; room < toAdd && i < plan.semesters.length + 200; i++) {
      if (!locked.has(i)) room += capAt(settings, i)
      credits = i + 1
    }
  }
  if (hasReserved && (nonReserved.length > 0 || plan.semesters.some((s) => s.some((c) => getCourse(index, c).etapa !== 10)))) {
    credits += 1
  }
  return { chain: uncapped.semesters.length, credits }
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
  /** The biggest semester load in cap credits, across every semester. */
  maxLoad: number
}

/** Why no option could be made. */
export type Blocked =
  /** The student's own plan has warnings; fix them first. `codes` = the flagged courses. */
  | { reason: 'warnings'; codes: string[] }
  /** These remaining courses are heavier than every semester's cap. */
  | { reason: 'cap'; codes: string[] }
  /** The student's own placements make completion impossible (e.g. TCC placed before other courses). */
  | { reason: 'conflict'; codes: string[] }
  /** Not enough room (usually locked semesters). */
  | { reason: 'noRoom'; codes: [] }

export interface AutoPlanResult {
  /** Option cards, in order: Mais rápido, Mais rápido equilibrado, +1 semestre. */
  options: AutoPlanOption[]
  /** False when no valid option exists; see `blocked`. */
  feasible: boolean
  blocked?: Blocked
  lowerBound: LowerBound
  /**
   * With Maximizar ordenamento on: graduation index of the fastest plan without it, so the cards can
   * show what ordenamento costs. Undefined when the toggle is off.
   */
  graduationWithoutOrdenamento?: number
}

function toOption(kind: OptionKind, plan: Plan, s: Schedule, index: CurriculumIndex, settings: AutoPlanSettings): AutoPlanOption {
  const maxLoad = Math.max(0, ...s.semesters.map((codes) => loadOf(index, codes, settings)))
  return { kind, plan: { ...plan, semesters: s.semesters }, added: s.added, graduation: s.semesters.length - 1, maxLoad }
}

/**
 * Finds the best lighter schedule that finishes by `target`.
 * Without `maximizeOrdenamento`, returns the smallest uniform cap that fits.
 * With `maximizeOrdenamento`, preserves/maximizes etapa progression first and breaks ties by lightest peak load.
 */
function lightestWithin(
  index: CurriculumIndex,
  done: ReadonlySet<string>,
  plan: Plan,
  settings: AutoPlanSettings,
  target: number,
  opts: { maxCap?: number; exactTarget?: boolean; minProfile?: number[] } = {},
): Schedule | null {
  const toAdd = coursesToPlace(index, done, plan).reduce((sum, c) => sum + capCredits(c, settings.effectiveCredits), 0)
  const from = Math.max(1, Math.floor(toAdd / (target + 1)))
  const upTo = opts.maxCap ?? Math.max(settings.cap, ...Object.values(settings.capOverrides ?? {}))
  if (!settings.maximizeOrdenamento) {
    for (let limit = from; limit <= upTo; limit++) {
      const s = bestSchedule(index, done, plan, settings, { capLimit: limit })
      const lenOk = opts.exactTarget ? s.semesters.length - 1 === target : s.semesters.length - 1 <= target
      if (s.ok && lenOk) return s
    }
    return null
  }
  let best: Schedule | null = null
  let bestProfile: number[] = []
  let bestPeak = Infinity
  for (let limit = from; limit <= upTo; limit++) {
    const s = bestSchedule(index, done, plan, settings, { capLimit: limit })
    const lenOk = opts.exactTarget ? s.semesters.length - 1 === target : s.semesters.length - 1 <= target
    if (!s.ok || !lenOk) continue
    const profile = etapaProfile(index, done, plan, s)
    if (opts.minProfile && compareProfiles(profile, opts.minProfile) < 0) continue
    const peak = Math.max(0, ...s.semesters.map((codes) => loadOf(index, codes, settings)))
    if (!best) {
      best = s
      bestProfile = profile
      bestPeak = peak
      continue
    }
    const cmp = compareProfiles(profile, bestProfile)
    if (cmp > 0 || (cmp === 0 && peak < bestPeak)) {
      best = s
      bestProfile = profile
      bestPeak = peak
    }
  }
  return best
}

/** The option cards for the auto-plan screen. */
export function autoPlan(index: CurriculumIndex, done: Iterable<string>, plan: Plan, settings: AutoPlanSettings): AutoPlanResult {
  const doneSet = new Set(done)
  const bound = lowerBound(index, doneSet, plan, settings)
  const fail = (blocked: Blocked): AutoPlanResult => ({ options: [], feasible: false, blocked, lowerBound: bound })

  // Warnings the auto-plan can't fix, since it never moves the student's courses: a course in a term
  // it isn't offered, or a prerequisite the student placed in the same or a later semester. Missing
  // prerequisites and credits can be fixed by adding courses earlier, so those go to the scheduler.
  const unfixable = planWarnings(createContext(index, doneSet, plan)).filter(
    (w) => !w.check.term.ok || w.check.missing.some((m) => m.plannedAt !== null),
  )
  if (unfixable.length) return fail({ reason: 'warnings', codes: unfixable.map((w) => w.code) })

  // A course heavier than every cap can never be placed.
  const caps = [settings.cap, ...Object.values(settings.capOverrides ?? {})]
  const tooHeavy = coursesToPlace(index, doneSet, plan)
    .filter((c) => caps.every((cap) => capCredits(c, settings.effectiveCredits) > cap))
    .map((c) => c.code)
  if (tooHeavy.length) return fail({ reason: 'cap', codes: tooHeavy })

  const first = bestSchedule(index, doneSet, plan, settings)
  const without = settings.maximizeOrdenamento ? bestSchedule(index, doneSet, plan, { ...settings, maximizeOrdenamento: false }) : null
  const graduationWithoutOrdenamento = without?.ok ? without.semesters.length - 1 : undefined
  if (!first.ok) {
    const fixed = new Set(plan.semesters.flat())
    const conflict = first.problems.filter((c) => fixed.has(c))
    if (first.complete && conflict.length) return { ...fail({ reason: 'conflict', codes: conflict }), graduationWithoutOrdenamento }
    return { ...fail({ reason: 'noRoom', codes: [] }), graduationWithoutOrdenamento }
  }

  // A lower uniform cap sometimes packs better; the fastest card is the earliest valid result
  // (keeping ordenamento intact when maximizeOrdenamento is enabled).
  let fastest = first
  const firstProfile = settings.maximizeOrdenamento ? etapaProfile(index, doneSet, plan, first) : undefined
  const alternative = lightestWithin(index, doneSet, plan, settings, first.semesters.length - 1, { minProfile: firstProfile })
  if (alternative && alternative.semesters.length < fastest.semesters.length) fastest = alternative
  const fastestProfile = settings.maximizeOrdenamento ? etapaProfile(index, doneSet, plan, fastest) : undefined
  const g = fastest.semesters.length - 1
  const options = [toOption('fastest', plan, fastest, index, settings)]

  const balanced = lightestWithin(index, doneSet, plan, settings, g, {
    exactTarget: true,
    maxCap: options[0].maxLoad - 1,
    minProfile: fastestProfile,
  })
  const balancedOption = balanced ? toOption('balanced', plan, balanced, index, settings) : null
  if (balancedOption && balancedOption.maxLoad < options[0].maxLoad) options.push(balancedOption)

  const lightestSoFar = Math.min(...options.map((o) => o.maxLoad))
  const extra = lightestWithin(index, doneSet, plan, settings, g + 1, {
    exactTarget: true,
    maxCap: lightestSoFar - 1,
  })
  if (extra) {
    const extraOption = toOption('extra', plan, extra, index, settings)
    if (extraOption.maxLoad < lightestSoFar) options.push(extraOption)
  }

  return { options, feasible: true, lowerBound: bound, graduationWithoutOrdenamento }
}
