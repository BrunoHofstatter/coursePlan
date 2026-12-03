import { Check, Lock, Plus, TriangleAlert, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { getCourse, unlocks } from '../../engine/curriculum'
import { checkCourse, isDone, plannedAt, semesterAt, type PlanContext } from '../../engine/rules'
import type { SlackResult } from '../../engine/slack'
import { Battery } from '../components/Battery'
import { slackAt, slackLong } from '../slack'
import { campusName, offeringText, reasonText } from '../text'

interface CourseSheetProps {
  ctx: PlanContext
  code: string
  /** Semester the sheet was opened from. Requirements are checked for this semester. */
  contextSemester: number
  onOpenCourse: (code: string, semester: number) => void
  onTogglePlanned: (code: string, semester: number) => void
  onMove: (code: string, semester: number) => void
  /** Slack for the plan, or null while unknown. */
  slack: SlackResult | null
  /** True when the plan has every mandatory course, so slack is measured against its own last semester. */
  planComplete: boolean
  onGoToSemester: (semester: number) => void
  onGoToDone: () => void
}

/** Course sheet contents (docs/ui.md → Bottom sheet). */
export function CourseSheet(props: CourseSheetProps) {
  const { ctx, code } = props
  const course = getCourse(ctx.index, code)
  const at = plannedAt(ctx, code)
  // Requirements are shown for the semester the student was looking at; the banner says where it's planned.
  const i = props.contextSemester
  const label = semesterAt(ctx, i)
  const done = isDone(ctx, code)
  const check = checkCourse(ctx, code, i)
  const reason = reasonText(ctx, check, i)
  // Slack seen from the semester the sheet was opened from, like the card that opened it.
  // Not for a locked course: it can't be taken here, so "how long it can wait" from here is meaningless.
  const slackInfo = done || (at === undefined && !check.ok) ? null : slackAt(props.slack, code, i)

  let banner: { cls: string; icon: ReactNode; text: string }
  if (done) banner = { cls: 'done', icon: <Check strokeWidth={3} />, text: 'Feita' }
  else if (at !== undefined) {
    const atLabel = semesterAt(ctx, at)
    const atCheck = at === i ? check : checkCourse(ctx, code, at)
    const here = at === i ? '' : check.ok ? ` Em ${label} também daria.` : ` Em ${label}: ${reason}`
    banner = atCheck.ok
      ? { cls: 'planned', icon: <Check strokeWidth={3} />, text: `No plano em ${atLabel}.${here}` }
      : {
          cls: 'warn',
          icon: <TriangleAlert strokeWidth={2.2} />,
          text: `No plano em ${atLabel}, com aviso. ${reasonText(ctx, atCheck, at)}`,
        }
  } else if (check.ok) banner = { cls: 'available', icon: <Plus strokeWidth={2.6} />, text: `Disponível em ${label}` }
  else banner = { cls: 'locked', icon: <Lock strokeWidth={2.2} />, text: `Bloqueada em ${label}. ${reason}` }

  const requirementRows = course.prerequisites.map((p) => {
    const prereq = getCourse(ctx.index, p)
    // A done course isn't judged against a future semester: its requirements are history.
    const missing = !done && check.missing.some((m) => m.code === p)
    const pAt = plannedAt(ctx, p)
    let sub: string
    if (isDone(ctx, p)) sub = 'Feita'
    else if (pAt === undefined) sub = 'Fora do plano'
    else if (pAt === i) sub = `No mesmo semestre (${semesterAt(ctx, pAt)})`
    else if (pAt > i) sub = `Só em ${semesterAt(ctx, pAt)}, depois`
    else sub = `No plano em ${semesterAt(ctx, pAt)}`
    return (
      <button
        type="button"
        key={p}
        className={`req ${missing ? 'no' : 'ok'}`}
        onClick={() => props.onOpenCourse(p, i)}
      >
        <span className="ri">{missing ? <X strokeWidth={2.6} aria-hidden /> : <Check strokeWidth={3} aria-hidden />}</span>
        <span className="rn">
          {prereq.name}
          <small>
            {missing ? 'Falta · ' : ''}
            {sub}
          </small>
        </span>
      </button>
    )
  })
  if (check.credits) {
    const ok = done || check.credits.ok
    requirementRows.push(
      <div key="credits" className={`req ${ok ? 'ok' : 'no'}`}>
        <span className="ri">{ok ? <Check strokeWidth={3} aria-hidden /> : <X strokeWidth={2.6} aria-hidden />}</span>
        <span className="rn">
          {check.credits.required} créditos obrigatórios antes
          <small>
            {done ? 'Cumprido' : `${ok ? '' : 'Falta · '}Você terá ${check.credits.have} antes de ${label}`}
          </small>
        </span>
      </div>,
    )
  }
  if (course.offeredIn.length === 1) {
    const ok = done || check.term.ok
    requirementRows.push(
      <div key="term" className={`req ${ok ? 'ok' : 'no'}`}>
        <span className="ri">{ok ? <Check strokeWidth={3} aria-hidden /> : <X strokeWidth={2.6} aria-hidden />}</span>
        <span className="rn">
          Só tem em semestres /{course.offeredIn[0]}
          <small>Uma vez por ano</small>
        </span>
      </div>,
    )
  }

  const u = unlocks(ctx.index, code)
  const unlockCount = u.direct.length + u.chain.length

  let cta: ReactNode
  if (done) {
    cta = (
      <button type="button" onClick={props.onGoToDone}>
        Editar em Feitas
      </button>
    )
  } else if (at !== undefined && at !== i) {
    const atLabel = semesterAt(ctx, at)
    cta = (
      <>
        <button type="button" onClick={() => props.onGoToSemester(at)}>
          Ir para {atLabel}
        </button>
        {check.ok && (
          <button type="button" className="p" onClick={() => props.onMove(code, i)}>
            Mover para {label}
          </button>
        )}
      </>
    )
  } else if (at !== undefined) {
    cta = (
      <>
        <button type="button" onClick={() => props.onTogglePlanned(code, at)}>
          Tirar de {label}
        </button>
        <button type="button" className="p" onClick={() => props.onGoToSemester(at)}>
          Ir para {label}
        </button>
      </>
    )
  } else {
    cta = (
      <button type="button" className="p" disabled={!check.ok} onClick={() => props.onTogglePlanned(code, i)}>
        {check.ok ? `Planejar em ${label}` : `Bloqueada em ${label}`}
      </button>
    )
  }

  return (
    <>
      <div className="sh-k">{course.noOfficialCode ? 'Sem código oficial' : course.code}</div>
      <h1 className="sh-name">{course.name}</h1>
      <div className="stat4">
        <div>
          <div className="k">Créditos</div>
          <div className="v">
            {course.credits}
            {course.credits === 0 && (
              <small style={{ fontWeight: 500, fontSize: 11 }}> · {course.hours} h</small>
            )}
          </div>
        </div>
        <div>
          <div className="k">Etapa</div>
          <div className="v">{course.etapa}</div>
        </div>
        <div>
          <div className="k">Campus</div>
          <div className="v">{course.campus ? campusName(course.campus) : '—'}</div>
        </div>
        <div>
          <div className="k">Oferta</div>
          <div className="v">{offeringText(course)}</div>
        </div>
      </div>
      <div className={`banner ${banner.cls}`}>
        <span className="ic" aria-hidden>
          {banner.icon}
        </span>
        <span>{banner.text}</span>
      </div>

      {slackInfo && (
        <>
          <h2 className="sec">Folga</h2>
          <div className={`slackcard ${slackInfo.semesters === 0 ? 'crit' : ''}`}>
            <Battery semesters={slackInfo.semesters} big />
            <p>
              {slackLong(slackInfo)}
              <small>
                {at !== i && `Contando a partir de ${label}. `}
                {slackInfo.semesters === 0
                  ? 'Se ela escorregar, a formatura escorrega junto.'
                  : `Dá para empurrar até ${slackInfo.atLeast ? 'pelo menos ' : ''}${semesterAt(ctx, slackInfo.latest)} sem mudar a data de formatura.`}{' '}
                {props.planComplete
                  ? `Formatura do plano: ${semesterAt(ctx, props.slack!.graduation)} (contando só as obrigatórias).`
                  : `Conta como se o resto do plano fosse completado automaticamente, com formatura em ${semesterAt(ctx, props.slack!.graduation)} (contando só as obrigatórias).`}
              </small>
            </p>
          </div>
        </>
      )}

      <h2 className="sec">
        Pré-requisitos <span className="n">{requirementRows.length && !done ? `para ${label}` : ''}</span>
      </h2>
      {requirementRows.length ? requirementRows : <p className="lead">Nenhum. Pode ser feita quando quiser.</p>}

      <h2 className="sec">
        O que ela libera <span className="n">{unlockCount}</span>
      </h2>
      {u.direct.length ? (
        <div className="ulist">
          {u.direct.map((d) => (
            <button type="button" key={d.code} className="ul" onClick={() => props.onOpenCourse(d.code, i)}>
              {d.name}
            </button>
          ))}
        </div>
      ) : (
        <p className="lead">Nenhuma disciplina depende desta.</p>
      )}
      {u.chain.length > 0 && (
        <>
          <p className="lead" style={{ fontSize: 13, margin: '12px 2px 6px' }}>
            E depois, em cadeia:
          </p>
          <div className="ulist">
            {u.chain.map((d) => (
              <button type="button" key={d.code} className="ul sm" onClick={() => props.onOpenCourse(d.code, i)}>
                {d.shortName}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="cta">{cta}</div>
    </>
  )
}
