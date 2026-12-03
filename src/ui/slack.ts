import { MAX_SLACK, type SlackResult } from '../engine/slack'

/** Slack of one course, seen from a given semester. */
export interface SlackInfo {
  /** Semesters it can still slip from that semester. 0 = crítica. */
  semesters: number
  /** True when the real slack may be more than shown (the engine stops counting at MAX_SLACK). */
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
  const capped = result!.slack.get(code) === MAX_SLACK
  const semesters = Math.max(0, latest - i)
  return { semesters, atLeast: capped && semesters >= MAX_SLACK, latest }
}

/** "crítica", "pode adiar 2 sem.", "pode adiar 4+ sem." */
export function slackShort(s: SlackInfo): string {
  if (s.semesters === 0) return 'Crítica'
  return `pode adiar ${s.semesters}${s.atLeast ? '+' : ''} sem.`
}

/** "Crítica: atrasar atrasa a formatura." / "Pode adiar 2 semestres sem atrasar a formatura." */
export function slackLong(s: SlackInfo): string {
  if (s.semesters === 0) return 'Crítica: atrasar atrasa a formatura.'
  const n = `${s.semesters}${s.atLeast ? ' ou mais' : ''}`
  return `Pode adiar ${n} ${s.semesters === 1 && !s.atLeast ? 'semestre' : 'semestres'} sem atrasar a formatura.`
}
