import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Board, Laid, ground, tint } from './Board'
import { liveGarments, liveOutfits, pastGarments } from './db'
import { looking, place, showDay, useDiary, weekMonth } from './chosenday'
import { Looking, LookingAgain, PhotoButton, Questions, shotsOf } from './DayPhoto'
import { hasAi, useDevice } from './device'
import { Entry } from './Entry'
import { inOrder, key, slotOf } from './match'
import { isHere, title, type Garment, type Outfit, type Worn } from './model'
import { SettingsButton, present } from './Outfits'
import { back, go } from './router'
import { findsWorn } from './search'
import { Seek } from './Lists'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Turning } from './Turning'
import { Arrow, Bar, Find, Photo, TestBadge, useWide } from './ui'
import { Viewer } from './Viewer'
import { Shot } from './Finding'
import { WEEK, daysOf, monthName, monthOf, nextMonth, record, removeWorn, useHistory } from './Wearing'
import { addDays, byWear, dayName, daysBetween, inMonth, likely, longAgo, onDay, wornMost, type History } from './worn'

/**
 * What was worn when: a week with one day below it, or the whole month, with the day beside it where there is room. A search lists days instead. A day that is
 * `opened` from that list has a place of its own in the history, so that Back returns to the list.
 */
export function DiaryScreen({ opened, see }: { opened: boolean; /** The entry whose photo is shown large */ see?: string }) {
  const all = useStored(liveGarments)
  /** A day shows what was worn, whatever became of it since. */
  const past = useStored(pastGarments)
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
  /** The day that something else is added to */
  const [more, setMore] = useState<string | null>(null)
  const that = useRef<HTMLElement>(null)
  const [find, setFind] = useState(looking.find)
  const [only, setOnly] = useState(looking.only)
  const [finding, setFinding] = useState(!!looking.find.trim())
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

  const loaded = !!all && !!past && !!outfits && !!h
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

  if (!all || !past || !outfits || !h) return <Waiting title="Diary" />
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

  const byId = new Map(past.map((g) => [g.id, g]))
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
        style={items.length ? tint(items) : undefined}
        onClick={() => (showDay(d), setTaps(taps + 1))}
      >
        <em>{+d.slice(8)}</em>
        {items.length > 0 && <Board items={items} />}
        {list.length > 1 && <small>+{list.length - 1}</small>}
      </button>
    )
  }
  const adding = more === day && !here.some(isLooking)
  const there = here.map((w) => key(w.items))
  const others = here.length ? outfits.filter((o) => !there.includes(key(present(o, all).map((g) => g.id)))) : outfits
  const picks = here.length && !adding ? [] : day === today ? toWear(others, all, h) : wornThen(others, all, h.worn, day)
  const [most, long] = [wornMost(all, h), longAgo(all, h)]

  const large = see ? h.worn.find((w) => w.id === see && w.photo) : undefined
  const pageNow = opened ? 'diary/day' : 'diary'
  const shownMonth = weekly ? weekMonth(week, today) : month
  const back_to = opened && !typed && !!looking.find.trim()

  return (
    <>
      {large && <Viewer shots={shotsOf(large, of(large))} start={0} onClose={() => back(pageNow)} />}
      <header className="bar lists mon">
        {/* The arrows stand over the calendar that they turn. */}
        <div className="mon-when">
          {typed ? (
            <h1>Diary</h1>
          ) : (
            <h1 className={monthName(shownMonth).length > 12 ? 'long' : undefined}>
              <button className="month-name" aria-expanded={year !== null} onClick={() => (weekly ? setWhole(true) : setYear(year === null ? +month.slice(0, 4) : null))}>
                {year ?? monthName(shownMonth).replace(/ \d+$/, '')}
                {year === null && <small> {shownMonth.slice(0, 4)}</small>}
                <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
                  <path d="m6 9.500 6 6 6-6" />
                </svg>
              </button>
            </h1>
          )}
          <span className="space" />
          {typed ? null : weekly ? (
            <>
              <Arrow label="Week before" onClick={() => turnWeek(-1)} />
              <Arrow next label="Week after" onClick={() => turnWeek(1)} />
            </>
          ) : year !== null ? (
            <>
              <Arrow label="Year before" onClick={() => setYear(year - 1)} />
              <Arrow next label="Year after" onClick={() => setYear(year + 1)} />
            </>
          ) : (
            <>
              <Arrow label="Month before" onClick={() => turn(nextMonth(month, -1))} />
              <Arrow next label="Month after" onClick={() => turn(nextMonth(month, 1))} />
            </>
          )}
        </div>
        <span className="space" />
        <TestBadge />
        <Seek find={{ open: finding, toggle: () => (finding && find.trim() && search(''), setFinding(!finding)) }} />
      </header>
      <main className="diary" aria-label="Diary">
        {(finding || back_to) && (
          <div className="diary-find">
            {finding && <Find label="Search what you wore" focus={!opened} value={field} onChange={search} />}
            {back_to && (
              <button className="back-to" onClick={() => back('diary')}>
                <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
                  <path d="m14.500 5-7 7 7 7" />
                </svg>
                <span>Back to “{looking.find.trim()}”</span>
              </button>
            )}
          </div>
        )}
        {typed ? (
          <Results
            key={typed}
            typed={typed}
            only={only}
            onOnly={(id) => setOnly((looking.only = id))}
            wardrobe={new Map(past.filter((g) => isHere(g) || h.item(g.id).count).map((g) => [g.id, g]))}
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
          {weekly ? (
            <Turning
              name={(by) => addDays(week, by * 7)}
              before
              after
              onTurn={turnWeek}
              page={(by) => (
                <div className="cal">
                  {WEEK}
                  {Array.from({ length: 7 }, (_, i) => dayButton(addDays(week, by * 7 + i)))}
                </div>
              )}
            />
          ) : year !== null ? (
            <div className="months">
              {Array.from({ length: 12 }, (_, i) => {
                const m = `${year}-${String(i + 1).padStart(2, '0')}`
                const n = [...days.keys()].filter((d) => monthOf(d) === m).length
                const later = m > monthOf(today)
                return (
                  <button key={m} aria-pressed={m === month} aria-label={`${monthName(m)}${n ? `, ${n === 1 ? '1 day' : `${n} days`}` : ''}`} onClick={() => (turn(m), setYear(null))}>
                    {monthName(m).slice(0, 3)}
                    <small>{later ? '' : n ? (n === 1 ? '1 day' : `${n} days`) : '–'}</small>
                  </button>
                )
              })}
            </div>
          ) : (
            <Turning
              name={(by) => nextMonth(month, by)}
              before
              after
              onTurn={(by) => turn(nextMonth(month, by))}
              page={(by) => (
                <div className="cal">
                  {WEEK}
                  {weeksOf(nextMonth(month, by)).map(dayButton)}
                </div>
              )}
            />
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
              {here.map((w, i) =>
                isLooking(w) && !w.items.length ? (
                  <Looking key={w.id} w={w} />
                ) : (
                  <Entry
                    key={w.id}
                    items={of(w)}
                    gone={w.items.length - of(w).length}
                    name={w.name}
                    outfits={outfits}
                    all={all}
                    photo={
                      w.photo && (
                        <button aria-label="Enlarge your photo" onClick={() => go(`${pageNow}/see/${w.id}`)}>
                          <Photo thumb id={w.photo.thumb} alt="" />
                        </button>
                      )
                    }
                    more={
                      <>
                        {w.seen && <LookingAgain w={w} />}
                        <Questions w={w} all={all} />
                      </>
                    }
                    asked={!!w.seen && w.seen.ask.length + w.seen.news.length > 0}
                    onEdit={() => go(`worn/${w.id}`)}
                    onAdd={i === here.length - 1 && !adding && !here.some(isLooking) ? () => setMore(day) : undefined}
                    onDelete={() => removeWorn(w)}
                  />
                ),
              )}
            </>
          ) : null}
          {(!here.length || adding) && (
            <div className="empty-day">
              {here.length > 0 && <h3>What else did you wear?</h3>}
              {ai && <PhotoButton day={day} today={day === today} />}
              <button className="add-way" style={ground('rose')} onClick={() => go(`create/worn/${day}`)}>
                <Hanger />
                <b>{day === today ? 'Choose what you wear' : 'Choose what you wore'}</b>
                <small>Items from your wardrobe</small>
              </button>
              {picks.length > 0 && (
                <>
                  <OrOutfit onAll={() => go(`create/outfits/${day}`)} />
                  <div className="picks">
                    {picks.map((o) => (
                      <button key={o.id} onClick={() => (setMore(null), record(present(o, all).map((g) => g.id), o.name, day))}>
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
            <p className="fact">
              <b>{inMonth(all, h)}</b>
              of your {all.length === 1 ? '1 item' : `${all.length} items`} {inMonth(all, h) === 1 ? 'was' : 'were'} worn in the last 30 days.
            </p>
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

/** Above a few of the saved outfits. All of them have a page of their own, where several can be chosen. */
export const OrOutfit = ({ onAll }: { onAll: () => void }) => (
  <div className="or-outfit">
    <p>Or one of your outfits</p>
    <button onClick={onAll}>See all</button>
  </div>
)

export const Hanger = () => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    <path d="M12 9.500V8.300c0-.7.4-1 1-1.400a2.100 2.100 0 1 0-3-2M12 9.500 3.300 15.700c-1 .8-.5 2.300.8 2.300h15.800c1.300 0 1.800-1.500.8-2.300Z" />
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

/** Every day of the month, and those of its first week before it */
const weeksOf = (month: string) => {
  const days = daysOf(month)
  const before = days.findIndex(Boolean)
  return [...Array.from({ length: before }, (_, i) => addDays(`${month}-01`, i - before)), ...days.filter((d) => d !== null)]
}

const isLooking = (w: Worn) => !!w.photo && !!w.seen && w.seen.state !== 'ready'

function Shelf({ name, items, say }: { name: string; items: Garment[]; say: (g: Garment) => string }) {
  return (
    <section className="shelf" aria-label={name}>
      <h2>{name}</h2>
      <div className="side-row">
        {items.map((g) => (
          <button key={g.id} onClick={() => go(`garment/${g.id}`)}>
            <Laid g={g} />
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
