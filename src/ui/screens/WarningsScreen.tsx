import { CircleCheck, TriangleAlert } from 'lucide-react'
import { getCourse } from '../../engine/curriculum'
import {
  earliestValidSemester,
  latestValidSemesterBefore,
  semesterAt,
  type PlanContext,
  type PlanWarning,
} from '../../engine/rules'
import { reasonText } from '../text'

interface WarningsScreenProps {
  ctx: PlanContext
  warnings: PlanWarning[]
  onMove: (code: string, semester: number) => void
  onOpenCourse: (code: string, semester: number) => void
}

/** Plan warnings, "Avisos" (docs/ui.md → Plan warnings). */
export function WarningsScreen({ ctx, warnings, onMove, onOpenCourse }: WarningsScreenProps) {
  if (!warnings.length) {
    return (
      <>
        <div className="wbig">Tudo certo por aqui.</div>
        <p className="lead">Nenhuma disciplina do plano está com problema.</p>
        <div className="okcard">
          <CircleCheck size={26} strokeWidth={2} aria-hidden />
          Todas as disciplinas planejadas têm os pré-requisitos em dia.
        </div>
      </>
    )
  }

  return (
    <>
      <div className="wbig">
        {warnings.length === 1 ? '1 coisa para ajeitar' : `${warnings.length} coisas para ajeitar`}
      </div>
      <p className="lead">
        Quando uma disciplina perde um pré-requisito, ela fica marcada com o motivo. Nada é apagado sem você mandar.
      </p>
      <div className="wlist">
        {warnings.map((w) => {
          const course = getCourse(ctx.index, w.code)
          const label = semesterAt(ctx, w.semester)
          const to = earliestValidSemester(ctx, w.code, w.semester)
          const hasPrereqProblem = w.check.missing.length > 0
          const hasCreditProblem = Boolean(w.check.credits && !w.check.credits.ok)
          const hasTermProblem = !w.check.term.ok

          // Direct fix when a single missing prerequisite isn't in the plan yet and fits in an earlier semester.
          const quickPrereq =
            w.check.missing.length === 1 && w.check.missing[0].plannedAt === null
              ? (() => {
                  const code = w.check.missing[0].code
                  const prev = latestValidSemesterBefore(ctx, code, w.semester)
                  return prev !== null ? { code, shortName: getCourse(ctx.index, code).shortName, semester: prev } : null
                })()
              : null

          return (
            <article className="wcard" key={w.code}>
              <div className="tape" />
              <div className="in">
                <div className="k">
                  <TriangleAlert size={15} strokeWidth={2.2} aria-hidden /> Aviso · {label}
                </div>
                <div className="nm">{course.name}</div>
                <div className="rs">{reasonText(ctx, w.check, w.semester)}</div>
                {hasPrereqProblem && (
                  <>
                    <div className="flow">
                      <div className="grp">
                        {w.check.missing.map((m) => {
                          const targetSem = latestValidSemesterBefore(ctx, m.code, w.semester) ?? Math.max(0, w.semester - 1)
                          const prereqCourse = getCourse(ctx.index, m.code)
                          return (
                            <button
                              type="button"
                              className="fc bad"
                              key={m.code}
                              onClick={() => onOpenCourse(m.code, targetSem)}
                              aria-label={`Abrir ${prereqCourse.name} em ${semesterAt(ctx, targetSem)}`}
                            >
                              {prereqCourse.shortName}
                              <small>
                                {m.plannedAt === null ? 'fora do plano' : semesterAt(ctx, m.plannedAt)}
                                {m.plannedAt === w.semester ? ' · mesmo semestre' : ''}
                              </small>
                            </button>
                          )
                        })}
                      </div>
                      <span className="ar" aria-hidden>
                        →
                      </span>
                      <div className="fc">
                        {course.shortName}
                        <small>{label}</small>
                      </div>
                    </div>
                    <p className="lead" style={{ fontSize: 13, margin: '10px 0 0' }}>
                      Pré-requisitos têm que vir num semestre <b>anterior</b>.
                      {to !== null
                        ? ` Em ${semesterAt(ctx, to)} já dá.`
                        : ' Toque no pré-requisito acima para colocá-lo antes ou marcá-lo como feito.'}
                    </p>
                  </>
                )}
                {!hasPrereqProblem && hasCreditProblem && w.check.credits && (
                  <p className="lead" style={{ fontSize: 13, margin: '10px 0 0' }}>
                    Faltam {w.check.credits.required - w.check.credits.have} créditos antes de {label}: planeje mais
                    disciplinas em semestres anteriores{to !== null ? ` ou mova para ${semesterAt(ctx, to)}` : ''}.
                  </p>
                )}
                {!hasPrereqProblem && !hasCreditProblem && hasTermProblem && (
                  <p className="lead" style={{ fontSize: 13, margin: '10px 0 0' }}>
                    Essa disciplina só é oferecida em semestres /{w.check.term.offeredIn[0]}.
                    {to !== null ? ` Em ${semesterAt(ctx, to)} já dá.` : ''}
                  </p>
                )}
                <div className="wacts">
                  {to !== null && (
                    <button type="button" className="pill solid" onClick={() => onMove(w.code, to)}>
                      Mover para {semesterAt(ctx, to)}
                    </button>
                  )}
                  {quickPrereq && (
                    <button
                      type="button"
                      className={to === null ? 'pill solid' : 'pill'}
                      onClick={() => onMove(quickPrereq.code, quickPrereq.semester)}
                    >
                      Planejar {quickPrereq.shortName} em {semesterAt(ctx, quickPrereq.semester)}
                    </button>
                  )}
                  <button type="button" className="pill" onClick={() => onOpenCourse(w.code, w.semester)}>
                    Ver disciplina
                  </button>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </>
  )
}
