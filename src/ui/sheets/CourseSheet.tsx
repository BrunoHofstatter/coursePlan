import { ArrowLeft, ArrowRightLeft, Check, Lock, TriangleAlert, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { getCourse, unlocks } from '../../engine/curriculum'
import { lastNavigableSemester } from '../../engine/plans'
import {
  checkCourse,
  earliestValidSemester,
  isDone,
  latestValidSemesterBefore,
  plannedAt,
  semesterAt,
  semesterOptionsFor,
  type PlanContext,
} from '../../engine/rules'
import type { SlackResult } from '../../engine/slack'
import { Battery } from '../components/Battery'
import { slackAt, slackLong } from '../slack'
import { campusName, offeringText, reasonText } from '../text'

interface CourseSheetProps {
  ctx: PlanContext
  code: string
  /** Semester the sheet was opened from. Requirements are checked for this semester. */
  contextSemester: number
  /** Optional label of the previous course in the drill-down stack. */
  backLabel?: string
  onBack?: () => void
  onOpenCourse: (code: string, semester: number) => void
  onTogglePlanned: (code: string, semester: number) => void
  onMove: (code: string, semester: number) => void
  onSetDone: (codes: string[], done: boolean) => void
  onSwapAlternative: (fromCode: string, toCode: string, semester: number) => void
  /** Slack for the plan, or null while unknown. */
  slack: SlackResult | null
  /** True when the plan has warnings (explains why slack is hidden). */
  hasWarnings: boolean
  /** True when the plan has every mandatory course, so slack is measured against its own last semester. */
  planComplete: boolean
  onGoToSemester: (semester: number) => void
  onGoToDone: (code: string) => void
  onOpenWarnings: () => void
}

/** Course sheet contents (docs/ui.md → Bottom sheet). */
export function CourseSheet(props: CourseSheetProps) {
  const { ctx, code } = props
  const course = getCourse(ctx.index, code)
  const at = plannedAt(ctx, code)
  const i = props.contextSemester
  const label = semesterAt(ctx, i)
  const done = isDone(ctx, code)
  const check = checkCourse(ctx, code, i)
  const reason = reasonText(ctx, check, i)
  const slackInfo = done || (at === undefined && !check.ok) ? null : slackAt(props.slack, code, i)

  // Status banner is hidden for normal Disponível / No plano neste semestre; shown only when non-obvious.
  let banner: { cls: string; icon: ReactNode; text: string } | null = null
  if (done) {
    banner = { cls: 'done', icon: <Check strokeWidth={3} />, text: 'Feita' }
  } else if (at !== undefined) {
    const atLabel = semesterAt(ctx, at)
    const atCheck = at === i ? check : checkCourse(ctx, code, at)
    if (!atCheck.ok) {
      banner = {
        cls: 'warn',
        icon: <TriangleAlert strokeWidth={2.2} />,
        text: `No plano em ${atLabel}, com aviso. ${reasonText(ctx, atCheck, at)}`,
      }
    } else if (at !== i) {
      const here = check.ok ? ` Em ${label} também daria.` : ` Em ${label}: ${reason}`
      banner = { cls: 'planned', icon: <Check strokeWidth={3} />, text: `No plano em ${atLabel}.${here}` }
    }
  } else if (!check.ok) {
    banner = { cls: 'locked', icon: <Lock strokeWidth={2.2} />, text: `Bloqueada em ${label}. ${reason}` }
  }

  const requirementRows = course.prerequisites.map((p) => {
    const prereq = getCourse(ctx.index, p)
    const missing = !done && check.missing.some((m) => m.code === p)
    const pAt = plannedAt(ctx, p)
    const targetSem = pAt ?? latestValidSemesterBefore(ctx, p, i) ?? Math.max(0, i - 1)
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
        onClick={() => props.onOpenCourse(p, targetSem)}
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
          <small>{done ? 'Cumprido' : `${ok ? '' : 'Falta · '}Você terá ${check.credits.have} antes de ${label}`}</small>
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

  // Direct unlocks only (no indirect chain).
  const u = unlocks(ctx.index, code)

  // Alternative group (e.g. Segurança do Trabalho): allow swapping to sibling directly.
  const altGroup = ctx.index.groupOf.get(code)
  const altSiblings = altGroup ? altGroup.courses.filter((c) => c !== code).map((c) => getCourse(ctx.index, c)) : []

  // Move picker for planned courses: valid semesters across the plan.
  const moveOptions =
    !done && at !== undefined ? semesterOptionsFor(ctx, code, lastNavigableSemester(ctx.plan) + 1) : []
  const latestSlackSem = props.slack?.latest.get(code)

  // Locked recovery: find the earliest valid semester, or the first missing prerequisite.
  const earliestForLocked = !done && at === undefined && !check.ok ? earliestValidSemester(ctx, code, i - 1) : null
  const firstMissingPrereq =
    !done && at === undefined && !check.ok && earliestForLocked === null && check.missing.length > 0
      ? getCourse(ctx.index, check.missing[0].code)
      : null

  const showOffering = course.offeredIn.length === 1

  let cta: ReactNode
  if (done) {
    cta = (
      <>
        <button type="button" onClick={() => props.onSetDone([code], false)}>
          Desmarcar feita
        </button>
        <button type="button" className="p" onClick={() => props.onGoToDone(code)}>
          Ver em Feitas
        </button>
      </>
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
      <button type="button" onClick={() => props.onTogglePlanned(code, at)}>
        Tirar de {label}
      </button>
    )
  } else if (check.ok) {
    cta = (
      <button type="button" className="p" onClick={() => props.onTogglePlanned(code, i)}>
        Planejar em {label}
      </button>
    )
  } else if (earliestForLocked !== null) {
    cta = (
      <button type="button" className="p" onClick={() => props.onMove(code, earliestForLocked)}>
        Planejar em {semesterAt(ctx, earliestForLocked)} (1ª disponível)
      </button>
    )
  } else if (firstMissingPrereq) {
    const targetSem = latestValidSemesterBefore(ctx, firstMissingPrereq.code, i) ?? Math.max(0, i - 1)
    cta = (
      <>
        <button type="button" disabled>
          Bloqueada em {label}
        </button>
        <button type="button" className="p" onClick={() => props.onOpenCourse(firstMissingPrereq.code, targetSem)}>
          Ver {firstMissingPrereq.shortName}
        </button>
      </>
    )
  } else {
    cta = (
      <button type="button" className="p" disabled>
        Bloqueada em {label}
      </button>
    )
  }

  return (
    <div className="sh-body-wrap">
      {props.backLabel && props.onBack && (
        <button type="button" className="mini" style={{ marginBottom: 8 }} onClick={props.onBack}>
          <ArrowLeft aria-hidden /> Voltar para {props.backLabel}
        </button>
      )}
      <div className="sh-k">{course.noOfficialCode ? 'Sem código oficial' : course.code}</div>
      <h1 className="sh-name">{course.name}</h1>
      <div className={showOffering ? 'stat4' : 'stat3'}>
        <div>
          <div className="k">Créditos</div>
          <div className="v">
            {course.credits === 0 ? (
              `${course.hours} h`
            ) : (
              course.credits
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
        {showOffering && (
          <div>
            <div className="k">Oferta</div>
            <div className="v">{offeringText(course)}</div>
          </div>
        )}
      </div>

      {banner && (
        <div className={`banner ${banner.cls}`}>
          <span className="ic" aria-hidden>
            {banner.icon}
          </span>
          <span>{banner.text}</span>
        </div>
      )}

      {altGroup && altSiblings.length > 0 && (
        <div className="altbox">
          <span>
            <b>{altGroup.name}:</b> basta fazer uma das {altGroup.courses.length === 2 ? 'duas' : altGroup.courses.length}.
          </span>
          {!done && at !== undefined && (
            <div className="rowbtns" style={{ marginTop: 8 }}>
              {altSiblings.map((sib) => (
                <button
                  key={sib.code}
                  type="button"
                  className="mini"
                  onClick={() => props.onSwapAlternative(code, sib.code, at)}
                >
                  <ArrowRightLeft aria-hidden /> Trocar por {sib.shortName}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!done && at !== undefined && moveOptions.length > 1 && (
        <>
          <h2 className="sec">Mover para outro semestre</h2>
          <div className="moverow" role="group" aria-label="Mover disciplina para outro semestre">
            {moveOptions.map(({ semester: s, ok }) => {
              const sLabel = semesterAt(ctx, s)
              const isHere = s === at
              const delays = latestSlackSem !== undefined && s > latestSlackSem
              return (
                <button
                  key={sLabel}
                  type="button"
                  className={`movechip ${isHere ? 'cur' : ''} ${delays && ok ? 'late' : ''}`}
                  disabled={isHere || !ok}
                  onClick={() => props.onMove(code, s)}
                  aria-current={isHere ? 'true' : undefined}
                >
                  {sLabel}
                  {delays && ok && !isHere ? ' · atrasa' : ''}
                </button>
              )
            })}
          </div>
        </>
      )}

      <h2 className="sec">
        Pré-requisitos <span className="n">{requirementRows.length && !done ? `para ${label}` : ''}</span>
      </h2>
      {requirementRows.length ? requirementRows : <p className="lead">Nenhum. Pode ser feita quando quiser.</p>}

      <h2 className="sec">
        O que ela libera <span className="n">{u.direct.length}</span>
      </h2>
      {u.direct.length ? (
        <div className="ulist">
          {u.direct.map((d) => {
            const targetSem = plannedAt(ctx, d.code) ?? earliestValidSemester(ctx, d.code, i) ?? i + 1
            return (
              <button type="button" key={d.code} className="ul" onClick={() => props.onOpenCourse(d.code, targetSem)}>
                {d.name}
              </button>
            )
          })}
        </div>
      ) : (
        <p className="lead">Nenhuma disciplina depende diretamente desta.</p>
      )}

      {slackInfo && (
        <>
          <h2 className="sec">Folga</h2>
          <div className={`slackcard ${slackInfo.semesters === 0 || slackInfo.lateBy > 0 ? 'crit' : ''}`}>
            <Battery semesters={slackInfo.lateBy > 0 ? 0 : slackInfo.semesters} big />
            <p>
              {slackLong(slackInfo)}
              <small>
                {at !== i && `Contando a partir de ${label}. `}
                {slackInfo.lateBy > 0
                  ? `O ideal é cursar até ${semesterAt(ctx, slackInfo.latest)}.`
                  : slackInfo.semesters === 0
                    ? 'Se ela escorregar, a formatura escorrega junto.'
                    : `Dá para empurrar até ${semesterAt(ctx, slackInfo.latest)} sem mudar a data de formatura.`}{' '}
                {props.planComplete
                  ? `Formatura do plano: ${semesterAt(ctx, props.slack!.graduation)} (só obrigatórias).`
                  : `Considerando o resto completado automaticamente, com formatura em ${semesterAt(ctx, props.slack!.graduation)} (só obrigatórias).`}
              </small>
            </p>
          </div>
        </>
      )}

      {!slackInfo && !done && props.hasWarnings && (at !== undefined || check.ok) && (
        <>
          <h2 className="sec">Folga</h2>
          <div className="slackcard">
            <p>
              Folga indisponível enquanto houver avisos no plano.
              <small>Ajeite os avisos para voltar a calcular a folga.</small>
            </p>
            <button type="button" className="mini" onClick={props.onOpenWarnings}>
              Ver avisos →
            </button>
          </div>
        </>
      )}

      <div className="cta cta-sticky">{cta}</div>
    </div>
  )
}
