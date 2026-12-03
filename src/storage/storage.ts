import type { CurriculumIndex } from '../engine/curriculum'
import type { AppData, Plan } from '../engine/model'
import { createPlan, trimPlan } from '../engine/plans'
import { firstOpenSemester, isSemesterId } from '../engine/semesters'

// Saved data lives in the browser (localStorage) and in exported backup files.
// Every saved copy carries the schema version and the curriculum it was made with,
// so future changes can migrate old data instead of breaking it.

export const STORAGE_KEY = 'planejador-semestres'
export const SCHEMA_VERSION = 1
const APP_ID = 'planejador-semestres'

export interface SavedData {
  app: typeof APP_ID
  schemaVersion: typeof SCHEMA_VERSION
  degreeId: string
  curriculumVersion: number
  savedAt: string
  done: string[]
  plans: Plan[]
  activePlanId: string
}

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>

export function newPlanId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Fresh data for a first visit: no done courses and one empty plan starting at the first open semester. */
export function newAppData(today: Date): AppData {
  const plan = createPlan(newPlanId(), 'Plano principal', firstOpenSemester(today))
  return { done: [], plans: [plan], activePlanId: plan.id }
}

export function toSaved(data: AppData, index: CurriculumIndex, now: Date): SavedData {
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    degreeId: index.curriculum.degreeId,
    curriculumVersion: index.curriculum.version,
    savedAt: now.toISOString(),
    done: data.done,
    plans: data.plans,
    activePlanId: data.activePlanId,
  }
}

export type ParseResult =
  | { ok: true; data: AppData; /** Course codes that were dropped because the curriculum doesn't know them. */ dropped: string[] }
  | { ok: false; error: string }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')

/** Brings older saved shapes up to the current schema. There is only version 1 so far. */
function migrate(raw: Record<string, unknown>): Record<string, unknown> | string {
  const version = raw.schemaVersion
  if (version === SCHEMA_VERSION) return raw
  if (typeof version === 'number' && version > SCHEMA_VERSION) {
    return 'Este arquivo é de uma versão mais nova do app. Recarregue a página e tente de novo.'
  }
  return 'Versão de dados desconhecida.'
}

/**
 * Validates saved data from storage or an imported file and cleans it up: unknown course codes
 * are dropped, each course is planned at most once per plan, done courses leave the plans.
 */
export function parseSaved(input: unknown, index: CurriculumIndex): ParseResult {
  if (!isObject(input) || input.app !== APP_ID) return { ok: false, error: 'Esse arquivo não é um backup do Planejador.' }
  const raw = migrate(input)
  if (typeof raw === 'string') return { ok: false, error: raw }
  if (raw.degreeId !== index.curriculum.degreeId) return { ok: false, error: 'Esse backup é de outro curso.' }
  if (!isStringArray(raw.done) || !Array.isArray(raw.plans)) return { ok: false, error: 'O arquivo está incompleto ou corrompido.' }

  const dropped = new Set<string>()
  const known = (code: string) => {
    if (index.byCode.has(code)) return true
    dropped.add(code)
    return false
  }
  const done = [...new Set(raw.done.filter(known))]
  const doneSet = new Set(done)

  const plans: Plan[] = []
  const ids = new Set<string>()
  for (const p of raw.plans) {
    if (!isObject(p) || typeof p.id !== 'string' || !isSemesterId(p.start) || !Array.isArray(p.semesters)) {
      return { ok: false, error: 'O arquivo está incompleto ou corrompido.' }
    }
    if (!p.semesters.every(isStringArray)) return { ok: false, error: 'O arquivo está incompleto ou corrompido.' }
    const seen = new Set<string>()
    const semesters = (p.semesters as string[][]).map((codes) =>
      codes.filter((code) => {
        if (!known(code) || doneSet.has(code) || seen.has(code)) return false
        seen.add(code)
        return true
      }),
    )
    const id = ids.has(p.id) ? newPlanId() : p.id
    ids.add(id)
    const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `Plano ${plans.length + 1}`
    plans.push(trimPlan({ id, name, start: p.start, semesters }))
  }
  if (plans.length === 0) return { ok: false, error: 'O arquivo não tem nenhum plano.' }

  const activePlanId = plans.some((p) => p.id === raw.activePlanId) ? (raw.activePlanId as string) : plans[0].id
  return { ok: true, data: { done, plans, activePlanId }, dropped: [...dropped] }
}

export type LoadResult =
  | { status: 'new'; data: AppData }
  | { status: 'loaded'; data: AppData }
  /** Saved data couldn't be read. It was kept under a backup key and the app started fresh. */
  | { status: 'recovered'; data: AppData }

export function loadData(store: KeyValueStore, index: CurriculumIndex, today: Date): LoadResult {
  let text: string | null = null
  try {
    text = store.getItem(STORAGE_KEY)
  } catch {
    return { status: 'new', data: newAppData(today) }
  }
  if (text === null) return { status: 'new', data: newAppData(today) }
  try {
    const parsed = parseSaved(JSON.parse(text), index)
    if (parsed.ok) return { status: 'loaded', data: parsed.data }
  } catch {
    // fall through to recovery
  }
  try {
    store.setItem(`${STORAGE_KEY}:corrompido:${today.toISOString()}`, text)
  } catch {
    // nothing more we can do
  }
  return { status: 'recovered', data: newAppData(today) }
}

/** Returns false when the browser refuses to save (private mode, storage full). */
export function saveData(store: KeyValueStore, data: AppData, index: CurriculumIndex, now: Date): boolean {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(toSaved(data, index, now)))
    return true
  } catch {
    return false
  }
}

export function exportFile(data: AppData, index: CurriculumIndex, now: Date): { filename: string; text: string } {
  const date = now.toISOString().slice(0, 10)
  return {
    filename: `planejador-backup-${date}.json`,
    text: JSON.stringify(toSaved(data, index, now), null, 2),
  }
}

export function importFile(text: string, index: CurriculumIndex): ParseResult {
  try {
    return parseSaved(JSON.parse(text), index)
  } catch {
    return { ok: false, error: 'Não deu para ler esse arquivo. Ele precisa ser um backup .json do Planejador.' }
  }
}
