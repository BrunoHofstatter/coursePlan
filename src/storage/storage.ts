import { withAlternatives, type CurriculumIndex } from '../engine/curriculum'
import { MAX_CAP, MIN_CAP, type AppData, type Plan, type PlanSettings } from '../engine/model'
import { createPlan, trimPlan } from '../engine/plans'
import { firstOpenSemester, isSemesterId } from '../engine/semesters'

// Saved data lives in the browser (localStorage) and in exported backup files.
// Every saved copy carries the schema version and the curriculum it was made with,
// so future changes can migrate old data instead of breaking it.

/**
 * Each schema version that older open tabs could clobber gets its own key. A tab still running an
 * older app keeps writing to the old key and can't overwrite newer data. Older keys are only read,
 * to migrate once, and are never written or deleted.
 */
export const STORAGE_KEY = 'planejador-semestres:v3'
export const LEGACY_KEYS = ['planejador-semestres:v2', 'planejador-semestres']
/**
 * Version history:
 * 1 — done courses and plans.
 * 2 — plans may carry auto-plan `settings` (optional; a v1 plan just has none).
 * 3 — plans may carry `autoAdded` and `settings.reserveEtapa10`; AppData may carry `entrySemester`,
 *     `semesterEndSnoozedUntil`, `lastExportedAt`, `editsSinceExport`.
 */
export const SCHEMA_VERSION = 3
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
  entrySemester?: string
  semesterEndSnoozedUntil?: string
  lastExportedAt?: string
  editsSinceExport?: number
}

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>

/** The browser's localStorage, or null when the browser blocks it (some private modes throw on access). */
export function browserStore(): KeyValueStore | null {
  try {
    const store = window.localStorage
    store.getItem(STORAGE_KEY)
    return store
  } catch {
    return null
  }
}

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
    ...(data.entrySemester ? { entrySemester: data.entrySemester } : {}),
    ...(data.semesterEndSnoozedUntil ? { semesterEndSnoozedUntil: data.semesterEndSnoozedUntil } : {}),
    ...(data.lastExportedAt ? { lastExportedAt: data.lastExportedAt } : {}),
    ...(data.editsSinceExport ? { editsSinceExport: data.editsSinceExport } : {}),
  }
}

export type ParseResult =
  | {
      ok: true
      data: AppData
      /** Course codes that were dropped because the curriculum doesn't know them. */
      dropped: string[]
      /** ISO timestamp saved inside the backup, if present. */
      savedAt?: string
    }
  | { ok: false; error: string; /** The data came from a newer version of the app: never overwrite it. */ newer?: boolean }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')
const isCap = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= MIN_CAP && v <= MAX_CAP
const isIsoDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)

/** Valid auto-plan settings, or undefined (the plan then uses the defaults). Bad entries are dropped. */
function parseSettings(v: unknown): PlanSettings | undefined {
  if (!isObject(v) || !isCap(v.cap)) return undefined
  const capOverrides: Record<string, number> = {}
  if (isObject(v.capOverrides)) {
    for (const [semester, cap] of Object.entries(v.capOverrides)) if (isSemesterId(semester) && isCap(cap)) capOverrides[semester] = cap
  }
  return {
    cap: v.cap,
    capOverrides,
    locked: Array.isArray(v.locked) ? [...new Set(v.locked.filter(isSemesterId))] : [],
    maximizeOrdenamento: v.maximizeOrdenamento === true,
    effectiveCredits: v.effectiveCredits === true,
    reserveEtapa10: v.reserveEtapa10 !== false,
  }
}

/** Brings older saved shapes up to the current schema, one version at a time. */
type Migrated = { ok: true; raw: Record<string, unknown> } | { ok: false; error: string; newer?: boolean }

function migrate(raw: Record<string, unknown>): Migrated {
  let version = raw.schemaVersion
  // 1 → 2: settings were added as an optional field, so the data itself doesn't change.
  if (version === 1) {
    raw = { ...raw, schemaVersion: 2 }
    version = 2
  }
  // 2 → 3: optional fields added (`autoAdded`, `reserveEtapa10`, `entrySemester`, snooze/export metadata).
  if (version === 2) {
    raw = { ...raw, schemaVersion: 3 }
    version = 3
  }
  if (version === SCHEMA_VERSION) return { ok: true, raw }
  if (typeof version === 'number' && version > SCHEMA_VERSION) {
    return { ok: false, error: 'Este arquivo é de uma versão mais nova do app. Recarregue a página e tente de novo.', newer: true }
  }
  return { ok: false, error: 'Versão de dados desconhecida.' }
}

/**
 * Validates saved data from storage or an imported file and cleans it up: unknown course codes
 * are dropped, each course is planned at most once per plan, done courses leave the plans.
 */
export function parseSaved(input: unknown, index: CurriculumIndex): ParseResult {
  if (!isObject(input) || input.app !== APP_ID) return { ok: false, error: 'Esse arquivo não é um backup do Planejador.' }
  const migrated = migrate(input)
  if (!migrated.ok) return { ok: false, error: migrated.error, newer: migrated.newer === true }
  const raw = migrated.raw
  if (raw.degreeId !== index.curriculum.degreeId) return { ok: false, error: 'Esse backup é de outro curso.' }
  if (typeof raw.curriculumVersion !== 'number') return { ok: false, error: 'O arquivo está incompleto ou corrompido.' }
  if (raw.curriculumVersion > index.curriculum.version) {
    return {
      ok: false,
      error: 'Este arquivo usa um currículo mais novo que este app. Recarregue a página e tente de novo.',
      newer: true,
    }
  }
  if (!isStringArray(raw.done) || !Array.isArray(raw.plans)) return { ok: false, error: 'O arquivo está incompleto ou corrompido.' }

  const dropped = new Set<string>()
  const known = (code: string) => {
    if (index.byCode.has(code)) return true
    dropped.add(code)
    return false
  }
  const done = [...new Set(raw.done.filter(known))]
  // Done courses, and the alternatives they make unnecessary, can't also be planned.
  const doneSet = new Set(withAlternatives(index, done))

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
    const settings = parseSettings(p.settings)
    const autoAdded = isStringArray(p.autoAdded) ? [...new Set(p.autoAdded.filter((c) => seen.has(c)))] : []
    plans.push(
      trimPlan({
        id,
        name,
        start: p.start,
        semesters,
        ...(settings && { settings }),
        ...(autoAdded.length ? { autoAdded } : {}),
      }),
    )
  }
  if (plans.length === 0) return { ok: false, error: 'O arquivo não tem nenhum plano.' }

  const activePlanId = plans.some((p) => p.id === raw.activePlanId) ? (raw.activePlanId as string) : plans[0].id
  const data: AppData = {
    done,
    plans,
    activePlanId,
    ...(isSemesterId(raw.entrySemester) ? { entrySemester: raw.entrySemester } : {}),
    ...(isIsoDate(raw.semesterEndSnoozedUntil) ? { semesterEndSnoozedUntil: raw.semesterEndSnoozedUntil } : {}),
    ...(isIsoDate(raw.lastExportedAt) ? { lastExportedAt: raw.lastExportedAt } : {}),
    ...(typeof raw.editsSinceExport === 'number' && Number.isInteger(raw.editsSinceExport) && raw.editsSinceExport > 0
      ? { editsSinceExport: raw.editsSinceExport }
      : {}),
  }
  const savedAt = typeof raw.savedAt === 'string' ? raw.savedAt : undefined
  return { ok: true, data, dropped: [...dropped], ...(savedAt ? { savedAt } : {}) }
}

export interface LoadResult {
  status: 'new' | 'loaded' | 'recovered' | 'unreadable' | 'unavailable' | 'newer'
  data: AppData
  /** False when saving would destroy something or can't work at all. */
  canSave: boolean
  /** Saved course codes the curriculum no longer knows, removed while loading. */
  dropped?: string[]
}

export function loadData(store: KeyValueStore | null, index: CurriculumIndex, today: Date): LoadResult {
  if (!store) return { status: 'unavailable', data: newAppData(today), canSave: false }
  let text: string | null
  try {
    text = store.getItem(STORAGE_KEY)
  } catch {
    return { status: 'unavailable', data: newAppData(today), canSave: false }
  }
  if (text === null) {
    // First visit on this version: bring over data from an older key, if any (left in place).
    for (const key of LEGACY_KEYS) {
      let legacy: string | null = null
      try {
        legacy = store.getItem(key)
      } catch {
        // ignore
      }
      if (legacy === null) continue
      try {
        const parsed = parseSaved(JSON.parse(legacy), index)
        if (parsed.ok) return { status: 'loaded', data: parsed.data, canSave: true, dropped: parsed.dropped }
      } catch {
        // an unreadable old copy stays where it is
      }
    }
    return { status: 'new', data: newAppData(today), canSave: true }
  }
  try {
    const parsed = parseSaved(JSON.parse(text), index)
    if (parsed.ok) return { status: 'loaded', data: parsed.data, canSave: true, dropped: parsed.dropped }
    if (parsed.newer) return { status: 'newer', data: newAppData(today), canSave: false }
  } catch {
    // fall through to recovery
  }
  try {
    store.setItem(`${STORAGE_KEY}:corrompido:${today.toISOString()}`, text)
    return { status: 'recovered', data: newAppData(today), canSave: true }
  } catch {
    return { status: 'unreadable', data: newAppData(today), canSave: false }
  }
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
