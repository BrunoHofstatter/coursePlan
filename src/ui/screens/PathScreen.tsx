import { GraduationCap, TriangleAlert, Zap } from 'lucide-react'
import { useEffect, useRef } from 'react'
import {
  checkCourse,
  coursesIn,
  creditsIn,
  etapaAfter,
  semesterAt,
  semesterNumber,
  type PlanContext,
  type PlanSummary,
} from '../../engine/rules'
import type { SemesterId } from '../../engine/semesters'
import { plural } from '../text'

interface PathScreenProps {
  ctx: PlanContext
  summary: PlanSummary
  current: number
  entrySemester?: SemesterId
  onOpenSemester: (i: number) => void
  onOpenCourse: (code: string, semester: number) => void
  onOpenWarnings: () => void
  onOpenAutoPlan: () => void
}

const ETAPAS = Array.from({ length: 10 }, (_, k) => k + 1)
const etapaColor = (etapa: number) => `var(--color-e${Math.min(Math.max(etapa, 1), 10)})`
const PX_PER_CREDIT = 7

/** Overview, "Caminho" (docs/ui.md → Overview): every semester as a tower of course blocks. */
export function PathScreen({
  ctx,
  summary,
  current,
  entrySemester,
  onOpenSemester,
  onOpenCourse,
  onOpenWarnings,
  onOpenAutoPlan,
}: PathScreenProps) {
  // Show at least one (empty) semester so a new plan isn't a blank screen.
  const count = Math.max(ctx.plan.semesters.length, 1)
  const graduation = summary.graduation
  const hasWarnings = summary.warnings > 0
  const towersRef = useRef<HTMLDivElement>(null)

  // Keep the active semester tower visible when returning to Caminho.
  useEffect(() => {
    const el = towersRef.current?.querySelector<HTMLElement>('.tw-h.cur')
    el?.scrollIntoView?.({ inline: 'center', block: 'nearest' })
  }, [ctx.plan.id, current])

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
        {hasWarnings ? (
          <button type="button" className="sum grad warn-sum" onClick={onOpenWarnings}>
            <div className="k">Formatura*</div>
            <div className="v" style={{ fontSize: 16 }}>
              ⚠ {summary.warnings} {plural(summary.warnings, 'aviso', 'avisos')}
            </div>
          </button>
        ) : (
          <div className="sum grad">
            <div className="k">Formatura*</div>
            <div className="v">{summary.allDone ? 'concluída' : (graduation ?? 'incompleto')}</div>
          </div>
        )}
      </div>

      {!summary.allDone && (
        <div className="autoplan-row">
          <button type="button" className="pill solid" onClick={onOpenAutoPlan}>
            <span className="pill-ic">
              <Zap size={15} fill="currentColor" strokeWidth={0} aria-hidden />{' '}
              {summary.remaining > 0 ? 'Plano automático' : 'Ajustar / recalcular plano'}
            </span>
          </button>
        </div>
      )}

      <div className="towers" ref={towersRef}>
        {Array.from({ length: count }, (_, i) => {
          const etapa = etapaAfter(ctx, i)
          const previous = etapaAfter(ctx, i - 1)
          const up = previous !== null && (etapa === null || etapa > previous)
          const label = semesterAt(ctx, i)
          const ord = semesterNumber(entrySemester, ctx.plan.start, i)
          return (
            <section className="tower" key={label}>
              <button
                type="button"
                className={`tw-h ${i === current ? 'cur' : ''}`}
                onClick={() => onOpenSemester(i)}
                aria-label={`Abrir ${label} (${ord}º semestre)`}
              >
                <div className="o">{ord}º sem</div>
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
                      style={{ background: etapaColor(c.etapa), minHeight: Math.max(32, c.credits * PX_PER_CREDIT) }}
                      onClick={() => onOpenCourse(c.code, i)}
                      aria-label={`${c.name}${warn ? ', com aviso' : ''}`}
                    >
                      <span className="bn">
                        {warn ? '⚠ ' : ''}
                        {c.shortName}
                      </span>
                      <span className="bc">{c.credits === 0 ? `${c.hours}h` : c.credits}</span>
                    </button>
                  )
                })}
              </div>
              <div className="tw-f">
                <span className={up ? 'up' : ''}>{etapa === null ? (hasWarnings ? 'revisar' : 'formatura') : `→ etapa ${etapa}`}</span>
              </div>
            </section>
          )
        })}
        <section className="gradcard">
          {hasWarnings ? (
            <TriangleAlert size={36} strokeWidth={1.9} style={{ color: 'var(--color-sun)' }} aria-hidden />
          ) : (
            <GraduationCap size={40} strokeWidth={1.8} aria-hidden />
          )}
          <div>
            <div style={{ fontSize: 12, color: 'var(--color-on-solid-mute)', fontWeight: 600 }}>
              {hasWarnings
                ? 'Previsão pendente'
                : graduation
                  ? 'Formatura prevista'
                  : summary.allDone
                    ? 'Tudo feito'
                    : 'Plano incompleto'}
            </div>
            <div className="s" style={hasWarnings ? { fontSize: 22 } : undefined}>
              {hasWarnings
                ? `revisar ${summary.warnings} ${plural(summary.warnings, 'aviso', 'avisos')}`
                : (graduation ?? (summary.allDone ? '🎓' : `faltam ${summary.remaining}`))}
            </div>
          </div>
          {hasWarnings ? (
            <button type="button" className="mini" onClick={onOpenWarnings}>
              Abrir Avisos →
            </button>
          ) : (
            <p>* Estimativa que conta só as disciplinas obrigatórias. Eletivas não entram na conta.</p>
          )}
        </section>
      </div>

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
