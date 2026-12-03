// Generic curriculum model: degree → version → courses.
// Adding another degree later should only mean adding a new data file of this shape.

export type Campus = 'vale' | 'centro'

/** Half of the academic year: 1 = first semester (YYYY/1), 2 = second (YYYY/2). */
export type Term = 1 | 2

export interface Course {
  /** Official UFRGS code, e.g. "MAT01353". Unique within a curriculum version. */
  code: string
  name: string
  /** Short name for tight spots (overview blocks, chain chips, toasts). Full `name` everywhere else. */
  shortName: string
  /** Official credits. Used for credit requirements and all displayed totals. */
  credits: number
  /**
   * Credits of actual class time, when lower than the official credits.
   * Only used by the auto-plan's "effective credits" option for the cap.
   */
  classCredits?: number
  hours: number
  /** Official etapa in the recommended sequence (1–10). */
  etapa: number
  /** null for activities with no campus (Estágio, TCC). */
  campus: Campus | null
  /** Terms the course is offered in. [1, 2] means every semester. */
  offeredIn: Term[]
  /** Course codes that must be done (or planned in an earlier semester). */
  prerequisites: string[]
  /** Mandatory credits needed (done or planned earlier), if any. */
  minCredits?: number
  /** The auto-plan puts this course in the plan's last semester (TCC). Manual planning ignores it. */
  mustBeLast?: boolean
  /** True when the course has no official code: `code` is then an internal id, not shown in the UI. */
  noOfficialCode?: boolean
}

/** A requirement satisfied by any one of its courses (e.g. the Segurança do Trabalho pair). */
export interface AlternativeGroup {
  id: string
  name: string
  courses: string[]
}

export interface Curriculum {
  degreeId: string
  degreeName: string
  /** Bumped whenever the course data changes in a way that affects saved plans. */
  version: number
  /** Where the data came from, for humans. */
  source: string
  courses: Course[]
  alternatives: AlternativeGroup[]
}
