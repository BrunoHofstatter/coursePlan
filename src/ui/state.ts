import { useEffect, useMemo, useReducer, useState } from 'react'
import { energia } from '../data/energia'
import { indexCurriculum } from '../engine/curriculum'
import type { AppData } from '../engine/model'
import {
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
import { loadData, saveData, type LoadResult } from '../storage/storage'

/** The one curriculum this version of the app knows. */
export const curriculum = indexCurriculum(energia)

export type Action =
  | { type: 'setDone'; codes: string[]; done: boolean }
  | { type: 'togglePlanned'; code: string; semester: number }
  | { type: 'moveCourse'; code: string; semester: number }
  | { type: 'selectPlan'; id: string }
  | { type: 'createPlan'; id: string; name: string; start: SemesterId }
  | { type: 'renamePlan'; id: string; name: string }
  | { type: 'duplicatePlan'; id: string; newId: string }
  | { type: 'deletePlan'; id: string }
  | { type: 'replaceAll'; data: AppData }
  | { type: 'closeSemester'; semester: SemesterId; confirmed: string[]; today: Date }

export function reducer(data: AppData, action: Action): AppData {
  const active = getActivePlan(data)
  switch (action.type) {
    case 'setDone':
      return setDone(data, action.codes, action.done)
    case 'togglePlanned':
      return updatePlan(data, active.id, (p) => togglePlanned(p, action.code, action.semester))
    case 'moveCourse':
      return updatePlan(data, active.id, (p) => placeCourse(p, action.code, action.semester))
    case 'selectPlan':
      return data.plans.some((p) => p.id === action.id) ? { ...data, activePlanId: action.id } : data
    case 'createPlan': {
      const plan = createPlan(action.id, action.name, action.start)
      return { ...data, plans: [...data.plans, plan], activePlanId: plan.id }
    }
    case 'renamePlan':
      return updatePlan(data, action.id, (p) => ({ ...p, name: action.name }))
    case 'duplicatePlan': {
      const source = data.plans.find((p) => p.id === action.id)
      if (!source) return data
      const copy = duplicatePlan(source, action.newId, copyName(data.plans, source.name))
      return { ...data, plans: [...data.plans, copy], activePlanId: copy.id }
    }
    case 'deletePlan':
      return deletePlan(data, action.id)
    case 'replaceAll':
      return action.data
    case 'closeSemester':
      return skipEmptyPastSemesters(applySemesterEnd(data, action.semester, action.confirmed), action.today)
  }
}

export interface AppState {
  data: AppData
  dispatch: (action: Action) => void
  /** The active plan seen against the done courses. */
  ctx: PlanContext
  loadStatus: LoadResult['status']
  /** True once the browser has refused to save. */
  saveFailed: boolean
}

/** App data loaded from and saved to localStorage. `today` is read once per page load. */
export function useAppState(today: Date): AppState {
  const [loaded] = useState(() => loadData(localStorage, curriculum, today))
  const [data, dispatch] = useReducer(reducer, loaded.data, (d) => skipEmptyPastSemesters(d, today))
  const [saveFailed, setSaveFailed] = useState(false)

  useEffect(() => {
    // Syncing to localStorage is an external side effect; its result is shown as a notice.
    // oxlint-disable-next-line react/set-state-in-effect
    if (!saveData(localStorage, data, curriculum, new Date())) setSaveFailed(true)
  }, [data])

  const ctx = useMemo(() => createContext(curriculum, data.done, getActivePlan(data)), [data])
  return { data, dispatch, ctx, loadStatus: loaded.status, saveFailed }
}
