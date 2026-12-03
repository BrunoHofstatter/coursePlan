import type { Term } from '../data/types'

/** A semester label as shown and stored: "2027/1", "2027/2". */
export type SemesterId = string

export interface Semester {
  year: number
  term: Term
}

export function parseSemester(id: SemesterId): Semester {
  const m = /^(\d{4})\/([12])$/.exec(id)
  if (!m) throw new Error(`Invalid semester id: ${id}`)
  return { year: Number(m[1]), term: Number(m[2]) as Term }
}

/** Years the app accepts in saved or imported data. */
export const MIN_YEAR = 2000
export const MAX_YEAR = 2099

/** A well-formed label in the supported range, e.g. "2027/1". */
export function isSemesterId(value: unknown): value is SemesterId {
  if (typeof value !== 'string' || !/^\d{4}\/[12]$/.test(value)) return false
  const year = Number(value.slice(0, 4))
  return year >= MIN_YEAR && year <= MAX_YEAR
}

export function formatSemester(s: Semester): SemesterId {
  return `${String(s.year).padStart(4, '0')}/${s.term}`
}

/** Number of semesters from `a` to `b` (negative when `b` is earlier). */
export function semesterDiff(a: SemesterId, b: SemesterId): number {
  const x = parseSemester(a)
  const y = parseSemester(b)
  return (y.year - x.year) * 2 + (y.term - x.term)
}

/** The semester `n` semesters after `id` (n can be negative). */
export function addSemesters(id: SemesterId, n: number): SemesterId {
  const s = parseSemester(id)
  const index = s.year * 2 + (s.term - 1) + n
  return formatSemester({ year: Math.floor(index / 2), term: ((index % 2) + 1) as Term })
}

export function termOf(id: SemesterId): Term {
  return parseSemester(id).term
}

/**
 * The earliest semester a plan can start at, given today's date.
 * From August 1, that year's /1 is over; from January 1, the previous year's /2 is over.
 */
export function firstOpenSemester(today: Date): SemesterId {
  const year = today.getFullYear()
  return today.getMonth() >= 7 ? `${year}/2` : `${year}/1`
}

/** True when the semester is over (earlier than the first open one). */
export function isSemesterOver(id: SemesterId, today: Date): boolean {
  return semesterDiff(id, firstOpenSemester(today)) > 0
}

/** Start-semester options for a new plan: the first open semester and the next few. */
export function startSemesterOptions(today: Date, count = 4): SemesterId[] {
  const first = firstOpenSemester(today)
  return Array.from({ length: count }, (_, i) => addSemesters(first, i))
}
