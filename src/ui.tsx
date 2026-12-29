import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { db } from './db'
import { hasAi, type Device } from './device'
import { COLOURS, willRetry, type Colour, type Garment } from './model'

// Thumbnails never change once stored, so their addresses are kept for smooth scrolling.
const thumbs = new Map<string, string>()

export function Photo({ id, alt, thumb = false }: { id: string; alt: string; thumb?: boolean }) {
  const [url, setUrl] = useState(() => thumbs.get(id))
  useEffect(() => {
    if (thumb && thumbs.has(id)) return setUrl(thumbs.get(id))
    let made: string | undefined
    let gone = false
    db.images.get(id).then((row) => {
      if (!row || gone) return
      made = URL.createObjectURL(row.blob)
      if (thumb) thumbs.set(id, made)
      setUrl(made)
    })
    return () => {
      gone = true
      if (made && !thumb) URL.revokeObjectURL(made)
    }
  }, [id, thumb])
  return url ? <img src={url} alt={alt} draggable={false} /> : <span className="blank" />
}

/** A button that opens the phone's camera or gallery. */
export function PickPhotos({
  onPick,
  children,
  className = 'btn',
  many = false,
  camera = false,
  disabled = false,
}: {
  onPick: (files: File[]) => void
  children: ReactNode
  className?: string
  many?: boolean
  camera?: boolean
  disabled?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        multiple={many}
        capture={camera ? 'environment' : undefined}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) onPick(files)
        }}
      />
    </>
  )
}

/** A row of choices. Tapping a chosen one clears it. */
export function Chips<K extends string>({
  label,
  options,
  chosen,
  onToggle,
  swatches = false,
  more,
}: {
  label: string
  options: [K, string][]
  chosen: readonly K[]
  onToggle: (k: K) => void
  swatches?: boolean
  /** Shown after the choices */
  more?: ReactNode
}) {
  return (
    <fieldset className="chips">
      <legend>{label}</legend>
      <div>
        {options.map(([k, text]) => (
          <button key={k} type="button" aria-pressed={chosen.includes(k)} onClick={() => onToggle(k)}>
            {swatches && <Swatch colour={k as unknown as Colour} />}
            {text}
          </button>
        ))}
        {more}
      </div>
    </fieldset>
  )
}

/** A computer has no camera to point at clothes. There "Take photo" would only open the same file window. */
export const canTakePhotos = () => matchMedia('(any-pointer: coarse)').matches

/** Arrows over pictures, for those who have a mouse and cannot swipe */
export function Turn({ at, count, show }: { at: number; count: number; show: (i: number) => void }) {
  return (
    <>
      {at > 0 && (
        <button className="round turn" aria-label="Previous picture" onClick={() => show(at - 1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m14.5 5-7 7 7 7" />
          </svg>
        </button>
      )}
      {at < count - 1 && (
        <button className="round turn next" aria-label="Next picture" onClick={() => show(at + 1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m9.5 5 7 7-7 7" />
          </svg>
        </button>
      )}
    </>
  )
}

const subscribeOnline = (f: () => void) => {
  addEventListener('online', f)
  addEventListener('offline', f)
  return () => {
    removeEventListener('online', f)
    removeEventListener('offline', f)
  }
}
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine)

/** A few words on what the AI is doing for an item, or null when there is nothing to say. */
export function progressOf(g: Garment, online: boolean, device?: Device, pcAway = false): string | null {
  if (g.pending.length) return 'Check flat-lay'
  const jobs = g.pictures.flatMap((p) => p.job ?? [])
  if (!jobs.length) return null
  if (jobs.some((j) => j.state === 'failed' && !willRetry(g, j))) return 'Needs a look'
  if (device && (device.paused.details || device.paused.flatlay || !hasAi(device))) return 'On hold'
  if (!online) return 'Waiting for internet'
  if (pcAway || !jobs.some((j) => j.state === 'working')) return 'Waiting'
  return jobs.some((j) => j.fill) ? 'Filling in' : 'Making flat-lay'
}

export const Heart = ({ full }: { full: boolean }) => (
  <svg viewBox="0 0 24 24" className={full ? 'heart full' : 'heart'} aria-hidden="true">
    <path d="M12 20.3 4.300 12.600a4.900 4.900 0 0 1 0-6.900 4.900 4.900 0 0 1 6.900 0l.8.8.8-.8a4.900 4.900 0 0 1 6.900 0 4.900 4.900 0 0 1 0 6.900Z" />
  </svg>
)

/** For what is left to chance */
export const Chance = () => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    <path d="M3 7h3.500c5 0 6 10 11 10H21m-3-3 3 3-3 3M3 17h3.500c1.700 0 2.900-1.200 3.900-2.800M13.500 9.700c1-1.500 2.200-2.700 4-2.700H21m-3-3 3 3-3 3" />
  </svg>
)

export const Swatch = ({ colour }: { colour: Colour }) => (
  <i className="swatch" style={{ background: COLOURS[colour][1] }} aria-hidden="true" />
)

export const toggle = <T,>(list: readonly T[], item: T): T[] =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item]

export function Bar({ title, onBack, children }: { title: string; onBack?: () => void; children?: ReactNode }) {
  return (
    <header className="bar">
      {onBack && (
        <button className="icon" onClick={onBack} aria-label="Back">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m14.5 5-7 7 7 7" />
          </svg>
        </button>
      )}
      <h1>{title}</h1>
      {__CHANNEL__ === 'test' && <span className="test">Test</span>}
      <span className="space" />
      {children}
    </header>
  )
}

export function explain(e: unknown): string {
  if (e instanceof Error) {
    if (/quota/i.test(e.name + e.message)) return 'This device has run out of space for pictures.'
    return e.message
  }
  return 'Something went wrong.'
}
