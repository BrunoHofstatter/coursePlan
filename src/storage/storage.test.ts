import { describe, expect, it } from 'vitest'
import { energia } from '../data/energia'
import { indexCurriculum } from '../engine/curriculum'
import type { AppData } from '../engine/model'
import { STORAGE_KEY, exportFile, importFile, loadData, saveData, toSaved, type KeyValueStore } from './storage'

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
    expect(JSON.parse(store.items[STORAGE_KEY])).toMatchObject({ schemaVersion: 1, curriculumVersion: 1, degreeId: 'engenharia-de-energia' })
    expect(loadData(store, index, now)).toEqual({ status: 'loaded', data })
  })

  it('keeps unreadable saved data under a backup key instead of throwing it away', () => {
    const store = memoryStore({ [STORAGE_KEY]: '{not json' })
    const result = loadData(store, index, now)
    expect(result.status).toBe('recovered')
    expect(Object.values(store.items)).toContain('{not json')
  })

  it('round-trips through an exported file', () => {
    const file = exportFile(data, index, now)
    expect(file.filename).toBe('planejador-backup-2026-12-03.json')
    expect(importFile(file.text, index)).toEqual({ ok: true, data, dropped: [] })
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
      data: { done: ['MAT01353'], plans: [{ id: 'a', name: 'Plano 1', start: '2027/1', semesters: [['MAT01354']] }], activePlanId: 'a' },
    })
  })

  it('rejects files that are not backups, or from a newer version', () => {
    expect(importFile('{"hello":1}', index)).toMatchObject({ ok: false })
    expect(importFile('not json', index)).toMatchObject({ ok: false })
    const future = { ...toSaved(data, index, now), schemaVersion: 2 }
    expect(importFile(JSON.stringify(future), index)).toMatchObject({ ok: false, error: expect.stringContaining('mais nova') })
  })
})
