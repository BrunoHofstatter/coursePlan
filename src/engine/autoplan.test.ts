import { describe, expect, it } from 'vitest'
import { energia } from '../data/energia'
import { autoPlan, bestSchedule, capCredits, lowerBound, schedule, type AutoPlanSettings } from './autoplan'
import { getCourse, indexCurriculum } from './curriculum'
import type { Plan } from './model'
import { checkCourse, createContext, etapaAfter, remainingCourses } from './rules'
import { courseSlack } from './slack'

const index = indexCurriculum(energia)
const etapas = (...es: number[]) => energia.courses.filter((c) => es.includes(c.etapa)).map((c) => c.code)
const BRUNO = [...etapas(1, 2), 'ENG09004'] // 60 credits, as of 2026/2
const plan = (start: string, semesters: string[][] = []): Plan => ({ id: 'p', name: 'Plano', start, semesters })
const S28: AutoPlanSettings = { cap: 28 }

/** Asserts a filled plan obeys every rule and finishes the degree. */
function expectValid(done: string[], p: Plan, settings: AutoPlanSettings, fixed: Plan = plan(p.start)) {
  const ctx = createContext(index, done, p)
  expect(remainingCourses(ctx), 'every mandatory course placed').toEqual([])
  const seen = new Set<string>()
  p.semesters.forEach((codes, i) => {
    for (const code of codes) {
      expect(seen.has(code), `${code} placed twice`).toBe(false)
      seen.add(code)
      expect(checkCourse(ctx, code, i).ok, `${code} valid in semester ${i}`).toBe(true)
    }
    const added = codes.filter((c) => !fixed.semesters[i]?.includes(c))
    if (added.length > 1) {
      const load = codes.reduce((sum, c) => sum + capCredits(getCourse(index, c), settings.effectiveCredits), 0)
      const cap = settings.capOverrides?.[i] ?? settings.cap
      expect(load, `semester ${i} load`).toBeLessThanOrEqual(cap)
    }
    if (settings.locked?.includes(i)) expect(added, `locked semester ${i}`).toEqual([])
  })
  fixed.semesters.forEach((codes, i) => expect(p.semesters[i]).toEqual(expect.arrayContaining(codes)))
  expect(p.semesters[p.semesters.length - 1], 'TCC in the last semester').toContain('TCC')
  expect(['ENG03055', 'MED05011'].filter((c) => seen.has(c) || done.includes(c))).toHaveLength(1)
}

describe('schedule', () => {
  it('fills Bruno’s plan from 2027/1 in 7 semesters, the minimum (graduates 2030/1)', () => {
    const s = schedule(index, BRUNO, plan('2027/1'), S28)
    expect(s.complete).toBe(true)
    expectValid(BRUNO, { ...plan('2027/1'), semesters: s.semesters }, S28)
    expect(s.semesters).toHaveLength(7)
    const lb = lowerBound(index, BRUNO, plan('2027/1'), S28)
    expect(Math.max(lb.chain, lb.credits)).toBe(7)
  })

  it('reaches the lower limit for a range of starts, caps and progress', () => {
    const cases: [string[], string, number][] = [
      [[], '2027/1', 28],
      [[], '2027/2', 28],
      [[], '2027/1', 24],
      [BRUNO, '2027/1', 20],
      [BRUNO, '2027/2', 24],
      [BRUNO, '2027/1', 32],
      [etapas(1, 2, 3, 4), '2028/1', 22],
      [etapas(1, 2, 3, 4, 5, 6), '2028/2', 28],
    ]
    for (const [done, start, cap] of cases) {
      const settings = { cap }
      const s = bestSchedule(index, done, plan(start), settings)
      expectValid(done, { ...plan(start), semesters: s.semesters }, settings)
      const lb = lowerBound(index, done, plan(start), settings)
      expect(s.semesters.length, `${done.length} done, ${start}, cap ${cap}`).toBe(Math.max(lb.chain, lb.credits))
    }
  })

  it('never moves courses the student placed, and adds nothing to locked semesters', () => {
    const fixed = plan('2027/1', [['MAT01167', 'ENG03041'], [], ['FIS01184']])
    const settings: AutoPlanSettings = { cap: 28, locked: [1] }
    const s = schedule(index, BRUNO, fixed, settings)
    expectValid(BRUNO, { ...fixed, semesters: s.semesters }, settings, fixed)
    expect(s.semesters[1]).toEqual([])
    expect(s.added.has('MAT01167')).toBe(false)
  })

  it('respects per-semester cap overrides', () => {
    const settings: AutoPlanSettings = { cap: 28, capOverrides: { 0: 12 } }
    const s = schedule(index, BRUNO, plan('2027/1'), settings)
    expectValid(BRUNO, { ...plan('2027/1'), semesters: s.semesters }, settings)
  })

  it('counts Projetos Integradores as 2 credits for the cap with effective credits', () => {
    const settings: AutoPlanSettings = { cap: 20, effectiveCredits: true }
    const s = schedule(index, [], plan('2027/1'), settings)
    expectValid([], { ...plan('2027/1'), semesters: s.semesters }, settings)
    const official = schedule(index, [], plan('2027/1'), { cap: 20 })
    expect(s.semesters.length).toBeLessThanOrEqual(official.semesters.length)
  })

  it('reports an incomplete schedule instead of looping forever', () => {
    const settings: AutoPlanSettings = { cap: 28, locked: Array.from({ length: 30 }, (_, i) => i) }
    expect(schedule(index, BRUNO, plan('2027/1'), settings).complete).toBe(false)
  })
})

describe('autoPlan options', () => {
  it('offers fastest, balanced (same graduation, lighter peak) and +1 semester (lighter still)', () => {
    const result = autoPlan(index, BRUNO, plan('2027/1'), S28)
    expect(result.feasible).toBe(true)
    const byKind = Object.fromEntries(result.options.map((o) => [o.kind, o]))
    expect(byKind.fastest.graduation).toBe(6)
    for (const o of result.options) expectValid(BRUNO, o.plan, S28)
    if (byKind.balanced) {
      expect(byKind.balanced.graduation).toBe(6)
      expect(byKind.balanced.maxLoad).toBeLessThanOrEqual(byKind.fastest.maxLoad)
    }
    expect(byKind.extra.graduation).toBe(7)
    expect(byKind.extra.maxLoad).toBeLessThan(byKind.fastest.maxLoad)
  })

  it('with Maximizar ordenamento, finishes the lowest etapa no later, and reports the cost', () => {
    const settings: AutoPlanSettings = { cap: 28, maximizeOrdenamento: true }
    const result = autoPlan(index, BRUNO, plan('2027/1'), settings)
    const fast = result.options[0]
    expectValid(BRUNO, fast.plan, settings)
    expect(result.graduationWithoutOrdenamento).toBe(6)
    const plain = autoPlan(index, BRUNO, plan('2027/1'), S28).options[0]
    // Semester index in which the student leaves etapa 3.
    const leaves = (p: Plan, etapa: number) => {
      const ctx = createContext(index, BRUNO, p)
      return p.semesters.findIndex((_, i) => (etapaAfter(ctx, i) ?? 11) > etapa)
    }
    expect(leaves(fast.plan, 3)).toBeLessThanOrEqual(leaves(plain.plan, 3))
  })

  it('is not feasible when everything is locked', () => {
    const result = autoPlan(index, BRUNO, plan('2027/1'), { cap: 28, locked: Array.from({ length: 30 }, (_, i) => i) })
    expect(result).toMatchObject({ feasible: false, options: [] })
  })
})

describe('courseSlack', () => {
  it('marks the critical chain as crítica and gives room to courses off it', () => {
    const result = courseSlack(index, BRUNO, plan('2027/1'), S28)!
    expect(result.graduation).toBe(6)
    expect(result.slack.get('MAT01167')).toBe(0) // Eq. Diferenciais II heads the longest chain
    expect(result.slack.get('TCC')).toBe(0)
    expect(result.slack.get('ENG03041')).toBeGreaterThan(0) // Mecânica Aplicada I unlocks nothing
  })

  it('measures against a complete manual plan’s own graduation', () => {
    const filled = schedule(index, BRUNO, plan('2027/1'), { cap: 28 })
    // Spread the same plan one semester longer by adding an empty semester before the last one.
    const slower = plan('2027/1', [...filled.semesters.slice(0, -1), [], filled.semesters[filled.semesters.length - 1]])
    const result = courseSlack(index, BRUNO, slower, S28)!
    expect(result.graduation).toBe(7)
  })
})
