import { describe, expect, it } from 'vitest'
import { energia } from '../data/energia'
import { indexCurriculum, unlocks } from './curriculum'
import type { Plan } from './model'
import {
  checkCourse,
  createContext,
  creditsBefore,
  doneAndPlannedCredits,
  doneCredits,
  earliestValidSemester,
  etapaAfter,
  latestValidSemesterBefore,
  planSummary,
  planWarnings,
  remainingCourses,
  semesterNumber,
  semesterRows,
} from './rules'
import { schedule } from './autoplan'

const index = indexCurriculum(energia)
const etapas = (...es: number[]) => energia.courses.filter((c) => es.includes(c.etapa)).map((c) => c.code)

// Scenario from the mockup: Etapas 1–2 plus Estatística done (60 credits), plan starts 2027/1.
const DONE = [...etapas(1, 2), 'ENG09004']
const plan = (semesters: string[][], start = '2027/1'): Plan => ({ id: 'p', name: 'Plano', start, semesters })
const ctxOf = (semesters: string[][], done = DONE, start = '2027/1') =>
  createContext(index, done, plan(semesters, start))

describe('curriculum index', () => {
  it('needs 230 mandatory credits (one Segurança course)', () => {
    expect(index.requiredCredits).toBe(230)
  })

  it('lists what a course unlocks, direct and down the chain', () => {
    const u = unlocks(index, 'ENG10001')
    expect(u.direct.map((c) => c.code)).toEqual(['ENG10002', 'ENG10003'])
    expect(u.chain.map((c) => c.code)).toContain('ENG10008') // … → Análise de SEP → Planejamento
  })
})

describe('credits', () => {
  it('counts done credits', () => {
    expect(doneCredits(ctxOf([]))).toBe(60)
  })

  it('counts credits done or planned in earlier semesters only', () => {
    const ctx = ctxOf([['MAT01167', 'FIS01182'], ['MAT01168']])
    expect(creditsBefore(ctx, 0)).toBe(60)
    expect(creditsBefore(ctx, 1)).toBe(72)
    expect(creditsBefore(ctx, 2)).toBe(78)
  })

  it('counts only one Segurança course', () => {
    const ctx = ctxOf([['ENG03055', 'MED05011']])
    expect(doneAndPlannedCredits(ctx)).toBe(62)
  })
})

describe('checkCourse', () => {
  it('allows a course whose prerequisites are done', () => {
    expect(checkCourse(ctxOf([]), 'MAT01167', 0).ok).toBe(true)
  })

  it('blocks a course whose prerequisite is in the same semester', () => {
    const ctx = ctxOf([['MAT01167', 'MAT01168']])
    const check = checkCourse(ctx, 'MAT01168', 0)
    expect(check.ok).toBe(false)
    expect(check.missing).toEqual([{ code: 'MAT01167', plannedAt: 0 }])
  })

  it('allows a course whose prerequisite is planned in an earlier semester', () => {
    expect(checkCourse(ctxOf([['MAT01167'], ['MAT01168']]), 'MAT01168', 1).ok).toBe(true)
  })

  it('reports a prerequisite that is not in the plan', () => {
    const check = checkCourse(ctxOf([]), 'MAT01168', 0)
    expect(check.missing).toEqual([{ code: 'MAT01167', plannedAt: null }])
  })

  it('enforces credit requirements with credits from earlier semesters', () => {
    // Eng. Econômica needs 62: 60 done is not enough in 2027/1.
    const ctx = ctxOf([['MAT01167', 'ADM01135']])
    expect(checkCourse(ctx, 'ADM01135', 0).credits).toEqual({ required: 62, have: 60, ok: false })
    // In 2027/2 the 6 credits of Eq. Diferenciais II count.
    const later = ctxOf([['MAT01167'], ['ADM01135']])
    expect(checkCourse(later, 'ADM01135', 1).credits).toEqual({ required: 62, have: 66, ok: true })
  })

  it('enforces offering terms', () => {
    // Projeto Integrador II is only in /1 semesters. It needs PI I (done) and Transf. de Calor.
    const done = [...DONE, 'ENG03006']
    expect(checkCourse(ctxOf([], done, '2027/1'), 'EEN99016', 0).term.ok).toBe(true)
    expect(checkCourse(ctxOf([], done, '2027/2'), 'EEN99016', 0)).toMatchObject({ ok: false, term: { ok: false } })
  })
})

describe('etapa', () => {
  it('is the lowest etapa with a mandatory course not done', () => {
    expect(etapaAfter(ctxOf([]), -1)).toBe(3)
    expect(etapaAfter(createContext(index, etapas(1), plan([])), -1)).toBe(2)
  })

  it('goes up after a semester that finishes the etapa', () => {
    const ctx = ctxOf([['MAT01167', 'FIS01182', 'ENG03041', 'ENG03367']])
    expect(etapaAfter(ctx, -1)).toBe(3)
    expect(etapaAfter(ctx, 0)).toBe(4)
  })

  it('counts one Segurança course as enough for etapa 10', () => {
    const allButSeguranca = energia.courses.filter((c) => !['ENG03055', 'MED05011'].includes(c.code)).map((c) => c.code)
    expect(etapaAfter(createContext(index, allButSeguranca, plan([])), -1)).toBe(10)
    expect(etapaAfter(createContext(index, [...allButSeguranca, 'MED05011'], plan([])), -1)).toBeNull()
  })
})

describe('semesterRows', () => {
  it('splits courses into planned, available and locked', () => {
    const rows = semesterRows(ctxOf([['MAT01167']]), 0)
    const status = Object.fromEntries(rows.map((r) => [r.course.code, r.status]))
    expect(status.MAT01167).toBe('planned')
    expect(status.FIS01182).toBe('available')
    expect(status.MAT01168).toBe('locked') // Eq. Diferenciais II is in the same semester
    expect(status.MAT01353).toBeUndefined() // done
  })

  it('hides courses planned in earlier semesters but shows later ones', () => {
    const ctx = ctxOf([['MAT01167'], ['MAT01168']])
    expect(semesterRows(ctx, 1).some((r) => r.course.code === 'MAT01167')).toBe(false)
    expect(semesterRows(ctx, 0).find((r) => r.course.code === 'MAT01168')?.plannedAt).toBe(1)
  })

  it('drops the other Segurança course once one is planned', () => {
    const rows = semesterRows(ctxOf([['ENG03055']]), 1)
    expect(rows.some((r) => r.course.code === 'MED05011')).toBe(false)
  })
})

describe('warnings', () => {
  it('flags planned courses whose prerequisites are no longer met', () => {
    // Plan built when Cálculo II was done; then Cálculo II is unmarked.
    const done = DONE.filter((c) => c !== 'MAT01354')
    const ctx = ctxOf([['MAT01167']], done)
    const ws = planWarnings(ctx)
    expect(ws.map((w) => w.code)).toEqual(['MAT01167'])
    expect(ws[0].check.missing).toEqual([{ code: 'MAT01354', plannedAt: null }])
  })

  it('finds the first semester a moved course would be valid in', () => {
    const ctx = ctxOf([['MAT01167', 'MAT01168']])
    expect(earliestValidSemester(ctx, 'MAT01168', 0)).toBe(1)
  })

  it('finds nothing when a prerequisite is missing from the plan', () => {
    const ctx = ctxOf([['MAT01168']])
    expect(earliestValidSemester(ctx, 'MAT01168', 0)).toBeNull()
  })
})

describe('planSummary', () => {
  it('is incomplete while mandatory courses are missing', () => {
    const s = planSummary(ctxOf([['MAT01167', 'FIS01182'], ['MAT01168']]))
    expect(s).toMatchObject({ semesterCount: 2, averageCredits: 9, graduation: null, allDone: false })
    expect(s.remaining).toBe(remainingCourses(ctxOf([['MAT01167', 'FIS01182'], ['MAT01168']])).length)
  })

  it('has no graduation semester once everything is already done', () => {
    const all = energia.courses.map((c) => c.code).filter((c) => c !== 'MED05011')
    const s = planSummary(ctxOf([['MED05011']], all))
    expect(s).toMatchObject({ allDone: true, graduation: null })
  })

  it('graduates in the last semester once everything is placed without warnings, and hides graduation if broken', () => {
    const rest = energia.courses.map((c) => c.code).filter((c) => !DONE.includes(c) && c !== 'MED05011')
    const broken = planSummary(ctxOf([rest.slice(0, 20), rest.slice(20)]))
    expect(broken.remaining).toBe(0)
    expect(broken.warnings).toBeGreaterThan(0)
    expect(broken.graduation).toBeNull()

    const valid = schedule(index, DONE, plan([], '2027/1'), { cap: 28 })
    const s = planSummary(ctxOf(valid.semesters))
    expect(s.remaining).toBe(0)
    expect(s.warnings).toBe(0)
    expect(s.graduation).toBe('2030/1')
    expect(s.peakCredits).toBeGreaterThan(0)
  })

  it('finds latest valid semester before a target semester and computes semester ordinals', () => {
    const ctx = ctxOf([[], ['MAT01168']])
    expect(latestValidSemesterBefore(ctx, 'MAT01167', 1)).toBe(0)
    expect(latestValidSemesterBefore(ctx, 'MAT01167', 0)).toBeNull()
    expect(semesterNumber(undefined, '2026/2', 0)).toBe(1)
    expect(semesterNumber('2025/1', '2026/2', 0)).toBe(4)
    expect(semesterNumber('2025/1', '2026/2', 2)).toBe(6)
    expect(semesterNumber('2028/1', '2026/2', 0)).toBe(1)
  })
})
