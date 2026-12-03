import { GraduationCap, Zap } from 'lucide-react'
import type { SlackResult } from '../../engine/slack'
import { slackAt } from '../slack'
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
  /** Slack for the plan, or null while unknown. */
  slack: SlackResult | null
  onOpenAutoPlan: () => void
}

const ETAPAS = Array.from({ length: 10 }, (_, k) => k + 1)
const etapaColor = (etapa: number) => `var(--color-e${Math.min(Math.max(etapa, 1), 10)})`
const PX_PER_CREDIT = 7

/** Overview, "Caminho" (docs/ui.md → Overview): every semester as a tower of course blocks. */
export function PathScreen({ ctx, summary, current, onOpenSemester, onOpenCourse, slack, onOpenAutoPlan }: PathScreenProps) {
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
      {!summary.allDone && (
        <div className="autoplan-row">
          <button type="button" className="pill solid" onClick={onOpenAutoPlan}>
            <span className="pill-ic">
              <Zap size={15} fill="currentColor" strokeWidth={0} aria-hidden /> Plano automático
            </span>
          </button>
          <span className="legend-mini">
            {summary.remaining > 0
              ? `Completa o plano com ${summary.remaining === 1 ? 'a disciplina que falta' : `as ${summary.remaining} que faltam`}.`
              : 'Sugere outros caminhos a partir deste plano.'}
          </span>
        </div>
      )}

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
                  const critical = !warn && slackAt(slack, c.code, i)?.semesters === 0
                  return (
                    <button
                      type="button"
                      key={c.code}
                      className={`blk ${warn ? 'w' : ''}`}
                      style={{ background: etapaColor(c.etapa), minHeight: Math.max(26, c.credits * PX_PER_CREDIT) }}
                      onClick={() => onOpenCourse(c.code, i)}
                      aria-label={`${c.name}${warn ? ', com aviso' : ''}${critical ? ', crítica' : ''}`}
                    >
                      <span className="bn">
                        {warn ? '⚠ ' : ''}
                        {c.shortName}
                      </span>
                      <span className="bc">{c.credits}</span>
                      {critical && (
                        <span className="k" title="crítica">
                          <Zap fill="currentColor" strokeWidth={0} aria-hidden />
                        </span>
                      )}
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
        Altura de cada bloco = créditos. Cor = etapa oficial.{' '}
        <Zap size={11} fill="var(--color-hot)" strokeWidth={0} aria-hidden style={{ display: 'inline' }} /> = crítica, listras =
        aviso.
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
