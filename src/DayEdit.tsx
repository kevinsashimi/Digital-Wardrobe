// Changing what was worn on a day: its items, its date, and its photo.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ask } from './ask'
import { showDay } from './chosenday'
import { PhotoOfDay, Questions, shotsOf } from './DayPhoto'
import { db, editWorn, liveGarments, liveOutfits, pastGarments, stopLooking } from './db'
import { NotHere } from './Entry'
import { AddWindow, FindWindow, Shot } from './Finding'
import { inOrder, key, slotOf } from './match'
import { isHere, title, type Garment } from './model'
import { present } from './Outfits'
import { back, behind, go } from './router'
import { useStored } from './store'
import { useToday } from './today'
import { Waiting } from './Trouble'
import { Bar, explain } from './ui'
import { useUnsaved } from './unsaved'
import { Viewer } from './Viewer'
import { askDay } from './Wearing'
import { dayName } from './worn'

const TITLE = 'What You Wore'

export function DayEditScreen({ id, see }: { id: string; /** What is shown large: the photo, or an item */ see?: string }) {
  const w = useStored(async () => (await db.worn.get(id)) ?? null, [id])
  const all = useStored(liveGarments)
  const past = useStored(pastGarments)
  const outfits = useStored(liveOutfits)
  const today = useToday()
  /** Only what the owner has changed */
  const [items, setItems] = useState<string[] | null>(null)
  const [day, setDay] = useState<string | null>(null)
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [])
  const leave = () => back(behind() === 'diary/day' ? 'diary/day' : 'diary')

  const on = items ?? w?.items ?? []
  // What is recognised or added meanwhile joins what the owner has changed but not saved yet.
  const before = useRef<string[] | undefined>(undefined)
  useEffect(() => {
    const more = before.current && w?.items.filter((x) => !before.current!.includes(x))
    before.current = w?.items
    if (items && more?.length) setItems([...new Set([...items, ...more])])
  }, [w?.items.join()])
  const changed = !!w && ((items !== null && key(items) !== key(w.items)) || (day !== null && day !== w.day))
  async function save(): Promise<boolean> {
    if (!w || !all) return false
    try {
      const same = outfits?.find((o) => key(present(o, all).map((g) => g.id)) === key(on))
      await editWorn(id, { ...(items && key(items) !== key(w.items) && { items: on, name: same?.name ?? '' }), ...(day && { day }) })
      if (items?.length && w.seen?.note) await stopLooking(id)
      if (day) showDay(day)
      return true
    } catch (e) {
      await ask({ title: 'This could not be saved', text: explain(e), yes: 'OK', only: true })
      return false
    }
  }
  const release = useUnsaved({ changed, save, drop: () => {} })

  if (w === undefined || !all || !past || !outfits) return <Waiting title={TITLE} onBack={leave} />
  if (!w || w.deleted)
    return (
      <>
        <Bar title={TITLE} onBack={leave} />
        <main className="done">
          <p>This is no longer in your diary.</p>
        </main>
      </>
    )
  const shown = listed(past, on)

  const page = `worn/${id}`
  const shots = shotsOf(w, shown)
  const first = see === 'photo' ? (w.photo ? 0 : -1) : shown.findIndex((g) => g.id === see) + (w.photo ? 1 : 0)

  return (
    <>
      {see && first >= (see !== 'photo' && w.photo ? 1 : 0) && <Viewer shots={shots} start={first} onClose={() => back(page)} />}
      <Bar title={TITLE} onBack={leave}>
        <button
          className="link"
          disabled={!on.length && !w.photo}
          onClick={async () => {
            if (changed && !(await save())) return
            release()
            leave()
          }}
        >
          Done
        </button>
      </Bar>
      <main className="day-edit">
        {w.photo && (
          // Without any item that is stored, the day would go with its photo.
          <PhotoOfDay w={w} onSee={() => go(`${page}/photo`)} onDelete={async () => !changed || w.items.length > 0 || save()} />
        )}
        <ItemList on={on} all={all} past={past} onChange={setItems} onSee={(g) => go(`${page}/${g.id}`)} say="Tap everything you wore." />
        <Questions w={w} all={all} editing />
        <section aria-label="Date">
          <h2>Date</h2>
          <p className="day-date">
            <span>{dayName(day ?? w.day, today)}</span>
            <button className="link" aria-label="Change date" onClick={async () => setDay((await askDay({ ...w, day: day ?? w.day })) ?? day)}>
              Change
            </button>
          </p>
        </section>
      </main>
    </>
  )
}

/** What is in the wardrobe of these, in the order of an outfit */
export const listed = (all: Garment[], on: string[]) => {
  const there = all.filter((g) => on.includes(g.id))
  return [...inOrder(there.filter(slotOf)), ...there.filter((g) => !slotOf(g))]
}

/** The items of one outfit of a day: each can be changed or taken out, and others added. Nothing is stored here. */
export function ItemList({ on, all, past = all, say, onChange, onSee }: { on: string[]; all: Garment[]; /** With what was deleted since, where that is still shown */ past?: Garment[]; /** In the window for adding, as long as nothing is ticked */ say: string; onChange: (items: string[]) => void; onSee: (g: Garment) => void }) {
  /** Which one is being replaced */
  const [finding, setFinding] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const shown = listed(past, on)
  const lost = on.length - shown.length
  const old = finding ? past.find((g) => g.id === finding) : undefined
  const choice = all
    .filter((g) => slotOf(g) && !on.includes(g.id) && (!old || slotOf(g) === slotOf(old)))
    .sort((a, b) => b.created - a.created)
  return (
    <>
      <section aria-label="Items">
        <h2>Items</h2>
        <ul className="day-items">
          {shown.map((g) => (
            <li key={g.id}>
              <button className="sees" aria-label={`Enlarge ${title(g)}`} onClick={() => onSee(g)}>
                <Shot g={g} />
                <b>{title(g)}</b>
              </button>
              {slotOf(g) && (
                <button className="link" aria-label={`Change ${title(g)}`} onClick={() => setFinding(g.id)}>
                  Change
                </button>
              )}
              <button className="icon" aria-label={`Remove ${title(g)}`} onClick={() => onChange(on.filter((x) => x !== g.id))}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m7 7 10 10M17 7 7 17" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
        {(lost > 0 || shown.some((g) => !isHere(g))) && (
          <p className="saved">
            <NotHere items={shown} gone={lost} />
          </p>
        )}
        <button className="btn" onClick={() => setAdding(true)}>
          <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Add items
        </button>
      </section>
      {old && (
        <FindWindow
          slot={slotOf(old)!}
          heading={`Change ${title(old)}`}
          items={choice}
          onPick={(g) => {
            onChange(on.map((x) => (x === old.id ? g.id : x)))
            setFinding(null)
          }}
          onClose={() => setFinding(null)}
        />
      )}
      {adding && (
        <AddWindow
          items={choice}
          say={say}
          onAdd={(ids) => {
            onChange([...new Set([...on, ...ids])])
            setAdding(false)
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  )
}
