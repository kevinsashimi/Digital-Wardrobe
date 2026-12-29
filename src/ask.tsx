import { useEffect, useRef, useSyncExternalStore } from 'react'

export interface Question {
  title: string
  text?: string
  /** What the button that goes ahead says, such as "Delete" */
  yes: string
  no?: string
  /** Something to be told, with nothing to decide */
  only?: boolean
  /** For things that cannot be undone */
  danger?: boolean
}

let open: { q: Question; answer: (yes: boolean) => void } | null = null
const listeners = new Set<() => void>()
const set = (next: typeof open) => {
  open = next
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

/** Asks in the app's own window. The browser's would show the address of the website. */
export function ask(q: Question): Promise<boolean> {
  open?.answer(false)
  return new Promise((done) =>
    set({
      q,
      answer: (yes) => {
        set(null)
        done(yes)
      },
    }),
  )
}

/** Belongs once in the app, above every screen. */
export function AskWindow() {
  const now = useSyncExternalStore(subscribe, () => open)
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (now && !box.current?.open) box.current?.showModal()
  }, [now])
  if (!now) return null
  const { q, answer } = now
  return (
    <dialog
      ref={box}
      className="ask"
      role="alertdialog"
      aria-labelledby="ask-title"
      aria-describedby={q.text ? 'ask-text' : undefined}
      // The phone's Back button and Escape both mean no.
      onCancel={(e) => {
        e.preventDefault()
        answer(false)
      }}
      onClose={() => answer(false)}
      onClick={(e) => e.target === e.currentTarget && answer(false)}
    >
      <div>
        <h2 id="ask-title">{q.title}</h2>
        {q.text && <p id="ask-text">{q.text}</p>}
        <div className={q.only ? 'ask-buttons one' : 'ask-buttons'}>
          {!q.only && (
            <button className="btn" autoFocus onClick={() => answer(false)}>
              {q.no ?? 'Cancel'}
            </button>
          )}
          <button className={q.danger ? 'btn stop' : 'btn main'} onClick={() => answer(true)}>
            {q.yes}
          </button>
        </div>
      </div>
    </dialog>
  )
}
