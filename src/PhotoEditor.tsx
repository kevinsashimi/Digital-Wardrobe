import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ask, choose, type Option } from './ask'
import { addPhoto, arrange, removePicture, setJob } from './db'
import { hasAi, newPhotoJob, useDevice } from './device'
import { useAtWork } from './ItemWork'
import { MAX_PHOTOS, flatFor, flatOf, photosOf, sideOf, title, type Garment, type ItemPicture } from './model'
import { back, go } from './router'
import { Photo, canTakePhotos, explain } from './ui'
import { Viewer } from './Viewer'

type How = 'camera' | 'gallery' | 'mine'

/** All pictures of an item: add with the one box, press and hold to move, tap to see one large and for what can be done with it. */
export function PhotoEditor({ g, picture }: { g: Garment; /** The id of the enlarged one */ picture?: string }) {
  const device = useDevice()
  const ai = hasAi(device)
  const atWork = useAtWork()
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const how = useRef<How>('gallery')
  const { order, held, tile } = useArranging(g)
  const room = MAX_PHOTOS - photosOf(g).length

  async function pick() {
    const options: Option<How>[] = [{ value: 'gallery', label: canTakePhotos() ? 'Choose from gallery' : 'Choose photos' }]
    if (canTakePhotos()) options.unshift({ value: 'camera', label: 'Take photo' })
    // Recognising a photo means sending it, which not everyone wants for a picture of themselves.
    if (ai) options.push({ value: 'mine', label: 'Add a photo of me', text: 'Stays on this device. It is not sent to be recognised.' })
    const chosen = options.length > 1 ? await choose('Add photos', options) : options[0].value
    if (!chosen || !input.current) return
    how.current = chosen
    input.current.multiple = chosen !== 'camera'
    if (chosen === 'camera') input.current.setAttribute('capture', 'environment')
    else input.current.removeAttribute('capture')
    input.current.click()
  }

  async function add(files: File[]) {
    setProblem(null)
    const failed: string[] = []
    // Flat-lays are only made of what the owner has.
    const kind = (await newPhotoJob()) && (g.wish ? 'details' : await newPhotoJob())
    for (const [i, f] of files.slice(0, room).entries()) {
      setBusy(files.length > 1 ? `${i + 1}/${Math.min(files.length, room)}` : 'Adding')
      try {
        await addPhoto(g.id, f, kind, how.current === 'mine')
      } catch (e) {
        failed.push(`${f.name}: ${explain(e)}`)
      }
    }
    if (files.length > room) failed.push(`An item can have ${MAX_PHOTOS} photos. The rest were not added.`)
    if (failed.length) setProblem(failed.join('\n'))
    setBusy(null)
  }

  /** Answers whether it is gone. */
  async function remove(p: ItemPicture): Promise<boolean> {
    if (g.pictures.length === 1) {
      await ask({
        title: 'This is the only picture',
        text: 'An item needs at least one. Add another picture first, or delete the whole item at the bottom of this page.',
        yes: 'OK',
        only: true,
      })
      return false
    }
    const sure = await ask({
      title: p.flat ? 'Delete this flat-lay?' : 'Delete this photo?',
      text:
        !p.flat && flatOf(g, p)
          ? 'Its flat-lay stays, but it can no longer be made again from this photo.'
          : 'It is removed from this item. This cannot be undone.',
      yes: 'Delete',
      danger: true,
    })
    if (sure) await removePicture(g.id, p.full)
    return sure
  }

  const page = `garment/${g.id}/edit`
  const close = () => back(page)
  /** What can be done with one picture, below it when it is enlarged */
  function actions(p: ItemPicture) {
    const source = p.flat ? g.pictures.find((x) => x.full === p.of) : p
    const now = source && flatFor(g, { of: source.full, view: sideOf(source) })
    async function make() {
      const sure =
        !now ||
        (await ask({
          title: 'Make a new flat-lay?',
          text: 'It will replace the current one. You can compare them first, and still keep the one you have.',
          yes: 'Make new',
        }))
      if (!sure) return
      close()
      await setJob(g.id, source!.full, { kind: 'flatlay', fill: false, state: 'queued' })
    }
    return (
      <>
        {ai && !g.wish && source && !source.mine && !source.job && <button onClick={make}>{flatOf(g, source) ? 'Make a new flat-lay' : 'Make a flat-lay'}</button>}
        {order[0] !== p.full && (
          <button
            onClick={() => {
              close()
              arrange(g.id, [p.full, ...order.filter((id) => id !== p.full)])
            }}
          >
            Show first
          </button>
        )}
        <button className="bad" onClick={async () => (await remove(p)) && close()}>
          Delete
        </button>
      </>
    )
  }

  const byId = new Map(g.pictures.map((p) => [p.full, p]))
  const shots = order.flatMap((id) => byId.get(id) ?? []).map((p) => ({ id: p.full, thumb: p.thumb, flat: p.flat }))
  return (
    <section className="photos" aria-label="Photos">
      {picture && byId.has(picture) && <Viewer shots={shots} start={shots.findIndex((s) => s.id === picture)} onClose={close} foot={(s) => byId.has(s.id) && actions(byId.get(s.id)!)} />}
      <h2>Photos</h2>
      <ul>
        {order.map((id, i) => {
          const p = byId.get(id)
          if (!p) return null
          const name = `${title(g)}, picture ${i + 1}`
          return (
            <li key={id} data-picture={id} className={held === id ? 'held' : ''} {...tile(id)}>
              <button className={p.flat ? 'photo flat' : 'photo'} aria-label={name} onClick={() => go(`${page}/${p.full}`)}>
                <Photo thumb id={p.thumb} alt="" />
                {/* Says from which of several photos a flat-lay is being made. The rest is said below. */}
                {atWork && photosOf(g).length > 1 && p.job?.state === 'working' && (p.job.kind === 'flatlay' || p.job.kind === 'photo') && <span className="photo-busy" aria-label="Making the flat-lay" />}
              </button>
              <button className="photo-x" aria-label={`Delete picture ${i + 1}`} onClick={() => remove(p)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m7 7 10 10M17 7 7 17" />
                </svg>
              </button>
            </li>
          )
        })}
        {room > 0 && (
          <li>
            <button className="photo more" aria-label="Add photos" disabled={!!busy} onClick={pick}>
              {busy ?? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              )}
            </button>
          </li>
        )}
      </ul>
      <p className="saved">
        {g.pictures.length > 1
          ? `${canTakePhotos() ? 'Tap a picture to see it large. Press and hold to move it.' : 'Click a picture to see it large. Drag to move it.'} The first one is shown in your wardrobe.`
          : 'You can add the back, or a photo of you wearing it.'}
      </p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) add(files)
        }}
      />
      {problem && <p className="problem">{problem}</p>}
    </section>
  )
}

const HOLD = 350

/**
 * Press and hold a tile, then drag it to another place. A shorter touch still taps, and a moving one scrolls.
 * A mouse does not scroll by dragging, so it need not hold first.
 */
function useArranging(g: Garment) {
  const stored = g.pictures.map((p) => p.full)
  const [moved, setMoved] = useState<string[] | null>(null) // the order while a tile is being dragged
  const [held, setHeld] = useState<string | null>(null)
  const drag = useRef<{ id: string; el: HTMLElement; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null)
  const active = useRef(false)
  const order = moved ?? stored
  const latest = useRef(order)
  latest.current = order

  // Once a tile is held, the page must not scroll under the finger.
  useEffect(() => {
    const still = (e: TouchEvent) => active.current && e.preventDefault()
    document.addEventListener('touchmove', still, { passive: false })
    return () => document.removeEventListener('touchmove', still)
  }, [])
  // The new order is shown until it has been stored
  const storedKey = stored.join()
  useEffect(() => {
    if (!active.current) setMoved(null)
  }, [storedKey])

  function follow(x: number, y: number) {
    const d = drag.current!
    d.el.style.transform = ''
    const r = d.el.getBoundingClientRect()
    d.el.style.transform = `translate(${x - r.left - r.width / 2}px, ${y - r.top - r.height / 2}px) scale(1.06)`
  }
  function end(e: PointerEvent, keep: boolean) {
    const d = drag.current
    if (!d) return
    clearTimeout(d.timer)
    drag.current = null
    if (!active.current) return
    active.current = false
    d.el.style.transform = ''
    setHeld(null)
    // The lifted finger would otherwise count as a tap
    const swallow = (c: MouseEvent) => (c.preventDefault(), c.stopPropagation())
    addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => removeEventListener('click', swallow, { capture: true }), 50)
    if (keep && latest.current.join() !== stored.join()) arrange(g.id, latest.current)
    else setMoved(null)
    e.preventDefault()
  }

  function begin(id: string, el: HTMLElement, pointerId: number, x: number, y: number) {
    active.current = true
    setMoved(latest.current)
    setHeld(id)
    el.setPointerCapture(pointerId)
    navigator.vibrate?.(15)
    follow(x, y)
  }

  const tile = (id: string) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || drag.current || (e.target as Element).closest('.photo-x')) return
      const el = e.currentTarget
      const { pointerId, clientX: x, clientY: y } = e
      drag.current = {
        id, el, x, y,
        timer: setTimeout(() => begin(id, el, pointerId, x, y), HOLD),
      }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current
      if (!d) return
      if (!active.current) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) {
          clearTimeout(d.timer)
          if (e.pointerType === 'mouse') begin(d.id, d.el, e.pointerId, e.clientX, e.clientY)
          else drag.current = null
        }
        return
      }
      const over = document
        .elementsFromPoint(e.clientX, e.clientY)
        .map((n) => n.closest<HTMLElement>('[data-picture]')?.dataset.picture)
        .find((to) => to && to !== d.id)
      const now = latest.current
      if (over) {
        const next = now.filter((x) => x !== d.id)
        next.splice(now.indexOf(over), 0, d.id)
        if (next.join() !== now.join()) {
          latest.current = next
          setMoved(next)
        }
      }
      requestAnimationFrame(() => active.current && follow(e.clientX, e.clientY))
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, true),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, false),
    // Holding a picture would otherwise open the browser's own menu
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  })
  return { order, held, tile }
}
