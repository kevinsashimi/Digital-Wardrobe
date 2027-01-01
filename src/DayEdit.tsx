// Changing what was worn on a day: its items, its date, and its photo.
import { useLayoutEffect, useRef, useState } from 'react'
import { ask } from './ask'
import { showDay } from './chosenday'
import { Questions } from './DayPhoto'
import { db, dropWornPhoto, editWorn, liveGarments, liveOutfits, stopLooking } from './db'
import { AddWindow, FindWindow, Shot } from './Finding'
import { inOrder, key, slotOf } from './match'
import { title } from './model'
import { present } from './Outfits'
import { back, behind } from './router'
import { useStored } from './store'
import { useToday } from './today'
import { Waiting } from './Trouble'
import { Bar, Photo, explain } from './ui'
import { useUnsaved } from './unsaved'
import { askDay, removeWorn } from './Wearing'
import { dayName } from './worn'

const TITLE = 'What You Wore'

export function DayEditScreen({ id }: { id: string }) {
  const w = useStored(async () => (await db.worn.get(id)) ?? null, [id])
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const today = useToday()
  /** Only what the owner has changed */
  const [items, setItems] = useState<string[] | null>(null)
  const [day, setDay] = useState<string | null>(null)
  /** Which one is being replaced */
  const [finding, setFinding] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const gone = useRef(false)
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [])
  const leave = () => back(behind() === 'diary/day' ? 'diary/day' : 'diary')

  const on = items ?? w?.items ?? []
  const changed = !!w && !gone.current && ((items !== null && key(items) !== key(w.items)) || (day !== null && day !== w.day))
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

  if (w === undefined || !all || !outfits) return <Waiting title={TITLE} onBack={leave} />
  if (!w || w.deleted)
    return (
      <>
        <Bar title={TITLE} onBack={leave} />
        <main className="done">
          <p>This is no longer in your diary.</p>
        </main>
      </>
    )
  const worn = all.filter((g) => on.includes(g.id))
  const shown = [...inOrder(worn.filter(slotOf)), ...worn.filter((g) => !slotOf(g))]
  const lost = on.length - worn.length
  const old = finding ? all.find((g) => g.id === finding) : undefined
  const choice = all
    .filter((g) => slotOf(g) && !on.includes(g.id) && (!old || slotOf(g) === slotOf(old)))
    .sort((a, b) => b.created - a.created)
  const drop = (gid: string) => setItems(on.filter((x) => x !== gid))

  return (
    <>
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
          <div className="day-photo">
            <Photo id={w.photo.full} alt="Your photo" />
            <button
              className="link bad"
              onClick={async () => {
                if (await ask({ title: 'Delete this photo?', text: 'What you wore stays in your diary.', yes: 'Delete', danger: true })) await dropWornPhoto(id)
              }}
            >
              Delete photo
            </button>
          </div>
        )}
        <section aria-label="Items">
          <h2>Items</h2>
          <ul className="day-items">
            {shown.map((g) => (
              <li key={g.id}>
                <Shot g={g} />
                <b>{title(g)}</b>
                {slotOf(g) && (
                  <button className="link" aria-label={`Change ${title(g)}`} onClick={() => setFinding(g.id)}>
                    Change
                  </button>
                )}
                <button className="icon" aria-label={`Remove ${title(g)}`} onClick={() => drop(g.id)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m7 7 10 10M17 7 7 17" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
          {lost > 0 && <p className="saved">{lost === 1 ? '1 item is' : `${lost} items are`} no longer in your wardrobe.</p>}
          <button className="btn" onClick={() => setAdding(true)}>
            <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add items
          </button>
        </section>
        <Questions w={w} all={all} editing onAdd={(ids) => items && setItems([...new Set([...items, ...ids])])} />
        <section aria-label="Date">
          <h2>Date</h2>
          <p className="day-date">
            <span>{dayName(day ?? w.day, today)}</span>
            <button className="link" aria-label="Change date" onClick={async () => setDay((await askDay({ ...w, day: day ?? w.day })) ?? day)}>
              Change
            </button>
          </p>
        </section>
        <button
          className="btn danger"
          onClick={async () => {
            if (!(await removeWorn(w))) return
            gone.current = true
            release()
            leave()
          }}
        >
          Delete from Diary
        </button>
      </main>
      {old && (
        <FindWindow
          slot={slotOf(old)!}
          heading={`Change ${title(old)}`}
          items={choice}
          onPick={(g) => {
            setItems(on.map((x) => (x === old.id ? g.id : x)))
            setFinding(null)
          }}
          onClose={() => setFinding(null)}
        />
      )}
      {adding && (
        <AddWindow
          items={choice}
          onAdd={(ids) => {
            setItems([...new Set([...on, ...ids])])
            setAdding(false)
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  )
}
