import type { CurriculumIndex } from './curriculum'
import { bestSchedule, schedule, TIE_BREAKS, type AutoPlanSettings } from './autoplan'
import type { Plan } from './model'
import { createContext, remainingCourses } from './rules'

/** Slack is shown as "pode adiar N sem." up to this many; more is shown as this number ("4+"). */
export const MAX_SLACK = 4

export interface SlackResult {
  /** Semesters each remaining course can slip from where it is without delaying graduation. 0 = crítica. */
  slack: Map<string, number>
  /**
   * The latest semester index each course can be in without delaying graduation (its position plus
   * its slack). When slack is MAX_SLACK this is a floor: the real latest may be later.
   */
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
 * a time (letting the scheduler re-place it and everything that depends on it; the student's other
 * courses stay put) until graduation would move. Returns null when the plan can't be completed.
 */
export function courseSlack(
  index: CurriculumIndex,
  done: Iterable<string>,
  plan: Plan,
  settings: AutoPlanSettings,
): SlackResult | null {
  const doneSet = new Set(done)
  const complete = remainingCourses(createContext(index, doneSet, plan)).length === 0
  let semesters = plan.semesters
  if (!complete) {
    const completion = bestSchedule(index, doneSet, plan, settings)
    if (!completion.complete) return null
    semesters = completion.semesters
  }
  const graduation = semesters.length - 1

  const slack = new Map<string, number>()
  const latest = new Map<string, number>()
  semesters.forEach((codes, at) => {
    for (const code of codes) {
      if (doneSet.has(code)) continue
      const freed = descendants(index, code)
      freed.add(code)
      // The student's courses stay where they are, except this one and what depends on it.
      const base: Plan = { ...plan, semesters: plan.semesters.map((s) => s.filter((c) => !freed.has(c))) }
      // Can the plan still graduate on time with the course held back to semester `from`?
      // Stops at the first tie-break order that fits (same answer as bestSchedule, about half the work).
      const fits = (from: number) =>
        TIE_BREAKS.some((tieBreak) => {
          const s = schedule(index, doneSet, base, settings, { notBefore: new Map([[code, from]]), tieBreak })
          return s.complete && s.semesters.length - 1 <= graduation
        })
      let k = 0
      // A course in the last semester can't slip at all.
      while (at + k < graduation && k < MAX_SLACK && fits(at + k + 1)) k++
      slack.set(code, k)
      latest.set(code, at + k)
    }
  })
  return { slack, latest, graduation }
}
