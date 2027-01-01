import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Board, Piece, tint } from './Board'
import { addOutfit, liveGarments, liveOutfits } from './db'
import { looking, place, showDay, useDiary, weekMonth } from './chosenday'
import { Looking, LookingAgain, PhotoButton, Questions, shotsOf } from './DayPhoto'
import { hasAi, useDevice } from './device'
import { inOrder, key, newName, sharedOccasions, slotOf } from './match'
import { title, type Garment, type Outfit, type Worn } from './model'
import { SettingsButton, present } from './Outfits'
import { back, go } from './router'
import { findsWorn } from './search'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Arrow, Bar, Find, Photo, useWide } from './ui'
import { Viewer } from './Viewer'
import { Shot } from './Finding'
import { WEEK, daysOf, monthName, monthOf, nextMonth, record, useHistory } from './Wearing'
import { addDays, byWear, dayName, daysBetween, inMonth, likely, longAgo, onDay, weekOf, wornMost, type History } from './worn'

/**
 * What was worn when: a week with one day below it, or the whole month, with the day beside it where there is room. A search lists days instead. A day that is
 * `opened` from that list has a place of its own in the history, so that Back returns to the list.
 */
export function DiaryScreen({ opened, see }: { opened: boolean; /** The entry whose photo is shown large */ see?: string }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const h = useHistory()
  const { today, day, month, week, whole, turn, turnWeek, setWhole } = useDiary()
  const wide = useWide()
  const device = useDevice()
  /** Beside the day there is room for the whole month. Above it, a week leaves room for what was worn. */
  const weekly = !wide && !whole
  /** The year whose months are shown to choose from */
  const [year, setYear] = useState<number | null>(null)
  const [taps, setTaps] = useState(0)
  const that = useRef<HTMLElement>(null)
  const [find, setFind] = useState(looking.find)
  const [only, setOnly] = useState(looking.only)
  /** Typing goes on with the search at once, also while the way back to the list is not finished */
  const [typing, setTyping] = useState(false)
  const returning = useRef(false)
  useEffect(() => {
    if (opened) return
    setTyping(false)
    returning.current = false
  }, [opened])
  const field = opened && !typing ? '' : find
  const typed = field.trim()
  const list = typed ? 'results' : 'page'
  function search(text: string) {
    setFind((looking.find = text))
    setOnly((looking.only = null))
    place.results = 0
    // One step back, however fast the next letters come
    if (!opened || returning.current) return
    returning.current = true
    setTyping(true)
    back('diary')
  }

  const loaded = !!all && !!outfits && !!h
  useLayoutEffect(() => {
    if (!loaded) return
    scrollTo(0, place[list])
    const keep = () => (place[list] = scrollY)
    addEventListener('scroll', keep, { passive: true })
    return () => removeEventListener('scroll', keep)
  }, [loaded, list, opened])
  // On a phone the month fills most of the screen. After a tap the day comes into view, and its week stays there too.
  useEffect(() => {
    const tapped = document.querySelector('.cal [aria-pressed=true]')
    const card = that.current?.querySelector('.worn, .empty-day')
    if (!taps || weekly || !tapped || !card || innerWidth >= 760) return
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
  const ai = !!device && hasAi(device)
  const dayButton = (d: string) => {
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
  }
  const picks = here.length ? [] : day === today ? toWear(outfits, all, h) : wornThen(outfits, all, h.worn, day)
  const [most, long] = [wornMost(all, h), longAgo(all, h)]

  const large = see ? h.worn.find((w) => w.id === see && w.photo) : undefined
  const pageNow = opened ? 'diary/day' : 'diary'

  return (
    <>
      {large && <Viewer shots={shotsOf(large, of(large))} start={0} onClose={() => back(pageNow)} />}
      <Bar title="Diary">
        <SettingsButton />
      </Bar>
      <main className="diary">
        <div className="diary-find">
          <Find label="Search what you wore" value={field} onChange={search} />
          {opened && !typed && looking.find.trim() && (
            <button className="back-to" onClick={() => back('diary')}>
              <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
                <path d="m14.500 5-7 7 7 7" />
              </svg>
              <span>Back to “{looking.find.trim()}”</span>
            </button>
          )}
        </div>
        {typed ? (
          <Results
            key={typed}
            typed={typed}
            only={only}
            onOnly={(id) => setOnly((looking.only = id))}
            wardrobe={byId}
            h={h}
            onDay={(d) => {
              showDay(d)
              place.page = 0
              setYear(null)
              setTaps(taps + 1)
              go('diary/day')
            }}
            onClear={() => search('')}
          />
        ) : (
          <>
        <section className="when" aria-label="Calendar">
          <div className="month">
            <button className="month-name" aria-expanded={year !== null} onClick={() => (weekly ? setWhole(true) : setYear(year === null ? +month.slice(0, 4) : null))}>
              <h2>{weekly ? monthName(weekMonth(week, today)) : (year ?? monthName(month))}</h2>
              <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
                <path d="m6 9.500 6 6 6-6" />
              </svg>
            </button>
            {weekly ? (
              <>
                <Arrow label="Week before" onClick={() => turnWeek(-1)} />
                <Arrow next label="Week after" disabled={week >= weekOf(today)} onClick={() => turnWeek(1)} />
              </>
            ) : year !== null ? (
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
          {weekly ? (
            <div className="cal">
              {WEEK}
              {Array.from({ length: 7 }, (_, i) => dayButton(addDays(week, i)))}
            </div>
          ) : year !== null ? (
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
              {daysOf(month).map((d, i) => (d ? dayButton(d) : <i key={i} />))}
            </div>
          )}
          {!wide && (
            <button className="link week-more" onClick={() => (setYear(null), setWhole(weekly))}>
              {weekly ? 'Show month' : 'Show week'}
            </button>
          )}
        </section>

        <section className="that" ref={that} aria-label="The chosen day">
          <h2>{dayName(day, today)}</h2>
          {here.length ? (
            <>
              {here.map((w) => (
                <Entry key={w.id} w={w} items={of(w)} outfits={outfits} all={all} onPhoto={() => go(`${pageNow}/see/${w.id}`)} />
              ))}
              {!here.some(isLooking) && (
                <button className="btn" onClick={() => go(`create/worn/${day}`)}>
                  <Plus />
                  Add another
                </button>
              )}
            </>
          ) : (
            <div className="empty-day">
              <h3>{day === today ? 'What are you wearing today?' : 'What did you wear?'}</h3>
              <div className={ai ? 'log-two' : 'log-two one'}>
                {ai && <PhotoButton day={day} today={day === today} />}
                <button onClick={() => go(`create/worn/${day}`)}>
                  <Plus />
                  Choose items
                </button>
              </div>
              {picks.length > 0 && (
                <>
                  <p>Or one of your outfits</p>
                  <div className="picks">
                    {picks.map((o) => (
                      <button key={o.id} onClick={() => record(present(o, all).map((g) => g.id), o.name, day)}>
                        <Board items={present(o, all)} />
                        <b>{o.name}</b>
                      </button>
                    ))}
                  </div>
                </>
              )}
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
          </>
        )}
      </main>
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

const isLooking = (w: Worn) => !!w.photo && !!w.seen && w.seen.state !== 'ready'

/** One thing worn that day. It leads to the item or the saved outfit, or can be saved as one. */
function Entry({ w, items, outfits, all, onPhoto }: { w: Worn; items: Garment[]; outfits: Outfit[]; all: Garment[]; onPhoto: () => void }) {
  const busy = useRef(false)
  const gone = w.items.length - items.length
  const shown = items.filter(slotOf)
  const ids = shown.map((g) => g.id)
  const saved = ids.length > 1 ? outfits.find((o) => key(present(o, all).map((g) => g.id)) === key(ids)) : undefined
  const one = items.length === 1 ? items[0] : undefined
  const to = one ? `garment/${one.id}` : saved && `outfit/${saved.id}`
  const name = saved?.name ?? w.name
  async function save() {
    if (busy.current) return
    busy.current = true
    const taken = outfits.map((o) => o.name)
    const occasions = sharedOccasions(shown)
    await addOutfit({ name: w.name && !taken.includes(w.name) ? w.name : newName(occasions, taken), items: ids, occasions }).finally(() => (busy.current = false))
  }
  const names = items.map(title).join(', ')
  const about = (
    <span className="worn-about">
      <span>
        {(one || name) && <b>{one ? title(one) : name}</b>}
        {!one && names && <small>{names}</small>}
        {gone > 0 && <small>{gone === 1 ? '1 item is' : `${gone} items are`} no longer in your wardrobe.</small>}
        {!to && !w.photo && shown.length > 0 && <small>Tap a piece to see it</small>}
      </span>
      {to && (
        <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
          <path d="m9.500 5 7 7-7 7" />
        </svg>
      )}
    </span>
  )
  const edit = (
    <button className="btn" onClick={() => go(`worn/${w.id}`)}>
      Edit
    </button>
  )
  if (isLooking(w) && !w.items.length) return <Looking w={w} edit={edit} />
  const asked = !!w.seen && w.seen.ask.length + w.seen.news.length > 0
  return (
    <div className="worn" style={tint(items)}>
      {w.photo ? (
        <>
          <div className={shown.length ? 'day-pair' : 'day-pair alone'}>
            <button aria-label="Enlarge your photo" onClick={onPhoto}>
              <Photo thumb id={w.photo.thumb} alt="" />
            </button>
            {shown.length > 0 && <Board items={shown} onSee={(g) => go(`garment/${g.id}`)} />}
          </div>
          {to ? (
            <button className="opens" onClick={() => go(to)}>
              {about}
            </button>
          ) : (
            about
          )}
          {w.seen && <LookingAgain w={w} />}
          <Questions w={w} all={all} />
        </>
      ) : to ? (
        <button className="opens" onClick={() => go(to)}>
          {shown.length > 0 && <Board items={shown} />}
          {about}
        </button>
      ) : (
        <>
          {shown.length > 0 && <Board items={shown} onSee={(g) => go(`garment/${g.id}`)} />}
          {about}
        </>
      )}
      <div className="worn-acts">
        {ids.length > 1 && !saved && !asked && (
          <button className="btn main" onClick={save}>
            Save outfit
          </button>
        )}
        {edit}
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

const MANY = 60
/** The items that were meant, and every day with one of them */
function Results({ typed, only, onOnly, wardrobe, h, onDay: open, onClear }: { typed: string; only: string | null; onOnly: (id: string | null) => void; wardrobe: Map<string, Garment>; h: History & { worn: Worn[] }; onDay: (day: string) => void; onClear: () => void }) {
  const [count, setCount] = useState(MANY)
  const { items, days, marked } = findsWorn(typed, h.worn, wardrobe, only)
  const sorted = [...items].sort((a, b) => h.item(b.id).count - h.item(a.id).count)
  if (!items.length && !days.length)
    return (
      <div className="none">
        <p>Nothing matches “{typed}”.</p>
        <button className="btn" onClick={onClear}>
          Clear search
        </button>
      </div>
    )
  const n = new Set(days.map((w) => w.day)).size
  const one = only && marked.has(only) && wardrobe.get(only)
  let month = ''
  return (
    <section className="results" aria-label="Results">
      {sorted.length > 0 && (
        <div className="hits" role="group" aria-label="Items">
          {sorted.slice(0, 30).map((g) => {
            const { count } = h.item(g.id)
            return (
              <button key={g.id} aria-pressed={only === g.id} onClick={() => onOnly(only === g.id ? null : g.id)}>
                <Shot g={g} />
                <b>{title(g)}</b>
                <small>{count ? (count === 1 ? '1 day' : `${count} days`) : 'Not worn yet'}</small>
              </button>
            )
          })}
        </div>
      )}
      <p className="sum" role="status">
        {n ? `${one ? `${title(one)}: worn` : 'Worn'} on ${n === 1 ? '1 day' : `${n} days`}, last ${onDay(days[0].day, h.today)}` : 'You have not recorded this in your diary yet.'}
      </p>
      <div className="day-list">
        {days.slice(0, count).map((w) => {
          const parts = inOrder(w.items.flatMap((id) => wardrobe.get(id) ?? []))
          const first = monthOf(w.day) !== month
          month = monthOf(w.day)
          return [
            first && <h3 key={month}>{monthName(month)}</h3>,
            <button key={w.id} onClick={() => open(w.day)}>
              <Board items={parts.filter(slotOf)} />
              <span>
                <b>{dayName(w.day, h.today)}</b>
                {w.name && <span>{w.name}</span>}
                <small>
                  {parts.map((g, i) => (
                    <Fragment key={g.id}>
                      {i > 0 && ', '}
                      {marked.has(g.id) ? <strong>{title(g)}</strong> : title(g)}
                    </Fragment>
                  ))}
                </small>
              </span>
            </button>,
          ]
        })}
      </div>
      {days.length > count && (
        <button className="btn" onClick={() => setCount(count + MANY)}>
          Show more
        </button>
      )}
    </section>
  )
}
