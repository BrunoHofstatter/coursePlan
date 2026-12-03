import type { Campus, Course } from '../data/types'
import type { CourseCheck, PlanContext } from '../engine/rules'
import { getCourse } from '../engine/curriculum'
import { semesterAt } from '../engine/rules'

// Portuguese wording for engine results. The rules live in src/engine; this only turns them into text.

export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

export function campusName(campus: Campus | null): string {
  return campus === 'vale' ? 'Vale' : campus === 'centro' ? 'Centro' : 'sem campus'
}

export function campusSummary(split: Record<Campus, number>, hasCourses = false): string {
  const parts = [split.vale && `${split.vale} no Vale`, split.centro && `${split.centro} no Centro`].filter(Boolean)
  if (parts.length) return parts.join(', ')
  return hasCourses ? 'sem aulas presenciais' : 'nenhuma aula'
}

export function creditsChipText(course: Course): string {
  if (course.credits === 0) return `${course.hours} h`
  return `${course.credits} ${plural(course.credits, 'crédito', 'créditos')}`
}

export function offeringText(course: Course): string {
  return course.offeredIn.length === 2 ? 'sempre' : `/${course.offeredIn[0]}`
}

export function formatBackupDate(iso: string | undefined): string | null {
  if (!iso) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return null
  return `${m[3]}/${m[2]}/${m[1]}`
}

/** "Falta: Circuitos Elétricos I-C · Precisa de 120 créditos (você terá 98)". Empty when the check is ok. */
export function reasonText(ctx: PlanContext, check: CourseCheck, i: number): string {
  const parts: string[] = []
  if (check.missing.length) {
    const names = check.missing.map((m) => {
      const name = getCourse(ctx.index, m.code).name
      if (m.plannedAt === i) return `${name} (no mesmo semestre)`
      if (m.plannedAt !== null) return `${name} (planejada em ${semesterAt(ctx, m.plannedAt)})`
      return name
    })
    parts.push(`Falta: ${names.join(', ')}`)
  }
  if (check.credits && !check.credits.ok) {
    parts.push(`Precisa de ${check.credits.required} créditos (você terá ${check.credits.have})`)
  }
  if (!check.term.ok) parts.push(`Só é oferecida em semestres /${check.term.offeredIn[0]}`)
  return parts.join(' · ')
}

export function etapaLabel(etapa: number | null): string {
  return etapa === null ? 'Formatura' : `Etapa ${etapa}`
}
