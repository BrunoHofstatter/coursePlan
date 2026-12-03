import { describe, expect, it } from 'vitest'
import {
  addSemesters,
  firstOpenSemester,
  isSemesterId,
  isSemesterOver,
  semesterDiff,
  startSemesterOptions,
} from './semesters'

const day = (iso: string) => new Date(`${iso}T12:00:00`)

describe('semesters', () => {
  it('adds and subtracts semesters across years', () => {
    expect(addSemesters('2026/2', 1)).toBe('2027/1')
    expect(addSemesters('2027/1', 3)).toBe('2028/2')
    expect(addSemesters('2027/1', -1)).toBe('2026/2')
    expect(semesterDiff('2026/2', '2028/1')).toBe(3)
  })

  it('drops past semesters on the dates in the design doc', () => {
    expect(firstOpenSemester(day('2026-12-02'))).toBe('2026/2')
    expect(firstOpenSemester(day('2026-12-31'))).toBe('2026/2')
    expect(firstOpenSemester(day('2027-01-01'))).toBe('2027/1')
    expect(firstOpenSemester(day('2027-07-31'))).toBe('2027/1')
    expect(firstOpenSemester(day('2027-08-01'))).toBe('2027/2')
  })

  it('knows when a semester is over', () => {
    expect(isSemesterOver('2026/2', day('2026-12-31'))).toBe(false)
    expect(isSemesterOver('2026/2', day('2027-01-01'))).toBe(true)
    expect(isSemesterOver('2027/1', day('2027-01-01'))).toBe(false)
  })

  it('only accepts semester labels in the supported range', () => {
    expect(isSemesterId('2027/1')).toBe(true)
    expect(isSemesterId('0999/1')).toBe(false)
    expect(isSemesterId('2027/3')).toBe(false)
    expect(addSemesters('0999/2', 1)).toBe('1000/1')
  })

  it('offers start semesters from the first open one', () => {
    expect(startSemesterOptions(day('2026-12-02'), 3)).toEqual(['2026/2', '2027/1', '2027/2'])
  })
})
