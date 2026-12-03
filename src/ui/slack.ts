import { MAX_SLACK, type SlackResult } from '../engine/slack'

/** Slack of one course, seen from a given semester. */
export interface SlackInfo {
  /** Semesters it can still slip from that semester. 0 = crítica (or already late when `lateBy > 0`). */
  semesters: number
  /** Semesters by which taking the course in the viewed semester ALREADY delays graduation (0 when on time). */
  lateBy: number
  /** True when slack exceeds `MAX_SLACK` and should be displayed as "4+". */
  atLeast: boolean
  /** The latest semester index it can be in without delaying graduation. */
  latest: number
}

/**
 * Slack of `code` if taken in semester `i`: how far its latest allowed semester is from `i`.
 * Null when unknown (done course, or a plan that can't be completed).
 */
export function slackAt(result: SlackResult | null, code: string, i: number): SlackInfo | null {
  const latest = result?.latest.get(code)
  if (latest === undefined) return null
  const diff = latest - i
  if (diff < 0) return { semesters: 0, lateBy: -diff, atLeast: false, latest }
  const atLeast = diff > MAX_SLACK
  return { semesters: atLeast ? MAX_SLACK : diff, lateBy: 0, atLeast, latest }
}

/** "Crítica", "atrasa 1 sem.", "pode adiar 2 sem.", "pode adiar 4+ sem." */
export function slackShort(s: SlackInfo): string {
  if (s.lateBy > 0) return `atrasa ${s.lateBy} sem.`
  if (s.semesters === 0) return 'Crítica'
  return `pode adiar ${s.semesters}${s.atLeast ? '+' : ''} sem.`
}

/** "Crítica: atrasar atrasa a formatura." / "Pode adiar 2 semestres sem atrasar a formatura." */
export function slackLong(s: SlackInfo): string {
  if (s.lateBy > 0) {
    return `Aqui já atrasa a formatura em ${s.lateBy} ${s.lateBy === 1 ? 'semestre' : 'semestres'}.`
  }
  if (s.semesters === 0) return 'Crítica: atrasar atrasa a formatura.'
  if (s.atLeast) return `Pode adiar mais de ${MAX_SLACK} semestres sem atrasar a formatura.`
  return `Pode adiar ${s.semesters} ${s.semesters === 1 ? 'semestre' : 'semestres'} sem atrasar a formatura.`
}
