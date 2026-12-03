import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { AppData, Plan, PlanSettings } from '../engine/model'
import {
  applyAutoPlanOption,
  applySemesterEnd,
  copyName,
  createPlan,
  deletePlan,
  duplicatePlan,
  getActivePlan,
  placeCourse,
  setDone,
  skipEmptyPastSemesters,
  togglePlanned,
  updatePlan,
} from '../engine/plans'
import { createContext, type PlanContext } from '../engine/rules'
import type { SemesterId } from '../engine/semesters'
import { STORAGE_KEY, browserStore, loadData, parseSaved, saveData, type LoadResult } from '../storage/storage'

import { curriculum } from './curriculum'

export { curriculum }

export type Action =
  | { type: 'setDone'; codes: string[]; done: boolean }
  | { type: 'togglePlanned'; code: string; semester: number }
  | { type: 'moveCourse'; code: string; semester: number }
  | { type: 'selectPlan'; id: string }
  | { type: 'createPlan'; id: string; name: string; start: SemesterId }
  /** A finished plan (e.g. an auto-plan option) becomes a new plan and is opened. */
  | { type: 'addPlan'; plan: Plan }
  /** Applies an auto-plan option in place to the active plan (preserving undo via snapshot). */
  | { type: 'applyAutoPlan'; id: string; semesters: string[][]; added: string[]; settings: PlanSettings }
  | { type: 'updateSettings'; id: string; settings: PlanSettings }
  | { type: 'renamePlan'; id: string; name: string }
  | { type: 'duplicatePlan'; id: string; newId: string }
  | { type: 'deletePlan'; id: string }
  | { type: 'setEntrySemester'; semester: SemesterId | undefined }
  | { type: 'snoozeSemesterEnd'; until: string }
  | { type: 'markExported'; now: string }
  /** Restores a prior snapshot (used by Undo). */
  | { type: 'restore'; data: AppData }
  /** Replaces everything (import, or another tab saved). Past empty semesters are skipped as on load. */
  | { type: 'replaceAll'; data: AppData; today: Date }
  | { type: 'closeSemester'; semester: SemesterId; confirmed: string[]; today: Date }
  /** The date moved into a new semester while the page was open. */
  | { type: 'rollover'; today: Date }

function bumpEdits(data: AppData): AppData {
  return { ...data, editsSinceExport: (data.editsSinceExport ?? 0) + 1 }
}

export function reducer(data: AppData, action: Action): AppData {
  const active = getActivePlan(data)
  switch (action.type) {
    case 'setDone':
      return bumpEdits(setDone(data, action.codes, action.done, curriculum))
    case 'togglePlanned':
      return bumpEdits(updatePlan(data, active.id, (p) => togglePlanned(p, action.code, action.semester)))
    case 'moveCourse':
      return bumpEdits(updatePlan(data, active.id, (p) => placeCourse(p, action.code, action.semester)))
    case 'selectPlan':
      return data.plans.some((p) => p.id === action.id) ? { ...data, activePlanId: action.id } : data
    case 'createPlan': {
      const plan = createPlan(action.id, action.name, action.start)
      return bumpEdits({ ...data, plans: [...data.plans, plan], activePlanId: plan.id })
    }
    case 'addPlan':
      return bumpEdits({ ...data, plans: [...data.plans, action.plan], activePlanId: action.plan.id })
    case 'applyAutoPlan':
      return bumpEdits(
        updatePlan(data, action.id, (p) => applyAutoPlanOption(p, action.semesters, action.added, action.settings)),
      )
    case 'updateSettings':
      return updatePlan(data, action.id, (p) => ({ ...p, settings: action.settings }))
    case 'renamePlan':
      return updatePlan(data, action.id, (p) => ({ ...p, name: action.name }))
    case 'duplicatePlan': {
      const source = data.plans.find((p) => p.id === action.id)
      if (!source) return data
      const copy = duplicatePlan(source, action.newId, copyName(data.plans, source.name))
      return bumpEdits({ ...data, plans: [...data.plans, copy], activePlanId: copy.id })
    }
    case 'deletePlan':
      return bumpEdits(deletePlan(data, action.id))
    case 'setEntrySemester': {
      const next = { ...data }
      if (action.semester) next.entrySemester = action.semester
      else delete next.entrySemester
      return next
    }
    case 'snoozeSemesterEnd':
      return { ...data, semesterEndSnoozedUntil: action.until }
    case 'markExported': {
      const next = { ...data, lastExportedAt: action.now }
      delete next.editsSinceExport
      return next
    }
    case 'restore':
      return action.data
    case 'replaceAll':
      return skipEmptyPastSemesters(action.data, action.today)
    case 'closeSemester':
      return bumpEdits(
        skipEmptyPastSemesters(applySemesterEnd(data, action.semester, action.confirmed, curriculum), action.today),
      )
    case 'rollover':
      return skipEmptyPastSemesters(data, action.today)
  }
}

export interface AppState {
  data: AppData
  dispatch: (action: Action) => void
  /** The active plan seen against the done courses. */
  ctx: PlanContext
  loadStatus: LoadResult['status']
  /** Saved course codes removed on load because the curriculum no longer has them. */
  droppedOnLoad: string[]
  /** True when changes aren't being saved (storage blocked, full, or protecting unreadable data). */
  notSaving: boolean
}

/** App data loaded from and saved to localStorage, kept in sync with other open tabs. */
export function useAppState(today: Date): AppState {
  const [store] = useState(browserStore)
  const [loaded] = useState(() => loadData(store, curriculum, today))
  const [data, dispatch] = useReducer(reducer, loaded.data, (d) => skipEmptyPastSemesters(d, today))
  const [saveFailed, setSaveFailed] = useState(false)
  /** Set when the data came from another tab's save, so it isn't written straight back. */
  const fromOtherTab = useRef(false)

  useEffect(() => {
    if (fromOtherTab.current) {
      fromOtherTab.current = false
      return
    }
    if (!store || !loaded.canSave) return
    // Syncing to localStorage is an external side effect; a failure is shown as a notice.
    // oxlint-disable-next-line react/set-state-in-effect
    if (!saveData(store, data, curriculum, new Date())) setSaveFailed(true)
  }, [data, store, loaded.canSave])

  // Another tab saved: take its data instead of overwriting it with this tab's older copy.
  useEffect(() => {
    if (!store || !loaded.canSave) return
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || e.newValue === null) return
      try {
        const parsed = parseSaved(JSON.parse(e.newValue), curriculum)
        if (!parsed.ok) {
          // A newer app saved in another tab: stop saving, so this older tab can't overwrite it.
          if (parsed.newer) setSaveFailed(true)
          return
        }
        fromOtherTab.current = true
        dispatch({ type: 'replaceAll', data: parsed.data, today: new Date() })
      } catch {
        // ignore unreadable writes from other tabs
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [store, loaded.canSave])

  const ctx = useMemo(() => createContext(curriculum, data.done, getActivePlan(data)), [data])
  return {
    data,
    dispatch,
    ctx,
    loadStatus: loaded.status,
    droppedOnLoad: loaded.dropped ?? [],
    notSaving: saveFailed || !loaded.canSave,
  }
}
