import { bestSchedule, schedule, TIE_BREAKS, type AutoPlanSettings } from './autoplan'
import type { CurriculumIndex } from './curriculum'
import type { Plan } from './model'
import { createContext, planWarnings, remainingCourses } from './rules'

/** Slack above this is shown as "4+" (display only; the engine computes the real value). */
export const MAX_SLACK = 4

export interface SlackResult {
  /** Semesters each remaining course can slip from where it is without delaying graduation. 0 = crítica. */
  slack: Map<string, number>
  /** The latest semester index each course can be in without delaying graduation. */
  latest: Map<string, number>
  /** The graduation slack is measured against (plan's last semester, or the fastest completion). */
  graduation: number
}

/** Every course that depends on `code`, directly or down the chain. */
function descendants(index: CurriculumIndex, code: string): Set<string> {
  const out = new Set<string>()
  const queue = [code]
  while (queue.length) {
    for (const d of index.dependents.get(queue.shift()!) ?? []) {
      if (out.has(d.code)) continue
      out.add(d.code)
      queue.push(d.code)
    }
  }
  return out
}

/**
 * Slack per course (design doc → Slack per course), measured against the plan's graduation and cap.
 *
 * The reference is the plan itself when every mandatory course is placed, otherwise the fastest
 * auto-plan completion of it. For each course, it tries holding the course back one more semester at
 * a time until graduation would move or a rule would break. The scheduler may re-place the course and
 * the courses that depend on it, except those in locked semesters; the student's other courses stay
 * put, and every trial is checked against all the rules.
 *
 * Returns null when there's nothing trustworthy to say: the plan has warnings, or can't be completed.
 */
export function courseSlack(
  index: CurriculumIndex,
  done: Iterable<string>,
  plan: Plan,
  settings: AutoPlanSettings,
): SlackResult | null {
  const doneSet = new Set(done)
  const ctx = createContext(index, doneSet, plan)
  let semesters = plan.semesters
  if (remainingCourses(ctx).length === 0) {
    // A complete plan with warnings has no trustworthy graduation date to measure against.
    if (planWarnings(ctx).length) return null
  } else {
    // The completion is validated, so a warning it can't fix (and so no completion) means null.
    const completion = bestSchedule(index, doneSet, plan, settings)
    if (!completion.ok) return null
    semesters = completion.semesters
  }
  const graduation = semesters.length - 1
  const locked = new Set(settings.locked ?? [])
  const fixedAt = new Map<string, number>()
  plan.semesters.forEach((codes, i) => codes.forEach((c) => fixedAt.set(c, i)))

  const slack = new Map<string, number>()
  const latest = new Map<string, number>()
  semesters.forEach((codes, at) => {
    for (const code of codes) {
      if (doneSet.has(code)) continue
      // Free the course and its dependents, but keep dependents the student put in locked semesters.
      const freed = descendants(index, code)
      for (const d of [...freed]) if (locked.has(fixedAt.get(d) ?? -1)) freed.delete(d)
      freed.add(code)
      const base: Plan = { ...plan, semesters: plan.semesters.map((s) => s.filter((c) => !freed.has(c))) }
      // The same course must be the one placed: its alternative can't stand in for it.
      const exclude = new Set(index.groupOf.get(code)?.courses.filter((c) => c !== code) ?? [])
      const fits = (from: number) =>
        TIE_BREAKS.some((tieBreak) => {
          const s = schedule(index, doneSet, base, settings, { notBefore: new Map([[code, from]]), exclude, tieBreak })
          return s.ok && s.semesters.length - 1 <= graduation
        })
      let k = 0
      while (at + k < graduation && fits(at + k + 1)) k++
      slack.set(code, k)
      latest.set(code, at + k)
    }
  })
  // An alternative the reference didn't pick (the other Segurança course) could take the picked one's
  // place, so it gets the same slack.
  for (const group of index.curriculum.alternatives) {
    const picked = group.courses.find((c) => latest.has(c))
    // Only when the auto-plan picked it; one the student placed simply covers the requirement.
    if (!picked || fixedAt.has(picked)) continue
    for (const other of group.courses) {
      if (latest.has(other) || doneSet.has(other)) continue
      slack.set(other, slack.get(picked)!)
      latest.set(other, latest.get(picked)!)
    }
  }
  return { slack, latest, graduation }
}
