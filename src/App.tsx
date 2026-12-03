import { Calendar, ChartColumn, CircleCheck, TriangleAlert, Zap } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getCourse } from './engine/curriculum'
import { getActivePlan, pendingSemesterEnd, visibleSemesterCount } from './engine/plans'
import { doneCredits, plannedAt, planSummary, planWarnings, semesterAt } from './engine/rules'
import type { SemesterId } from './engine/semesters'
import { newPlanId } from './storage/storage'
import { Sheet } from './ui/components/Sheet'
import { useToast } from './ui/components/Toast'
import { DoneScreen } from './ui/screens/DoneScreen'
import { PathScreen } from './ui/screens/PathScreen'
import { SemesterScreen } from './ui/screens/SemesterScreen'
import { WarningsScreen } from './ui/screens/WarningsScreen'
import { CourseSheet } from './ui/sheets/CourseSheet'
import { PlansSheet } from './ui/sheets/PlansSheet'
import { SemesterEndSheet } from './ui/sheets/SemesterEndSheet'
import { curriculum, useAppState } from './ui/state'
import { plural } from './ui/text'

type Tab = 'semestre' | 'caminho' | 'feitas' | 'avisos'
const TABS: { id: Tab; label: string; Icon: typeof Calendar }[] = [
  { id: 'semestre', label: 'Semestre', Icon: Calendar },
  { id: 'caminho', label: 'Caminho', Icon: ChartColumn },
  { id: 'feitas', label: 'Feitas', Icon: CircleCheck },
  { id: 'avisos', label: 'Avisos', Icon: TriangleAlert },
]
const isTab = (s: string): s is Tab => TABS.some((t) => t.id === s)

type SheetState = { kind: 'course'; code: string; semester: number } | { kind: 'plans' }

export default function App({ today: todayProp }: { today?: Date } = {}) {
  const [today] = useState(() => todayProp ?? new Date())
  const { data, dispatch, ctx, loadStatus, saveFailed } = useAppState(today)
  const toast = useToast()
  // The last opened sheet stays mounted while it slides away; `sheetOpen` says whether it's showing.
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  // Tabs live in the URL hash so reloads and the back button keep your place.
  const [tab, setTab] = useState<Tab>(() => {
    const hash = window.location.hash.slice(1)
    if (isTab(hash)) return hash
    return loadStatus === 'new' ? 'feitas' : 'semestre'
  })
  useEffect(() => {
    const onHash = () => {
      const hash = window.location.hash.slice(1)
      if (isTab(hash)) setTab(hash)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = useCallback((next: Tab) => {
    setSheetOpen(false)
    setTab(next)
    if (window.location.hash !== `#${next}`) window.location.hash = next
    window.scrollTo(0, 0)
  }, [])

  const [semester, setSemester] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [noticeClosed, setNoticeClosed] = useState(false)
  const [endPostponed, setEndPostponed] = useState(false)

  const plan = getActivePlan(data)
  const current = Math.min(semester, visibleSemesterCount(plan) - 1)
  const warnings = useMemo(() => planWarnings(ctx), [ctx])
  const summary = useMemo(() => planSummary(ctx), [ctx])
  const semesterEnd = useMemo(() => pendingSemesterEnd(data, today), [data, today])
  const doneCount = doneCredits(ctx)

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
    const leaving = done ? codes.filter((code) => plannedAt(ctx, code) !== undefined) : []
    dispatch({ type: 'setDone', codes, done })
    if (leaving.length === 1) toast.show(`${getCourse(curriculum, leaving[0]).shortName} feita: saiu do plano`)
    else if (leaving.length > 1) toast.show(`${leaving.length} disciplinas feitas saíram do plano`)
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
  if (saveFailed) notice = 'Este navegador não está salvando seus dados. Exporte um backup em “Seus planos” para não perder nada.'
  else if (loadStatus === 'recovered')
    notice = 'Não deu para ler os dados salvos, então o app começou do zero. Uma cópia dos dados antigos ficou guardada neste navegador.'

  return (
    <>
      <div className="app">
        <header className="top">
          <button
            type="button"
            className="plan-pill"
            onClick={() => {
              setSheet({ kind: 'plans' })
              setSheetOpen(true)
            }}
            aria-label={`Plano: ${plan.name}. Trocar ou gerenciar planos`}
          >
            <span className="dot">
              <Zap size={14} fill="currentColor" strokeWidth={0} aria-hidden />
            </span>
            <span className="nm">{plan.name}</span> <span aria-hidden>▾</span>
          </button>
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
              onChangeSemester={setSemester}
              showAll={showAll}
              onToggleShowAll={() => setShowAll((v) => !v)}
              warningCount={warnings.length}
              onOpenWarnings={() => go('avisos')}
              onOpenCourse={openCourse}
              onTogglePlanned={togglePlanned}
            />
          )}
          {tab === 'caminho' && (
            <PathScreen
              ctx={ctx}
              summary={summary}
              current={current}
              onOpenSemester={goToSemester}
              onOpenCourse={openCourse}
            />
          )}
          {tab === 'feitas' && <DoneScreen ctx={ctx} onSetDone={setDone} />}
          {tab === 'avisos' && (
            <WarningsScreen ctx={ctx} warnings={warnings} onMove={moveCourse} onOpenCourse={openCourse} />
          )}
        </main>
      </div>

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

      <Sheet open={sheetOpen && sheet?.kind === 'course'} onClose={closeSheet} label="Disciplina">
        {sheet?.kind === 'course' && (
          <CourseSheet
            ctx={ctx}
            code={sheet.code}
            contextSemester={sheet.semester}
            onOpenCourse={openCourse}
            onTogglePlanned={togglePlanned}
            onGoToSemester={goToSemester}
            onGoToDone={() => go('feitas')}
          />
        )}
      </Sheet>

      <Sheet open={sheetOpen && sheet?.kind === 'plans'} onClose={closeSheet} label="Seus planos">
        {sheet?.kind === 'plans' && (
          <PlansSheet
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
              dispatch({ type: 'replaceAll', data: imported })
              setSemester(0)
              setSheetOpen(false)
              toast.show('Backup importado')
            }}
          />
        )}
      </Sheet>

      <Sheet
        open={semesterEnd !== null && !endPostponed && !sheetOpen}
        onClose={() => setEndPostponed(true)}
        label="Semestre terminou"
      >
        {semesterEnd && (
          <SemesterEndSheet
            key={semesterEnd.semester}
            end={semesterEnd}
            curriculum={curriculum}
            onLater={() => setEndPostponed(true)}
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
