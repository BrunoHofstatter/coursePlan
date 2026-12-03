/// <reference lib="webworker" />
// Computes slack off the main thread: it re-runs the scheduler many times, which can take a few
// hundred milliseconds on a slow phone.
import { settingsForPlan } from '../engine/autoplan'
import type { Plan } from '../engine/model'
import { courseSlack } from '../engine/slack'
import { curriculum } from './curriculum'

export interface SlackRequest {
  id: number
  done: string[]
  plan: Plan
}

export interface SlackResponse {
  id: number
  planId: string
  /** Null when slack can't be computed (plan with warnings, or impossible to complete). */
  result: { slack: [string, number][]; latest: [string, number][]; graduation: number } | null
}

self.onmessage = (e: MessageEvent<SlackRequest>) => {
  const { id, done, plan } = e.data
  const r = courseSlack(curriculum, done, plan, settingsForPlan(plan))
  const response: SlackResponse = {
    id,
    planId: plan.id,
    result: r && { slack: [...r.slack], latest: [...r.latest], graduation: r.graduation },
  }
  self.postMessage(response)
}
