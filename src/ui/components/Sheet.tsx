import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

interface SheetProps {
  open: boolean
  onClose: () => void
  /** Accessible name of the dialog. */
  label: string
  /** When this changes while open (e.g. moving to another course), the sheet scrolls back to the top. */
  scrollKey?: string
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
export function Sheet({ open, onClose, label, scrollKey, children }: SheetProps) {
  const panel = useRef<HTMLElement>(null)
  // The latest onClose, so a new function from the parent doesn't re-run the open effect
  // (which would steal focus and scroll back to the top).
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    const returnTo = document.activeElement as HTMLElement | null
    panel.current?.querySelector<HTMLElement>('.sh-close')?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close.current()
        return
      }
      if (e.key !== 'Tab' || !panel.current) return
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (!items.length) return
      const first = items[0]
      const lastItem = items[items.length - 1]
      const active = document.activeElement
      if (!active || !panel.current.contains(active)) {
        // Focus fell out (e.g. the focused button was removed): bring it back in.
        e.preventDefault()
        ;(e.shiftKey ? lastItem : first).focus()
      } else if (e.shiftKey && active === first) {
        e.preventDefault()
        lastItem.focus()
      } else if (!e.shiftKey && active === lastItem) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      returnTo?.focus?.()
    }
  }, [open])

  useEffect(() => {
    if (open) panel.current?.scrollTo?.(0, 0)
  }, [open, scrollKey])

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
