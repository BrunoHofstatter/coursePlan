import type { Campus, Course, Term } from '../data/types'
import { getCourse, type CurriculumIndex } from './curriculum'
import type { Plan } from './model'
import { addSemesters, semesterDiff, termOf, type SemesterId } from './semesters'

/**
 * A plan seen against the done courses. Build one with `createContext` and pass it to the rules.
 * Semester indexes are relative to the plan's start (0 = first semester).
 */
export interface PlanContext {
  index: CurriculumIndex
  done: ReadonlySet<string>
  plan: Plan
  /** Semester index of every planned course. */
  placement: ReadonlyMap<string, number>
}

export function createContext(index: CurriculumIndex, done: Iterable<string>, plan: Plan): PlanContext {
  const placement = new Map<string, number>()
  plan.semesters.forEach((codes, i) => {
    for (const code of codes) if (!placement.has(code)) placement.set(code, i)
  })
  return { index, done: new Set(done), plan, placement }
}

export function semesterAt(ctx: PlanContext, i: number): SemesterId {
  return addSemesters(ctx.plan.start, i)
}

/**
 * Display ordinal (1-based) of semester index `i`.
 * Uses the student's optional entry semester when set and not after this semester; otherwise relative (1, 2, 3…).
 */
export function semesterNumber(entrySemester: SemesterId | undefined, planStart: SemesterId, i: number): number {
  if (entrySemester) {
    const diff = semesterDiff(entrySemester, addSemesters(planStart, i))
    if (diff >= 0) return diff + 1
  }
  return i + 1
}

export function coursesIn(ctx: PlanContext, i: number): Course[] {
  return (ctx.plan.semesters[i] ?? []).map((code) => getCourse(ctx.index, code))
}

export function isDone(ctx: PlanContext, code: string): boolean {
  return ctx.done.has(code)
}

export function plannedAt(ctx: PlanContext, code: string): number | undefined {
  return ctx.placement.get(code)
}

/** Done, or planned in a semester before `i`. */
export function hasBy(ctx: PlanContext, code: string, i: number): boolean {
  if (ctx.done.has(code)) return true
  const at = ctx.placement.get(code)
  return at !== undefined && at < i
}

/** Done, or planned anywhere in the plan. */
export function hasAnywhere(ctx: PlanContext, code: string): boolean {
  return ctx.done.has(code) || ctx.placement.has(code)
}

/** Sums official credits of the courses that pass `has`, counting at most one course per alternative group. */
function sumCredits(ctx: PlanContext, has: (code: string) => boolean): number {
  let total = 0
  const groupsCounted = new Set<string>()
  for (const c of ctx.index.courses) {
    if (!has(c.code)) continue
    const group = ctx.index.groupOf.get(c.code)
    if (group) {
      if (groupsCounted.has(group.id)) continue
      groupsCounted.add(group.id)
    }
    total += c.credits
  }
  return total
}

/** Mandatory credits from courses done or planned before semester `i`. */
export function creditsBefore(ctx: PlanContext, i: number): number {
  return sumCredits(ctx, (code) => hasBy(ctx, code, i))
}

export function doneCredits(ctx: PlanContext): number {
  return sumCredits(ctx, (code) => ctx.done.has(code))
}

/** Mandatory credits done plus planned anywhere in the plan. */
export function doneAndPlannedCredits(ctx: PlanContext): number {
  return sumCredits(ctx, (code) => hasAnywhere(ctx, code))
}

/** Official credits planned in semester `i` (shown on the semester card; over-cap is allowed). */
export function creditsIn(ctx: PlanContext, i: number): number {
  return coursesIn(ctx, i).reduce((sum, c) => sum + c.credits, 0)
}

export interface MissingPrerequisite {
  code: string
  /** Where the prerequisite is planned: `i` itself (same semester), a later index, or null (not in the plan). */
  plannedAt: number | null
}

export interface CourseCheck {
  ok: boolean
  missing: MissingPrerequisite[]
  /** The credit requirement, when the course has one. */
  credits: { required: number; have: number; ok: boolean } | null
  /** Whether the course is offered in that semester's term. */
  term: { ok: boolean; offeredIn: Term[] }
}

/** Can `code` be taken in semester `i` of the plan? */
export function checkCourse(ctx: PlanContext, code: string, i: number): CourseCheck {
  const course = getCourse(ctx.index, code)
  const missing: MissingPrerequisite[] = []
  for (const p of course.prerequisites) {
    if (hasBy(ctx, p, i)) continue
    missing.push({ code: p, plannedAt: ctx.placement.get(p) ?? null })
  }
  let credits: CourseCheck['credits'] = null
  if (course.minCredits) {
    const have = creditsBefore(ctx, i)
    credits = { required: course.minCredits, have, ok: have >= course.minCredits }
  }
  const termOk = course.offeredIn.includes(termOf(semesterAt(ctx, i)))
  return {
    ok: missing.length === 0 && (credits?.ok ?? true) && termOk,
    missing,
    credits,
    term: { ok: termOk, offeredIn: course.offeredIn },
  }
}

/** True when another course of the same alternative group is done or planned, so this one isn't needed. */
export function isAlternativeCovered(ctx: PlanContext, code: string): boolean {
  const group = ctx.index.groupOf.get(code)
  if (!group) return false
  return group.courses.some((other) => other !== code && hasAnywhere(ctx, other))
}

/**
 * The student's etapa after semester `i` (i = -1: from done courses only):
 * the lowest etapa that still has a mandatory course not done or planned up to `i`.
 * Returns null when nothing is left (graduated).
 */
export function etapaAfter(ctx: PlanContext, i: number): number | null {
  const has = (code: string) => hasBy(ctx, code, i + 1)
  for (const c of ctx.index.courses) {
    const group = ctx.index.groupOf.get(c.code)
    const satisfied = group ? group.courses.some(has) : has(c.code)
    if (!satisfied) return c.etapa
  }
  return null
}

export type RowStatus = 'planned' | 'warning' | 'available' | 'locked'

export interface CourseRow {
  course: Course
  status: RowStatus
  check: CourseCheck
  /** Where the course is planned, if anywhere. */
  plannedAt: number | undefined
}

/**
 * Rows for the semester view of semester `i`, in curriculum order: every course not done
 * and not planned earlier. Covered alternatives are left out unless planned here.
 */
export function semesterRows(ctx: PlanContext, i: number): CourseRow[] {
  const rows: CourseRow[] = []
  for (const course of ctx.index.courses) {
    if (ctx.done.has(course.code)) continue
    const at = ctx.placement.get(course.code)
    if (at !== undefined && at < i) continue
    if (at !== i && isAlternativeCovered(ctx, course.code)) continue
    const check = checkCourse(ctx, course.code, i)
    const status: RowStatus =
      at === i ? (check.ok ? 'planned' : 'warning') : check.ok ? 'available' : 'locked'
    rows.push({ course, status, check, plannedAt: at })
  }
  return rows
}

export interface PlanWarning {
  code: string
  semester: number
  check: CourseCheck
}

/** Planned courses whose requirements aren't met where they are, by semester then curriculum order. */
export function planWarnings(ctx: PlanContext): PlanWarning[] {
  const out: PlanWarning[] = []
  ctx.plan.semesters.forEach((codes, i) => {
    const sorted = [...codes].sort((a, b) => ctx.index.order.get(a)! - ctx.index.order.get(b)!)
    for (const code of sorted) {
      if (ctx.done.has(code)) continue
      const check = checkCourse(ctx, code, i)
      if (!check.ok) out.push({ code, semester: i, check })
    }
  })
  return out
}

function contextWithout(ctx: PlanContext, code: string): PlanContext {
  const without: Plan = { ...ctx.plan, semesters: ctx.plan.semesters.map((s) => s.filter((c) => c !== code)) }
  return createContext(ctx.index, ctx.done, without)
}

/**
 * The first semester after `after` where `code` would be valid if moved there,
 * searching a few semesters past the end of the plan. Null when no move fixes it
 * (e.g. a prerequisite isn't in the plan at all).
 */
export function earliestValidSemester(ctx: PlanContext, code: string, after: number, extra = 12): number | null {
  const moved = contextWithout(ctx, code)
  const limit = ctx.plan.semesters.length + extra
  for (let k = Math.max(0, after + 1); k <= limit; k++) if (checkCourse(moved, code, k).ok) return k
  return null
}

/**
 * The latest semester strictly before `before` where `code` would be valid if placed there.
 * Useful for resolving a missing prerequisite for a course planned in `before`.
 */
export function latestValidSemesterBefore(ctx: PlanContext, code: string, before: number): number | null {
  const moved = contextWithout(ctx, code)
  for (let k = before - 1; k >= 0; k--) if (checkCourse(moved, code, k).ok) return k
  return null
}

/** Checks placement validity of `code` across semesters `0..count-1` (ignoring its current placement). */
export function semesterOptionsFor(ctx: PlanContext, code: string, count: number): { semester: number; ok: boolean }[] {
  const moved = contextWithout(ctx, code)
  return Array.from({ length: count }, (_, semester) => ({
    semester,
    ok: checkCourse(moved, code, semester).ok,
  }))
}

/** Mandatory courses neither done nor planned. An unsatisfied alternative group counts once (its first course). */
export function remainingCourses(ctx: PlanContext): Course[] {
  const out: Course[] = []
  const groupsSeen = new Set<string>()
  for (const c of ctx.index.courses) {
    const group = ctx.index.groupOf.get(c.code)
    if (group) {
      if (groupsSeen.has(group.id)) continue
      groupsSeen.add(group.id)
      if (!group.courses.some((code) => hasAnywhere(ctx, code))) out.push(c)
    } else if (!hasAnywhere(ctx, c.code)) {
      out.push(c)
    }
  }
  return out
}

/** Mandatory 0-credit courses (e.g. Estágio, TCC) that are not yet marked done. */
export function pendingZeroCreditDone(ctx: PlanContext): Course[] {
  return ctx.index.courses.filter((c) => c.credits === 0 && !ctx.done.has(c.code))
}

export interface PlanSummary {
  /** Semesters with courses (the trimmed plan). */
  semesterCount: number
  /** Average official credits per semester, rounded. 0 for an empty plan. */
  averageCredits: number
  /** Highest official credit load in any single semester. 0 for an empty plan. */
  peakCredits: number
  /** Mandatory courses not done or planned yet. */
  remaining: number
  /**
   * The plan's last semester when every mandatory course is done or planned AND there are no warnings.
   * Null when incomplete, broken by warnings, or when everything is already done (see `allDone`).
   */
  graduation: SemesterId | null
  allDone: boolean
  warnings: number
}

export function planSummary(ctx: PlanContext): PlanSummary {
  const semesterCount = ctx.plan.semesters.length
  let total = 0
  let peakCredits = 0
  for (let i = 0; i < semesterCount; i++) {
    const cr = creditsIn(ctx, i)
    total += cr
    if (cr > peakCredits) peakCredits = cr
  }
  const remaining = remainingCourses(ctx).length
  const allDone = etapaAfter(ctx, -1) === null
  const warnings = planWarnings(ctx).length
  return {
    semesterCount,
    averageCredits: semesterCount ? Math.round(total / semesterCount) : 0,
    peakCredits,
    remaining,
    graduation: !allDone && remaining === 0 && semesterCount > 0 && warnings === 0 ? semesterAt(ctx, semesterCount - 1) : null,
    allDone,
    warnings,
  }
}

export function campusSplit(ctx: PlanContext, i: number): Record<Campus, number> {
  const split: Record<Campus, number> = { vale: 0, centro: 0 }
  for (const c of coursesIn(ctx, i)) if (c.campus) split[c.campus]++
  return split
}
