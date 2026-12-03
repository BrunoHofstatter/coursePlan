import type { SemesterId } from './semesters'

/** One plan: a future built on top of the done courses. */
export interface Plan {
  id: string
  name: string
  /** The plan's first semester. */
  start: SemesterId
  /**
   * Course codes per semester: semesters[i] is the semester `i` after `start`.
   * Trailing empty semesters are trimmed; the UI always shows one extra empty semester at the end.
   */
  semesters: string[][]
}

/** Everything the user owns. Done courses are global and shared by every plan. */
export interface AppData {
  done: string[]
  plans: Plan[]
  activePlanId: string
}
