import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'

interface SheetProps {
  open: boolean
  onClose: () => void
  /** Accessible name of the dialog. */
  label: string
  /** When this changes while open (e.g. moving to another course), the sheet scrolls back to the top. */
  scrollKey?: string
  /** Optional sticky footer pinned to the bottom of the sheet panel. */
  footer?: ReactNode
  children: ReactNode
}

// Visible, enabled tab stops only: a hidden file input must not count as the last one.
const FOCUSABLE =
  'button:not([disabled]):not([hidden]), [href], input:not([disabled]):not([hidden]):not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Bottom sheet (docs/ui.md → Bottom sheet). Closes on Esc, the close button, dragging down on
 * the grab handle, or tapping the scrim; locks page scroll while open and restores focus on close.
 */
export function Sheet({ open, onClose, label, scrollKey, footer, children }: SheetProps) {
  const panel = useRef<HTMLElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  }, [onClose])

  // Drag-to-dismiss state for the top grab bar.
  const [dragY, setDragY] = useState(0)
  const dragStart = useRef<{ y: number; t: number } | null>(null)

  const onGrabTouchStart = (e: TouchEvent) => {
    dragStart.current = { y: e.touches[0].clientY, t: Date.now() }
    setDragY(0)
  }
  const onGrabTouchMove = (e: TouchEvent) => {
    if (!dragStart.current) return
    const dy = Math.max(0, e.touches[0].clientY - dragStart.current.y)
    setDragY(dy)
  }
  const onGrabTouchEnd = (e: TouchEvent) => {
    if (!dragStart.current) return
    const dy = Math.max(0, e.changedTouches[0].clientY - dragStart.current.y)
    const dt = Math.max(1, Date.now() - dragStart.current.t)
    dragStart.current = null
    setDragY(0)
    if (dy > 85 || (dy > 35 && dy / dt > 0.45)) close.current()
  }

  useEffect(() => {
    if (!open) return
    const returnTo = document.activeElement as HTMLElement | null
    panel.current?.querySelector<HTMLElement>('.sh-close')?.focus()

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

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
      document.body.style.overflow = prevOverflow
      returnTo?.focus?.()
    }
  }, [open])

  useEffect(() => {
    if (open) {
      bodyRef.current?.scrollTo?.(0, 0)
      panel.current?.scrollTo?.(0, 0)
    }
  }, [open, scrollKey])

  const panelStyle = dragY > 0 ? { transform: `translate(-50%, ${dragY}px)`, transition: 'none' } : undefined

  return (
    <div className={`sheet ${open ? 'open' : ''}`} aria-hidden={!open}>
      <div className="scrim" onClick={onClose} />
      <section
        ref={panel}
        className={`panel ${footer ? 'has-footer' : ''}`}
        style={panelStyle}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        inert={!open}
      >
        <div
          className="grab"
          onTouchStart={onGrabTouchStart}
          onTouchMove={onGrabTouchMove}
          onTouchEnd={onGrabTouchEnd}
        >
          <i />
          <button type="button" className="sh-close" onClick={onClose} aria-label="Fechar">
            <X size={18} strokeWidth={2.6} />
          </button>
        </div>
        <div ref={bodyRef} className="sh-scroll">
          {children}
        </div>
        {footer && <div className="sh-footer">{footer}</div>}
      </section>
    </div>
  )
}
