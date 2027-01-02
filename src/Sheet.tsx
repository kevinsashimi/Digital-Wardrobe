// A window that comes up from below on a phone, and stands in the middle of anything wider.
import { useEffect, useRef, type ReactNode } from 'react'

export function Sheet({ label, onClose, className = '', children }: { label: string; onClose: () => void; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!box.current || box.current.open) return
    box.current.showModal()
    // The browser would choose the first thing in it, and a phone would bring up its keyboard.
    ;(box.current.querySelector<HTMLElement>('[data-focus]') ?? box.current).focus()
  }, [])
  /** Something in it is at work that should not be cut off */
  const busy = () => !!box.current?.querySelector('[data-busy]')
  return (
    // A tap beside it, Escape and the phone's Back button all close it.
    <dialog ref={box} tabIndex={-1} className={`ask sheet ${className}`} aria-label={label} onCancel={(e) => e.target === e.currentTarget && busy() && e.preventDefault()} onClose={(e) => e.target === e.currentTarget && onClose()} onClick={(e) => e.target === e.currentTarget && !busy() && onClose()}>
      <div>{children}</div>
    </dialog>
  )
}
