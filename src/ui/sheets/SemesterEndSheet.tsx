import { Check } from 'lucide-react'
import { useState } from 'react'
import { getCourse, type CurriculumIndex } from '../../engine/curriculum'
import type { SemesterEnd } from '../../engine/plans'

interface SemesterEndSheetProps {
  end: SemesterEnd
  curriculum: CurriculumIndex
  onConfirm: (confirmed: string[]) => void
  onLater: () => void
}

/**
 * "2026/2 terminou" prompt (docs/design-decisions.md → Plans). The active plan's courses start
 * checked; courses only other plans had start unchecked.
 */
export function SemesterEndSheet({ end, curriculum, onConfirm, onLater }: SemesterEndSheetProps) {
  const [checked, setChecked] = useState(() => new Set(end.fromActive))
  const toggle = (code: string) =>
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(code)) next.delete(code)
      else next.add(code)
      return next
    })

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
              {c.credits} cr
            </span>
          </button>
        )
      })}
    </div>
  )

  return (
    <>
      <h1 className="sh-title">{end.semester} terminou</h1>
      <p className="lead" style={{ marginTop: 6 }}>
        Marcar essas disciplinas como feitas? Desmarque as que você não passou. Depois disso, {end.semester} sai dos
        seus planos e o que não foi marcado volta para a lista de disponíveis.
      </p>
      {end.fromActive.length > 0 && (
        <>
          <h2 className="sec">No plano aberto</h2>
          {tiles(end.fromActive)}
        </>
      )}
      {end.fromOthers.length > 0 && (
        <>
          <h2 className="sec">
            De outros planos <span className="n">marque se fez</span>
          </h2>
          {tiles(end.fromOthers)}
        </>
      )}
      <div className="cta">
        <button type="button" onClick={onLater}>
          Depois
        </button>
        <button type="button" className="p" onClick={() => onConfirm([...checked])}>
          {checked.size === 0 ? 'Não passei em nenhuma' : checked.size === 1 ? 'Marcar 1 como feita' : `Marcar ${checked.size} como feitas`}
        </button>
      </div>
    </>
  )
}
