import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Board, Piece, tint } from './Board'
import { liveGarments, liveOutfits } from './db'
import { place, showDay, useDiary } from './chosenday'
import { inOrder, slotOf } from './match'
import { title, type Garment, type Outfit, type Worn } from './model'
import { SettingsButton, present } from './Outfits'
import { go } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Arrow, Bar } from './ui'
import { WEEK, changeDay, daysOf, monthName, monthOf, nextMonth, record, removeWorn, useHistory } from './Wearing'
import { byWear, dayName, daysBetween, inMonth, likely, longAgo, onDay, wornMost, type History } from './worn'

/** What was worn when: the whole month, and one day below or beside it */
export function DiaryScreen() {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const h = useHistory()
  const { today, day, month, turn } = useDiary()
  /** The year whose months are shown to choose from */
  const [year, setYear] = useState<number | null>(null)
  const [filling, setFilling] = useState(false)
  const [taps, setTaps] = useState(0)
  const that = useRef<HTMLElement>(null)

  const loaded = !!all && !!outfits && !!h
  useLayoutEffect(() => {
    if (!loaded) return
    scrollTo(0, place.scroll)
    const keep = () => (place.scroll = scrollY)
    addEventListener('scroll', keep, { passive: true })
    return () => removeEventListener('scroll', keep)
  }, [loaded])
  // On a phone the month fills most of the screen. After a tap the day comes into view, and its week stays there too.
  useEffect(() => {
    const tapped = document.querySelector('.cal [aria-pressed=true]')
    const card = that.current?.querySelector('.worn, .empty-day')
    if (!taps || !tapped || !card || innerWidth >= 760) return
    const low = document.querySelector('.nav')?.getBoundingClientRect().top ?? innerHeight
    const need = card.getBoundingClientRect().bottom + 10 - low
    const room = tapped.getBoundingClientRect().top - (document.querySelector('.bar')?.getBoundingClientRect().bottom ?? 0) - 8
    if (need > 0 && room > 0) scrollBy({ top: Math.min(need, room), behavior: 'smooth' })
  }, [taps])

  if (!all || !outfits || !h) return <Waiting title="Diary" />
  if (!all.length && !h.worn.length)
    return (
      <>
        <Bar title="Diary">
          <SettingsButton />
        </Bar>
        <main className="done">
          <p>Add a few items to your wardrobe first. Here you can then keep track of what you wear.</p>
        </main>
      </>
    )

  const byId = new Map(all.map((g) => [g.id, g]))
  const of = (w: Worn) => inOrder(w.items.flatMap((id) => byId.get(id) ?? []))
  const days = new Map<string, Worn[]>()
  for (const w of h.worn) days.set(w.day, [...(days.get(w.day) ?? []), w])
  const here = days.get(day) ?? []
  const [most, long] = [wornMost(all, h), longAgo(all, h)]

  return (
    <>
      <Bar title="Diary">
        <SettingsButton />
      </Bar>
      <main className="diary">
        <section className="when" aria-label="Calendar">
          <div className="month">
            <button className="month-name" aria-expanded={year !== null} onClick={() => setYear(year === null ? +month.slice(0, 4) : null)}>
              <h2>{year ?? monthName(month)}</h2>
              <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
                <path d="m6 9.500 6 6 6-6" />
              </svg>
            </button>
            {year !== null ? (
              <>
                <Arrow label="Year before" onClick={() => setYear(year - 1)} />
                <Arrow next label="Year after" disabled={year >= +today.slice(0, 4)} onClick={() => setYear(year + 1)} />
              </>
            ) : (
              <>
                <Arrow label="Month before" onClick={() => turn(nextMonth(month, -1))} />
                <Arrow next label="Month after" disabled={month >= monthOf(today)} onClick={() => turn(nextMonth(month, 1))} />
              </>
            )}
          </div>
          {year !== null ? (
            <div className="months">
              {Array.from({ length: 12 }, (_, i) => {
                const m = `${year}-${String(i + 1).padStart(2, '0')}`
                const n = [...days.keys()].filter((d) => monthOf(d) === m).length
                const later = m > monthOf(today)
                return (
                  <button key={m} disabled={later} aria-pressed={m === month} aria-label={`${monthName(m)}${n ? `, ${n === 1 ? '1 day' : `${n} days`}` : ''}`} onClick={() => (turn(m), setYear(null))}>
                    {monthName(m).slice(0, 3)}
                    <small>{later ? '' : n ? (n === 1 ? '1 day' : `${n} days`) : '–'}</small>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="cal">
              {WEEK}
              {daysOf(month).map((d, i) => {
                if (!d) return <i key={i} />
                const list = days.get(d) ?? []
                const items = list[0] ? of(list[0]).filter(slotOf) : []
                return (
                  <button
                    key={d}
                    className={`day${list.length ? ' has' : ''}${d === today ? ' now' : ''}`}
                    disabled={d > today}
                    aria-pressed={d === day}
                    aria-label={dayName(d, today) + (list.length ? ', recorded' : '')}
                    onClick={() => (showDay(d), setTaps(taps + 1))}
                  >
                    <em>{+d.slice(8)}</em>
                    {items.length > 0 && <Board items={items} />}
                    {list.length > 1 && <small>+{list.length - 1}</small>}
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="that" ref={that} aria-label="The chosen day">
          <h2>{dayName(day, today)}</h2>
          {here.length ? (
            <>
              {here.map((w) => (
                <Entry key={w.id} w={w} items={of(w)} />
              ))}
              <button className="btn" onClick={() => (outfits.length ? setFilling(true) : go(`create/worn/${day}`))}>
                <Plus />
                Add another
              </button>
            </>
          ) : (
            <div className="empty-day">
              <h3>{day === today ? 'What are you wearing today?' : 'What did you wear?'}</h3>
              <div className="picks">
                {(day === today ? toWear(outfits, all, h) : wornThen(outfits, all, h.worn, day)).map((o) => (
                  <button key={o.id} onClick={() => record(present(o, all).map((g) => g.id), o.name, day)}>
                    <Board items={present(o, all)} />
                    <b>{o.name}</b>
                  </button>
                ))}
                <button onClick={() => (outfits.length ? setFilling(true) : go(`create/worn/${day}`))}>
                  <span className="else">
                    <Plus />
                  </span>
                  <b>{outfits.length ? 'Something else' : 'Choose items'}</b>
                </button>
              </div>
            </div>
          )}
        </section>

        {h.worn.length > 0 && (
          <section className="looking-back">
            <div className="share">
              <span aria-hidden="true">
                <i style={{ width: `${(inMonth(all, h) / Math.max(1, all.length)) * 100}%` }} />
              </span>
              <p>
                In the last 30 days you wore {inMonth(all, h)} of your {all.length === 1 ? '1 item' : `${all.length} items`}.
              </p>
            </div>
            {most.length > 0 && <Shelf name="Worn most" items={most} say={(g) => `${h.item(g.id).count} times`} />}
            {long.length > 0 && (
              <Shelf
                name="Not worn for a while"
                items={long}
                say={(g) => {
                  const { last } = h.item(g.id)
                  return last ? `Last ${onDay(last, today)}` : 'Not worn yet'
                }}
              />
            )}
          </section>
        )}
      </main>
      {filling && <Fill day={day} today={today} outfits={outfits} all={all} onClose={() => setFilling(false)} />}
    </>
  )
}

const Plus = () => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
)

/** For a past day: outfits as they are now, compared with what the diary says */
function wornThen(outfits: Outfit[], all: Garment[], worn: Worn[], day: string) {
  const now = outfits.map((o) => ({ ...o, items: present(o, all).map((g) => g.id) })).filter((o) => o.items.length)
  return likely(now, worn, day).slice(0, 4)
}

/** For today: something fresh, so not those of the last days, and those not worn for long first */
function toWear(outfits: Outfit[], all: Garment[], h: History) {
  const points = byWear(h)
  return outfits
    .map((o) => ({ o, items: present(o, all) }))
    .filter(({ items }) => items.length)
    .map(({ o, items }) => {
      const { last } = h.outfit(items.map((g) => g.id))
      return { o, points: points(items) - (last && daysBetween(last, h.today) < 4 ? 100 : 0) }
    })
    .sort((a, b) => b.points - a.points)
    .slice(0, 4)
    .map(({ o }) => o)
}

/** One thing worn that day */
function Entry({ w, items }: { w: Worn; items: Garment[] }) {
  const gone = w.items.length - items.length
  const shown = items.filter(slotOf)
  return (
    <div className="worn" style={tint(items)}>
      {shown.length > 0 && <Board items={shown} />}
      {w.name && <b>{w.name}</b>}
      <p>
        {items.map(title).join(', ')}
        {gone > 0 && <small>{gone === 1 ? '1 item is' : `${gone} items are`} no longer in your wardrobe.</small>}
      </p>
      <div className="duo even">
        <button className="btn" onClick={() => changeDay(w)}>
          Change date
        </button>
        <button className="btn" onClick={() => removeWorn(w)}>
          Delete
        </button>
      </div>
    </div>
  )
}

function Shelf({ name, items, say }: { name: string; items: Garment[]; say: (g: Garment) => string }) {
  return (
    <section className="shelf" aria-label={name}>
      <h2>{name}</h2>
      <div className="side-row">
        {items.map((g) => (
          <button key={g.id} onClick={() => go(`garment/${g.id}`)}>
            <span className="part">
              <Piece g={g} />
            </span>
            <b>{title(g)}</b>
            <small>{say(g)}</small>
          </button>
        ))}
      </div>
    </section>
  )
}

/** All outfits to choose from, or items instead */
function Fill({ day, today, outfits, all, onClose }: { day: string; today: string; outfits: Outfit[]; all: Garment[]; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  return (
    <dialog ref={box} className="ask" aria-label={dayName(day, today)} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <h2>{dayName(day, today)}</h2>
        <div className="fill">
          {outfits.map((o) => {
            const items = present(o, all)
            return (
              items.length > 0 && (
                <button key={o.id} onClick={() => (onClose(), record(items.map((g) => g.id), o.name, day))}>
                  <Board items={items} />
                  {o.name}
                </button>
              )
            )
          })}
        </div>
        <button className="btn main" onClick={() => (onClose(), go(`create/worn/${day}`))}>
          Choose items instead
        </button>
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </dialog>
  )
}
