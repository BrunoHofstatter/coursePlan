import { ArrowDown, ArrowLeft, Minus, Pin, Plus, SlidersHorizontal } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { autoPlan, loadOf, settingsForPlan, type AutoPlanOption, type AutoPlanResult, type OptionKind } from '../../engine/autoplan'
import { getCourse, type CurriculumIndex } from '../../engine/curriculum'
import { DEFAULT_PLAN_SETTINGS, MAX_CAP, MIN_CAP, type Plan, type PlanSettings } from '../../engine/model'
import { stripAutoAdded, uniqueName } from '../../engine/plans'
import { createContext, creditsIn, etapaAfter, remainingCourses, semesterAt, type PlanContext } from '../../engine/rules'
import { addSemesters, semesterDiff, type SemesterId } from '../../engine/semesters'
import { plural } from '../text'

interface AutoPlanSheetProps {
  /** The active plan, seen against the done courses. */
  ctx: PlanContext
  /** Every plan, to pick a name that isn't taken. */
  plans: Plan[]
  onChangeSettings: (settings: PlanSettings) => void
  /** Apply the chosen option in place to the current plan. */
  onApply: (semesters: string[][], added: string[], settings: PlanSettings) => void
  /** Save the chosen option as a brand-new plan. */
  onSave: (plan: Omit<Plan, 'id'>) => void
  onOpenWarnings: () => void
  /** Incremented by parent when phone Back should exit preview back to options. */
  previewBackSignal?: number
  onPreviewChange?: (inPreview: boolean) => void
  /** False while the sheet is closed (it stays mounted to slide away): nothing is computed then. */
  open: boolean
}

const semestersText = (n: number) => `${n} ${plural(n, 'semestre', 'semestres')}`

const TITLES: Record<OptionKind, string> = {
  fastest: 'Mais rápido',
  balanced: 'Mais rápido, equilibrado',
  extra: '+1 semestre',
}
const BLURBS: Record<OptionKind, string> = {
  fastest: 'Forma o quanto antes, com os semestres cheios no começo.',
  balanced: 'Mesma formatura, com os créditos espalhados por igual.',
  extra: 'Um semestre a mais, com semestres mais leves.',
}

function Stepper({ value, onChange, label, muted }: { value: number; onChange: (v: number) => void; label: string; muted?: boolean }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" disabled={value <= MIN_CAP} onClick={() => onChange(value - 1)} aria-label={`Diminuir ${label}`}>
        <Minus size={16} strokeWidth={2.6} />
      </button>
      <output className={muted ? 'muted' : ''} aria-live="polite">
        {value}
      </output>
      <button type="button" disabled={value >= MAX_CAP} onClick={() => onChange(value + 1)} aria-label={`Aumentar ${label}`}>
        <Plus size={16} strokeWidth={2.6} />
      </button>
    </div>
  )
}

/** Per-semester credits (in the active cap unit) and etapa reached, as small bars. */
function Bars({ ctx, effectiveCredits }: { ctx: PlanContext; effectiveCredits: boolean }) {
  const n = ctx.plan.semesters.length
  const loads = Array.from({ length: n }, (_, i) =>
    loadOf(ctx.index, ctx.plan.semesters[i] ?? [], { effectiveCredits }),
  )
  const max = Math.max(1, ...loads)
  const describe = (i: number) => {
    const etapa = etapaAfter(ctx, i)
    return `${semesterAt(ctx, i)}: ${loads[i]} créditos${effectiveCredits ? ' efetivos' : ''}, ${etapa === null ? 'formatura' : `etapa ${etapa}`}`
  }
  return (
    <>
      <span className="sr-only">{Array.from({ length: n }, (_, i) => describe(i)).join('; ')}.</span>
      <span className="apbars" aria-hidden>
        {Array.from({ length: n }, (_, i) => {
          const credits = loads[i]
          const etapa = etapaAfter(ctx, i)
          return (
            <span key={i} className="apbar">
              <span className="v">{credits}</span>
              <i style={{ height: `${Math.max(4, (credits / max) * 44)}px` }} />
              <span className="e">{etapa === null ? '🎓' : `E${etapa}`}</span>
            </span>
          )
        })}
      </span>
    </>
  )
}

/** What to tell the student when no option could be made. */
function blockedText(result: AutoPlanResult, index: CurriculumIndex): string {
  const names = (codes: string[]) => codes.map((c) => getCourse(index, c).name).join(', ')
  const b = result.blocked
  if (!b) return ''
  switch (b.reason) {
    case 'warnings':
      return `Este plano tem ${plural(b.codes.length, 'uma disciplina com aviso', 'disciplinas com aviso')} (${names(b.codes)}). Ajeite em Avisos primeiro: o plano automático não mexe no que você colocou.`
    case 'cap':
      return `${names(b.codes)} ${plural(b.codes.length, 'tem', 'têm')} mais créditos que o limite. Aumente o limite de créditos${b.codes.some((c) => getCourse(index, c).classCredits !== undefined) ? ' ou ative os créditos efetivos' : ''}.`
    case 'conflict':
      return `Não dá para completar sem mexer no que você já colocou: ${names(b.codes)}. Tire ${plural(b.codes.length, 'essa disciplina', 'essas disciplinas')} do plano (ou mude de semestre) e tente de novo.`
    case 'noRoom':
      return 'Não deu para completar o plano com esses ajustes. Destrave algum semestre ou aumente o limite de créditos.'
  }
}

/** The auto-plan (docs/design-decisions.md → Auto-plan). */
export function AutoPlanSheet({
  ctx,
  plans,
  onChangeSettings,
  onApply,
  onSave,
  onOpenWarnings,
  previewBackSignal,
  onPreviewChange,
  open,
}: AutoPlanSheetProps) {
  const plan = ctx.plan
  const settings = plan.settings ?? DEFAULT_PLAN_SETTINGS
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showSemesters, setShowSemesters] = useState(false)
  const [chosen, setChosen] = useState<{ option: AutoPlanOption; settings: PlanSettings } | null>(null)
  const [name, setName] = useState('')
  const optionsRef = useRef<HTMLHeadingElement>(null)

  const remaining = remainingCourses(ctx).length
  const canRecalculate = remaining === 0 && Boolean(plan.autoAdded?.length)

  // When recalculating a previously auto-filled plan, strip auto-added courses and preserve manual ones.
  const basePlan = useMemo(() => (canRecalculate ? stripAutoAdded(plan) : plan), [canRecalculate, plan])
  const baseCtx = useMemo(
    () => (canRecalculate ? createContext(ctx.index, ctx.done, basePlan) : ctx),
    [canRecalculate, ctx, basePlan],
  )

  const deferredCtx = useDeferredValue(baseCtx)
  const deferredPlan = deferredCtx.plan
  const computing = deferredCtx !== baseCtx
  const result = useMemo<AutoPlanResult>(
    () =>
      open
        ? autoPlan(ctx.index, deferredCtx.done, deferredPlan, settingsForPlan(deferredPlan))
        : { options: [], feasible: true, lowerBound: { chain: 0, credits: 0 } },
    [open, ctx.index, deferredCtx, deferredPlan],
  )
  const resultSettings = deferredPlan.settings ?? DEFAULT_PLAN_SETTINGS

  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    onPreviewChange?.(chosen !== null)
    if (!chosen) return
    top.current?.closest('.sh-scroll')?.scrollTo?.(0, 0)
    ;(top.current?.nextElementSibling as HTMLElement | null)?.focus()
  }, [chosen, onPreviewChange])

  const lastBackSignal = useRef(previewBackSignal ?? 0)
  useEffect(() => {
    if (previewBackSignal && previewBackSignal !== lastBackSignal.current) {
      lastBackSignal.current = previewBackSignal
      setChosen(null)
    }
  }, [previewBackSignal])

  const update = (patch: Partial<PlanSettings>) => onChangeSettings({ ...settings, ...patch })
  const setOverride = (semester: SemesterId, cap: number) => {
    const capOverrides = { ...settings.capOverrides }
    if (cap === settings.cap) delete capOverrides[semester]
    else capOverrides[semester] = cap
    update({ capOverrides })
  }
  const toggleLock = (semester: SemesterId) =>
    update({
      locked: settings.locked.includes(semester)
        ? settings.locked.filter((s) => s !== semester)
        : [...settings.locked, semester],
    })

  const savedIndexes = [...settings.locked, ...Object.keys(settings.capOverrides)].map((s) => semesterDiff(plan.start, s))
  const longest = Math.max(
    basePlan.semesters.length,
    ...result.options.map((o) => o.plan.semesters.length),
    ...savedIndexes.map((i) => i + 1),
  )
  const semesterRows = Array.from({ length: Math.max(longest + 1, 4) }, (_, i) => addSemesters(plan.start, i))
  const lockedCount = settings.locked.filter((s) => semesterDiff(plan.start, s) >= 0).length
  const overrideCount = Object.keys(settings.capOverrides).filter((s) => semesterDiff(plan.start, s) >= 0).length

  const ctxOf = (o: AutoPlanOption) => createContext(ctx.index, ctx.done, o.plan)
  const unit = resultSettings.effectiveCredits ? 'cr efetivos' : 'cr'

  const saveAsNew = (e: FormEvent) => {
    e.preventDefault()
    if (!chosen || !name.trim()) return
    onSave({
      name: name.trim(),
      start: plan.start,
      semesters: chosen.option.plan.semesters,
      settings: chosen.settings,
      autoAdded: [...chosen.option.added],
    })
  }

  const summaryBits = [
    `até ${settings.cap} cr`,
    settings.reserveEtapa10 ? 'Etapa 10 no fim' : null,
    settings.maximizeOrdenamento ? 'ordenamento' : null,
    settings.effectiveCredits ? 'cr efetivos' : null,
    lockedCount ? `${lockedCount} ${plural(lockedCount, 'fixado', 'fixados')}` : null,
  ].filter(Boolean)

  if (chosen) {
    const option = chosen.option
    const octx = ctxOf(option)
    const eff = chosen.settings.effectiveCredits
    return (
      <form onSubmit={saveAsNew} className="sh-body-wrap">
        <div ref={top} />
        <button type="button" className="mini" onClick={() => setChosen(null)}>
          <ArrowLeft aria-hidden /> Voltar às opções
        </button>
        <h1 className="sh-title" style={{ marginTop: 12 }}>
          {TITLES[option.kind]}
        </h1>
        <p className="lead" style={{ marginTop: 6 }}>
          Formatura em {semesterAt(octx, option.graduation)}* · {semestersText(option.plan.semesters.length)}. As disciplinas
          com borda tracejada são as que você colocou manualmente.
        </p>
        <div className="aplist">
          {option.plan.semesters.map((codes, i) => {
            const etapa = etapaAfter(octx, i)
            const official = creditsIn(octx, i)
            const effective = loadOf(ctx.index, codes, { effectiveCredits: eff })
            const crText = eff && effective !== official ? `${effective} p/ limite · ${official} oficiais` : `${official} cr`
            return (
              <section key={i} className="apsem" aria-label={semesterAt(octx, i)}>
                <div className="apsem-h">
                  <b>{semesterAt(octx, i)}</b>
                  <span>
                    {crText} · {etapa === null ? 'formatura' : `→ etapa ${etapa}`}
                  </span>
                </div>
                <div className="chips">
                  {codes.length === 0 && <span className="ch">nada</span>}
                  {codes.map((code) => {
                    const mine = !option.added.has(code)
                    return (
                      <span key={code} className={`ch ${mine ? 'elsewhere' : ''}`}>
                        {getCourse(ctx.index, code).shortName}
                        {mine && <span className="sr-only"> (sua)</span>}
                      </span>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
        <p className="foot left">* Estimativa que conta só as disciplinas obrigatórias. Eletivas não entram na conta.</p>
        <label className="field">
          <span>Nome (se salvar como plano novo)</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="cta cta-sticky cta-col">
          <button
            type="button"
            className="p"
            onClick={() => onApply(option.plan.semesters, [...option.added], chosen.settings)}
          >
            Aplicar em “{plan.name}”
          </button>
          <button type="submit" disabled={!name.trim()}>
            Salvar como plano novo
          </button>
        </div>
      </form>
    )
  }

  const fastestPreview = result.feasible && result.options[0] ? result.options[0] : null

  return (
    <div className="sh-body-wrap">
      <h1 className="sh-title">Plano automático</h1>
      <p className="lead" style={{ marginTop: 6 }}>
        {canRecalculate
          ? `Recalcula “${plan.name}” mantendo fixas as disciplinas que você colocou manualmente.`
          : `Completa “${plan.name}” em volta do que você já colocou: nada do que você escolheu sai do lugar.`}
      </p>

      <div className="ap-summary-bar">
        <span className="ap-summary-txt">{summaryBits.join(' · ')}</span>
        <button
          type="button"
          className={`mini ${settingsOpen ? 'on' : ''}`}
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((v) => !v)}
        >
          <SlidersHorizontal aria-hidden /> {settingsOpen ? 'Fechar ajustes' : 'Ajustar'}
        </button>
      </div>

      {settingsOpen && (
        <div className="formcard" style={{ marginTop: 8 }}>
          <div className="setrow">
            <span>
              <b>Créditos por semestre</b>
              <small>O limite que o plano automático respeita.</small>
            </span>
            <Stepper value={settings.cap} label="créditos por semestre" onChange={(cap) => update({ cap })} />
          </div>
          <div className="setrow">
            <span>
              <b id="ap-e10">Último semestre só para Etapa 10</b>
              <small>Deixa TCC, Estágio e Segurança do Trabalho juntos no último semestre, sem outras disciplinas.</small>
            </span>
            <button
              type="button"
              className="switch"
              aria-pressed={settings.reserveEtapa10}
              aria-labelledby="ap-e10"
              onClick={() => update({ reserveEtapa10: !settings.reserveEtapa10 })}
            >
              <span className="tr" />
            </button>
          </div>
          <div className="setrow">
            <span>
              <b id="ap-ord">Maximizar ordenamento</b>
              <small>Termina a etapa mais baixa o quanto antes, mesmo que custe um semestre.</small>
            </span>
            <button
              type="button"
              className="switch"
              aria-pressed={settings.maximizeOrdenamento}
              aria-labelledby="ap-ord"
              onClick={() => update({ maximizeOrdenamento: !settings.maximizeOrdenamento })}
            >
              <span className="tr" />
            </button>
          </div>
          <div className="setrow">
            <span>
              <b id="ap-eff">Créditos efetivos</b>
              <small>Conta os Projetos Integradores como 2 créditos no limite (eles têm 2 de aula).</small>
            </span>
            <button
              type="button"
              className="switch"
              aria-pressed={settings.effectiveCredits}
              aria-labelledby="ap-eff"
              onClick={() => update({ effectiveCredits: !settings.effectiveCredits })}
            >
              <span className="tr" />
            </button>
          </div>
          <button
            type="button"
            className="mini"
            aria-expanded={showSemesters}
            onClick={() => setShowSemesters((v) => !v)}
            style={{ marginTop: 10 }}
          >
            {showSemesters ? 'Esconder semestres' : 'Ajustar semestres'}
            {(lockedCount > 0 || overrideCount > 0) &&
              ` · ${[lockedCount && `${lockedCount} ${plural(lockedCount, 'fixado', 'fixados')}`, overrideCount && `${overrideCount} com limite próprio`].filter(Boolean).join(', ')}`}
          </button>
          {showSemesters && (
            <div className="semsets">
              <p className="legend-mini" style={{ margin: '10px 2px 4px' }}>
                Fixado = o plano automático não coloca nada nele. O número é o limite de créditos daquele semestre.
              </p>
              {semesterRows.map((s) => {
                const isLocked = settings.locked.includes(s)
                const cap = settings.capOverrides[s] ?? settings.cap
                return (
                  <div key={s} className="semset">
                    <b>{s}</b>
                    <button
                      type="button"
                      className={`mini ${isLocked ? 'on' : ''}`}
                      aria-pressed={isLocked}
                      aria-label={`Fixar ${s}`}
                      onClick={() => toggleLock(s)}
                    >
                      <Pin aria-hidden /> {isLocked ? 'Fixado' : 'Fixar'}
                    </button>
                    <Stepper
                      value={cap}
                      muted={settings.capOverrides[s] === undefined}
                      label={`limite de ${s}`}
                      onChange={(v) => setOverride(s, v)}
                    />
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      <h2 className="sec" ref={optionsRef}>
        Opções <span className="n">{computing ? 'calculando…' : ''}</span>
      </h2>
      {remaining === 0 && !canRecalculate && (
        <p className="lead" style={{ marginBottom: 10 }}>
          Este plano já tem todas as obrigatórias colocadas manualmente. Você pode mudar os ajustes acima (que também valem
          para a folga) ou criar um plano novo para testar outros caminhos.
        </p>
      )}
      {!result.feasible ? (
        <div className="empty" role="status">
          <p>{blockedText(result, ctx.index)}</p>
          {result.blocked?.reason === 'warnings' && (
            <button type="button" className="pill solid" style={{ marginTop: 12 }} onClick={onOpenWarnings}>
              Ver avisos →
            </button>
          )}
        </div>
      ) : (
        <div className="apcards" aria-busy={computing}>
          {result.options.map((o) => {
            const octx = ctxOf(o)
            const cost =
              o.kind === 'fastest' && result.graduationWithoutOrdenamento !== undefined
                ? o.graduation - result.graduationWithoutOrdenamento
                : 0
            return (
              <button
                type="button"
                key={o.kind}
                className="apcard"
                disabled={computing}
                onClick={() => {
                  setChosen({ option: o, settings: deferredPlan.settings ?? DEFAULT_PLAN_SETTINGS })
                  setName(uniqueName(plans, `${plan.name} · ${TITLES[o.kind]}`))
                }}
              >
                <span className="apcard-h">
                  <b>{TITLES[o.kind]}</b>
                  <span className="ch">{`até ${o.maxLoad} ${unit}`}</span>
                </span>
                <span className="apcard-g">
                  Formatura <b>{semesterAt(octx, o.graduation)}</b>* · {semestersText(o.plan.semesters.length)}
                </span>
                <span className="apcard-b">{BLURBS[o.kind]}</span>
                {cost > 0 && (
                  <span className="ch crit" style={{ alignSelf: 'flex-start' }}>
                    +{cost} {plural(cost, 'semestre', 'semestres')} pelo ordenamento
                  </span>
                )}
                {cost <= 0 && resultSettings.maximizeOrdenamento && result.graduationWithoutOrdenamento !== undefined && o.kind === 'fastest' && (
                  <span className="ch slack" style={{ alignSelf: 'flex-start' }}>
                    Ordenamento sem custo
                  </span>
                )}
                <Bars ctx={octx} effectiveCredits={resultSettings.effectiveCredits} />
              </button>
            )
          })}
        </div>
      )}
      <p className="foot left">
        * Estimativa que conta só as disciplinas obrigatórias. Eletivas não entram na conta. As barras mostram os{' '}
        {resultSettings.effectiveCredits ? 'créditos efetivos' : 'créditos'} de cada semestre e a etapa ao concluir.
      </p>

      {settingsOpen && fastestPreview && (
        <div className="ap-livebar">
          <span>
            Mais rápido: <b>{semesterAt(ctxOf(fastestPreview), fastestPreview.graduation)}</b> ({fastestPreview.plan.semesters.length} sem.)
          </span>
          <button
            type="button"
            className="mini"
            onClick={() => optionsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })}
          >
            Ver opções <ArrowDown size={14} aria-hidden />
          </button>
        </div>
      )}
    </div>
  )
}
