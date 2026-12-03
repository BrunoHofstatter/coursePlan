import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

interface SheetProps {
  open: boolean
  onClose: () => void
  /** Accessible name of the dialog. */
  label: string
  children: ReactNode
}

// Visible, enabled tab stops only: a hidden file input must not count as the last one.
const FOCUSABLE =
  'button:not([disabled]):not([hidden]), [href], input:not([disabled]):not([hidden]):not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Bottom sheet (docs/ui.md → Bottom sheet). Closes on Esc, the close button or the scrim,
 * keeps focus inside while open, and returns focus to where it was when it closes.
 * Callers keep rendering the content while `open` is false so it can slide away.
 */
export function Sheet({ open, onClose, label, children }: SheetProps) {
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const returnTo = document.activeElement as HTMLElement | null
    panel.current?.scrollTo?.(0, 0)
    panel.current?.querySelector<HTMLElement>('.sh-close')?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if (e.key !== 'Tab' || !panel.current) return
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (!items.length) return
      const first = items[0]
      const lastItem = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        lastItem.focus()
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      returnTo?.focus?.()
    }
  }, [open, onClose])

  return (
    <div className={`sheet ${open ? 'open' : ''}`} aria-hidden={!open}>
      <div className="scrim" onClick={onClose} />
      <section ref={panel} className="panel" role="dialog" aria-modal="true" aria-label={label} inert={!open}>
        <div className="grab">
          <i />
          <button type="button" className="sh-close" onClick={onClose} aria-label="Fechar">
            <X size={18} strokeWidth={2.6} />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}
