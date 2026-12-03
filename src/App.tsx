import { Calendar, ChartColumn, CircleCheck, TriangleAlert, Zap } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getCourse } from './engine/curriculum'
import { getActivePlan, lastNavigableSemester, pendingSemesterEnd, plansAffectedByDone } from './engine/plans'
import { doneCredits, plannedAt, planSummary, planWarnings, semesterAt } from './engine/rules'
import { firstOpenSemester, type SemesterId } from './engine/semesters'
import { newPlanId } from './storage/storage'
import { Sheet } from './ui/components/Sheet'
import { useToast } from './ui/components/Toast'
import { DoneScreen } from './ui/screens/DoneScreen'
import { PathScreen } from './ui/screens/PathScreen'
import { SemesterScreen } from './ui/screens/SemesterScreen'
import { WarningsScreen } from './ui/screens/WarningsScreen'
import { AutoPlanSheet } from './ui/sheets/AutoPlanSheet'
import { CourseSheet } from './ui/sheets/CourseSheet'
import { PlansSheet } from './ui/sheets/PlansSheet'
import { SemesterEndSheet } from './ui/sheets/SemesterEndSheet'
import { curriculum, useAppState } from './ui/state'
import { useSlack } from './ui/useSlack'
import { plural } from './ui/text'

type Tab = 'semestre' | 'caminho' | 'feitas' | 'avisos'
const TABS: { id: Tab; label: string; Icon: typeof Calendar }[] = [
  { id: 'semestre', label: 'Semestre', Icon: Calendar },
  { id: 'caminho', label: 'Caminho', Icon: ChartColumn },
  { id: 'feitas', label: 'Feitas', Icon: CircleCheck },
  { id: 'avisos', label: 'Avisos', Icon: TriangleAlert },
]
const isTab = (s: string): s is Tab => TABS.some((t) => t.id === s)

type SheetState = { kind: 'course'; code: string; semester: number } | { kind: 'plans' } | { kind: 'autoplan' }

export default function App({ today: todayProp }: { today?: Date } = {}) {
  const [today, setToday] = useState(() => todayProp ?? new Date())
  const { data, dispatch, ctx, loadStatus, droppedOnLoad, notSaving } = useAppState(today)
  const toast = useToast()
  // The last opened sheet stays mounted while it slides away; `sheetOpen` says whether it's showing.
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  // Bumped each time the plans sheet opens, so it starts fresh (no leftover confirmations).
  const [plansKey, setPlansKey] = useState(0)
  const [autoKey, setAutoKey] = useState(0)
  const [endPostponed, setEndPostponed] = useState(false)
  const postponeEnd = useCallback(() => setEndPostponed(true), [])

  // Tabs live in the URL hash so reloads and the back button keep your place.
  const [tab, setTab] = useState<Tab>(() => {
    const hash = window.location.hash.slice(1)
    if (isTab(hash)) return hash
    return loadStatus === 'new' ? 'feitas' : 'semestre'
  })
  useEffect(() => {
    // Give the first history entry its tab, so Back from another tab returns to it.
    if (!isTab(window.location.hash.slice(1))) history.replaceState(null, '', `#${tab}`)
    const onHash = () => {
      const hash = window.location.hash.slice(1)
      if (!isTab(hash)) return
      setTab(hash)
      setSheetOpen(false)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
    // Runs once: `tab` is only read for the initial entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A tab left open across a semester boundary picks up the new date when it comes back.
  useEffect(() => {
    if (todayProp) return
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const now = new Date()
      if (firstOpenSemester(now) === firstOpenSemester(today)) return
      setToday(now)
      setEndPostponed(false)
      dispatch({ type: 'rollover', today: now })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [today, todayProp, dispatch])
  const go = useCallback((next: Tab) => {
    setSheetOpen(false)
    setTab(next)
    if (window.location.hash !== `#${next}`) window.location.hash = next
    window.scrollTo(0, 0)
  }, [])

  const [semester, setSemester] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [noticeClosed, setNoticeClosed] = useState(false)

  const plan = getActivePlan(data)
  // Keep the selected semester in range when the plan shrinks, so a later change can't jump the view.
  const current = Math.min(semester, lastNavigableSemester(plan))
  if (current !== semester) setSemester(current)
  const warnings = useMemo(() => planWarnings(ctx), [ctx])
  const summary = useMemo(() => planSummary(ctx), [ctx])
  const semesterEnd = useMemo(() => pendingSemesterEnd(data, today), [data, today])
  const doneCount = doneCredits(ctx)
  // Slack re-runs the scheduler many times, so it's computed from a deferred copy: taps stay instant
  // and the chips catch up a moment later.
  // Computed in a worker, and only where it's shown (Semestre, Caminho, the course sheet).
  const slackShown = tab === 'semestre' || tab === 'caminho' || (sheetOpen && sheet?.kind === 'course')
  const slack = useSlack(ctx, slackShown)

  const openCourse = useCallback((code: string, at: number) => {
    setSheet({ kind: 'course', code, semester: at })
    setSheetOpen(true)
  }, [])
  const closeSheet = useCallback(() => setSheetOpen(false), [])

  const togglePlanned = (code: string, i: number) => {
    const course = getCourse(curriculum, code)
    const was = plannedAt(ctx, code)
    const label = semesterAt(ctx, i)
    dispatch({ type: 'togglePlanned', code, semester: i })
    if (was === i) toast.show(`${course.shortName} saiu de ${label}`)
    else if (was !== undefined) toast.show(`${course.shortName} no plano de ${label} (saiu de ${semesterAt(ctx, was)})`)
    else toast.show(`${course.shortName} no plano de ${label}`)
  }

  const moveCourse = (code: string, i: number) => {
    dispatch({ type: 'moveCourse', code, semester: i })
    toast.show(`${getCourse(curriculum, code).shortName} foi para ${semesterAt(ctx, i)}`)
  }

  const setDone = (codes: string[], done: boolean) => {
    const affected = done ? plansAffectedByDone(data, codes, curriculum) : []
    dispatch({ type: 'setDone', codes, done })
    if (affected.length === 1) toast.show(`Feita: saiu do plano “${affected[0].name}”`)
    else if (affected.length > 1) toast.show(`Feita: saiu de ${affected.length} planos`)
  }

  const selectPlan = (id: string) => {
    dispatch({ type: 'selectPlan', id })
    setSemester(0)
    setSheetOpen(false)
  }

  const goToSemester = (i: number) => {
    setSemester(i)
    go('semestre')
  }

  const createPlanAction = (name: string, start: SemesterId) => {
    dispatch({ type: 'createPlan', id: newPlanId(), name, start })
    setSemester(0)
    toast.show(`Plano “${name}” criado`)
  }

  let notice: string | null = null
  if (loadStatus === 'newer')
    notice =
      'Seus dados foram salvos por uma versão mais nova do app. Recarregue a página. Até lá, nada do que você fizer será salvo.'
  else if (loadStatus === 'unreadable')
    notice =
      'Não deu para ler os dados salvos neste navegador. Para não apagá-los, nada do que você fizer agora será salvo.'
  else if (loadStatus === 'unavailable')
    notice = 'Este navegador bloqueia o armazenamento. Nada será salvo: exporte um backup em “Seus planos” antes de sair.'
  else if (notSaving)
    notice = 'Este navegador não está salvando seus dados. Exporte um backup em “Seus planos” para não perder nada.'
  else if (loadStatus === 'recovered')
    notice = 'Não deu para ler os dados salvos, então o app começou do zero. Uma cópia dos dados antigos ficou guardada neste navegador.'
  else if (droppedOnLoad.length)
    notice = `${droppedOnLoad.length} ${plural(droppedOnLoad.length, 'disciplina salva não existe', 'disciplinas salvas não existem')} mais no currículo e ${plural(droppedOnLoad.length, 'foi removida', 'foram removidas')}: ${droppedOnLoad.join(', ')}.`

  const endSheetOpen = semesterEnd !== null && !endPostponed && !sheetOpen
  const modalOpen = sheetOpen || endSheetOpen

  return (
    <>
      <div className="app" inert={modalOpen}>
        <header className="top">
          <button
            type="button"
            className="plan-pill"
            onClick={() => {
              setSheet({ kind: 'plans' })
              setPlansKey((k) => k + 1)
              setSheetOpen(true)
            }}
            aria-label={`Plano: ${plan.name}. Trocar ou gerenciar planos`}
          >
            <span className="dot">
              <Zap size={14} fill="currentColor" strokeWidth={0} aria-hidden />
            </span>
            <span className="nm">{plan.name}</span> <span aria-hidden>▾</span>
          </button>
          {/* Floats at the bottom on phones; sits in this header on wide screens (docs/ui.md → Layout). */}
          <nav className="nav" aria-label="Telas">
            {TABS.map(({ id, label, Icon }) => (
              <button
                type="button"
                key={id}
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => go(id)}
              >
                <Icon strokeWidth={2} aria-hidden />
                {label}
                {id === 'avisos' && warnings.length > 0 && (
                  <span className="bd" aria-label={`${warnings.length} ${plural(warnings.length, 'aviso', 'avisos')}`}>
                    {warnings.length}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <span className="sp" />
          <span className="cr-pill">{doneCount} cr feitos</span>
        </header>

        {notice && !noticeClosed && (
          <div className="notice" role="alert">
            <span>{notice}</span>
            <button type="button" className="mini" onClick={() => setNoticeClosed(true)}>
              Ok
            </button>
          </div>
        )}

        <main>
          {tab === 'semestre' && (
            <SemesterScreen
              ctx={ctx}
              current={current}
              lastSemester={lastNavigableSemester(plan)}
              onChangeSemester={setSemester}
              showAll={showAll}
              onToggleShowAll={() => setShowAll((v) => !v)}
              warningCount={warnings.length}
              onOpenWarnings={() => go('avisos')}
              onOpenCourse={openCourse}
              onTogglePlanned={togglePlanned}
              slack={slack}
            />
          )}
          {tab === 'caminho' && (
            <PathScreen
              ctx={ctx}
              summary={summary}
              current={current}
              onOpenSemester={goToSemester}
              onOpenCourse={openCourse}
              slack={slack}
              onOpenAutoPlan={() => {
                setSheet({ kind: 'autoplan' })
                setAutoKey((k) => k + 1)
                setSheetOpen(true)
              }}
            />
          )}
          {tab === 'feitas' && <DoneScreen ctx={ctx} onSetDone={setDone} />}
          {tab === 'avisos' && (
            <WarningsScreen ctx={ctx} warnings={warnings} onMove={moveCourse} onOpenCourse={openCourse} />
          )}
        </main>
      </div>

      <Sheet
        open={sheetOpen && sheet?.kind === 'course'}
        onClose={closeSheet}
        label="Disciplina"
        scrollKey={sheet?.kind === 'course' ? `${sheet.code}@${sheet.semester}` : undefined}
      >
        {sheet?.kind === 'course' && (
          <CourseSheet
            ctx={ctx}
            code={sheet.code}
            contextSemester={sheet.semester}
            onOpenCourse={openCourse}
            onTogglePlanned={togglePlanned}
            onMove={moveCourse}
            slack={slack}
            planComplete={summary.remaining === 0}
            onGoToSemester={goToSemester}
            onGoToDone={() => go('feitas')}
          />
        )}
      </Sheet>

      <Sheet open={sheetOpen && sheet?.kind === 'autoplan'} onClose={closeSheet} label="Plano automático">
        {sheet?.kind === 'autoplan' && (
          <AutoPlanSheet
            key={`${plan.id}-${autoKey}`}
            ctx={ctx}
            plans={data.plans}
            open={sheetOpen && sheet?.kind === 'autoplan'}
            onChangeSettings={(settings) => dispatch({ type: 'updateSettings', id: plan.id, settings })}
            onSave={(made) => {
              dispatch({ type: 'addPlan', plan: { ...made, id: newPlanId() } })
              setSemester(0)
              setSheetOpen(false)
              toast.show(`Plano “${made.name}” criado`)
            }}
          />
        )}
      </Sheet>

      <Sheet open={sheetOpen && sheet?.kind === 'plans'} onClose={closeSheet} label="Seus planos">
        {sheet?.kind === 'plans' && (
          <PlansSheet
            key={plansKey}
            data={data}
            curriculum={curriculum}
            today={today}
            onSelect={selectPlan}
            onCreate={createPlanAction}
            onRename={(id, name) => dispatch({ type: 'renamePlan', id, name })}
            onDuplicate={(id) => {
              dispatch({ type: 'duplicatePlan', id, newId: newPlanId() })
              setSemester(0)
              toast.show('Plano duplicado')
            }}
            onDelete={(id) => {
              dispatch({ type: 'deletePlan', id })
              setSemester(0)
              toast.show('Plano excluído')
            }}
            onImport={(imported) => {
              dispatch({ type: 'replaceAll', data: imported, today })
              setEndPostponed(false)
              setSemester(0)
              setSheetOpen(false)
              toast.show('Backup importado')
            }}
          />
        )}
      </Sheet>

      <Sheet
        open={endSheetOpen}
        onClose={postponeEnd}
        label="Semestre terminou"
      >
        {semesterEnd && (
          <SemesterEndSheet
            key={semesterEnd.semester}
            end={semesterEnd}
            curriculum={curriculum}
            onLater={postponeEnd}
            onConfirm={(confirmed) => {
              dispatch({ type: 'closeSemester', semester: semesterEnd.semester, confirmed, today })
              setSemester(0)
              toast.show(
                confirmed.length
                  ? `${confirmed.length} ${plural(confirmed.length, 'disciplina marcada como feita', 'disciplinas marcadas como feitas')}`
                  : `${semesterEnd.semester} saiu dos planos`,
              )
            }}
          />
        )}
      </Sheet>

      {toast.element}
    </>
  )
}
