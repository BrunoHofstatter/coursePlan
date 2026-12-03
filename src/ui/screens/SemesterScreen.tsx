import { CalendarCheck2, ChevronLeft, ChevronRight, TriangleAlert, Zap } from 'lucide-react'
import { useEffect, useRef, useState, type TouchEvent } from 'react'
import { visibleSemesterCount } from '../../engine/plans'
import {
  campusSplit,
  creditsIn,
  etapaAfter,
  semesterAt,
  semesterNumber,
  semesterRows,
  type PlanContext,
} from '../../engine/rules'
import type { SemesterId } from '../../engine/semesters'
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
  /** Current open semester according to today's date (e.g. "2026/2"). */
  currentOpenSemester: SemesterId
  /** Optional student entry semester for numbering semesters across plans. */
  entrySemester?: SemesterId
  onChangeSemester: (i: number) => void
  showAll: boolean
  onToggleShowAll: () => void
  warningCount: number
  onOpenWarnings: () => void
  onOpenCourse: (code: string, semester: number) => void
  onTogglePlanned: (code: string, semester: number) => void
  onOpenAutoPlan: () => void
  canAutoPlan: boolean
  /** Pending finished semester banner (if any). */
  semesterEndLabel?: SemesterId | null
  semesterEndSnoozed?: boolean
  onOpenSemesterEnd?: () => void
  onSnoozeSemesterEnd?: () => void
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

const EDGE_GUARD = 24

export function SemesterScreen(props: SemesterScreenProps) {
  const { ctx, current: i, onChangeSemester, showAll, entrySemester, currentOpenSemester } = props
  const last = props.lastSemester
  const pips = Math.max(visibleSemesterCount(ctx.plan), i + 1)
  const label = semesterAt(ctx, i)
  const ord = semesterNumber(entrySemester, ctx.plan.start, i)
  const isCurrentTerm = label === currentOpenSemester
  const credits = creditsIn(ctx, i)
  const before = etapaAfter(ctx, i - 1)
  const after = etapaAfter(ctx, i)
  const goesUp = before !== null && (after === null || after > before)
  const split = campusSplit(ctx, i)

  const rows = semesterRows(ctx, i)
  const mine = rows.filter((r) => r.status === 'planned' || r.status === 'warning')
  const available = rows.filter((r) => r.status === 'available')
  const locked = rows.filter((r) => r.status === 'locked')

  // Sticky mini-header appears on phones once the hero scrolls out of view.
  const heroRef = useRef<HTMLElement>(null)
  const [heroHidden, setHeroHidden] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    const el = heroRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(([entry]) => setHeroHidden(!entry.isIntersecting), { threshold: 0.05 })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  // Interactive finger-tracking horizontal swipe + slide-in animation on semester change.
  const [dragX, setDragX] = useState(0)
  const [slideDir, setSlideDir] = useState<'left' | 'right' | null>(null)
  const touch = useRef<{ x: number; y: number; t: number; locked: 'x' | 'y' | null } | null>(null)
  const slideTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(slideTimer.current), [])

  const switchSemester = (next: number, fromDir?: 'left' | 'right') => {
    if (next === i || next < 0 || next > last) return
    const dir = fromDir ?? (next > i ? 'left' : 'right')
    setPickerOpen(false)
    setDragX(0)
    setSlideDir(dir)
    onChangeSemester(next)
    if (heroHidden) window.scrollTo({ top: 0, behavior: 'smooth' })
    clearTimeout(slideTimer.current)
    slideTimer.current = setTimeout(() => setSlideDir(null), 220)
  }

  const onTouchStart = (e: TouchEvent) => {
    const t0 = e.touches[0]
    const w = window.innerWidth || 375
    // Ignore edge touches so iOS/Android back-swipe never clashes with semester swiping.
    if (t0.clientX < EDGE_GUARD || t0.clientX > w - EDGE_GUARD) {
      touch.current = null
      return
    }
    touch.current = { x: t0.clientX, y: t0.clientY, t: Date.now(), locked: null }
  }

  const onTouchMove = (e: TouchEvent) => {
    if (!touch.current) return
    const t0 = e.touches[0]
    const dx = t0.clientX - touch.current.x
    const dy = t0.clientY - touch.current.y
    if (!touch.current.locked) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return
      touch.current.locked = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y'
    }
    if (touch.current.locked !== 'x') return
    const atBoundary = (dx > 0 && i === 0) || (dx < 0 && i >= last)
    const visualDx = atBoundary ? dx * 0.25 : Math.max(-140, Math.min(140, dx * 0.85))
    setDragX(visualDx)
  }

  const onTouchEnd = (e: TouchEvent) => {
    if (!touch.current) return
    const t0 = e.changedTouches[0]
    const dx = t0.clientX - touch.current.x
    const dt = Math.max(1, Date.now() - touch.current.t)
    const locked = touch.current.locked
    touch.current = null
    setDragX(0)
    if (locked !== 'x') return
    const fast = Math.abs(dx) > 35 && Math.abs(dx) / dt > 0.4
    if (Math.abs(dx) <= 65 && !fast) return
    if (dx < 0 && i < last) switchSemester(i + 1, 'left')
    else if (dx > 0 && i > 0) switchSemester(i - 1, 'right')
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

  const swipeStyle =
    dragX !== 0
      ? { transform: `translateX(${dragX}px)`, transition: 'none' }
      : undefined

  return (
    <>
      {heroHidden && (
        <div className="sem-sticky" role="region" aria-label={`Resumo de ${label}`}>
          <button
            type="button"
            className="ss-btn"
            disabled={i === 0}
            onClick={() => switchSemester(i - 1, 'right')}
            aria-label={i > 0 ? `Semestre anterior: ${semesterAt(ctx, i - 1)}` : 'Semestre anterior'}
          >
            <ChevronLeft size={18} strokeWidth={2.6} />
          </button>
          <button
            type="button"
            className="ss-mid"
            onClick={() => {
              setPickerOpen((v) => !v)
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
          >
            <b>{label}</b>
            <span>
              {ord}º sem · {credits} cr
            </span>
          </button>
          <button
            type="button"
            className="ss-btn"
            disabled={i >= last}
            onClick={() => switchSemester(i + 1, 'left')}
            aria-label={i < last ? `Próximo semestre: ${semesterAt(ctx, i + 1)}` : 'Próximo semestre'}
          >
            <ChevronRight size={18} strokeWidth={2.6} />
          </button>
        </div>
      )}

      {props.semesterEndLabel && !props.semesterEndSnoozed && props.onOpenSemesterEnd && (
        <div className="endbanner" role="region" aria-label={`${props.semesterEndLabel} terminou`}>
          <button type="button" className="endbanner-main" onClick={props.onOpenSemesterEnd}>
            <span className="ic">
              <CalendarCheck2 size={16} strokeWidth={2.2} aria-hidden />
            </span>
            <span>
              <b>{props.semesterEndLabel} terminou</b>
              <small>Marcar as disciplinas em que você passou →</small>
            </span>
          </button>
          {props.onSnoozeSemesterEnd && (
            <button type="button" className="mini" onClick={props.onSnoozeSemesterEnd}>
              Depois
            </button>
          )}
        </div>
      )}

      <div
        className={`sem-layout ${slideDir ? `slide-${slideDir}` : ''}`}
        style={swipeStyle}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <div className="sem-side">
          <section ref={heroRef} className="hero" aria-label={`Semestre ${label}`}>
            <div className="hero-top">
              <button
                type="button"
                className="navbtn"
                disabled={i === 0}
                onClick={() => switchSemester(i - 1, 'right')}
                aria-label={i > 0 ? `Semestre anterior: ${semesterAt(ctx, i - 1)}` : 'Semestre anterior'}
              >
                <ChevronLeft size={24} strokeWidth={2.6} />
              </button>
              <div className="hero-sem">
                <button
                  type="button"
                  className="hero-sem-btn"
                  aria-expanded={pickerOpen}
                  onClick={() => setPickerOpen((v) => !v)}
                  aria-label={`Escolher semestre (${ord}º semestre, ${label})`}
                >
                  <div className="k">
                    {ord}º semestre{isCurrentTerm ? ' · atual' : ''}
                  </div>
                  <div className="s">{label}</div>
                </button>
                <div className="pips" role="group" aria-label="Pular para semestre">
                  {Array.from({ length: pips }, (_, k) => (
                    <button
                      type="button"
                      key={k}
                      className={`pip ${k === i ? 'on' : ''}`}
                      onClick={() => switchSemester(k)}
                      aria-label={`Ir para ${semesterAt(ctx, k)}`}
                      aria-current={k === i ? 'true' : undefined}
                    />
                  ))}
                </div>
              </div>
              <button
                type="button"
                className="navbtn"
                disabled={i >= last}
                onClick={() => switchSemester(i + 1, 'left')}
                aria-label={i < last ? `Próximo semestre: ${semesterAt(ctx, i + 1)}` : 'Próximo semestre'}
              >
                <ChevronRight size={24} strokeWidth={2.6} />
              </button>
            </div>

            {pickerOpen && (
              <div className="sem-picker" role="group" aria-label="Semestres do plano">
                {Array.from({ length: last + 1 }, (_, k) => {
                  const sLabel = semesterAt(ctx, k)
                  const sOrd = semesterNumber(entrySemester, ctx.plan.start, k)
                  return (
                    <button
                      type="button"
                      key={sLabel}
                      className={k === i ? 'on' : ''}
                      onClick={() => switchSemester(k)}
                    >
                      <b>{sLabel}</b>
                      <small>{sOrd}º sem</small>
                    </button>
                  )
                })}
              </div>
            )}

            <div className="stats">
              <Gauge credits={credits} />
              <div className="stack">
                <div className="st-box">
                  <div className="k">Ao concluir</div>
                  <div className="v">
                    {after === null ? (
                      props.warningCount > 0 ? (
                        'Revisar avisos'
                      ) : (
                        'Formatura 🎓'
                      )
                    ) : (
                      `Etapa ${after}`
                    )}{' '}
                    {!(after === null && props.warningCount > 0) && (
                      <span className={`stepchip ${goesUp ? '' : 'flat'}`}>
                        {goesUp ? `sobe da ${before} ↑` : 'continua'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="st-box">
                  <div className="k">Campus</div>
                  <div className="v" style={{ fontSize: 14 }}>
                    {campusSummary(split, mine.length > 0)}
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
        </div>

        <div className="sem-main">
          <h2 className="sec">
            Neste semestre · {label}{' '}
            <span className="n">
              {mine.length} · {credits} cr
            </span>
          </h2>
          <div className="cards">
            {mine.length ? (
              mine.map(card)
            ) : (
              <div className="empty">
                <p>
                  {i === 0 && isCurrentTerm
                    ? 'Nada planejado ainda. Inclua aqui as disciplinas que você está cursando agora, ou escolha abaixo.'
                    : 'Nada planejado ainda. Escolha abaixo.'}
                </p>
                {props.canAutoPlan && (
                  <button type="button" className="pill solid" style={{ marginTop: 12 }} onClick={props.onOpenAutoPlan}>
                    <span className="pill-ic">
                      <Zap size={15} fill="currentColor" strokeWidth={0} aria-hidden /> Plano automático
                    </span>
                  </button>
                )}
              </div>
            )}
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

          {locked.length > 0 && (
            <div className="trow trow-bottom">
              <button type="button" className="trow-count" onClick={props.onToggleShowAll}>
                {locked.length} {plural(locked.length, 'bloqueada', 'bloqueadas')}
                {showAll ? '' : ' escondidas'}
              </button>
              <button type="button" className="switch" aria-pressed={showAll} onClick={props.onToggleShowAll}>
                Mostrar todas
                <span className="tr" />
              </button>
            </div>
          )}

          {showAll && locked.length > 0 && (
            <>
              <h2 className="sec">
                Bloqueadas <span className="n">{locked.length} · ordem do currículo</span>
              </h2>
              <div className="cards">{locked.map(card)}</div>
            </>
          )}

          {props.semesterEndLabel && props.semesterEndSnoozed && props.onOpenSemesterEnd && (
            <div style={{ textAlign: 'center', marginTop: 18 }}>
              <button type="button" className="mini" onClick={props.onOpenSemesterEnd}>
                <CalendarCheck2 size={14} aria-hidden /> Encerrar {props.semesterEndLabel}
              </button>
            </div>
          )}

          <p className="foot swipe-hint">Deslize para os lados para trocar de semestre.</p>
        </div>
      </div>
    </>
  )
}
