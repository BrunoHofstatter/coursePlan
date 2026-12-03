import { CircleCheck, TriangleAlert } from 'lucide-react'
import { getCourse } from '../../engine/curriculum'
import { earliestValidSemester, semesterAt, type PlanContext, type PlanWarning } from '../../engine/rules'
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
                        {w.check.missing.map((m) => (
                          <div className="fc bad" key={m.code}>
                            {getCourse(ctx.index, m.code).shortName}
                            <small>
                              {m.plannedAt === null ? 'fora do plano' : semesterAt(ctx, m.plannedAt)}
                              {m.plannedAt === w.semester ? ' · mesmo semestre' : ''}
                            </small>
                          </div>
                        ))}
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
                        : ' Coloque os que faltam no plano, ou marque como feitos.'}
                    </p>
                  </>
                )}
                <div className="wacts">
                  {to !== null && (
                    <button type="button" className="pill solid" onClick={() => onMove(w.code, to)}>
                      Mover para {semesterAt(ctx, to)}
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
