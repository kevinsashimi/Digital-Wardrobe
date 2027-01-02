// A page of a calendar that is turned with a finger. It follows the finger, with the next page beside it.
import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

type By = -1 | 1

export function Turning({ name, page, before, after, onTurn }: {
  /** What the page is, such as its month. The one beside it then becomes the one that is shown, and is not drawn again. */
  name: (by: By | 0) => string
  /** The page that is shown, and those beside it */
  page: (by: By | 0) => ReactNode
  /** Whether there is a page on that side */
  before: boolean
  after: boolean
  onTurn: (by: By) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; last: number; time: number; speed: number; on: boolean } | null>(null)
  /** Ends what is still sliding, so that the next swipe can begin at once */
  const settle = useRef<(() => void) | null>(null)
  /** A swipe that ends on a day does not choose it. */
  const swiped = useRef(false)
  const [sides, setSides] = useState(false)
  const may = (by: By) => (by < 0 ? before : after)

  function down(e: PointerEvent) {
    settle.current?.()
    swiped.current = false
    // A mouse has the arrows.
    drag.current = e.pointerType === 'mouse' || !e.isPrimary ? null : { x: e.clientX, y: e.clientY, last: e.clientX, time: e.timeStamp, speed: 0, on: false }
  }
  function move(e: PointerEvent) {
    const d = drag.current
    if (!d || !e.isPrimary) return
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y]
    if (!d.on) {
      if (Math.hypot(dx, dy) < 8) return
      if (Math.abs(dx) < Math.abs(dy) * 1.2) return void (drag.current = null)
      d.on = swiped.current = true
      box.current!.setPointerCapture(e.pointerId)
      setSides(true)
    }
    d.speed = (e.clientX - d.last) / Math.max(1, e.timeStamp - d.time)
    d.last = e.clientX
    d.time = e.timeStamp
    // Where there is nothing more, it gives way only a little.
    track.current!.style.transform = `translateX(${may(dx > 0 ? -1 : 1) ? dx : dx / 4}px)`
  }
  function up(e: PointerEvent, done: boolean) {
    const d = drag.current
    drag.current = null
    if (!d?.on) return
    const [b, t] = [box.current!, track.current!]
    const dx = e.clientX - d.x
    const by: By = dx > 0 ? -1 : 1
    const far = Math.abs(dx) > b.offsetWidth / 4 || (Math.abs(dx) > 24 && Math.abs(d.speed) > 0.3 && Math.sign(d.speed) === Math.sign(dx))
    const turns = done && far && may(by)
    const how = { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 230, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'forwards' } as const
    const next = turns && t.querySelector<HTMLElement>(by < 0 ? '.page-before' : '.page-after')
    const slides = [t.animate([{ transform: t.style.transform }, { transform: `translateX(${turns ? -by * b.offsetWidth : 0}px)` }], how)]
    // A month can have one week more.
    if (next) slides.push(b.animate([{ height: `${b.offsetHeight}px` }, { height: `${b.offsetHeight - t.offsetHeight + next.offsetHeight}px` }], how))
    settle.current = () => {
      settle.current = null
      // At once, so that nothing flashes between the slide and the new page
      flushSync(() => {
        if (turns) onTurn(by)
        setSides(false)
      })
      t.style.transform = ''
      slides.forEach((s) => s.cancel())
    }
    const mine = settle.current
    slides[0].onfinish = () => settle.current === mine && mine()
  }
  return (
    <div ref={box} className="turning" onPointerDown={down} onPointerMove={move} onPointerUp={(e) => up(e, true)} onPointerCancel={(e) => up(e, false)} onClickCapture={(e) => swiped.current && (e.stopPropagation(), (swiped.current = false))}>
      <div ref={track}>
        {([-1, 0, 1] as const).map(
          (by) =>
            (!by || (sides && may(by))) && (
              <div key={name(by)} className={by ? (by < 0 ? 'page-before' : 'page-after') : undefined} inert={!!by} aria-hidden={by ? true : undefined}>
                {page(by)}
              </div>
            ),
        )}
      </div>
    </div>
  )
}
