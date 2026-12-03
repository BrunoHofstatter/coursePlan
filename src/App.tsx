import { Calendar, ChartColumn, CircleCheck, Layers, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getCourse } from './engine/curriculum'
import type { AppData, PlanSettings } from './engine/model'
import { getActivePlan, lastNavigableSemester, pendingSemesterEnd, plansAffectedByDone } from './engine/plans'
import { createContext, doneCredits, plannedAt, planSummary, planWarnings, semesterAt } from './engine/rules'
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
import { curriculum, reducer, useAppState, type Action } from './ui/state'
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

type CourseEntry = { code: string; semester: number }
type SheetState =
  | { kind: 'course'; stack: CourseEntry[] }
  | { kind: 'plans' }
  | { kind: 'autoplan' }
  | { kind: 'semesterEnd' }

function isoDay(d: Date, addDays = 0): string {
  const copy = new Date(d.getTime() + addDays * 86_400_000)
  return copy.toISOString().slice(0, 10)
}

export default function App({ today: todayProp }: { today?: Date } = {}) {
  const [today, setToday] = useState(() => todayProp ?? new Date())
  const { data, dispatch, ctx, loadStatus, droppedOnLoad, notSaving } = useAppState(today)
  const toast = useToast()

  // Request persistent storage on phones (helps against Safari/browser eviction).
  useEffect(() => {
    try {
      void navigator.storage?.persist?.()
    } catch {
      // ignore if unsupported
    }
  }, [])

  // The last opened sheet stays mounted while it slides away; `sheetOpen` says whether it's showing.
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [plansKey, setPlansKey] = useState(0)
  const [autoKey, setAutoKey] = useState(0)
  const [autoInPreview, setAutoInPreview] = useState(false)
  const [previewBackSignal, setPreviewBackSignal] = useState(0)
  const [focusDoneCode, setFocusDoneCode] = useState<string | null>(null)
  const [backupNudgeClosed, setBackupNudgeClosed] = useState(false)

  // Tabs live in the URL hash so reloads and the back button keep your place.
  const [tab, setTab] = useState<Tab>(() => {
    const hash = window.location.hash.slice(1)
    if (isTab(hash)) return hash
    return loadStatus === 'new' ? 'feitas' : 'semestre'
  })

  // Refs so popstate handler always sees current sheet/stack state without re-attaching listeners.
  const overlayRef = useRef({ sheetOpen, sheet, autoInPreview })
  useEffect(() => {
    overlayRef.current = { sheetOpen, sheet, autoInPreview }
  }, [sheetOpen, sheet, autoInPreview])

  const pushSheetHistory = useCallback((currentTab: Tab) => {
    try {
      if (!window.history.state?.t3Sheet) {
        window.history.pushState({ t3Sheet: true }, '', `#${currentTab}`)
      }
    } catch {
      // ignore in restricted environments
    }
  }, [])

  useEffect(() => {
    if (!isTab(window.location.hash.slice(1))) history.replaceState(null, '', `#${tab}`)
    const onPop = () => {
      const { sheetOpen: isOpen, sheet: curSheet, autoInPreview: inPreview } = overlayRef.current
      if (isOpen) {
        if (curSheet?.kind === 'autoplan' && inPreview) {
          setPreviewBackSignal((n) => n + 1)
          try {
            window.history.pushState({ t3Sheet: true }, '', window.location.hash || `#${tab}`)
          } catch {
            // ignore
          }
          return
        }
        if (curSheet?.kind === 'course' && curSheet.stack.length > 1) {
          setSheet({ kind: 'course', stack: curSheet.stack.slice(0, -1) })
          try {
            window.history.pushState({ t3Sheet: true }, '', window.location.hash || `#${tab}`)
          } catch {
            // ignore
          }
          return
        }
        setSheetOpen(false)
        setAutoInPreview(false)
        return
      }
      const hash = window.location.hash.slice(1)
      if (!isTab(hash)) return
      setTab(hash)
      setSheetOpen(false)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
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
      dispatch({ type: 'rollover', today: now })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [today, todayProp, dispatch])

  const closeSheet = useCallback(() => {
    setSheetOpen(false)
    setAutoInPreview(false)
    try {
      if (window.history.state?.t3Sheet) {
        window.history.replaceState(null, '', window.location.hash || '#semestre')
      }
    } catch {
      // ignore
    }
  }, [])

  const go = useCallback(
    (next: Tab) => {
      closeSheet()
      setTab(next)
      if (window.location.hash !== `#${next}`) window.location.hash = next
      window.scrollTo(0, 0)
    },
    [closeSheet],
  )

  const [semester, setSemester] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [noticeClosed, setNoticeClosed] = useState(false)

  const plan = getActivePlan(data)
  const current = Math.min(semester, lastNavigableSemester(plan))
  if (current !== semester) setSemester(current)
  const warnings = useMemo(() => planWarnings(ctx), [ctx])
  const summary = useMemo(() => planSummary(ctx), [ctx])
  const semesterEnd = useMemo(() => pendingSemesterEnd(data, today), [data, today])
  const todayIso = isoDay(today)
  const semesterEndSnoozed = Boolean(data.semesterEndSnoozedUntil && data.semesterEndSnoozedUntil > todayIso)
  const doneCount = doneCredits(ctx)
  const currentOpen = firstOpenSemester(today)

  // Slack is only needed on Semestre and the course sheet (removed from Caminho blocks).
  const slackShown = tab === 'semestre' || (sheetOpen && sheet?.kind === 'course')
  const slack = useSlack(ctx, slackShown)

  /** Dispatch an action and display a toast with an Undo ("Desfazer") button + warning delta notice. */
  const dispatchUndoable = useCallback(
    (action: Action, buildMessage: (next: AppData) => string) => {
      const prev = data
      const prevWarnCount = warnings.length
      const next = reducer(prev, action)
      const nextPlan = getActivePlan(next)
      const nextWarnCount = planWarnings(createContext(curriculum, next.done, nextPlan)).length
      const delta = nextWarnCount - prevWarnCount
      dispatch(action)
      const base = buildMessage(next)
      const msg = delta > 0 ? `${base} · ${delta} ${plural(delta, 'novo aviso', 'novos avisos')}` : base
      toast.show(msg, {
        actionLabel: 'Desfazer',
        onAction: () => {
          dispatch({ type: 'restore', data: prev })
          toast.show('Ação desfeita')
        },
      })
    },
    [data, warnings.length, dispatch, toast],
  )

  const openCourse = useCallback(
    (code: string, at: number) => {
      setSheet((prev) => {
        if (sheetOpen && prev?.kind === 'course') {
          const top = prev.stack[prev.stack.length - 1]
          if (top && top.code === code && top.semester === at) return prev
          return { kind: 'course', stack: [...prev.stack, { code, semester: at }] }
        }
        return { kind: 'course', stack: [{ code, semester: at }] }
      })
      if (!sheetOpen) pushSheetHistory(tab)
      setSheetOpen(true)
    },
    [sheetOpen, pushSheetHistory, tab],
  )

  const popCourse = useCallback(() => {
    setSheet((prev) => {
      if (prev?.kind !== 'course' || prev.stack.length <= 1) return prev
      return { kind: 'course', stack: prev.stack.slice(0, -1) }
    })
  }, [])

  const openPlans = useCallback(() => {
    setSheet({ kind: 'plans' })
    setPlansKey((k) => k + 1)
    pushSheetHistory(tab)
    setSheetOpen(true)
  }, [pushSheetHistory, tab])

  const openAutoPlan = useCallback(() => {
    setSheet({ kind: 'autoplan' })
    setAutoKey((k) => k + 1)
    setAutoInPreview(false)
    pushSheetHistory(tab)
    setSheetOpen(true)
  }, [pushSheetHistory, tab])

  const openSemesterEnd = useCallback(() => {
    setSheet({ kind: 'semesterEnd' })
    pushSheetHistory(tab)
    setSheetOpen(true)
  }, [pushSheetHistory, tab])

  const togglePlanned = (code: string, i: number) => {
    const course = getCourse(curriculum, code)
    const was = plannedAt(ctx, code)
    const label = semesterAt(ctx, i)
    dispatchUndoable({ type: 'togglePlanned', code, semester: i }, () => {
      if (was === i) return `${course.shortName} saiu de ${label}`
      if (was !== undefined) return `${course.shortName} foi para ${label} (saiu de ${semesterAt(ctx, was)})`
      return `${course.shortName} no plano de ${label}`
    })
  }

  const moveCourse = (code: string, i: number) => {
    const course = getCourse(curriculum, code)
    const label = semesterAt(ctx, i)
    dispatchUndoable({ type: 'moveCourse', code, semester: i }, () => `${course.shortName} foi para ${label}`)
  }

  const swapAlternative = (fromCode: string, toCode: string, i: number) => {
    const prev = data
    const toCourse = getCourse(curriculum, toCode)
    dispatch({ type: 'togglePlanned', code: fromCode, semester: i })
    dispatch({ type: 'moveCourse', code: toCode, semester: i })
    setSheet({ kind: 'course', stack: [{ code: toCode, semester: i }] })
    toast.show(`Trocado para ${toCourse.shortName}`, {
      actionLabel: 'Desfazer',
      onAction: () => {
        dispatch({ type: 'restore', data: prev })
        toast.show('Ação desfeita')
      },
    })
  }

  const setDone = (codes: string[], done: boolean) => {
    const affected = done ? plansAffectedByDone(data, codes, curriculum) : []
    dispatchUndoable({ type: 'setDone', codes, done }, () => {
      if (done) {
        const countLabel =
          codes.length === 1
            ? `${getCourse(curriculum, codes[0]).shortName} marcada como feita`
            : `${codes.length} disciplinas marcadas como feitas`
        if (affected.length === 1) return `${countLabel} (saiu de “${affected[0].name}”)`
        if (affected.length > 1) return `${countLabel} (saiu de ${affected.length} planos)`
        return countLabel
      }
      return codes.length === 1
        ? `${getCourse(curriculum, codes[0]).shortName} desmarcada`
        : `${codes.length} disciplinas desmarcadas`
    })
  }

  const selectPlan = (id: string) => {
    dispatch({ type: 'selectPlan', id })
    setSemester(0)
    closeSheet()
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

  const showBackupNudge = !notice && !notSaving && !backupNudgeClosed && (data.editsSinceExport ?? 0) >= 15

  const activeCourse = sheet?.kind === 'course' ? sheet.stack[sheet.stack.length - 1] : null
  const prevCourse =
    sheet?.kind === 'course' && sheet.stack.length > 1 ? sheet.stack[sheet.stack.length - 2] : null

  return (
    <>
      <div className="app" inert={sheetOpen}>
        <header className="top">
          <button
            type="button"
            className="plan-pill"
            onClick={openPlans}
            aria-label={`Plano: ${plan.name}. Trocar ou gerenciar planos`}
          >
            <span className="dot">
              <Layers size={14} strokeWidth={2.4} aria-hidden />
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

        {showBackupNudge && (
          <div className="backup-nudge" role="region" aria-label="Lembrete de backup">
            <span>Seus planos ficam salvos só neste aparelho. Vale guardar um backup.</span>
            <div className="rowbtns">
              <button type="button" className="mini" onClick={openPlans}>
                Fazer backup
              </button>
              <button type="button" className="mini" onClick={() => setBackupNudgeClosed(true)}>
                Depois
              </button>
            </div>
          </div>
        )}

        <main>
          {tab === 'semestre' && (
            <SemesterScreen
              ctx={ctx}
              current={current}
              lastSemester={lastNavigableSemester(plan)}
              currentOpenSemester={currentOpen}
              entrySemester={data.entrySemester}
              onChangeSemester={setSemester}
              showAll={showAll}
              onToggleShowAll={() => setShowAll((v) => !v)}
              warningCount={warnings.length}
              onOpenWarnings={() => go('avisos')}
              onOpenCourse={openCourse}
              onTogglePlanned={togglePlanned}
              onOpenAutoPlan={openAutoPlan}
              canAutoPlan={!summary.allDone}
              semesterEndLabel={semesterEnd?.semester ?? null}
              semesterEndSnoozed={semesterEndSnoozed}
              onOpenSemesterEnd={openSemesterEnd}
              onSnoozeSemesterEnd={() => {
                dispatch({ type: 'snoozeSemesterEnd', until: isoDay(today, 7) })
                toast.show('Vamos lembrar de novo em 7 dias')
              }}
              slack={slack}
            />
          )}
          {tab === 'caminho' && (
            <PathScreen
              ctx={ctx}
              summary={summary}
              current={current}
              entrySemester={data.entrySemester}
              onOpenSemester={goToSemester}
              onOpenCourse={openCourse}
              onOpenWarnings={() => go('avisos')}
              onOpenAutoPlan={openAutoPlan}
            />
          )}
          {tab === 'feitas' && (
            <DoneScreen
              ctx={ctx}
              firstSemester={plan.start}
              onSetDone={setDone}
              onStartPlanning={() => go('semestre')}
              focusCode={focusDoneCode}
              onClearFocus={() => setFocusDoneCode(null)}
            />
          )}
          {tab === 'avisos' && (
            <WarningsScreen ctx={ctx} warnings={warnings} onMove={moveCourse} onOpenCourse={openCourse} />
          )}
        </main>
      </div>

      <Sheet
        open={sheetOpen && sheet?.kind === 'course'}
        onClose={closeSheet}
        label="Disciplina"
        scrollKey={activeCourse ? `${activeCourse.code}@${activeCourse.semester}` : undefined}
      >
        {activeCourse && (
          <CourseSheet
            ctx={ctx}
            code={activeCourse.code}
            contextSemester={activeCourse.semester}
            backLabel={prevCourse ? getCourse(curriculum, prevCourse.code).shortName : undefined}
            onBack={prevCourse ? popCourse : undefined}
            onOpenCourse={openCourse}
            onTogglePlanned={togglePlanned}
            onMove={moveCourse}
            onSetDone={setDone}
            onSwapAlternative={swapAlternative}
            slack={slack}
            hasWarnings={warnings.length > 0}
            planComplete={summary.remaining === 0}
            onGoToSemester={goToSemester}
            onGoToDone={(code) => {
              setFocusDoneCode(code)
              go('feitas')
            }}
            onOpenWarnings={() => go('avisos')}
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
            onChangeSettings={(settings: PlanSettings) => dispatch({ type: 'updateSettings', id: plan.id, settings })}
            onApply={(semesters, added, settings) => {
              dispatchUndoable(
                { type: 'applyAutoPlan', id: plan.id, semesters, added, settings },
                () => `Plano automático aplicado em “${plan.name}”`,
              )
              setSemester(0)
              closeSheet()
            }}
            onSave={(made) => {
              dispatch({ type: 'addPlan', plan: { ...made, id: newPlanId() } })
              setSemester(0)
              closeSheet()
              toast.show(`Agora você está no plano “${made.name}”`)
            }}
            onOpenWarnings={() => go('avisos')}
            previewBackSignal={previewBackSignal}
            onPreviewChange={setAutoInPreview}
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
            notSaving={notSaving}
            onSelect={selectPlan}
            onCreate={createPlanAction}
            onRename={(id, name) => dispatch({ type: 'renamePlan', id, name })}
            onDuplicate={(id) => {
              dispatch({ type: 'duplicatePlan', id, newId: newPlanId() })
              setSemester(0)
              toast.show('Plano duplicado')
            }}
            onDelete={(id) => {
              const target = data.plans.find((p) => p.id === id)
              dispatchUndoable({ type: 'deletePlan', id }, () => `Plano “${target?.name ?? ''}” excluído`)
              setSemester(0)
            }}
            onSetEntrySemester={(entrySemester) => dispatch({ type: 'setEntrySemester', semester: entrySemester })}
            onExported={() => {
              dispatch({ type: 'markExported', now: new Date().toISOString() })
              setBackupNudgeClosed(true)
              toast.show('Backup exportado')
            }}
            onImport={(imported) => {
              dispatch({ type: 'replaceAll', data: imported, today })
              setSemester(0)
              closeSheet()
              if (notSaving) {
                setNoticeClosed(false)
                toast.show('Backup aberto só nesta sessão (navegador não está salvando)')
              } else {
                toast.show('Backup importado')
              }
            }}
          />
        )}
      </Sheet>

      <Sheet open={sheetOpen && sheet?.kind === 'semesterEnd' && semesterEnd !== null} onClose={closeSheet} label="Semestre terminou">
        {semesterEnd && (
          <SemesterEndSheet
            key={semesterEnd.semester}
            end={semesterEnd}
            curriculum={curriculum}
            onLater={() => {
              dispatch({ type: 'snoozeSemesterEnd', until: isoDay(today, 7) })
              closeSheet()
              toast.show('Vamos lembrar de novo em 7 dias')
            }}
            onConfirm={(confirmed) => {
              dispatchUndoable({ type: 'closeSemester', semester: semesterEnd.semester, confirmed, today }, () =>
                confirmed.length
                  ? `${confirmed.length} ${plural(confirmed.length, 'disciplina marcada como feita', 'disciplinas marcadas como feitas')}`
                  : `${semesterEnd.semester} saiu dos planos`,
              )
              setSemester(0)
              closeSheet()
            }}
          />
        )}
      </Sheet>

      {toast.element}
    </>
  )
}
