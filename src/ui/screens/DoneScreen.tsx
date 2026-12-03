import { Check } from 'lucide-react'
import type { Course } from '../../data/types'
import { doneAndPlannedCredits, doneCredits, type PlanContext } from '../../engine/rules'

interface DoneScreenProps {
  ctx: PlanContext
  onSetDone: (codes: string[], done: boolean) => void
}

/** Credit requirements shown as milestones on the progress bar. */
function milestones(courses: Course[]): { credits: number; label: string }[] {
  const byCredits = new Map<number, string>()
  for (const c of courses) {
    if (!c.minCredits || byCredits.has(c.minCredits)) continue
    byCredits.set(c.minCredits, c.shortName)
  }
  return [...byCredits].sort((a, b) => a[0] - b[0]).map(([credits, label]) => ({ credits, label }))
}

/** Done courses, "Feitas" (docs/ui.md → Done courses), with progress toward the credit requirements. */
export function DoneScreen({ ctx, onSetDone }: DoneScreenProps) {
  const total = ctx.index.requiredCredits
  const done = doneCredits(ctx)
  const withPlan = doneAndPlannedCredits(ctx)
  const marks = milestones(ctx.index.courses)
  const pct = (n: number) => `${Math.min(n / total, 1) * 100}%`
  const etapas = [...new Set(ctx.index.courses.map((c) => c.etapa))]

  return (
    <>
      <section className="donehero">
        <div style={{ fontSize: 13, color: 'var(--color-on-solid-mute)', fontWeight: 600 }}>Créditos obrigatórios feitos</div>
        <div className="big">
          {done} <small>de {total}</small>
        </div>
        <div
          className="dbar"
          role="img"
          aria-label={`${done} de ${total} créditos feitos, ${withPlan} contando o plano`}
        >
          <i className="dbar-plan" style={{ width: pct(withPlan) }} />
          <i style={{ width: pct(done) }} />
          {marks.map((m) => (
            <span key={m.credits} className="t" style={{ left: pct(m.credits) }} />
          ))}
        </div>
        <div className="dlegend">
          <span>
            <i className="sw done" /> Feitas
          </span>
          <span>
            <i className="sw plan" /> Com o plano: {withPlan} cr
          </span>
        </div>
        <div className="miles">
          {marks.map((m) => (
            <div key={m.credits} className={`mile ${done >= m.credits ? 'ok' : ''}`}>
              <b>{m.credits}</b>
              <span>
                {m.label}
                <br />
                {done >= m.credits ? '✓ liberado' : `faltam ${m.credits - done}`}
              </span>
            </div>
          ))}
        </div>
      </section>
      <p className="lead" style={{ marginTop: 14 }}>
        Toque em tudo o que você já passou. Vale para todos os planos e dá para mudar depois.
      </p>

      {etapas.map((e) => {
        const courses = ctx.index.courses.filter((c) => c.etapa === e)
        const n = courses.filter((c) => ctx.done.has(c.code)).length
        const all = n === courses.length
        const alternatives = ctx.index.curriculum.alternatives.filter((g) =>
          g.courses.some((code) => ctx.index.byCode.get(code)?.etapa === e),
        )
        return (
          <section className="etapa" key={e} aria-labelledby={`etapa-${e}`}>
            <div className="etapa-h">
              <div className="t">
                <b id={`etapa-${e}`}>Etapa {e}</b>
                <span>
                  {n} de {courses.length} feitas
                </span>
              </div>
              <button
                type="button"
                className={`pill ${all ? '' : 'solid'}`}
                onClick={() => onSetDone(courses.map((c) => c.code), !all)}
              >
                {all ? 'Desmarcar etapa' : 'Marcar etapa inteira'}
              </button>
            </div>
            <div className="tiles">
              {courses.map((c) => {
                const on = ctx.done.has(c.code)
                return (
                  <button
                    type="button"
                    key={c.code}
                    className={`tile ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    onClick={() => onSetDone([c.code], !on)}
                  >
                    <span className="tc">{on && <Check strokeWidth={3} aria-hidden />}</span>
                    <span className="tn">{c.name}</span>
                    <span className="tm">
                      {on ? 'Feita · ' : ''}
                      {c.credits} cr{c.noOfficialCode ? '' : ` · ${c.code}`}
                    </span>
                  </button>
                )
              })}
            </div>
            {alternatives.map((g) => (
              <p key={g.id} className="lead" style={{ fontSize: 12.5, marginTop: 8 }}>
                {g.name}: basta uma das {g.courses.length === 2 ? 'duas' : g.courses.length}.
              </p>
            ))}
          </section>
        )
      })}
    </>
  )
}
