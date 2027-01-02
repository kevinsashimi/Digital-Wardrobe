// Choosing several things in a list, the same way everywhere: with "Select", or by pressing and holding one of them.
import { Seek, type Seeking } from './Lists'
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { askDelete, counted, hushDeleted, undoDeleted, useLastDeleted, type From } from './bin'
import { back, go } from './router'
import { Tick, toggle } from './ui'

/** Where each list is, when nothing is being chosen */
const HOME = { items: '', wishes: 'wishlist', outfits: 'outfits', bin: 'deleted' }
export type List = keyof typeof HOME

/** Chosen by holding it, on the way to where more can be chosen */
let held: string | null = null
const HOLD = 450
const SLIP = 10

/** The first thing in view, and where it is. What is above the list comes and goes, and the list stays in place. */
function landmark() {
  const low = document.querySelector('.bar')?.getBoundingClientRect().bottom ?? 0
  const all = [...document.querySelectorAll<HTMLElement>('[data-pick]')]
  const at = all.find((e) => e.dataset.pick === held) ?? all.find((e) => e.getBoundingClientRect().top >= low)
  return at && scrollY > 0 ? { id: at.dataset.pick!, top: at.getBoundingClientRect().top } : null
}

export interface Selection {
  on: boolean
  ids: string[]
  has: (id: string) => boolean
  tap: (id: string) => void
  /** For each thing in the list, so that holding it begins */
  hold: (id: string) => object
  start: (id?: string) => void
  stop: () => void
  setIds: (ids: string[]) => void
}
/** `there` are all that could be chosen. What is gone is not chosen any more. */
export function useSelection(list: List, on: boolean, there: string[] | undefined): Selection {
  const [chosen, setIds] = useState<string[]>(() => (on && held ? [held] : []))
  const before = useRef({ on, mark: null as ReturnType<typeof landmark> })
  // Looked at before the page changes
  if (before.current.on !== on) before.current = { on, mark: landmark() }
  useLayoutEffect(() => {
    const { mark } = before.current
    setIds(on && held ? [held] : [])
    held = null
    const now = mark && document.querySelector(`[data-pick="${mark.id}"]`)?.getBoundingClientRect().top
    if (mark && now != null) scrollBy(0, now - mark.top)
    before.current.mark = null
  }, [on])
  const press = useRef({ timer: 0, x: 0, y: 0, done: false })
  const let_go = () => clearTimeout(press.current.timer)
  useEffect(() => let_go, [])
  const start = (id?: string) => {
    held = id ?? null
    go(`select/${list}`)
  }
  const ids = there ? chosen.filter((id) => there.includes(id)) : chosen
  return {
    on,
    ids,
    has: (id) => ids.includes(id),
    tap: (id) => setIds(toggle(ids, id)),
    start,
    stop: () => back(HOME[list]),
    setIds,
    hold: (id) =>
      on
        ? { 'data-pick': id }
        : {
            'data-pick': id,
            draggable: false,
            onPointerDown: (e: PointerEvent) => {
              let_go()
              press.current = { timer: 0, x: e.clientX, y: e.clientY, done: false }
              if (e.button === 0) press.current.timer = window.setTimeout(() => ((press.current.done = true), start(id)), HOLD)
            },
            onPointerMove: (e: PointerEvent) => Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > SLIP && let_go(),
            onPointerUp: let_go,
            onPointerCancel: let_go,
            onPointerLeave: let_go,
            // A phone would show its own menu for what is held.
            onContextMenu: (e: MouseEvent) => (e.nativeEvent as unknown as PointerEvent).pointerType !== 'mouse' && e.preventDefault(),
            // Letting go is not a tap.
            onClickCapture: (e: MouseEvent) => press.current.done && (e.preventDefault(), e.stopPropagation()),
          },
  }
}

export const SelectLink = ({ s }: { s: Selection }) => (
  <button className="link select" onClick={() => s.start()}>
    Select
  </button>
)

/** In place of the title. `shown` is what the search and the filter leave. */
export function SelectBar({ s, shown, find }: { s: Selection; shown: string[]; find?: Seeking }) {
  const all = shown.length > 0 && shown.every(s.has)
  return (
    <header className="bar selecting">
      <button className="icon" onClick={s.stop} aria-label="Stop selecting">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6.500 6.500 11 11M17.500 6.500l-11 11" />
        </svg>
      </button>
      <h1 aria-live="polite">{s.ids.length ? `${s.ids.length} selected` : 'Select'}</h1>
      <span className="space" />
      <Seek find={find} />
      <button className="link" disabled={!shown.length} onClick={() => s.setIds(all ? s.ids.filter((id) => !shown.includes(id)) : [...new Set([...s.ids, ...shown])])}>
        {all ? 'Select none' : 'Select all'}
      </button>
    </header>
  )
}

export const Mark = ({ on }: { on: boolean }) => (
  <i className={on ? 'pick-mark on' : 'pick-mark'} aria-hidden="true">
    <Tick />
  </i>
)

/** In place of the navigation */
export const SelectFoot = ({ children }: { children: ReactNode }) => <div className="match-foot">{children}</div>

export function DeleteFoot({ s, from, nameOf }: { s: Selection; from: From; nameOf: (id: string) => string | undefined }) {
  const n = s.ids.length
  return (
    <SelectFoot>
      <button className="btn stop" disabled={!n} onClick={async () => (await askDelete(from, s.ids, n === 1 ? nameOf(s.ids[0]) : undefined)) && s.stop()}>
        {n ? `Delete ${counted(n, from === 'outfits' ? 'outfit' : 'item')}` : 'Delete'}
      </button>
    </SelectFoot>
  )
}

/** What was just deleted from this list, and the way back */
export function DeletedNote({ from }: { from: From }) {
  const last = useLastDeleted()
  if (last?.from !== from) return null
  return (
    <div className="notice-row deleted-note" role="status">
      <p className="notice">
        <span>{counted(last.ids.length, from === 'outfits' ? 'outfit' : 'item')} deleted</span>
      </p>
      <button className="link" onClick={undoDeleted}>
        Undo
      </button>
      <button className="notice-x" aria-label="Dismiss" onClick={hushDeleted}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 7l10 10M17 7 7 17" />
        </svg>
      </button>
    </div>
  )
}
