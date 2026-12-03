import { describe, expect, it } from 'vitest'
import type { AppData, Plan } from './model'
import {
  applySemesterEnd,
  copyName,
  deletePlan,
  nextPlanName,
  pendingSemesterEnd,
  placeCourse,
  setDone,
  skipEmptyPastSemesters,
  togglePlanned,
  trimPlan,
  visibleSemesterCount,
} from './plans'

const plan = (id: string, start: string, semesters: string[][], name = id): Plan => ({ id, name, start, semesters })
const day = (iso: string) => new Date(`${iso}T12:00:00`)

describe('plan operations', () => {
  it('grows the plan when planning in the trailing empty semester', () => {
    const p = placeCourse(plan('a', '2027/1', [['X']]), 'Y', 1)
    expect(p.semesters).toEqual([['X'], ['Y']])
    expect(visibleSemesterCount(p)).toBe(3)
  })

  it('moves a course out of its old semester and trims empty ones at the end', () => {
    const p = placeCourse(plan('a', '2027/1', [['X'], ['Y']]), 'Y', 0)
    expect(p.semesters).toEqual([['X', 'Y']])
  })

  it('toggles a course off when it is already in that semester', () => {
    expect(togglePlanned(plan('a', '2027/1', [['X']]), 'X', 0).semesters).toEqual([])
  })

  it('keeps empty semesters in the middle', () => {
    expect(trimPlan(plan('a', '2027/1', [['X'], [], ['Y'], [], []])).semesters).toEqual([['X'], [], ['Y']])
  })

  it('makes unused plan names', () => {
    const plans = [plan('a', '2027/1', [], 'Plano principal'), plan('b', '2027/1', [], 'Plano 2')]
    expect(nextPlanName(plans)).toBe('Plano 3')
    expect(copyName(plans, 'Plano principal')).toBe('Plano principal (cópia)')
  })
})

describe('app data operations', () => {
  const data: AppData = {
    done: ['A'],
    plans: [plan('a', '2026/2', [['X', 'Y'], ['Z']]), plan('b', '2026/2', [['X', 'W']])],
    activePlanId: 'a',
  }

  it('removes courses marked done from every plan', () => {
    const next = setDone(data, ['X'], true)
    expect(next.done).toEqual(['A', 'X'])
    expect(next.plans.map((p) => p.semesters)).toEqual([[['Y'], ['Z']], [['W']]])
  })

  it('never deletes the last plan, and picks a new active plan', () => {
    expect(deletePlan(data, 'a').activePlanId).toBe('b')
    expect(deletePlan(deletePlan(data, 'a'), 'b').plans).toHaveLength(1)
  })

  it('asks about a finished semester with the active plan first and other plans after', () => {
    expect(pendingSemesterEnd(data, day('2026-12-31'))).toBeNull()
    expect(pendingSemesterEnd(data, day('2027-01-01'))).toEqual({
      semester: '2026/2',
      fromActive: ['X', 'Y'],
      fromOthers: ['W'],
    })
  })

  it('closes a finished semester: confirmed become done, the semester leaves every plan', () => {
    const next = applySemesterEnd(data, '2026/2', ['X'])
    expect(next.done).toEqual(['A', 'X'])
    expect(next.plans[0]).toMatchObject({ start: '2027/1', semesters: [['Z']] })
    expect(next.plans[1]).toMatchObject({ start: '2027/1', semesters: [] })
  })

  it('moves empty plans past finished semesters without asking', () => {
    const empty: AppData = { done: [], plans: [plan('a', '2026/2', [[], ['Z']])], activePlanId: 'a' }
    const next = skipEmptyPastSemesters(empty, day('2027-01-05'))
    expect(next.plans[0]).toMatchObject({ start: '2027/1', semesters: [['Z']] })
    const blank: AppData = { done: [], plans: [plan('a', '2026/2', [])], activePlanId: 'a' }
    expect(skipEmptyPastSemesters(blank, day('2027-09-01')).plans[0].start).toBe('2027/2')
  })
})
