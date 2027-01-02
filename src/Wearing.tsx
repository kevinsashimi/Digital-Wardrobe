// Recording what is worn: the buttons for it, and the window that chooses another day.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ask } from './ask'
import { addWorn, deleteWorn, liveWorn } from './db'
import { showToday } from './chosenday'
import { key } from './match'
import type { Garment, Worn } from './model'
import { go } from './router'
import { useStored } from './store'
import { useToday } from './today'
import { Turning } from './Turning'
import { Arrow, Tick } from './ui'
import { forgetWorn } from './wornphoto'
import { dateOf, dayName, dayOf, historyOf, type History } from './worn'

/** What was worn when, or null while it is being read */
export function useHistory(): (History & { worn: Worn[] }) | null {
  const worn = useStored(liveWorn)
  const today = useToday()
  return useMemo(() => (worn ? { worn, ...historyOf(worn, today) } : null), [worn, today])
}

const ids = (items: Garment[]) => items.map((g) => g.id)

export const record = (items: string[], name: string, day = dayOf()) => addWorn({ day, items, name })
/** Answers whether it is gone. */
export async function removeWorn(w: Worn): Promise<boolean> {
  const sure = await ask({ title: 'Delete this from your diary?', text: `${w.photo ? 'Its photo is deleted too. ' : ''}Your items and outfits stay as they are.`, yes: 'Delete', danger: true })
  if (sure) await forgetWorn(w)
  return sure
}

/** For an outfit. Another tap takes it back. The day can be changed in the diary. */
export function WearButton({ items, name }: { items: Garment[]; name: string }) {
  const h = useHistory()
  const busy = useRef(false)
  const now = h?.worn.find((w) => w.day === h.today && key(w.items) === key(ids(items)))
  return (
    <button
      className={now ? 'btn wearing' : 'btn main'}
      disabled={!h || !items.length}
      aria-pressed={!!now}
      onClick={async () => {
        // With a photo, there is more to it than this outfit.
        if (now?.photo) return showToday(), go('diary')
        if (busy.current) return
        busy.current = true
        await (now ? deleteWorn(now.id) : record(ids(items), name)).finally(() => (busy.current = false))
      }}
    >
      <Tick />
      {now ? 'Wearing this' : 'Wear this'}
    </button>
  )
}

/** On the page of an item */
export function WearToday({ g }: { g: Garment }) {
  const h = useHistory()
  const busy = useRef(false)
  const now = h?.worn.filter((w) => w.day === h.today && w.items.includes(g.id)).sort((a, b) => a.items.length - b.items.length)[0]
  return (
    <button
      className={now ? 'btn wearing' : 'btn main'}
      disabled={!h}
      aria-pressed={!!now}
      onClick={async () => {
        // Taking it back here would take away the whole outfit, so that is left to the diary.
        if (now && (now.items.length > 1 || now.photo)) return showToday(), go('diary')
        if (busy.current) return
        busy.current = true
        await (now ? deleteWorn(now.id) : record([g.id], '')).finally(() => (busy.current = false))
      }}
    >
      {now && <Tick />}
      {now ? 'Wearing today' : 'Wear today'}
    </button>
  )
}

// --- Choosing a day ----------------------------------------------------------------------------------

interface Question {
  /** What is moved: an entry of the diary, or an outfit of a trip */
  id: string
  day: string
  /** For a trip: its first and last day, and those with something else on them */
  trip?: { from: string; to: string; taken: string[] }
}
let open: { q: Question; answer: (day: string | null) => void } | null = null
const listeners = new Set<() => void>()
const set = (next: typeof open) => {
  open = next
  listeners.forEach((f) => f())
}
export const askDay = (q: Question): Promise<string | null> => {
  open?.answer(null)
  return new Promise((done) => set({ q, answer: (day) => (set(null), done(day)) }))
}
const subscribe = (f: () => void) => (listeners.add(f), () => listeners.delete(f))

export const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
  <span key={i} aria-hidden="true">
    {d}
  </span>
))
/** Months are written as 2026-12. */
export const monthOf = (day: string) => day.slice(0, 7)
export const nextMonth = (month: string, by: number) => {
  const d = dateOf(`${month}-01`)
  return monthOf(dayOf(new Date(d.getFullYear(), d.getMonth() + by, 1, 12)))
}
export const monthName = (month: string) => dateOf(`${month}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
/** Its days, with an empty place for each day of the first week before it. Weeks start on Monday. */
export function daysOf(month: string): (string | null)[] {
  const first = dateOf(`${month}-01`)
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return [...Array<null>((first.getDay() + 6) % 7).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
}

/** Belongs once in the app, above every screen. */
export function DayWindow() {
  const now = useSyncExternalStore(subscribe, () => open)
  return now && <Days key={now.q.id} {...now} />
}
function Days({ q: { id, day, trip }, answer }: NonNullable<typeof open>) {
  const box = useRef<HTMLDialogElement>(null)
  const h = useHistory()
  const today = useToday()
  const [month, setMonth] = useState(monthOf(day))
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  const others = new Set(trip ? trip.taken : h?.worn.filter((x) => x.id !== id).map((x) => x.day))
  const title = trip ? 'When will you wear it?' : 'When did you wear it?'
  return (
    <dialog ref={box} className="ask" aria-label={title} onCancel={(e) => (e.preventDefault(), answer(null))} onClose={() => answer(null)} onClick={(e) => e.target === e.currentTarget && answer(null)}>
      <div>
        <h2>{title}</h2>
        <div className="month">
          <h3>{monthName(month)}</h3>
          <Arrow label="Month before" disabled={!!trip && month <= monthOf(trip.from)} onClick={() => setMonth(nextMonth(month, -1))} />
          <Arrow next label="Month after" disabled={month >= monthOf(trip ? trip.to : today)} onClick={() => setMonth(nextMonth(month, 1))} />
        </div>
        <Turning
          name={(by) => nextMonth(month, by)}
          before={!trip || month > monthOf(trip.from)}
          after={month < monthOf(trip ? trip.to : today)}
          onTurn={(by) => setMonth(nextMonth(month, by))}
          page={(by) => (
            <div className="dates">
              {WEEK}
              {daysOf(nextMonth(month, by)).map((d, i) =>
                d ? (
                  <button
                    key={d}
                    disabled={trip ? d < trip.from || d > trip.to : d > today}
                    className={d === today ? 'now' : undefined}
                    aria-pressed={d === day}
                    aria-label={dayName(d, today) + (others.has(d) ? `, something ${trip ? 'planned' : 'recorded'}` : '')}
                    onClick={() => answer(d)}
                  >
                    {+d.slice(8)}
                    {others.has(d) && <i />}
                  </button>
                ) : (
                  <b key={i} />
                ),
              )}
            </div>
          )}
        />
        <p className="dot-note">
          <i />
          You already {trip ? 'planned' : 'recorded'} something that day
        </p>
        <button className="btn" onClick={() => answer(null)}>
          Cancel
        </button>
      </div>
    </dialog>
  )
}
