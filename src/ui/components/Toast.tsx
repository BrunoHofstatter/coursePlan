import { useCallback, useEffect, useRef, useState } from 'react'

/** Short confirmation pill after each change (docs/ui.md → Toast). */
export function useToast() {
  const [message, setMessage] = useState<{ text: string; key: number } | null>(null)
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const show = useCallback((text: string) => {
    setMessage({ text, key: Date.now() })
    setVisible(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setVisible(false), 1800)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])

  const element = (
    <div className={`toast ${visible ? 'on' : ''}`} role="status">
      {message?.text}
    </div>
  )
  return { show, element }
}
