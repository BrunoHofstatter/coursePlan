import { describe, expect, it } from 'vitest'
import { energia } from '../data/energia'
import { indexCurriculum } from '../engine/curriculum'
import type { AppData } from '../engine/model'
import { LEGACY_KEYS, STORAGE_KEY, exportFile, importFile, loadData, saveData, toSaved, type KeyValueStore } from './storage'

const index = indexCurriculum(energia)
const now = new Date('2026-12-03T12:00:00')

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { items: Record<string, string> } {
  const items = { ...initial }
  return { items, getItem: (k) => items[k] ?? null, setItem: (k, v) => void (items[k] = v) }
}

const data: AppData = {
  done: ['MAT01353'],
  plans: [{ id: 'a', name: 'Plano principal', start: '2027/1', semesters: [['MAT01354'], ['MAT01167']] }],
  activePlanId: 'a',
}

describe('storage', () => {
  it('starts fresh with one empty plan at the first open semester', () => {
    const result = loadData(memoryStore(), index, now)
    expect(result.status).toBe('new')
    expect(result.data.plans).toHaveLength(1)
    expect(result.data.plans[0]).toMatchObject({ name: 'Plano principal', start: '2026/2', semesters: [] })
  })

  it('saves and loads the same data, tagged with schema and curriculum versions', () => {
    const store = memoryStore()
    expect(saveData(store, data, index, now)).toBe(true)
    expect(JSON.parse(store.items[STORAGE_KEY])).toMatchObject({ schemaVersion: 3, curriculumVersion: 1, degreeId: 'engenharia-de-energia' })
    expect(loadData(store, index, now)).toEqual({ status: 'loaded', data, canSave: true, dropped: [] })
  })

  it('keeps unreadable saved data under a backup key instead of throwing it away', () => {
    const store = memoryStore({ [STORAGE_KEY]: '{not json' })
    const result = loadData(store, index, now)
    expect(result).toMatchObject({ status: 'recovered', canSave: true })
    expect(Object.values(store.items)).toContain('{not json')
  })

  it('turns saving off when unreadable data cannot be copied, so it is never overwritten', () => {
    const store: KeyValueStore = {
      getItem: () => '{not json',
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(loadData(store, index, now)).toMatchObject({ status: 'unreadable', canSave: false })
  })

  it('leaves data from a newer app version untouched and turns saving off', () => {
    const newer = JSON.stringify({ ...toSaved(data, index, now), schemaVersion: 99 })
    const store = memoryStore({ [STORAGE_KEY]: newer })
    expect(loadData(store, index, now)).toMatchObject({ status: 'newer', canSave: false })
    expect(store.items[STORAGE_KEY]).toBe(newer)
  })

  it('migrates data from the old key once, leaving the old copy for older open tabs', () => {
    const v1 = JSON.stringify({ ...toSaved(data, index, now), schemaVersion: 1 })
    const store = memoryStore({ [LEGACY_KEYS[1]]: v1 })
    expect(loadData(store, index, now)).toMatchObject({ status: 'loaded', data })
    saveData(store, data, index, now)
    expect(store.items[LEGACY_KEYS[1]]).toBe(v1)
    expect(JSON.parse(store.items[STORAGE_KEY]).schemaVersion).toBe(3)
  })

  it('works in memory when the browser blocks storage', () => {
    expect(loadData(null, index, now)).toMatchObject({ status: 'unavailable', canSave: false })
  })

  it('rejects data from a newer curriculum version instead of dropping its courses', () => {
    const newer = { ...toSaved(data, index, now), curriculumVersion: 2 }
    expect(importFile(JSON.stringify(newer), index)).toMatchObject({ ok: false, error: expect.stringContaining('mais novo') })
  })

  it('drops a planned Segurança course when the other one is done', () => {
    const both = {
      ...toSaved(data, index, now),
      done: ['MED05011'],
      plans: [{ id: 'a', name: 'P', start: '2027/1', semesters: [['ENG03055', 'MAT01354']] }],
    }
    const result = importFile(JSON.stringify(both), index)
    expect(result.ok && result.data.plans[0].semesters).toEqual([['MAT01354']])
  })

  it('rejects semesters outside the supported years', () => {
    const old = { ...toSaved(data, index, now), plans: [{ id: 'a', name: 'P', start: '0999/1', semesters: [['MAT01354']] }] }
    expect(importFile(JSON.stringify(old), index)).toMatchObject({ ok: false })
  })

  it('round-trips through an exported file', () => {
    const file = exportFile(data, index, now)
    expect(file.filename).toBe('planejador-backup-2026-12-03.json')
    expect(importFile(file.text, index)).toEqual({ ok: true, data, dropped: [], savedAt: now.toISOString() })
  })

  it('cleans imported data: unknown codes, duplicates and done courses leave the plans', () => {
    const messy = {
      ...toSaved(data, index, now),
      plans: [{ id: 'a', name: '  ', start: '2027/1', semesters: [['MAT01353', 'XYZ999', 'MAT01354'], ['MAT01354'], []] }],
    }
    const result = importFile(JSON.stringify(messy), index)
    expect(result).toEqual({
      ok: true,
      dropped: ['XYZ999'],
      savedAt: now.toISOString(),
      data: { done: ['MAT01353'], plans: [{ id: 'a', name: 'Plano 1', start: '2027/1', semesters: [['MAT01354']] }], activePlanId: 'a' },
    })
  })

  it('migrates version 1 and 2 data and keeps valid auto-plan settings', () => {
    const v1 = { ...toSaved(data, index, now), schemaVersion: 1 }
    expect(importFile(JSON.stringify(v1), index)).toEqual({ ok: true, data, dropped: [], savedAt: now.toISOString() })
    const withSettings = {
      ...toSaved(data, index, now),
      schemaVersion: 2,
      plans: [
        {
          ...data.plans[0],
          settings: { cap: 24, capOverrides: { '2027/2': 12, '0999/1': 10, '2028/1': 999 }, locked: ['2028/1', 'x'], maximizeOrdenamento: true, effectiveCredits: 'yes' },
        },
      ],
    }
    const result = importFile(JSON.stringify(withSettings), index)
    expect(result.ok && result.data.plans[0].settings).toEqual({
      cap: 24,
      capOverrides: { '2027/2': 12 },
      locked: ['2028/1'],
      maximizeOrdenamento: true,
      effectiveCredits: false,
      reserveEtapa10: true,
    })
  })

  it('rejects files that are not backups, or from a newer version', () => {
    expect(importFile('{"hello":1}', index)).toMatchObject({ ok: false })
    expect(importFile('not json', index)).toMatchObject({ ok: false })
    const future = { ...toSaved(data, index, now), schemaVersion: 99 }
    expect(importFile(JSON.stringify(future), index)).toMatchObject({ ok: false, error: expect.stringContaining('mais nova') })
  })
})
