import { ArrowRight, Check, ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { doneAndPlannedCredits, doneCredits, pendingZeroCreditDone, type PlanContext } from '../../engine/rules'
import type { SemesterId } from '../../engine/semesters'

interface DoneScreenProps {
  ctx: PlanContext
  firstSemester: SemesterId
  onSetDone: (codes: string[], done: boolean) => void
  onStartPlanning: () => void
  /** Optional course code to reveal and scroll into view (e.g. from "Editar em Feitas"). */
  focusCode?: string | null
  onClearFocus?: () => void
}

/** Done courses, "Feitas" (docs/ui.md → Done courses). */
export function DoneScreen({ ctx, firstSemester, onSetDone, onStartPlanning, focusCode, onClearFocus }: DoneScreenProps) {
  const total = ctx.index.requiredCredits
  const done = doneCredits(ctx)
  const withPlan = doneAndPlannedCredits(ctx)
  const pendingNoCredit = pendingZeroCreditDone(ctx)
  const pct = (n: number) => `${Math.min(n / total, 1) * 100}%`
  const etapas = [...new Set(ctx.index.courses.map((c) => c.etapa))]

  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())
  const [confirmUnmark, setConfirmUnmark] = useState<number | null>(null)
  const tileRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const normalizedQuery = query.trim().toLowerCase()
  const focusEtapa = focusCode ? ctx.index.byCode.get(focusCode)?.etapa : undefined
  if (focusEtapa !== undefined && !expanded.has(focusEtapa)) {
    setExpanded((prev) => new Set(prev).add(focusEtapa))
  }

  useEffect(() => {
    if (!focusCode) return
    requestAnimationFrame(() => {
      const el = tileRefs.current.get(focusCode)
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      el?.focus?.()
    })
    onClearFocus?.()
  }, [focusCode, onClearFocus])

  const toggleExpand = (e: number) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(e)) next.delete(e)
      else next.add(e)
      return next
    })

  return (
    <>
      <p className="lead" style={{ marginTop: 2, marginBottom: 12 }}>
        Marque só as disciplinas em que você <b>já passou</b>. O que você está cursando agora entra em {firstSemester}.
      </p>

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
        </div>
        <div className="dlegend">
          <span>
            <i className="sw done" /> Feitas
          </span>
          <span>
            <i className="sw plan" /> Com o plano: {withPlan} cr
          </span>
        </div>
        {done >= total && pendingNoCredit.length > 0 && (
          <p className="donehero-note">
            Créditos completos, mas ainda {pendingNoCredit.length === 1 ? 'falta' : 'faltam'}{' '}
            <b>{pendingNoCredit.map((c) => c.shortName).join(' e ')}</b>.
          </p>
        )}
      </section>

      <div className="handoff">
        <button type="button" className="pill solid handoff-btn" onClick={onStartPlanning}>
          <span>Pronto, planejar {firstSemester}</span>
          <ArrowRight size={16} strokeWidth={2.6} aria-hidden />
        </button>
      </div>

      <label className="searchbox">
        <Search size={16} aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar disciplina ou código…"
          aria-label="Buscar disciplina ou código"
        />
        {query && (
          <button type="button" className="searchclear" onClick={() => setQuery('')} aria-label="Limpar busca">
            <X size={16} />
          </button>
        )}
      </label>

      <div className="etapas">
        {etapas.map((e) => {
          const allCourses = ctx.index.courses.filter((c) => c.etapa === e)
          const courses = normalizedQuery
            ? allCourses.filter(
                (c) =>
                  c.name.toLowerCase().includes(normalizedQuery) ||
                  c.shortName.toLowerCase().includes(normalizedQuery) ||
                  (!c.noOfficialCode && c.code.toLowerCase().includes(normalizedQuery)),
              )
            : allCourses
          if (normalizedQuery && courses.length === 0) return null

          // An alternative group (e.g. Segurança do Trabalho) is one requirement, met by any of its courses.
          const single = allCourses.filter((c) => !ctx.index.groupOf.has(c.code))
          const alternatives = ctx.index.curriculum.alternatives.filter((g) =>
            g.courses.some((code) => ctx.index.byCode.get(code)?.etapa === e),
          )
          const groupMet = (g: (typeof alternatives)[number]) => g.courses.some((code) => ctx.done.has(code))
          const singlesDone = single.filter((c) => ctx.done.has(c.code)).length
          const n = singlesDone + alternatives.filter(groupMet).length
          const etapaTotal = single.length + alternatives.length
          const all = n === etapaTotal
          const onlyChoiceLeft = !all && singlesDone === single.length
          const collapsed = all && !normalizedQuery && !expanded.has(e)

          if (collapsed) {
            return (
              <section className="etapa etapa-done-row" key={e} aria-labelledby={`etapa-${e}`}>
                <button
                  type="button"
                  className="etapa-collapse"
                  aria-expanded={false}
                  onClick={() => toggleExpand(e)}
                >
                  <span className="tc on">
                    <Check strokeWidth={3} aria-hidden />
                  </span>
                  <span className="t">
                    <b id={`etapa-${e}`}>Etapa {e}</b>
                    <span>
                      {n} de {etapaTotal} feitas
                    </span>
                  </span>
                  <span className="ec-more">
                    Ver <ChevronRight size={16} aria-hidden />
                  </span>
                </button>
              </section>
            )
          }

          return (
            <section className="etapa" key={e} aria-labelledby={`etapa-${e}`}>
              <div className="etapa-h">
                <div className="t">
                  <b id={`etapa-${e}`}>Etapa {e}</b>
                  <span>
                    {n} de {etapaTotal} feitas
                  </span>
                </div>
                {all ? (
                  <div className="etapa-acts">
                    {!normalizedQuery && (
                      <button type="button" className="mini" onClick={() => toggleExpand(e)} aria-label={`Recolher Etapa ${e}`}>
                        <ChevronDown size={15} aria-hidden /> Recolher
                      </button>
                    )}
                    <button type="button" className="pill" onClick={() => setConfirmUnmark(confirmUnmark === e ? null : e)}>
                      Desmarcar etapa
                    </button>
                  </div>
                ) : (
                  !onlyChoiceLeft && (
                    // Marks every course except alternatives: the student picks which one they took.
                    <button
                      type="button"
                      className="pill solid"
                      onClick={() => {
                        setConfirmUnmark(null)
                        onSetDone(
                          single.map((c) => c.code),
                          true,
                        )
                      }}
                    >
                      Marcar etapa inteira
                    </button>
                  )
                )}
              </div>

              {confirmUnmark === e && all && (
                <div className="confirm" role="alert" style={{ marginBottom: 10 }}>
                  Desmarcar toda a Etapa {e}? Disciplinas planejadas que dependem dela podem ficar com aviso.
                  <div className="row">
                    <button
                      type="button"
                      className="mini danger"
                      onClick={() => {
                        onSetDone(
                          allCourses.map((c) => c.code),
                          false,
                        )
                        setConfirmUnmark(null)
                      }}
                    >
                      Desmarcar Etapa {e}
                    </button>
                    <button type="button" className="mini" onClick={() => setConfirmUnmark(null)}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              <div className="tiles">
                {courses.map((c) => {
                  const on = ctx.done.has(c.code)
                  return (
                    <button
                      type="button"
                      key={c.code}
                      ref={(el) => {
                        if (el) tileRefs.current.set(c.code, el)
                        else tileRefs.current.delete(c.code)
                      }}
                      className={`tile ${on ? 'on' : ''}`}
                      aria-pressed={on}
                      onClick={() => onSetDone([c.code], !on)}
                    >
                      <span className="tc">{on && <Check strokeWidth={3} aria-hidden />}</span>
                      <span className="tn">{c.name}</span>
                      <span className="tm">
                        {on ? 'Feita · ' : ''}
                        {c.credits === 0 ? `${c.hours} h` : `${c.credits} cr`}
                        {c.noOfficialCode ? '' : ` · ${c.code}`}
                      </span>
                    </button>
                  )
                })}
              </div>
              {!normalizedQuery &&
                alternatives.map((g) => {
                  const either = g.courses.length === 2 ? 'duas' : g.courses.length
                  return groupMet(g) ? (
                    <p key={g.id} className="lead" style={{ fontSize: 12.5, marginTop: 8 }}>
                      {g.name}: basta uma das {either}.
                    </p>
                  ) : (
                    <p key={g.id} className="lead" style={{ fontSize: 13, marginTop: 8, color: 'var(--color-ink)', fontWeight: 600 }}>
                      {g.name}: basta uma das {either}. Toque na que você fez.
                    </p>
                  )
                })}
            </section>
          )
        })}
      </div>
    </>
  )
}
