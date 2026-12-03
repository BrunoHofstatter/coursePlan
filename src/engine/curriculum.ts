import type { AlternativeGroup, Course, Curriculum } from '../data/types'

/** Lookups derived once from a curriculum. Everything in the engine reads courses through this. */
export interface CurriculumIndex {
  curriculum: Curriculum
  /** Courses in curriculum order (etapa, then listing order). */
  courses: Course[]
  byCode: ReadonlyMap<string, Course>
  /** Position of each course in curriculum order. */
  order: ReadonlyMap<string, number>
  /** The alternative group a course belongs to, if any. */
  groupOf: ReadonlyMap<string, AlternativeGroup>
  /** Courses that list this course as a direct prerequisite. */
  dependents: ReadonlyMap<string, Course[]>
  /** Mandatory credits needed to graduate (one course per alternative group). */
  requiredCredits: number
}

export function indexCurriculum(curriculum: Curriculum): CurriculumIndex {
  const courses = [...curriculum.courses]
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.etapa - b.c.etapa || a.i - b.i)
    .map(({ c }) => c)
  const byCode = new Map(courses.map((c) => [c.code, c]))
  const order = new Map(courses.map((c, i) => [c.code, i]))
  const groupOf = new Map<string, AlternativeGroup>()
  for (const g of curriculum.alternatives) for (const code of g.courses) groupOf.set(code, g)

  const dependents = new Map<string, Course[]>(courses.map((c) => [c.code, []]))
  for (const c of courses) for (const p of c.prerequisites) dependents.get(p)?.push(c)

  let requiredCredits = 0
  for (const c of courses) if (!groupOf.has(c.code)) requiredCredits += c.credits
  for (const g of curriculum.alternatives) {
    requiredCredits += Math.min(...g.courses.map((code) => byCode.get(code)?.credits ?? 0))
  }

  return { curriculum, courses, byCode, order, groupOf, dependents, requiredCredits }
}

/** The given codes plus the other courses of their alternative groups (which they make unnecessary). */
export function withAlternatives(index: CurriculumIndex, codes: Iterable<string>): string[] {
  const out = new Set<string>()
  for (const code of codes) {
    out.add(code)
    for (const other of index.groupOf.get(code)?.courses ?? []) out.add(other)
  }
  return [...out]
}

export function getCourse(index: CurriculumIndex, code: string): Course {
  const c = index.byCode.get(code)
  if (!c) throw new Error(`Unknown course: ${code}`)
  return c
}

/** Everything a course unlocks: direct dependents, then the rest of the chain, in curriculum order. */
export function unlocks(index: CurriculumIndex, code: string): { direct: Course[]; chain: Course[] } {
  const direct = index.dependents.get(code) ?? []
  const seen = new Set(direct.map((c) => c.code))
  const queue = [...direct]
  const chain: Course[] = []
  while (queue.length) {
    const next = queue.shift()!
    for (const d of index.dependents.get(next.code) ?? []) {
      if (seen.has(d.code)) continue
      seen.add(d.code)
      chain.push(d)
      queue.push(d)
    }
  }
  const byOrder = (a: Course, b: Course) => index.order.get(a.code)! - index.order.get(b.code)!
  return { direct: [...direct].sort(byOrder), chain: chain.sort(byOrder) }
}
