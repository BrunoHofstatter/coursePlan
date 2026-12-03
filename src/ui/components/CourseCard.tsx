import { Check, Lock, MapPin, Plus, TriangleAlert } from 'lucide-react'
import type { Course } from '../../data/types'
import type { ReactNode } from 'react'
import type { RowStatus } from '../../engine/rules'
import { campusName } from '../text'

interface CourseCardProps {
  course: Course
  status: RowStatus
  /** Semester label of the semester being viewed, e.g. "2027/1". */
  semester: string
  /** Semester label where the course is planned, when it's not the one being viewed. */
  elsewhere?: string
  /** Why it's locked or flagged. */
  reason?: string
  onOpen: () => void
  onToggle: () => void
}

const LABEL: Record<RowStatus, ReactNode> = {
  planned: (
    <>
      <Check size={12} strokeWidth={3} aria-hidden /> No plano
    </>
  ),
  warning: <>⚠ No plano, com aviso</>,
  available: <>Disponível</>,
  locked: (
    <>
      <Lock size={12} strokeWidth={2.2} aria-hidden /> Bloqueada
    </>
  ),
}

/** Course card (docs/ui.md → Course card): body opens the course sheet, round button plans or unplans. */
export function CourseCard({ course, status, semester, elsewhere, reason, onOpen, onToggle }: CourseCardProps) {
  const inPlan = status === 'planned' || status === 'warning'
  const aria =
    status === 'locked'
      ? `${course.name} está bloqueada em ${semester}`
      : inPlan
        ? `Tirar ${course.name} de ${semester}`
        : `Planejar ${course.name} em ${semester}`
  const Icon = inPlan ? Check : status === 'locked' ? Lock : Plus

  return (
    <div className={`card ${status === 'warning' ? 'warn' : status}`}>
      <button type="button" className="body" onClick={onOpen}>
        <div className="lbl">{LABEL[status]}</div>
        <div className="nm">{course.name}</div>
        <div className="chips">
          <span className="ch">{course.credits} créditos</span>
          <span className="ch">Etapa {course.etapa}</span>
          {course.campus && (
            <span className="ch">
              <MapPin aria-hidden strokeWidth={2.4} />
              {campusName(course.campus)}
            </span>
          )}
          {elsewhere && <span className="ch elsewhere">está em {elsewhere}</span>}
        </div>
        {reason && (status === 'locked' || status === 'warning') && (
          <div className="why">
            {status === 'locked' ? <Lock aria-hidden strokeWidth={2.2} /> : <TriangleAlert aria-hidden strokeWidth={2.2} />}
            <span>{reason}</span>
          </div>
        )}
      </button>
      <button
        type="button"
        className="act"
        onClick={onToggle}
        disabled={status === 'locked'}
        aria-label={aria}
        aria-pressed={inPlan}
      >
        <Icon strokeWidth={inPlan ? 3 : 2.6} />
      </button>
    </div>
  )
}
