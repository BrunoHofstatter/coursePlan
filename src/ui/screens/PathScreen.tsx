import { GraduationCap } from 'lucide-react'
import {
  checkCourse,
  coursesIn,
  creditsIn,
  etapaAfter,
  semesterAt,
  type PlanContext,
  type PlanSummary,
} from '../../engine/rules'
import { plural } from '../text'

interface PathScreenProps {
  ctx: PlanContext
  summary: PlanSummary
  current: number
  onOpenSemester: (i: number) => void
  onOpenCourse: (code: string, semester: number) => void
}

const ETAPAS = Array.from({ length: 10 }, (_, k) => k + 1)
const etapaColor = (etapa: number) => `var(--color-e${Math.min(Math.max(etapa, 1), 10)})`
const PX_PER_CREDIT = 7

/** Overview, "Caminho" (docs/ui.md → Overview): every semester as a tower of course blocks. */
export function PathScreen({ ctx, summary, current, onOpenSemester, onOpenCourse }: PathScreenProps) {
  // Show at least one (empty) semester so a new plan isn't a blank screen.
  const count = Math.max(ctx.plan.semesters.length, 1)
  const graduation = summary.graduation

  return (
    <>
      <h2 className="sec" style={{ marginTop: 6 }}>
        Seu caminho até a formatura
      </h2>
      <div className="sumrow">
        <div className="sum">
          <div className="k">Semestres</div>
          <div className="v">{summary.semesterCount}</div>
        </div>
        <div className="sum">
          <div className="k">Média</div>
          <div className="v">{summary.averageCredits} cr</div>
        </div>
        <div className="sum grad">
          <div className="k">Formatura*</div>
          <div className="v">{summary.allDone ? 'concluída' : (graduation ?? 'incompleto')}</div>
        </div>
      </div>

      <div className="towers">
        {Array.from({ length: count }, (_, i) => {
          const etapa = etapaAfter(ctx, i)
          const previous = etapaAfter(ctx, i - 1)
          const up = previous !== null && (etapa === null || etapa > previous)
          const label = semesterAt(ctx, i)
          return (
            <section className="tower" key={label}>
              <button
                type="button"
                className={`tw-h ${i === current ? 'cur' : ''}`}
                onClick={() => onOpenSemester(i)}
                aria-label={`Abrir ${label}`}
              >
                <div className="s">{label}</div>
                <div className="c">{creditsIn(ctx, i)} créditos</div>
              </button>
              <div className="blocks">
                {coursesIn(ctx, i).map((c) => {
                  const warn = !checkCourse(ctx, c.code, i).ok
                  return (
                    <button
                      type="button"
                      key={c.code}
                      className={`blk ${warn ? 'w' : ''}`}
                      style={{ background: etapaColor(c.etapa), minHeight: Math.max(26, c.credits * PX_PER_CREDIT) }}
                      onClick={() => onOpenCourse(c.code, i)}
                      aria-label={`${c.name}${warn ? ', com aviso' : ''}`}
                    >
                      <span className="bn">
                        {warn ? '⚠ ' : ''}
                        {c.shortName}
                      </span>
                      <span className="bc">{c.credits}</span>
                    </button>
                  )
                })}
              </div>
              <div className="tw-f">
                <span className={up ? 'up' : ''}>{etapa === null ? 'formatura' : `→ etapa ${etapa}`}</span>
              </div>
            </section>
          )
        })}
        <section className="gradcard">
          <GraduationCap size={40} strokeWidth={1.8} aria-hidden />
          <div>
            <div style={{ fontSize: 12, color: 'var(--color-on-solid-mute)', fontWeight: 600 }}>
              {graduation ? 'Formatura prevista' : summary.allDone ? 'Tudo feito' : 'Plano incompleto'}
            </div>
            <div className="s">
              {graduation ?? (summary.allDone ? '🎓' : `faltam ${summary.remaining}`)}
            </div>
          </div>
          <p>* Estimativa que conta só as disciplinas obrigatórias. Eletivas não entram na conta.</p>
          {summary.warnings > 0 && (
            <p style={{ color: 'var(--color-sun)' }}>
              ⚠ Há {summary.warnings} {plural(summary.warnings, 'aviso', 'avisos')} no plano.
            </p>
          )}
        </section>
      </div>

      <p className="lead" style={{ fontSize: 13 }}>
        Altura de cada bloco = créditos. Cor = etapa oficial. Listras = aviso.
        {/* Crítica markers (zap) come with slack, in the auto-plan phase. */}
      </p>
      <div className="etlegend" style={{ marginTop: 8 }}>
        {ETAPAS.map((e) => (
          <span key={e} style={{ background: etapaColor(e) }}>
            E{e}
          </span>
        ))}
      </div>
    </>
  )
}
