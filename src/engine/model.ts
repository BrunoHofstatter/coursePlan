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
  /**
   * Course codes added by the auto-planner (not placed manually by the student).
   * Kept so the student can tweak settings and recalculate while keeping manual choices fixed.
   */
  autoAdded?: string[]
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
  /** Reserve the final semester exclusively for remaining Etapa 10 requirements (TCC, Estágio, Segurança). */
  reserveEtapa10: boolean
}

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  cap: 28,
  capOverrides: {},
  locked: [],
  maximizeOrdenamento: false,
  effectiveCredits: false,
  reserveEtapa10: true,
}

export const MIN_CAP = 4
export const MAX_CAP = 48

/** Everything the user owns. Done courses are global and shared by every plan. */
export interface AppData {
  done: string[]
  plans: Plan[]
  activePlanId: string
  /** Optional entry semester at UFRGS (e.g. "2025/1") used to number semesters across all plans. */
  entrySemester?: SemesterId
  /** ISO date (YYYY-MM-DD) until which the semester-end banner is snoozed. */
  semesterEndSnoozedUntil?: string
  /** ISO timestamp of the last backup export. */
  lastExportedAt?: string
  /** Count of meaningful edits since the last export (powers a gentle backup nudge). */
  editsSinceExport?: number
}
