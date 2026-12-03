import { describe, expect, it } from 'vitest'
import { energia } from './energia'

const byCode = new Map(energia.courses.map((c) => [c.code, c]))

describe('energia curriculum data', () => {
  it('has unique course codes', () => {
    expect(byCode.size).toBe(energia.courses.length)
  })

  it('only references existing courses in prerequisites and alternatives', () => {
    for (const c of energia.courses) {
      for (const p of c.prerequisites) expect(byCode.has(p), `${c.code} → ${p}`).toBe(true)
    }
    for (const g of energia.alternatives) {
      for (const code of g.courses) expect(byCode.has(code), `${g.id} → ${code}`).toBe(true)
    }
  })

  it('has prerequisites only from earlier etapas', () => {
    for (const c of energia.courses) {
      for (const p of c.prerequisites) {
        expect(byCode.get(p)!.etapa, `${c.code} → ${p}`).toBeLessThan(c.etapa)
      }
    }
  })

  it('has etapas 1 to 10, each with at least one course', () => {
    const etapas = new Set(energia.courses.map((c) => c.etapa))
    expect([...etapas].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it('has credit totals per etapa matching the transcription', () => {
    const perEtapa = new Map<number, number>()
    for (const c of energia.courses) perEtapa.set(c.etapa, (perEtapa.get(c.etapa) ?? 0) + c.credits)
    // Etapa 10 counts both Segurança options here (2 + 2); only one is required.
    expect(Object.fromEntries(perEtapa)).toEqual({
      1: 24, 2: 32, 3: 26, 4: 24, 5: 22, 6: 24, 7: 28, 8: 30, 9: 18, 10: 4,
    })
  })

  it('offers the once-a-year courses only in the term matching their etapa', () => {
    const onceAYear = energia.courses.filter((c) => c.offeredIn.length === 1)
    expect(onceAYear.map((c) => c.code).sort()).toEqual(['EEN99001', 'EEN99015', 'EEN99016', 'EEN99017'])
    for (const c of onceAYear) expect(c.offeredIn).toEqual([c.etapa % 2 === 1 ? 1 : 2])
  })

  it('has readable, unique short names', () => {
    const shorts = energia.courses.map((c) => c.shortName)
    expect(new Set(shorts).size).toBe(shorts.length)
    for (const c of energia.courses) {
      expect(c.shortName, c.code).not.toMatch(/^[A-Z]{3}\d{5}$/)
      expect(c.shortName.length, c.code).toBeLessThanOrEqual(22)
    }
  })

  it('tags 13 courses as Vale and leaves only Estágio and TCC without a campus', () => {
    expect(energia.courses.filter((c) => c.campus === 'vale')).toHaveLength(13)
    expect(energia.courses.filter((c) => c.campus === null).map((c) => c.code).sort()).toEqual(['ESTAGIO', 'TCC'])
  })
})
