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
  /** Auto-plan settings for this plan. Missing means the defaults (`DEFAULT_PLAN_SETTINGS`). */
  settings?: PlanSettings
}

/**
 * Auto-plan settings saved with a plan. Per-semester values are keyed by semester label, not index,
 * so they stay attached to the right semester when a finished one leaves the plan.
 */
export interface PlanSettings {
  /** Credit cap per semester. */
  cap: number
  /** A different cap for some semesters, e.g. a lighter one for research. */
  capOverrides: Record<SemesterId, number>
  /** Semesters the auto-plan must not add anything to. */
  locked: SemesterId[]
  maximizeOrdenamento: boolean
  /** Count Projetos Integradores at their 2 class credits for the cap. */
  effectiveCredits: boolean
}

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  cap: 28,
  capOverrides: {},
  locked: [],
  maximizeOrdenamento: false,
  effectiveCredits: false,
}

export const MIN_CAP = 4
export const MAX_CAP = 48

/** Everything the user owns. Done courses are global and shared by every plan. */
export interface AppData {
  done: string[]
  plans: Plan[]
  activePlanId: string
}
