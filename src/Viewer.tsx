import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Photo, Turn } from './ui'

export interface Shot {
  /** Shown when comparing. Otherwise the pictures are only counted. */
  label?: string
  /** Said above the picture while it is shown, with the count */
  name?: string
  id: string
  /** The small copy */
  thumb: string
  flat?: boolean
}

const MOST = 6
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** Full-screen pictures. Swipe to change, pinch or double-tap to look closer. `foot` is what can be done with the one that is shown. */
export function Viewer({ shots, start, onClose, foot }: { shots: Shot[]; start: number; onClose: () => void; foot?: (s: Shot) => ReactNode }) {
  const [at, setAt] = useState(clamp(start, 0, shots.length - 1))
  const [zoomed, setZoomed] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)

  const show = (i: number, smooth = true) => {
    const s = strip.current
    if (!s || i < 0 || i >= shots.length) return
    s.scrollTo({ left: i * s.clientWidth, behavior: smooth ? 'smooth' : 'instant' })
    setAt(i)
  }

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus()
    show(at, false)
    // Turning the phone changes the width of a page, so go back to the same picture.
    const turn = () => strip.current?.scrollTo({ left: Math.round(strip.current.scrollLeft / strip.current.clientWidth) * strip.current.clientWidth })
    addEventListener('resize', turn)
    document.documentElement.classList.add('viewing')
    return () => {
      removeEventListener('resize', turn)
      document.documentElement.classList.remove('viewing')
      before?.focus?.({ preventScroll: true })
    }
  }, [])

  return (
    <div
      ref={box}
      className="viewer"
      role="dialog"
      aria-modal="true"
      aria-label={shots[at]?.label ?? shots[at]?.name ?? `Picture ${at + 1} of ${shots.length}`}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
        if (e.key === 'ArrowLeft') show(at - 1)
        if (e.key === 'ArrowRight') show(at + 1)
      }}
    >
      <div className="viewer-bar">
        <div className="viewer-tabs">
          {shots[0]?.label
            ? shots.map((s, i) => (
                <button key={s.id} aria-pressed={i === at} onClick={() => show(i)}>
                  {s.label}
                </button>
              ))
            : (shots.length > 1 || shots[at]?.name) && (
                <span aria-live="polite">
                  {shots[at]?.name}
                  {shots.length > 1 && (shots[at]?.name ? <small>{at + 1}/{shots.length}</small> : `${at + 1}/${shots.length}`)}
                </span>
              )}
        </div>
        <button className="icon" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div
        ref={strip}
        className={zoomed ? 'strip held' : 'strip'}
        onScroll={(e) => {
          const s = e.currentTarget
          const i = Math.round(s.scrollLeft / s.clientWidth)
          if (i !== at) setAt(i)
        }}
      >
        {shots.map((s, i) => (
          <Zoom key={s.id} shot={s} active={i === at} onZoom={setZoomed} onPastEdge={(way) => show(i + way)} />
        ))}
      </div>
      <Turn at={at} count={shots.length} show={show} />
      {foot && shots[at] && <div className="viewer-foot">{foot(shots[at])}</div>}
    </div>
  )
}

function Zoom({
  shot,
  active,
  onZoom,
  onPastEdge,
}: {
  shot: Shot
  active: boolean
  onZoom: (zoomed: boolean) => void
  onPastEdge: (way: 1 | -1) => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const view = useRef({ k: 1, x: 0, y: 0 })
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const pull = useRef(0) // how far a zoomed picture has been dragged beyond its edge
  const tap = useRef({ time: 0, x: 0, y: 0, moved: false })

  function put(k: number, x: number, y: number) {
    const e = el.current
    if (!e) return
    k = clamp(k, 1, MOST)
    const roomX = (e.clientWidth * (k - 1)) / 2
    const roomY = (e.clientHeight * (k - 1)) / 2
    view.current = { k, x: clamp(x, -roomX, roomX), y: clamp(y, -roomY, roomY) }
    ;(e.firstElementChild as HTMLElement).style.transform = `translate(${view.current.x}px, ${view.current.y}px) scale(${k})`
    onZoom(k > 1.01)
  }

  // The next picture always opens at its normal size: the garment sits in a different place in each.
  useEffect(() => {
    if (!active) {
      const e = el.current?.firstElementChild as HTMLElement | undefined
      view.current = { k: 1, x: 0, y: 0 }
      if (e) e.style.transform = ''
    } else onZoom(false)
  }, [active])

  /** Zooms while keeping the given point of the screen where it is */
  function zoomAt(k: number, px: number, py: number) {
    const r = el.current!.getBoundingClientRect()
    const cx = px - r.left - r.width / 2
    const cy = py - r.top - r.height / 2
    const v = view.current
    const next = clamp(k, 1, MOST)
    put(next, cx - ((cx - v.x) * next) / v.k, cy - ((cy - v.y) * next) / v.k)
  }

  const middle = () => {
    const [a, b] = [...fingers.current.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) || 1 }
  }

  function down(e: PointerEvent) {
    if (fingers.current.size === 2) return
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (view.current.k > 1 || fingers.current.size === 2) el.current?.setPointerCapture(e.pointerId)
    pull.current = 0
    if (fingers.current.size === 1) tap.current = { ...tap.current, moved: false }
    else tap.current.moved = true
  }
  function move(e: PointerEvent) {
    const was = fingers.current.get(e.pointerId)
    if (!was) return
    const dx = e.clientX - was.x
    const dy = e.clientY - was.y
    if (Math.hypot(dx, dy) > 3) tap.current.moved = true
    if (fingers.current.size === 2) {
      const from = middle()
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const to = middle()
      zoomAt((view.current.k * to.apart) / from.apart, from.x, from.y)
      put(view.current.k, view.current.x + to.x - from.x, view.current.y + to.y - from.y)
      return
    }
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (view.current.k <= 1.01) return
    const x = view.current.x + dx
    put(view.current.k, x, view.current.y + dy)
    pull.current += x - view.current.x
  }
  function up(e: PointerEvent) {
    if (!fingers.current.delete(e.pointerId)) return
    const far = 70
    if (e.type === 'pointerup' && fingers.current.size === 0) {
      if (Math.abs(pull.current) > far) onPastEdge(pull.current < 0 ? 1 : -1)
      else if (!tap.current.moved) {
        const { time, x, y } = tap.current
        const twice = e.timeStamp - time < 320 && Math.hypot(e.clientX - x, e.clientY - y) < 40
        if (twice) zoomAt(view.current.k > 1.01 ? 1 : 2.5, e.clientX, e.clientY)
        tap.current = { time: twice ? 0 : e.timeStamp, x: e.clientX, y: e.clientY, moved: false }
      }
    }
    if (view.current.k <= 1.01) put(1, 0, 0)
    pull.current = 0
  }

  return (
    <div
      ref={el}
      className="slide"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onWheel={(e) => (e.ctrlKey || view.current.k > 1) && zoomAt(view.current.k * Math.exp(-e.deltaY / 300), e.clientX, e.clientY)}
    >
      <div>
        <Photo id={shot.id} alt={shot.label ?? shot.name ?? ''} />
      </div>
    </div>
  )
}
