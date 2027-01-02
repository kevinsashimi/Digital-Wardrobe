import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { db } from './db'
import { hasAi, type Device } from './device'
import { COLOURS, lookingAt, willRetry, type Colour, type Garment } from './model'
import { isOnline, usePretend } from './pretend'

// Thumbnails never change once stored, so their addresses are kept for smooth scrolling.
const thumbs = new Map<string, string>()

/** Shows this under an id as if it were stored, until the address is revoked. Answers with the address. */
export function lend(id: string, blob: Blob): string {
  const url = URL.createObjectURL(blob)
  thumbs.set(id, url)
  return url
}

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

/** Finds things while you type. It has its own cross, because not every browser shows one. */
export function Find({ label, value, onChange, again = false, focus = false }: { /** Ready to type in */ focus?: boolean; label: string; value: string; onChange: (typed: string) => void; /** For one search after the other: a tap selects what is there, so that typing replaces it. */ again?: boolean }) {
  const field = useRef<HTMLInputElement>(null)
  return (
    <div className="find" role="search">
      <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
        <circle cx="11" cy="11" r="6.500" />
        <path d="m16 16 4.500 4.500" />
      </svg>
      <input
        ref={field}
        type="search"
        autoFocus={focus && !value}
        enterKeyHint="search"
        autoComplete="off"
        maxLength={80}
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => again && e.currentTarget.select()}
        // The results are there already. This puts the keyboard away.
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      {value && (
        <button aria-label="Clear search" onClick={() => (onChange(''), field.current?.focus())}>
          <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
            <path d="m7 7 10 10M17 7 7 17" />
          </svg>
        </button>
      )}
    </div>
  )
}

const WIDE = matchMedia('(min-width: 760px)')
/** Whether there is room for two things side by side. The same width as in style.css. */
export const useWide = () =>
  useSyncExternalStore(
    (f) => (WIDE.addEventListener('change', f), () => WIDE.removeEventListener('change', f)),
    () => WIDE.matches,
  )

/** For what the AI does */
export const Spark = () => (
  <svg viewBox="0 0 24 24" className="spark" aria-hidden="true">
    <path d="M10 4l1.900 5.100L17 11l-5.100 1.900L10 18l-1.900-5.100L3 11l5.100-1.900ZM18.500 14.500l.9 2.100 2.100.9-2.100.9-.9 2.100-.9-2.100-2.100-.9 2.100-.9Z" />
  </svg>
)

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
export const useOnline = () => useSyncExternalStore(subscribeOnline, isOnline)

/** A few words on what the AI is doing for an item, or null when there is nothing to say. */
export function progressOf(g: Garment, online: boolean, device?: Device, pcAway = false): string | null {
  if (g.found) return `${g.found.items.length} items found`
  if (g.pending.length) return 'Check flat-lay'
  const jobs = g.pictures.flatMap((p) => p.job ?? [])
  if (!jobs.length) return null
  if (jobs.some((j) => j.state === 'failed' && !willRetry(g, j))) return 'Needs a look'
  if (device && (device.paused.details || device.paused.flatlay || !hasAi(device))) return 'On hold'
  if (!online) return 'Waiting for internet'
  if (pcAway || !jobs.some((j) => j.state === 'working')) return 'Waiting'
  const looking = lookingAt(g)
  if (looking) return looking === 'which' ? 'Finding items' : 'Looking at photo'
  return jobs.some((j) => j.fill) ? 'Filling in' : 'Making flat-lay'
}

export const Heart = ({ full }: { full: boolean }) => (
  <svg viewBox="0 0 24 24" className={full ? 'heart full' : 'heart'} aria-hidden="true">
    <path d="M12 20.3 4.300 12.600a4.900 4.900 0 0 1 0-6.900 4.900 4.900 0 0 1 6.900 0l.8.8.8-.8a4.900 4.900 0 0 1 6.900 0 4.900 4.900 0 0 1 0 6.900Z" />
  </svg>
)

/** For saving something. The heart is only for favourites. */
export const Bookmark = ({ full }: { full: boolean }) => (
  <svg viewBox="0 0 24 24" className={full ? 'line full' : 'line'} aria-hidden="true">
    <path d="M7 4.500h10a1 1 0 0 1 1 1V20l-6-4.300L6 20V5.500a1 1 0 0 1 1-1Z" />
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

/** Says that this is the version for trying things out, and what it pretends */
export function TestBadge() {
  const pretend = usePretend()
  if (__CHANNEL__ !== 'test') return null
  return <span className={pretend === 'none' ? 'test' : 'test pretend'}>{{ none: 'Test', pc: 'Host PC offline', net: 'No internet' }[pretend]}</span>
}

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
      <TestBadge />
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

export const Tick = () => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    <path d="m5.500 12.500 4.200 4.200L18.500 8" />
  </svg>
)

/** To the month or year before or after */
export const Arrow = ({ label, next = false, disabled, onClick }: { label: string; next?: boolean; disabled?: boolean; onClick: () => void }) => (
  <button className="icon" aria-label={label} disabled={disabled} onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={next ? 'm9.500 5 7 7-7 7' : 'm14.500 5-7 7 7 7'} />
    </svg>
  </button>
)
