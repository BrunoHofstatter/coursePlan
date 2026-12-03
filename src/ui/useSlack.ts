import { useEffect, useMemo, useRef, useState } from 'react'
import { settingsForPlan } from '../engine/autoplan'
import type { PlanContext } from '../engine/rules'
import { courseSlack, type SlackResult } from '../engine/slack'
import type { SlackRequest, SlackResponse } from './slack.worker'

const canUseWorker = typeof Worker !== 'undefined'

/**
 * Slack for the active plan. In the browser it's computed in a Web Worker, so taps never wait for
 * it; until a new result arrives the previous one stays on screen. Where workers don't exist (tests)
 * it's computed directly. Null while unknown, when `enabled` is false, or when the plan has none.
 */
export function useSlack(ctx: PlanContext, enabled: boolean): SlackResult | null {
  // Direct computation, used only without workers.
  const direct = useMemo(
    () => (!canUseWorker && enabled ? courseSlack(ctx.index, ctx.done, ctx.plan, settingsForPlan(ctx.plan)) : null),
    [ctx, enabled],
  )

  const worker = useRef<Worker | null>(null)
  const lastId = useRef(0)
  const [fromWorker, setFromWorker] = useState<{ planId: string; result: SlackResult | null } | null>(null)

  useEffect(() => {
    if (!canUseWorker) return
    const w = new Worker(new URL('./slack.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<SlackResponse>) => {
      // Ignore answers to requests that a newer one replaced.
      if (e.data.id !== lastId.current) return
      const r = e.data.result
      setFromWorker({
        planId: e.data.planId,
        result: r && { slack: new Map(r.slack), latest: new Map(r.latest), graduation: r.graduation },
      })
    }
    worker.current = w
    return () => {
      w.terminate()
      worker.current = null
    }
  }, [])

  useEffect(() => {
    if (!canUseWorker || !enabled || !worker.current) return
    const request: SlackRequest = { id: ++lastId.current, done: [...ctx.done], plan: ctx.plan }
    worker.current.postMessage(request)
  }, [ctx, enabled])

  if (!canUseWorker) return direct
  // A result for another plan (just switched) isn't shown.
  return enabled && fromWorker?.planId === ctx.plan.id ? fromWorker.result : null
}
