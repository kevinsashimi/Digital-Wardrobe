import { Fragment, useEffect, useRef, useSyncExternalStore } from 'react'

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
export interface Option<T extends string> {
  value: T
  label: string
  text?: string
  danger?: boolean
  /** The one most people want */
  main?: boolean
  /** A heading above it, for the first of a group */
  under?: string
}
interface Choice {
  title?: string
  options: Option<string>[]
  /** What the way out says */
  no?: string
}

let open: { q: Question | Choice; answer: (value: string | null) => void } | null = null
const listeners = new Set<() => void>()
const set = (next: typeof open) => {
  open = next
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
const show = (q: Question | Choice): Promise<string | null> => {
  open?.answer(null)
  return new Promise((done) =>
    set({
      q,
      answer: (value) => {
        set(null)
        done(value)
      },
    }),
  )
}

/** Asks in the app's own window. The browser's would show the address of the website. */
export const ask = async (q: Question): Promise<boolean> => (await show(q)) === 'yes'

/** Offers a few things to do. Answers with the one that was tapped, or null. */
export const choose = <T extends string>(title: string | undefined, options: Option<T>[], no?: string) =>
  show({ title, options, no }) as Promise<T | null>

/** Belongs once in the app, above every screen. */
export function AskWindow() {
  const now = useSyncExternalStore(subscribe, () => open)
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (now && !box.current?.open) box.current?.showModal()
  }, [now])
  if (!now) return null
  const { q, answer } = now
  const choice = 'options' in q
  return (
    <dialog
      ref={box}
      className={choice ? 'ask menu' : 'ask'}
      role={choice ? 'dialog' : 'alertdialog'}
      aria-labelledby={q.title ? 'ask-title' : undefined}
      aria-label={q.title ? undefined : 'What to do'}
      aria-describedby={!choice && q.text ? 'ask-text' : undefined}
      // The phone's Back button and Escape both mean no.
      onCancel={(e) => {
        e.preventDefault()
        answer(null)
      }}
      onClose={() => answer(null)}
      onClick={(e) => e.target === e.currentTarget && answer(null)}
    >
      {choice ? (
        <div>
          {q.title && <h2 id="ask-title">{q.title}</h2>}
          {q.options.map((o) => (
            <Fragment key={o.value}>
              {o.under && <h3>{o.under}</h3>}
              <button className={o.danger ? 'danger' : o.main ? 'main' : ''} onClick={() => answer(o.value)}>
                {o.label}
                {o.text && <small>{o.text}</small>}
              </button>
            </Fragment>
          ))}
          <button className="menu-no" onClick={() => answer(null)}>
            {q.no ?? 'Cancel'}
          </button>
        </div>
      ) : (
        <div>
          <h2 id="ask-title">{q.title}</h2>
          {q.text && <p id="ask-text">{q.text}</p>}
          <div className={q.only ? 'ask-buttons one' : 'ask-buttons'}>
            {!q.only && (
              <button className="btn" autoFocus onClick={() => answer(null)}>
                {q.no ?? 'Cancel'}
              </button>
            )}
            <button className={q.danger ? 'btn stop' : 'btn main'} onClick={() => answer('yes')}>
              {q.yes}
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}
