import { MAX_SLACK } from '../../engine/slack'

/** Slack drawn as a battery (docs/ui.md → Battery): one cell per semester of slack, up to 4. */
export function Battery({ semesters, big = false }: { semesters: number; big?: boolean }) {
  const filled = Math.min(semesters, MAX_SLACK)
  return (
    <span className={big ? 'bigbat' : 'bat'} aria-hidden>
      <span className="cell">
        {Array.from({ length: MAX_SLACK }, (_, k) => (
          <i key={k} className={k < filled ? 'f' : ''} />
        ))}
      </span>
      <span className="tip" />
    </span>
  )
}
