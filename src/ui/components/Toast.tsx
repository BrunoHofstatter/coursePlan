import { useCallback, useEffect, useRef, useState } from 'react'

export interface ToastAction {
  actionLabel: string
  onAction: () => void
}

interface ToastMessage {
  text: string
  key: number
  action?: ToastAction
}

/** Short confirmation pill after each change, with optional interactive Undo button. */
export function useToast() {
  const [message, setMessage] = useState<ToastMessage | null>(null)
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const hide = useCallback(() => {
    clearTimeout(timer.current)
    setVisible(false)
  }, [])

  const show = useCallback((text: string, action?: ToastAction) => {
    setMessage({ text, key: Date.now(), action })
    setVisible(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setVisible(false), action ? 4800 : 2200)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])

  const element = (
    <div className={`toast ${visible ? 'on' : ''} ${message?.action ? 'has-act' : ''}`} role="status">
      <span>{message?.text}</span>
      {message?.action && visible && (
        <button
          type="button"
          className="toast-act"
          onClick={() => {
            const act = message.action
            hide()
            act?.onAction()
          }}
        >
          {message.action.actionLabel}
        </button>
      )}
    </div>
  )
  return { show, hide, element }
}
