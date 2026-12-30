// Recording what is worn: the buttons for it, and the window that chooses another day.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { addWorn, bringBackWorn, deleteWorn, liveWorn, moveWorn } from './db'
import { showDay } from './chosenday'
import { key } from './match'
import type { Garment, Worn } from './model'
import { tell } from './notice'
import { useStored } from './store'
import { useToday } from './today'
import { Arrow, Tick } from './ui'
import { dateOf, dayName, dayOf, historyOf, onDay, tale, type History } from './worn'

/** What was worn when, or null while it is being read */
export function useHistory(): (History & { worn: Worn[] }) | null {
  const worn = useStored(liveWorn)
  const today = useToday()
  return useMemo(() => (worn ? { worn, ...historyOf(worn, today) } : null), [worn, today])
}

const ids = (items: Garment[]) => items.map((g) => g.id)

function tellWorn(w: Worn) {
  tell({
    text: `Worn ${onDay(w.day, dayOf())}`,
    actions: [
      ['Change date', () => void changeDay(w)],
      ['Undo', () => void deleteWorn(w.id)],
    ],
  })
}
export async function record(items: string[], name: string, day = dayOf()) {
  tellWorn(await addWorn({ day, items, name }))
}
export async function changeDay(w: Worn) {
  const day = await askDay(w)
  if (!day || day === w.day) return
  await moveWorn(w.id, day)
  showDay(day)
  tellWorn({ ...w, day })
}
export async function removeWorn(w: Worn) {
  await deleteWorn(w.id)
  tell({ text: 'Deleted from your diary', actions: [['Undo', () => void bringBackWorn(w)]] })
}

/** For an outfit. Once it is recorded, another tap offers to change that. */
export function WearButton({ items, name }: { items: Garment[]; name: string }) {
  const h = useHistory()
  const busy = useRef(false)
  const now = h?.worn.find((w) => w.day === h.today && key(w.items) === key(ids(items)))
  return (
    <button
      className={now ? 'btn wearing' : 'btn main'}
      disabled={!h || !items.length}
      onClick={async () => {
        if (now) return tellWorn(now)
        if (busy.current) return
        busy.current = true
        await record(ids(items), name).finally(() => (busy.current = false))
      }}
    >
      <Tick />
      {now ? 'Wearing' : 'Wear this'}
    </button>
  )
}

/** On the page of an item */
export function ItemWorn({ g }: { g: Garment }) {
  const h = useHistory()
  const busy = useRef(false)
  if (!h) return null
  const now = h.worn.filter((w) => w.day === h.today && w.items.includes(g.id)).sort((a, b) => a.items.length - b.items.length)[0]
  return (
    <div className="item-worn">
      <p>{tale(h.item(g.id), h.today)}</p>
      <button
        className={now ? 'btn wearing' : 'btn'}
        onClick={async () => {
          // Undo here would take away the whole outfit, so that is left to the diary.
          if (now && now.items.length > 1) return tell({ text: 'Worn today, as part of an outfit', to: 'diary', action: 'See' })
          if (now) return tellWorn(now)
          if (busy.current) return
          busy.current = true
          await record([g.id], '').finally(() => (busy.current = false))
        }}
      >
        {now && <Tick />}
        Worn today
      </button>
    </div>
  )
}

// --- Choosing a day ----------------------------------------------------------------------------------

let open: { w: Worn; answer: (day: string | null) => void } | null = null
const listeners = new Set<() => void>()
const set = (next: typeof open) => {
  open = next
  listeners.forEach((f) => f())
}
const askDay = (w: Worn): Promise<string | null> => {
  open?.answer(null)
  return new Promise((done) => set({ w, answer: (day) => (set(null), done(day)) }))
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
  return now && <Days key={now.w.id} {...now} />
}
function Days({ w, answer }: NonNullable<typeof open>) {
  const box = useRef<HTMLDialogElement>(null)
  const h = useHistory()
  const today = useToday()
  const [month, setMonth] = useState(monthOf(w.day))
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  const others = new Set(h?.worn.filter((x) => x.id !== w.id).map((x) => x.day))
  return (
    <dialog ref={box} className="ask" aria-label="When did you wear it?" onCancel={(e) => (e.preventDefault(), answer(null))} onClose={() => answer(null)} onClick={(e) => e.target === e.currentTarget && answer(null)}>
      <div>
        <h2>When did you wear it?</h2>
        <div className="month">
          <h3>{monthName(month)}</h3>
          <Arrow label="Month before" onClick={() => setMonth(nextMonth(month, -1))} />
          <Arrow next label="Month after" disabled={month >= monthOf(today)} onClick={() => setMonth(nextMonth(month, 1))} />
        </div>
        <div className="dates">
          {WEEK}
          {daysOf(month).map((d, i) =>
            d ? (
              <button
                key={d}
                disabled={d > today}
                className={d === today ? 'now' : undefined}
                aria-pressed={d === w.day}
                aria-label={dayName(d, today) + (others.has(d) ? ', something recorded' : '')}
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
        <p className="dot-note">
          <i />
          You already recorded something that day
        </p>
        <button className="btn" onClick={() => answer(null)}>
          Cancel
        </button>
      </div>
    </dialog>
  )
}
