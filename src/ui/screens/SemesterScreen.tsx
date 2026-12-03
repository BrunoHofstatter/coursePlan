import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react'
import { useRef, type TouchEvent } from 'react'
import { visibleSemesterCount } from '../../engine/plans'
import {
  campusSplit,
  creditsIn,
  etapaAfter,
  semesterAt,
  semesterRows,
  type PlanContext,
} from '../../engine/rules'
import type { SlackResult } from '../../engine/slack'
import { CourseCard } from '../components/CourseCard'
import { slackAt } from '../slack'
import { campusSummary, plural, reasonText } from '../text'

interface SemesterScreenProps {
  ctx: PlanContext
  /** Index of the semester being viewed. */
  current: number
  /** Index of the last semester the view can step to. */
  lastSemester: number
  onChangeSemester: (i: number) => void
  showAll: boolean
  onToggleShowAll: () => void
  warningCount: number
  onOpenWarnings: () => void
  onOpenCourse: (code: string, semester: number) => void
  onTogglePlanned: (code: string, semester: number) => void
  /** Slack for the plan, or null while unknown. */
  slack: SlackResult | null
}

function Gauge({ credits }: { credits: number }) {
  const r = 40
  const length = 2 * Math.PI * r
  const fill = Math.min(credits / 30, 1)
  return (
    <div className="gauge">
      <svg viewBox="0 0 92 92" width="92" height="92" aria-hidden>
        <circle cx="46" cy="46" r={r} fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="9" />
        <circle
          cx="46"
          cy="46"
          r={r}
          fill="none"
          style={{ stroke: 'var(--color-gauge)' }}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${length * fill} ${length}`}
          transform="rotate(-90 46 46)"
        />
      </svg>
      <div className="c">
        <b>{credits}</b>
        <span>créditos</span>
      </div>
    </div>
  )
}

export function SemesterScreen(props: SemesterScreenProps) {
  const { ctx, current: i, onChangeSemester, showAll } = props
  const last = props.lastSemester
  // One pip per semester with courses, the empty one after them, and any empty one being viewed.
  const pips = Math.max(visibleSemesterCount(ctx.plan), i + 1)
  const label = semesterAt(ctx, i)
  const credits = creditsIn(ctx, i)
  const before = etapaAfter(ctx, i - 1)
  const after = etapaAfter(ctx, i)
  const goesUp = before !== null && (after === null || after > before)
  const split = campusSplit(ctx, i)

  const rows = semesterRows(ctx, i)
  const mine = rows.filter((r) => r.status === 'planned' || r.status === 'warning')
  const available = rows.filter((r) => r.status === 'available')
  const locked = rows.filter((r) => r.status === 'locked')

  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: TouchEvent) => {
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
  }
  const onTouchEnd = (e: TouchEvent) => {
    if (!touch.current) return
    const dx = e.changedTouches[0].clientX - touch.current.x
    const dy = e.changedTouches[0].clientY - touch.current.y
    touch.current = null
    if (Math.abs(dx) <= 70 || Math.abs(dx) <= Math.abs(dy) * 1.5) return
    if (dx < 0 && i < last) onChangeSemester(i + 1)
    else if (dx > 0 && i > 0) onChangeSemester(i - 1)
  }

  const card = (r: (typeof rows)[number]) => (
    <CourseCard
      key={r.course.code}
      course={r.course}
      status={r.status}
      semester={label}
      elsewhere={r.plannedAt !== undefined && r.plannedAt !== i ? semesterAt(ctx, r.plannedAt) : undefined}
      reason={reasonText(ctx, r.check, i)}
      slack={slackAt(props.slack, r.course.code, i)}
      onOpen={() => props.onOpenCourse(r.course.code, i)}
      onToggle={() => props.onTogglePlanned(r.course.code, i)}
    />
  )

  return (
    // On wide screens `sem-side` is a sticky column next to the course lists (docs/ui.md → Layout).
    <div className="sem-layout" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="sem-side">
        <section className="hero" aria-label={`Semestre ${label}`}>
          <div className="hero-top">
            <button
              type="button"
              className="navbtn"
              disabled={i === 0}
              onClick={() => onChangeSemester(i - 1)}
              aria-label={i > 0 ? `Semestre anterior: ${semesterAt(ctx, i - 1)}` : 'Semestre anterior'}
            >
              <ChevronLeft size={24} strokeWidth={2.6} />
            </button>
            <div className="hero-sem">
              <div className="k">Semestre</div>
              <div className="s">{label}</div>
              <div className="pips" aria-hidden>
                {Array.from({ length: pips }, (_, k) => (
                  <i key={k} className={k === i ? 'on' : ''} />
                ))}
              </div>
            </div>
            <button
              type="button"
              className="navbtn"
              disabled={i >= last}
              onClick={() => onChangeSemester(i + 1)}
              aria-label={i < last ? `Próximo semestre: ${semesterAt(ctx, i + 1)}` : 'Próximo semestre'}
            >
              <ChevronRight size={24} strokeWidth={2.6} />
            </button>
          </div>
          <div className="stats">
            <Gauge credits={credits} />
            <div className="stack">
              <div className="st-box">
                <div className="k">Ao concluir</div>
                <div className="v">
                  {after === null ? 'Formatura 🎓' : `Etapa ${after}`}{' '}
                  <span className={`stepchip ${goesUp ? '' : 'flat'}`}>{goesUp ? `sobe da ${before} ↑` : 'continua'}</span>
                </div>
              </div>
              <div className="st-box">
                <div className="k">Campus</div>
                <div className="v" style={{ fontSize: 14 }}>
                  {campusSummary(split)}
                </div>
                <div className="campusbar" aria-hidden>
                  <i className="v1" style={{ flex: split.vale }} />
                  <i className="c1" style={{ flex: split.centro }} />
                </div>
              </div>
            </div>
          </div>
        </section>

        {props.warningCount > 0 && (
          <button type="button" className="warnstrip" onClick={props.onOpenWarnings}>
            <span className="ic">
              <TriangleAlert size={16} strokeWidth={2.2} aria-hidden />
            </span>
            <span>
              {props.warningCount === 1
                ? 'Uma disciplina do plano está com aviso'
                : `${props.warningCount} disciplinas do plano estão com aviso`}{' '}
              →
            </span>
          </button>
        )}

        <div className="trow">
          <span className="legend-mini">Toque no ＋ para planejar</span>
          <button type="button" className="switch" aria-pressed={showAll} onClick={props.onToggleShowAll}>
            Mostrar todas
            <span className="tr" />
          </button>
        </div>
      </div>

      <div className="sem-main">
        <h2 className="sec">
          Neste semestre{' '}
          <span className="n">
            {mine.length} · {credits} cr
          </span>
        </h2>
        <div className="cards">
          {mine.length ? mine.map(card) : <div className="empty">Nada planejado ainda. Escolha abaixo.</div>}
        </div>

        <h2 className="sec">
          Disponíveis <span className="n">{available.length}</span>
        </h2>
        <div className="cards">
          {available.length ? (
            available.map(card)
          ) : (
            <div className="empty">Nenhuma outra disciplina liberada neste semestre.</div>
          )}
        </div>

        {showAll ? (
          <>
            <h2 className="sec">
              Bloqueadas <span className="n">{locked.length} · ordem do currículo</span>
            </h2>
            <div className="cards">{locked.map(card)}</div>
          </>
        ) : (
          locked.length > 0 && (
            <p className="foot">
              {locked.length} {plural(locked.length, 'bloqueada escondida', 'bloqueadas escondidas')}. Ative “mostrar
              todas” para ver o motivo de cada uma.
            </p>
          )
        )}
        <p className="foot swipe-hint">Deslize para os lados para trocar de semestre.</p>
      </div>
    </div>
  )
}
