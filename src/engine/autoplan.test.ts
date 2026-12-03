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

  it('schedules prerequisites of a course the student placed before it', () => {
    // Combustíveis fixed in 2027/2 needs Termodinâmica A in 2027/1, even though more urgent courses compete.
    const fixed = plan('2027/1', [[], ['ENG03077']])
    const settings: AutoPlanSettings = { cap: 12 }
    const s = bestSchedule(index, BRUNO, fixed, settings)
    expect(s.ok).toBe(true)
    expect(s.semesters[0]).toContain('ENG03367')
    expectValid(BRUNO, { ...fixed, semesters: s.semesters }, settings, fixed)
  })

  it('reports a conflict when a placed course can’t get its prerequisites in time', () => {
    const result = autoPlan(index, BRUNO, plan('2027/1', [[], ['MAT01168']]), { cap: 28, locked: [0] })
    expect(result).toMatchObject({ feasible: false, blocked: { reason: 'conflict', codes: ['MAT01168'] } })
  })

  it('balances using per-semester limits above the default cap', () => {
    const settings: AutoPlanSettings = { cap: 18, capOverrides: { 0: 32, 1: 32 } }
    const r = autoPlan(index, BRUNO, plan('2027/1'), settings)
    for (const o of r.options) expectValid(BRUNO, o.plan, settings)
    expect(r.options.map((o) => o.kind)).toContain('balanced')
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
    // Projetos Integradores have 8 credits: they never fit under a cap of 4.
    expect(schedule(index, [], plan('2027/1'), { cap: 4 }).complete).toBe(false)
  })

  it('never goes over the cap, even for a course heavier than it', () => {
    const onlyPI3 = energia.courses.map((c) => c.code).filter((c) => !['EEN99017', 'TCC', 'MED05011'].includes(c))
    const s = schedule(index, onlyPI3, plan('2027/2'), { cap: 4 })
    expect(s.semesters.flat()).not.toContain('EEN99017')
    expect(s.ok).toBe(false)
  })

  it('searches past locked semesters and late fixed courses instead of a fixed horizon', () => {
    const allButTwo = energia.courses.map((c) => c.code).filter((c) => !['ENG03041', 'TCC', 'MED05011'].includes(c))
    const late = plan('2027/1', [...Array.from({ length: 30 }, () => []), ['ENG03041']])
    const s = schedule(index, allButTwo, late, S28)
    expect(s.ok).toBe(true)
    expect(s.semesters[30]).toEqual(['ENG03041', 'TCC'])
    expect(bestSchedule(index, [], plan('2027/1'), { cap: 8 }).ok).toBe(true)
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

  it('works around many locked semesters (graduating later) instead of giving up', () => {
    const result = autoPlan(index, BRUNO, plan('2027/1'), { cap: 28, locked: Array.from({ length: 10 }, (_, i) => i) })
    expect(result.feasible).toBe(true)
    expect(result.options[0].graduation).toBe(16)
  })

  it('refuses when the student’s own plan has a warning it can’t fix', () => {
    // Cálculo I placed in the same semester as Cálculo II: only the student can move one of them.
    const result = autoPlan(index, [], plan('2027/1', [['MAT01353', 'MAT01354']]), S28)
    expect(result).toMatchObject({ feasible: false, blocked: { reason: 'warnings', codes: ['MAT01354'] } })
  })

  it('fills in missing prerequisites of a course the student placed later', () => {
    const fixed = plan('2027/1', [[], [], ['MAT01354']])
    const result = autoPlan(index, [], fixed, S28)
    expect(result.feasible).toBe(true)
    expectValid([], result.options[0].plan, S28, fixed)
  })

  it('names the student’s course that makes completion impossible', () => {
    const almost = energia.courses.map((c) => c.code).filter((c) => !['EEN99017', 'TCC', 'MED05011'].includes(c))
    const result = autoPlan(index, almost, plan('2027/1', [['TCC']]), S28)
    expect(result).toMatchObject({ feasible: false, blocked: { reason: 'conflict', codes: ['TCC'] } })
  })

  it('names a course heavier than every cap', () => {
    const almost = energia.courses.map((c) => c.code).filter((c) => !['EEN99017', 'TCC', 'MED05011'].includes(c))
    const result = autoPlan(index, almost, plan('2027/2'), { cap: 4 })
    expect(result).toMatchObject({ feasible: false, blocked: { reason: 'cap', codes: ['EEN99017'] } })
    expect(autoPlan(index, almost, plan('2027/2'), { cap: 4, effectiveCredits: true }).feasible).toBe(true)
  })

  it('with ordenamento, takes once-a-year courses of the current etapa when they are offered', () => {
    const result = autoPlan(index, [], plan('2027/1'), { cap: 12, maximizeOrdenamento: true })
    const p = result.options[0].plan
    expect(p.semesters[0]).toContain('EEN99001')
    expect(etapaAfter(createContext(index, [], p), 1)).toBeGreaterThanOrEqual(2)
  })

  it('keeps the cards consistent: fastest first, balanced same date and lighter, +1 lighter still', () => {
    const cases: [string[], string, AutoPlanSettings][] = [
      [BRUNO, '2027/1', S28],
      [etapas(1, 2, 3, 4, 5, 6, 7, 8, 9), '2027/1', S28],
      [etapas(1, 2, 3), '2027/1', { cap: 13, maximizeOrdenamento: true }],
      [[], '2027/2', { cap: 20, effectiveCredits: true }],
    ]
    for (const [done, start, settings] of cases) {
      const r = autoPlan(index, done, plan(start), settings)
      const [fastest, ...rest] = r.options
      for (const o of r.options) {
        expectValid(done, o.plan, settings)
        expect(o.graduation).toBeGreaterThanOrEqual(fastest.graduation)
        expect(o.maxLoad).toBe(Math.max(...o.plan.semesters.map((s) => s.reduce((a, c) => a + capCredits(getCourse(index, c), settings.effectiveCredits), 0))))
      }
      for (const o of rest) {
        if (o.kind === 'balanced') expect(o.graduation).toBe(fastest.graduation)
        if (o.kind === 'extra') expect(o.graduation).toBe(fastest.graduation + 1)
        expect(o.maxLoad).toBeLessThan(fastest.maxLoad)
      }
    }
    // Only Pré-TCC… already done: nothing to lighten, so no "+1 semestre" that just adds an empty term.
    const nearlyDone = autoPlan(index, etapas(1, 2, 3, 4, 5, 6, 7, 8, 9), plan('2027/1'), S28)
    expect(nearlyDone.options.map((o) => o.kind)).not.toContain('extra')
  })

  it('with reserveEtapa10, keeps all remaining Etapa 10 items alone in the final semester', () => {
    const settings: AutoPlanSettings = { cap: 28, reserveEtapa10: true }
    const r = autoPlan(index, BRUNO, plan('2027/1'), settings)
    expect(r.feasible).toBe(true)
    for (const o of r.options) {
      expectValid(BRUNO, o.plan, settings)
      const last = o.plan.semesters[o.plan.semesters.length - 1]
      expect(last.every((code) => getCourse(index, code).etapa === 10)).toBe(true)
      expect(last).toContain('TCC')
      expect(last).toContain('ESTAGIO')
      expect(last.some((c) => c === 'ENG03055' || c === 'MED05011')).toBe(true)
    }
  })

  it('with maximizeOrdenamento, +1 semestre preserves early etapa progress instead of stalling', () => {
    const settings: AutoPlanSettings = { cap: 28, maximizeOrdenamento: true, reserveEtapa10: true }
    const r = autoPlan(index, BRUNO, plan('2026/2'), settings)
    const extra = r.options.find((o) => o.kind === 'extra')
    expect(extra).toBeDefined()
    const ctx = createContext(index, BRUNO, extra!.plan)
    // Should leave Etapa 3 right after the first semester and Etapa 4 by semester 2 (not stall on E4 for 5 terms).
    expect(etapaAfter(ctx, 0)).toBeGreaterThanOrEqual(4)
    expect(etapaAfter(ctx, 1)).toBeGreaterThanOrEqual(5)
  })
})

describe('courseSlack', () => {
  it('gives the unpicked Segurança course the same slack as the picked one', () => {
    const result = courseSlack(index, BRUNO, plan('2027/1'), S28)!
    expect(result.latest.get('MED05011')).toBe(result.latest.get('ENG03055'))
  })

  it('stays silent when the plan has a warning that can’t be fixed', () => {
    expect(courseSlack(index, [], plan('2027/1', [['MAT01353', 'MAT01354']]), S28)).toBeNull()
  })

  it('never suggests a delay that breaks a fixed credit requirement', () => {
    // 60 credits done; Eng. Econômica (62) fixed in semester 1 needs Mecânica's 4 credits in semester 0.
    const p = plan('2027/1', [['ENG03041'], ['ADM01135']])
    const result = courseSlack(index, BRUNO, p, { cap: 28, locked: [0] })!
    expect(result.slack.get('ENG03041')).toBe(0)
  })

  it('reports the real latest semester, beyond 4', () => {
    const rest = energia.courses.map((c) => c.code).filter((c) => !['ENG03041', 'TCC', 'MED05011'].includes(c))
    const p = plan('2027/1', [['ENG03041'], [], [], [], [], [], [], [], ['TCC']])
    const result = courseSlack(index, [...rest, 'MED05011'], p, S28)!
    expect(result.latest.get('ENG03041')).toBe(8)
  })

  it('keeps locked dependents in place and does not swap Segurança courses', () => {
    const allBut = (...codes: string[]) => energia.courses.map((c) => c.code).filter((c) => !codes.includes(c) && c !== 'MED05011')
    const calc = plan('2027/1', [['MAT01353'], [], ['MAT01354', 'TCC']])
    const done1 = [...allBut('MAT01353', 'MAT01354', 'TCC'), 'ENG03055']
    expect(courseSlack(index, done1, calc, { cap: 28, locked: [2] })!.slack.get('MAT01353')).toBe(1)

    const seg = plan('2027/1', [['MED05011'], [], ['TCC']])
    const done2 = allBut('ENG03055', 'TCC')
    expect(courseSlack(index, done2, seg, { cap: 28, locked: [1, 2] })!.slack.get('MED05011')).toBe(0)
  })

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
