import { withAlternatives, type CurriculumIndex } from './curriculum'
import type { AppData, Plan } from './model'
import { addSemesters, firstOpenSemester, isSemesterOver, semesterDiff, type SemesterId } from './semesters'

// Pure operations on plans and app data. They never mutate their inputs.

/** Removes trailing empty semesters. */
export function trimPlan(plan: Plan): Plan {
  let end = plan.semesters.length
  while (end > 0 && plan.semesters[end - 1].length === 0) end--
  return end === plan.semesters.length ? plan : { ...plan, semesters: plan.semesters.slice(0, end) }
}

/** Semesters the UI shows: every semester with courses plus one empty one at the end. */
export function visibleSemesterCount(plan: Plan): number {
  return trimPlan(plan).semesters.length + 1
}

/**
 * Empty semesters past the last one with courses that the semester view can step into. More than one
 * lets a student leave a gap (exchange, a semester off) or reach a once-a-year course's next offering.
 */
export const EMPTY_SEMESTERS_AHEAD = 4

/** Index of the last semester the semester view can show. */
export function lastNavigableSemester(plan: Plan): number {
  return trimPlan(plan).semesters.length + EMPTY_SEMESTERS_AHEAD - 1
}

export function removeCourse(plan: Plan, code: string): Plan {
  if (!plan.semesters.some((s) => s.includes(code))) return plan
  return trimPlan({ ...plan, semesters: plan.semesters.map((s) => s.filter((c) => c !== code)) })
}

/** Puts `code` in semester `i`, taking it out of wherever it was. */
export function placeCourse(plan: Plan, code: string, i: number): Plan {
  const semesters = plan.semesters.map((s) => s.filter((c) => c !== code))
  while (semesters.length <= i) semesters.push([])
  semesters[i] = [...semesters[i], code]
  return trimPlan({ ...plan, semesters })
}

/** Plans `code` in semester `i`, or takes it out if it's already there. */
export function togglePlanned(plan: Plan, code: string, i: number): Plan {
  return plan.semesters[i]?.includes(code) ? removeCourse(plan, code) : placeCourse(plan, code, i)
}

export function createPlan(id: string, name: string, start: SemesterId): Plan {
  return { id, name, start, semesters: [] }
}

export function duplicatePlan(plan: Plan, id: string, name: string): Plan {
  return { ...plan, id, name, semesters: plan.semesters.map((s) => [...s]) }
}

/** A name like "Plano 2" that no existing plan uses. */
export function nextPlanName(plans: Plan[], base = 'Plano'): string {
  const names = new Set(plans.map((p) => p.name))
  for (let n = plans.length + 1; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`
}

/** `base`, or `base 2`, `base 3`… whichever no existing plan uses. */
export function uniqueName(plans: Plan[], base: string): string {
  const names = new Set(plans.map((p) => p.name))
  if (!names.has(base)) return base
  for (let n = 2; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`
}

/** A copy name like "Plano principal (cópia)" that no existing plan uses. */
export function copyName(plans: Plan[], name: string): string {
  const names = new Set(plans.map((p) => p.name))
  if (!names.has(`${name} (cópia)`)) return `${name} (cópia)`
  for (let n = 2; ; n++) if (!names.has(`${name} (cópia ${n})`)) return `${name} (cópia ${n})`
}

/**
 * Marks courses done or not done. Courses marked done leave every plan, since they're no longer
 * planned, and so do the alternatives they make unnecessary (e.g. the other Segurança course).
 */
export function setDone(data: AppData, codes: string[], done: boolean, index: CurriculumIndex): AppData {
  const set = new Set(data.done)
  for (const code of codes) {
    if (done) set.add(code)
    else set.delete(code)
  }
  if (!done) return { ...data, done: [...set] }
  const leaving = withAlternatives(index, codes)
  return { ...data, done: [...set], plans: data.plans.map((p) => leaving.reduce(removeCourse, p)) }
}

/** Plans that would lose a course if `codes` were marked done (see `setDone`). */
export function plansAffectedByDone(data: AppData, codes: string[], index: CurriculumIndex): Plan[] {
  const leaving = withAlternatives(index, codes)
  return data.plans.filter((p) => p.semesters.some((s) => s.some((c) => leaving.includes(c))))
}

export function updatePlan(data: AppData, id: string, update: (plan: Plan) => Plan): AppData {
  return { ...data, plans: data.plans.map((p) => (p.id === id ? update(p) : p)) }
}

export function deletePlan(data: AppData, id: string): AppData {
  if (data.plans.length <= 1) return data
  const plans = data.plans.filter((p) => p.id !== id)
  const activePlanId = data.activePlanId === id ? plans[0].id : data.activePlanId
  return { ...data, plans, activePlanId }
}

export function getActivePlan(data: AppData): Plan {
  return data.plans.find((p) => p.id === data.activePlanId) ?? data.plans[0]
}

/** Drops semester 0 from a plan and starts it one semester later. */
function dropFirstSemester(plan: Plan): Plan {
  return trimPlan({ ...plan, start: addSemesters(plan.start, 1), semesters: plan.semesters.slice(1) })
}

/**
 * Moves the start of plans whose past semesters are empty, so no plan starts in a semester
 * that's over unless it still has courses there (those need the end-of-semester prompt).
 */
export function skipEmptyPastSemesters(data: AppData, today: Date): AppData {
  const first = firstOpenSemester(today)
  let changed = false
  const plans = data.plans.map((plan) => {
    let p = plan
    while (isSemesterOver(p.start, today) && (p.semesters[0]?.length ?? 0) === 0) {
      p = p.semesters.length === 0 ? { ...p, start: first } : dropFirstSemester(p)
    }
    if (p !== plan) changed = true
    return p
  })
  return changed ? { ...data, plans } : data
}

export interface SemesterEnd {
  semester: SemesterId
  /** Courses the active plan had in that semester (offered pre-checked). */
  fromActive: string[]
  /** Other courses that other plans had in that semester (offered unchecked). */
  fromOthers: string[]
}

/** The earliest finished semester that some plan still has courses in, if any. */
export function pendingSemesterEnd(data: AppData, today: Date): SemesterEnd | null {
  let semester: SemesterId | null = null
  for (const p of data.plans) {
    if (!isSemesterOver(p.start, today) || (p.semesters[0]?.length ?? 0) === 0) continue
    if (semester === null || semesterDiff(p.start, semester) > 0) semester = p.start
  }
  if (semester === null) return null
  const coursesOf = (p: Plan) => (p.start === semester ? (p.semesters[0] ?? []) : [])
  const active = getActivePlan(data)
  const fromActive = [...coursesOf(active)]
  const seen = new Set(fromActive)
  const fromOthers: string[] = []
  for (const p of data.plans) {
    if (p.id === active.id) continue
    for (const code of coursesOf(p)) {
      if (seen.has(code)) continue
      seen.add(code)
      fromOthers.push(code)
    }
  }
  return { semester, fromActive, fromOthers }
}

/**
 * Closes a finished semester: confirmed courses become done, and the semester leaves every plan
 * that starts there. Courses that weren't confirmed simply become unplanned.
 */
export function applySemesterEnd(
  data: AppData,
  semester: SemesterId,
  confirmed: string[],
  index: CurriculumIndex,
): AppData {
  const withDone = setDone(data, confirmed, true, index)
  return {
    ...withDone,
    plans: withDone.plans.map((p) => (p.start === semester ? dropFirstSemester(p) : p)),
  }
}
