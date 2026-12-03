import { Check } from 'lucide-react'
import { useMemo, useState } from 'react'
import { getCourse, type CurriculumIndex } from '../../engine/curriculum'
import type { SemesterEnd } from '../../engine/plans'
import { plural } from '../text'

interface SemesterEndSheetProps {
  end: SemesterEnd
  curriculum: CurriculumIndex
  onConfirm: (confirmed: string[]) => void
  onLater: () => void
}

/**
 * "2026/2 terminou" prompt (docs/design-decisions.md → Plans). Names the source plan and lets
 * the student choose which plan they actually followed if several had courses in that semester.
 */
export function SemesterEndSheet({ end, curriculum, onConfirm, onLater }: SemesterEndSheetProps) {
  const defaultPlanId = end.byPlan.find((p) => p.id === end.activePlanId)?.id ?? end.byPlan[0]?.id ?? end.activePlanId
  const [sourcePlanId, setSourcePlanId] = useState(defaultPlanId)
  const [checked, setChecked] = useState(() => {
    const picked = end.byPlan.find((p) => p.id === defaultPlanId)
    return new Set(picked ? picked.courses : end.fromActive)
  })
  const [confirmNone, setConfirmNone] = useState(false)

  const selectedPlan = end.byPlan.find((p) => p.id === sourcePlanId)
  const primaryCodes = useMemo(() => selectedPlan?.courses ?? end.fromActive, [selectedPlan, end.fromActive])
  const otherCodes = useMemo(() => {
    const primarySet = new Set(primaryCodes)
    const out: string[] = []
    for (const p of end.byPlan) {
      for (const c of p.courses) {
        if (!primarySet.has(c) && !out.includes(c)) out.push(c)
      }
    }
    return out
  }, [end.byPlan, primaryCodes])

  const selectPlan = (id: string) => {
    setSourcePlanId(id)
    setConfirmNone(false)
    const picked = end.byPlan.find((p) => p.id === id)
    if (picked) setChecked(new Set(picked.courses))
  }

  const toggle = (code: string) => {
    setConfirmNone(false)
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(code)) next.delete(code)
      else next.add(code)
      return next
    })
  }

  const unapprovedFromPrimary = primaryCodes.filter((c) => !checked.has(c)).length

  const tiles = (codes: string[]) => (
    <div className="tiles">
      {codes.map((code) => {
        const c = getCourse(curriculum, code)
        const on = checked.has(code)
        return (
          <button
            type="button"
            key={code}
            className={`tile ${on ? 'on' : ''}`}
            aria-pressed={on}
            onClick={() => toggle(code)}
          >
            <span className="tc">{on && <Check strokeWidth={3} aria-hidden />}</span>
            <span className="tn">{c.name}</span>
            <span className="tm">
              {on ? 'Passei · ' : ''}
              {c.credits === 0 ? `${c.hours} h` : `${c.credits} cr`}
            </span>
          </button>
        )
      })}
    </div>
  )

  const handleConfirm = () => {
    if (checked.size === 0 && !confirmNone) {
      setConfirmNone(true)
      return
    }
    onConfirm([...checked])
  }

  return (
    <div className="sh-body-wrap">
      <h1 className="sh-title">{end.semester} terminou</h1>
      <p className="lead" style={{ marginTop: 6 }}>
        Marque as disciplinas em que você passou. Depois disso, {end.semester} sai de todos os seus planos e o que não foi
        marcado volta para a lista de disponíveis.
      </p>

      {end.byPlan.length > 1 && (
        <div className="field" style={{ marginTop: 12 }}>
          <span id="end-plan-label">Qual plano você seguiu em {end.semester}?</span>
          <div className="seg" role="group" aria-labelledby="end-plan-label">
            {end.byPlan.map((p) => (
              <button
                type="button"
                key={p.id}
                aria-pressed={p.id === sourcePlanId}
                onClick={() => selectPlan(p.id)}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {primaryCodes.length > 0 && (
        <>
          <h2 className="sec">No plano “{selectedPlan?.name ?? end.activePlanName}”</h2>
          {tiles(primaryCodes)}
        </>
      )}
      {otherCodes.length > 0 && (
        <>
          <h2 className="sec">
            De outros planos <span className="n">marque se fez</span>
          </h2>
          {tiles(otherCodes)}
        </>
      )}

      <p className="lead" style={{ marginTop: 14, fontSize: 13 }}>
        {checked.size} {plural(checked.size, 'aprovada', 'aprovadas')}
        {unapprovedFromPrimary > 0 ? ` · ${unapprovedFromPrimary} para replanejar` : ''}
      </p>

      {confirmNone && (
        <div className="confirm" role="alert">
          Tem certeza? Nenhuma disciplina será marcada como feita e {end.semester} sairá dos planos.
        </div>
      )}

      <div className="cta cta-sticky">
        <button type="button" onClick={onLater}>
          Depois
        </button>
        <button type="button" className="p" onClick={handleConfirm}>
          {checked.size === 0
            ? confirmNone
              ? 'Confirmar: nenhuma aprovada'
              : 'Não passei em nenhuma'
            : checked.size === 1
              ? 'Marcar 1 como feita'
              : `Marcar ${checked.size} como feitas`}
        </button>
      </div>
    </div>
  )
}
