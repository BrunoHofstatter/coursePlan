import { describe, expect, it } from 'vitest'
import { energia } from '../data/energia'
import { indexCurriculum } from './curriculum'
import type { AppData, Plan } from './model'
import {
  applySemesterEnd,
  copyName,
  deletePlan,
  nextPlanName,
  pendingSemesterEnd,
  plansAffectedByDone,
  placeCourse,
  setDone,
  skipEmptyPastSemesters,
  togglePlanned,
  trimPlan,
  uniqueName,
  visibleSemesterCount,
} from './plans'

const index = indexCurriculum(energia)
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
    expect(uniqueName(plans, 'Plano 2')).toBe('Plano 2 2')
    expect(uniqueName(plans, 'Rápido')).toBe('Rápido')
  })
})

describe('app data operations', () => {
  const data: AppData = {
    done: ['A'],
    plans: [plan('a', '2026/2', [['X', 'Y'], ['Z']]), plan('b', '2026/2', [['X', 'W']])],
    activePlanId: 'a',
  }

  it('removes courses marked done from every plan', () => {
    const next = setDone(data, ['X'], true, index)
    expect(next.done).toEqual(['A', 'X'])
    expect(next.plans.map((p) => p.semesters)).toEqual([[['Y'], ['Z']], [['W']]])
  })

  it('drops the other Segurança course from plans when one is marked done', () => {
    const seg: AppData = { done: [], plans: [plan('a', '2027/1', [['ENG03055', 'MAT01167']])], activePlanId: 'a' }
    const next = setDone(seg, ['MED05011'], true, index)
    expect(next.plans[0].semesters).toEqual([['MAT01167']])
    expect(plansAffectedByDone(seg, ['MED05011'], index).map((p) => p.id)).toEqual(['a'])
  })

  it('never deletes the last plan, and picks a new active plan', () => {
    expect(deletePlan(data, 'a').activePlanId).toBe('b')
    expect(deletePlan(deletePlan(data, 'a'), 'b').plans).toHaveLength(1)
  })

  it('asks about a finished semester with the active plan first and other plans after', () => {
    expect(pendingSemesterEnd(data, day('2026-12-31'))).toBeNull()
    expect(pendingSemesterEnd(data, day('2027-01-01'))).toEqual({
      semester: '2026/2',
      activePlanId: 'a',
      activePlanName: 'a',
      fromActive: ['X', 'Y'],
      fromOthers: ['W'],
      byPlan: [
        { id: 'a', name: 'a', courses: ['X', 'Y'] },
        { id: 'b', name: 'b', courses: ['X', 'W'] },
      ],
    })
  })

  it('closes a finished semester: confirmed become done, the semester leaves every plan', () => {
    const next = applySemesterEnd(data, '2026/2', ['X'], index)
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
