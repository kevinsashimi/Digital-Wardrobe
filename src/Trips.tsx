// Planning what to wear and to pack for a trip. A day is filled in like one in the diary, with the same pages and cards.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AddButton } from './AddButton'
import { ask } from './ask'
import { Board, Dots, Piece, ground, groundOfTrip, tint } from './Board'
import { openTripOn, placeInTrip, scrolledInTrip } from './chosenday'
import { ItemList, listed } from './DayEdit'
import { shotsOf } from './DayPhoto'
import { addLooks, addTrip, changeTrip, db, deleteTrip, lastOthers, liveGarments, liveOutfits, liveTrips, tripsMade, type TripPlan } from './db'
import { Hanger, OrOutfit } from './Diary'
import { EVENT_ICON, Line, RAIN, SKY_ICON } from './icons'
import { Bin, NotHere, Plus, useAsOutfit } from './Entry'
import { SKIES, type EventName, type Sky } from './events'
import { Keep, missingText, swap } from './Idea'
import { inOrder, key, slotOf, type Idea } from './match'
import { useProfile } from './mine'
import { title, type Garment, type Look, type Outfit, type Trip } from './model'
import { present } from './Outfits'
import { TooStrict } from './Profile'
import { back, go, goInstead } from './router'
import { Sheet } from './Sheet'
import { useStored } from './store'
import { tasteOf, tooStrict, type Taste } from './taste'
import { useToday } from './today'
import { ACTS, ACT_NAMES, OTHERS, actOf, daysOfTrip, ideasFor, moveLooks, nameOfTrip, nextAct, packing, planAll, planOf, skyOf, spanOf, weekday, type ActName } from './trips'
import { Waiting } from './Trouble'
import { Turning } from './Turning'
import { Arrow, Bar, Chance, Spark, TestBadge, Tick, explain, toggle } from './ui'
import { useUnsaved } from './unsaved'
import { Viewer } from './Viewer'
import { WEEK, askDay, daysOf, monthName, monthOf, nextMonth } from './Wearing'
import { dateOf, dayName, daysBetween } from './worn'

const same = (e: EventName) => EVENT_ICON[e]
const ICON: Record<ActName, ReactNode> = {
  travel: same('travel'),
  sightseeing: <><path d="M4 8h3.500l1.500-2.500h6L16.500 8H20v11H4Z" /><circle cx="12" cy="13" r="3.500" /></>,
  beach: same('beach'),
  hiking: same('outdoors'),
  work: same('office'),
  shopping: <path d="M5 8h14l-1 12H6ZM9 8V6.500a3 3 0 0 1 6 0V8" />,
  dinner: same('dinner'),
  nightout: same('party'),
  outdoors: <path d="M12 3 6 12h3l-4 6h14l-4-6h3ZM12 18v3" />,
  themepark: <><circle cx="12" cy="10.500" r="7" /><path d="M12 3.500v14M5 10.500h14M7 15.500 17 5.500M7 5.500l10 10M9 21l3-6 3 6" /></>,
  sport: <path d="M7 8v8M17 8v8M4 10v4M20 10v4M7 12h10" />,
  relaxing: <path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5ZM16 10h2a2.500 2.500 0 0 1 0 5h-2M8 3.500v2M12 3.500v2" />,
  worship: <path d="M4 20h16M6 20v-8l6-5 6 5v8M12 7V3.500M10.500 5h3M10 20v-4.500h4V20" />,
  celebration: same('wedding'),
}
const ActIcon = ({ act }: { act: ActName }) => <Line>{ICON[act]}</Line>

// --- All trips -----------------------------------------------------------------------------------------

export function TripsScreen() {
  const trips = useStored(liveTrips)
  const all = useStored(liveGarments)
  const made = useStored(tripsMade)
  const today = useToday()
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [])
  if (!trips || !all || !made) return <Waiting title="Trips" />
  const next = trips.filter((t) => t.to >= today)
  const before = trips.filter((t) => t.to < today).reverse()
  return (
    <>
      <header className="bar lists mon">
        <h1>Trips</h1>
        <span className="space" />
        <TestBadge />
      </header>
      <main className="trips">
        <AddButton label="Plan a trip" onClick={() => go('trip/new')} />
        {!trips.length && <p className="saved">Say when you go and what the weather is like. The app suggests an outfit for each day and makes your packing list.</p>}
        {next.length > 0 && (
          <div className="tags-of-trips">
            {next.map((t) => (
              <TripTag key={t.id} t={t} all={all} today={today} made={made.get(t.id) ?? 0} />
            ))}
          </div>
        )}
        {before.length > 0 && (
          <section aria-label="Before">
            <h2>Before</h2>
            <ul className="past-trips">
              {before.map((t) => (
                <li key={t.id}>
                  <button onClick={() => go(`trip/${t.id}`)}>
                    <b>{nameOfTrip(t)}</b>
                    <small>{about(t, all, today)}</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  )
}
function about(t: Trip, all: Garment[], today: string) {
  const n = packing(t, all).clothes.length
  return `${spanOf(t, today)}${n ? ` · ${n === 1 ? '1 item' : `${n} items`}` : ''}`
}
const byDay = (looks: Look[]) => [...looks].sort((a, b) => a.day.localeCompare(b.day))
const itemsOf = (l: Look, all: Garment[]) => inOrder(l.items.flatMap((id) => all.find((g) => g.id === id && slotOf(g)) ?? []))

const whenAndWeather = (t: Trip, today: string) => `${spanOf(t, today)}, ${SKIES[skyOf(t)].toLowerCase()}${t.rain ? ', may rain' : ''}`

/** A trip as the label on a suitcase */
function TripTag({ t, all, today, made }: { t: Trip; all: Garment[]; today: string; made: number }) {
  const p = packing(t, all)
  const looks = byDay(t.looks).map((l) => itemsOf(l, all)).filter((items) => items.length)
  const open = daysOfTrip(t).filter((d) => !t.looks.some((l) => l.day === d)).length
  const name = nameOfTrip(t)
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length))
  return (
    <button className="trip-tag" style={ground(groundOfTrip(made))} onClick={() => go(`trip/${t.id}`)}>
      <b className={longest > 14 || name.length > 26 ? 'longest' : longest > 8 || name.length > 14 ? 'long' : undefined}>{name}</b>
      <span>{whenAndWeather(t, today)}</span>
      <span className="trip-looks">
        {looks.slice(0, 3).map((items, i) => (
          <span key={i}>
            <Board items={items} />
          </span>
        ))}
        {looks.length < 3 && open > 0 && <em>{open} to plan</em>}
      </span>
      <i className="packed" aria-hidden="true">
        <i style={{ width: `${(p.done / Math.max(1, p.of)) * 100}%` }} />
      </i>
      <small>{p.done ? `${p.done} of ${p.of} packed` : 'Nothing packed yet'}</small>
    </button>
  )
}

// --- When, where and what for --------------------------------------------------------------------------

export function PlanScreen({ id }: { /** None for a new trip */ id?: string }) {
  const trip = useStored(async () => (id ? ((await db.trips.get(id)) ?? null) : null), [id])
  const others = useStored(lastOthers)
  const profile = useProfile()
  const leave = () => back(id && trip && !trip.deleted ? `trip/${id}` : 'trips')
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [])
  const heading = id ? 'Edit Trip' : 'Plan a Trip'
  if (trip === undefined || others === undefined || !profile) return <Waiting title={heading} onBack={leave} />
  if (id && (!trip || trip.deleted)) return <Gone title={heading} onBack={leave} />
  return <PlanForm trip={trip} others={others ?? OTHERS} sky={profile.climate === 'hot' ? 'hot' : 'warm'} onBack={leave} />
}
const Gone = ({ title, onBack }: { title: string; onBack: () => void }) => (
  <>
    <Bar title={title} onBack={onBack} />
    <main className="done">
      <p>This trip was deleted.</p>
    </main>
  </>
)

function PlanForm({ trip, others, sky, onBack }: { trip: Trip | null; others: string[]; sky: Sky; onBack: () => void }) {
  const today = useToday()
  const [plan, setPlan] = useState({ name: trip?.name ?? '', from: trip?.from ?? null, to: trip?.to ?? null, sky: trip ? skyOf(trip) : sky, rain: trip?.rain ?? false, acts: trip?.acts ?? [] } as Omit<TripPlan, 'from' | 'to'> & { from: string | null; to: string | null })
  const change = (part: Partial<typeof plan>) => setPlan({ ...plan, ...part })
  const [start] = useState(JSON.stringify(plan))
  /** A trip that has begun already keeps its days. */
  const first = trip && trip.from < today ? trip.from : today
  const [month, setMonth] = useState(monthOf(trip?.from ?? today))
  const named = !!plan.name.trim()
  const dated = !!plan.from && !!plan.to
  const ready = named && dated
  const days = dated ? daysBetween(plan.from!, plan.to!) + 1 : 0
  const made = useRef<string | null>(null)
  const busy = useRef(false)

  async function save(): Promise<boolean> {
    if (!named || !plan.from || !plan.to || busy.current) return false
    busy.current = true
    try {
      const what: TripPlan = { ...plan, name: plan.name.trim(), from: plan.from, to: plan.to }
      if (!trip) made.current = await addTrip(what, others)
      else {
        const { looks, lost } = moveLooks(trip, what.from, what.to)
        if (lost && !(await ask({ title: lost === 1 ? 'Take 1 outfit out of this trip?' : `Take ${lost} outfits out of this trip?`, text: `${lost === 1 ? 'Its day is' : 'Their days are'} not part of the new dates. Your items and outfits stay as they are.`, yes: 'Take out', danger: true }))) return false
        await changeTrip(trip.id, (t) => void Object.assign(t, what, { looks }))
      }
      return true
    } catch (e) {
      await ask({ title: 'This could not be saved', text: explain(e), yes: 'OK', only: true })
      return false
    } finally {
      busy.current = false
    }
  }
  const release = useUnsaved({ changed: ready && JSON.stringify(plan) !== start, save, drop: () => {} })

  return (
    <>
      <Bar title={trip ? 'Edit Trip' : 'Plan a Trip'} onBack={onBack} />
      <main className="trip-plan">
        <label className="field">
          Name of your trip
          <input value={plan.name} maxLength={40} placeholder="For example, Penang" autoComplete="off" onChange={(e) => change({ name: e.target.value })} />
        </label>
        <section aria-label="When?">
          <h2>When?</h2>
          <div className="month">
            <h3>{monthName(month)}</h3>
            <Arrow label="Month before" disabled={month <= monthOf(first)} onClick={() => setMonth(nextMonth(month, -1))} />
            <Arrow next label="Month after" onClick={() => setMonth(nextMonth(month, 1))} />
          </div>
          <Turning
            name={(by) => nextMonth(month, by)}
            before={month > monthOf(first)}
            after
            onTurn={(by) => setMonth(nextMonth(month, by))}
            page={(by) => (
              <div className="span-days">
                {WEEK}
                {daysOf(nextMonth(month, by)).map((d, i) => {
                  if (!d) return <b key={i} />
                  const { from, to } = plan
                  const end = to ?? from
                  const inside = !!from && d >= from && d <= end!
                  return (
                    <button
                      key={d}
                      disabled={d < first}
                      className={[inside && 'inside', d === from && 'first', d === end && 'last'].filter(Boolean).join(' ') || undefined}
                      aria-pressed={inside}
                      aria-label={dayName(d, today)}
                      onClick={() => change(from && !to && d >= from ? { to: d } : { from: d, to: null })}
                    >
                      {+d.slice(8)}
                    </button>
                  )
                })}
              </div>
            )}
          />
        </section>
        <section aria-label="Weather">
          <h2>What is the weather like?</h2>
          <div className="skies" role="group" aria-label="Weather">
            {(Object.keys(SKIES) as Sky[]).map((s) => (
              <button key={s} data-sky={s} aria-pressed={plan.sky === s} onClick={() => change({ sky: s })}>
                <Line>{SKY_ICON[s]}</Line>
                {SKIES[s]}
              </button>
            ))}
          </div>
          <div className="also">
            <button aria-pressed={plan.rain} onClick={() => change({ rain: !plan.rain })}>
              <Line>{RAIN}</Line>
              It may rain
            </button>
          </div>
        </section>
        <section aria-label="What will you do there?">
          <h2>What will you do there?</h2>
          {/* The days of the journey are known from the dates. */}
          <Acts some on={plan.acts} without={['travel']} onTap={(a) => change({ acts: toggle(plan.acts, a) })} />
        </section>
        {trip && (
          <button
            className="btn danger"
            onClick={async () => {
              if (!(await ask({ title: `Delete ${nameOfTrip(trip)}?`, text: 'Its outfits and packing list are deleted too. Your items and saved outfits stay as they are.', yes: 'Delete', danger: true }))) return
              await deleteTrip(trip.id)
              release()
              back('trips')
            }}
          >
            Delete trip
          </button>
        )}
      </main>
      <div className="match-foot">
        <button
          className="btn main"
          disabled={!ready}
          onClick={async () => {
            if (!(await save())) return
            release()
            if (trip) onBack()
            else goInstead(`trip/${made.current}`)
          }}
        >
          {!named && !dated ? 'Add a name and your dates' : !named ? 'Add a name' : !dated ? 'Choose your dates' : trip ? 'Save' : `Plan ${days === 1 ? '1 day' : `${days} days`}`}
        </button>
      </div>
    </>
  )
}

/** What can be done on a trip. With `some`, the rare ones come after a tap. */
function Acts({ on, some = false, without = [], onTap }: { on: readonly string[]; some?: boolean; without?: ActName[]; onTap: (a: ActName) => void }) {
  const [more, setMore] = useState(!some)
  const all = ACT_NAMES.filter((a) => !without.includes(a))
  const shown = more ? all : all.filter((a) => !('rare' in ACTS[a]) || on.includes(a))
  return (
    <div className="pills all acts">
      {shown.map((a) => (
        <button key={a} aria-pressed={on.includes(a)} onClick={() => onTap(a)}>
          <ActIcon act={a} />
          {ACTS[a].label}
        </button>
      ))}
      {shown.length < all.length && (
        <button className="more" onClick={() => setMore(true)}>
          More
        </button>
      )}
    </div>
  )
}

// --- One trip ------------------------------------------------------------------------------------------

export function TripScreen({ id, part }: { id: string; /** "pack" for the packing list */ part?: string }) {
  const trip = useStored(async () => (await db.trips.get(id)) ?? null, [id])
  const all = useStored(liveGarments)
  const made = useStored(tripsMade)
  const today = useToday()
  const leave = () => back('trips')
  const packs = part === 'pack'
  const loaded = !!trip && !!all && !!made
  useLayoutEffect(() => {
    if (!loaded) return
    scrollTo(0, packs ? 0 : (placeInTrip(id)?.y ?? 0))
    if (packs) return
    const keep = () => scrolledInTrip(id, scrollY)
    addEventListener('scroll', keep, { passive: true })
    return () => removeEventListener('scroll', keep)
  }, [loaded, id, packs])
  if (trip === undefined || !all || !made) return <Waiting title="" onBack={leave} />
  if (!trip || trip.deleted) return <Gone title="Trip" onBack={leave} />
  const p = packing(trip, all)
  return (
    <>
      <header className="trip-head" style={ground(groundOfTrip(made.get(id) ?? 0))}>
        <div>
          <button className="round" aria-label="Back" onClick={leave}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m14.5 5-7 7 7 7" />
            </svg>
          </button>
          <button className="btn glass" aria-label="Edit trip" onClick={() => go(`trip/${id}/edit`)}>
            Edit
          </button>
        </div>
        <h1 className={nameOfTrip(trip).length > 12 ? 'long' : undefined}>{nameOfTrip(trip)}</h1>
        <p>{whenAndWeather(trip, today)}</p>
      </header>
      <main className={packs ? 'trip packing' : 'trip'}>
        <div className="halves" role="group" aria-label="What to show">
          <button aria-pressed={!packs} onClick={() => back(`trip/${id}`)}>
            Outfits
          </button>
          <button aria-pressed={packs} onClick={() => go(`trip/${id}/pack`)}>
            Suitcase {p.done}/{p.of}
          </button>
        </div>
        {packs ? <Packing trip={trip} list={p} /> : <Days trip={trip} all={all} today={today} />}
      </main>
    </>
  )
}

/** What is open for a day: everything that can be done there, or an idea at once */
interface Filling {
  day: string
  act: ActName | null
  /** Something is planned already, or the owner did not ask for an idea */
  way: 'add' | 'choose' | 'idea'
}

function Days({ trip, all, today }: { trip: Trip; all: Garment[]; today: string }) {
  const outfits = useStored(liveOutfits)
  const profile = useProfile()
  const days = daysOfTrip(trip)
  const row = useRef<HTMLDivElement>(null)
  const was = placeInTrip(trip.id)?.day
  /** The day that comes into view, when it opens and when something was added */
  const [to, setTo] = useState({ day: was && days.includes(was) ? was : days.includes(today) ? today : days[0], soft: false })
  const [filling, setFilling] = useState<Filling | null>(null)
  const [busy, setBusy] = useState(false)
  const ready = !!outfits && !!profile
  useLayoutEffect(() => {
    const cards = row.current?.querySelectorAll<HTMLElement>(`[data-day="${to.day}"]`)
    const card = cards?.[to.soft ? cards.length - 1 : 0]
    if (row.current && card) row.current.scrollTo({ left: card.offsetLeft - (row.current.firstElementChild as HTMLElement).offsetLeft, behavior: to.soft ? 'smooth' : 'auto' })
  }, [to, ready])
  if (!ready) return null

  const taste = tasteOf(profile, { event: true })
  const open = days.filter((d) => !trip.looks.some((l) => l.day === d))
  /** Leaves for a page of its own, and comes back to this day */
  const leaveFor = (day: string, path: string) => (openTripOn(trip.id, day), go(path))
  const put = (day: string, items: string[], act: ActName | null) =>
    addLooks(trip.id, [{ day, items, act }]).then(() => {
      setFilling(null)
      openTripOn(trip.id, day)
      setTo({ day, soft: true })
    })

  async function suggestAll() {
    setBusy(true)
    // It takes a moment, so the button says so first.
    await new Promise((r) => setTimeout(r, 60))
    const looks = planAll(trip, all, taste, Math.floor(Math.random() * 1e6), profile!.work)
    if (looks.length) await addLooks(trip.id, looks)
    else await ask({ title: 'There are no outfits to suggest yet', text: tooStrict(all, taste) ? 'Your profile leaves out all the items that could be used.' : 'Add at least a top, a bottom and a pair of shoes to your wardrobe.', yes: 'OK', only: true })
    setBusy(false)
  }

  return (
    <>
      <div ref={row} className="trip-days">
        {days.flatMap((d) => {
          const looks = trip.looks.filter((l) => l.day === d)
          if (!looks.length)
            return (
              <section key={d} className="trip-day open" data-day={d} aria-label={dayName(d, today)}>
                <h2>{shortDay(d)}</h2>
                <p>Nothing planned yet</p>
                <div>
                  <button className="btn main" onClick={() => setFilling({ day: d, act: nextAct(trip, d) ?? 'sightseeing', way: 'idea' })}>
                    Suggest an outfit
                  </button>
                  <button className="btn glass" onClick={() => setFilling({ day: d, act: null, way: 'choose' })}>
                    Choose myself
                  </button>
                </div>
              </section>
            )
          return looks.map((l, i) => (
            <LookCard key={l.id} trip={trip} l={l} all={all} outfits={outfits} today={today} leaveFor={(path) => leaveFor(d, path)} onAdd={i === looks.length - 1 ? () => setFilling({ day: d, act: null, way: 'add' }) : undefined} />
          ))
        })}
      </div>
      {open.length > 1 && (
        <button className="btn trip-all" disabled={busy} onClick={suggestAll}>
          <Spark />
          {busy ? 'Choosing outfits' : open.length === days.length ? 'Suggest outfits for all days' : `Suggest outfits for the other ${open.length} days`}
        </button>
      )}
      {filling && (
        <Sheet label={dayName(filling.day, today)} className="fill" onClose={() => setFilling(null)}>
          <Fill trip={trip} filling={filling} all={all} outfits={outfits} taste={taste} today={today} leaveFor={(path) => leaveFor(filling.day, path)} onWay={setFilling} onPut={(items, act) => put(filling.day, items, act)} />
        </Sheet>
      )}
    </>
  )
}
const shortDay = (d: string) => `${weekday(d)} ${+d.slice(8)}`

/** One outfit of a day */
function LookCard({ trip, l, all, outfits, today, leaveFor, onAdd }: { trip: Trip; l: Look; all: Garment[]; outfits: Outfit[]; today: string; leaveFor: (path: string) => void; onAdd?: () => void }) {
  const items = listed(all, l.items)
  const act = actOf(l.act)
  const { shown, ids, lost, saved, to, name, save } = useAsOutfit({ items, label: act?.saved, outfits, all })
  return (
    <section className="trip-day" data-day={l.day} style={tint(items)} aria-label={dayName(l.day, today)}>
      <h2>{shortDay(l.day)}</h2>
      {act && (
        <em className="for-act">
          <ActIcon act={act.name} />
          {act.label}
        </em>
      )}
      {shown.length > 0 &&
        (to ? (
          <button className="opens" aria-label={name || title(items[0])} onClick={() => leaveFor(to)}>
            <Board items={shown} />
          </button>
        ) : (
          <Board items={shown} fixed={lost} onSee={(g) => leaveFor(`garment/${g.id}`)} />
        ))}
      {saved ? (
        <b>{name}</b>
      ) : (
        ids.length > 1 && (
          <button className="link" onClick={save}>
            Save outfit
          </button>
        )
      )}
      <NotHere items={items} gone={l.items.length - items.length} />
      <div className="worn-acts">
        <button className="btn glass" onClick={() => leaveFor(`look/${trip.id}/${l.id}`)}>
          Change
        </button>
        {onAdd && (
          <button className="btn glass" onClick={onAdd}>
            <Plus />
            Add
          </button>
        )}
      </div>
      <Bin
        onClick={async () => {
          if (await ask({ title: 'Delete this from your trip?', text: 'Your items and outfits stay as they are.', yes: 'Delete', danger: true })) await changeTrip(trip.id, (t) => void (t.looks = t.looks.filter((x) => x.id !== l.id)))
        }}
      />
    </section>
  )
}

/** The window in which a day gets an outfit */
function Fill({ trip, filling: { day, act, way }, all, outfits, taste, today, leaveFor, onWay, onPut }: { trip: Trip; filling: Filling; all: Garment[]; outfits: Outfit[]; taste: Taste; today: string; leaveFor: (path: string) => void; onWay: (f: Filling) => void; onPut: (items: string[], act: ActName | null) => void }) {
  if (way === 'idea' && act) return <DayIdea key={act} trip={trip} day={day} act={act} all={all} outfits={outfits} taste={taste} onAct={(a) => onWay({ day, act: a, way })} onWear={(items) => onPut(items, act)} />
  const there = trip.looks.filter((l) => l.day === day).map((l) => key(l.items))
  const picks = outfits.filter((o) => present(o, all).length && !there.includes(key(present(o, all).map((g) => g.id)))).sort((a, b) => Number(b.favourite) - Number(a.favourite) || b.created - a.created)
  return (
    <>
      <h2>{way === 'add' ? 'What else will you wear?' : 'What will you wear?'}</h2>
      <p>{dayName(day, today)}</p>
      {way === 'add' && (
        <button className="add-way" style={ground('sky')} onClick={() => onWay({ day, act: nextAct(trip, day) ?? 'dinner', way: 'idea' })}>
          <Spark />
          <b>Suggest an outfit</b>
          <small>For what you do that day</small>
        </button>
      )}
      <button className="add-way" style={ground('rose')} onClick={() => leaveFor(`create/worn/${day}/${trip.id}`)}>
        <Hanger />
        <b>Choose items</b>
        <small>From your wardrobe</small>
      </button>
      {picks.length > 0 && (
        <>
          <OrOutfit onAll={() => leaveFor(`create/outfits/${day}/${trip.id}`)} />
          <div className="picks">
            {picks.slice(0, 5).map((o) => (
              <button key={o.id} onClick={() => onPut(present(o, all).map((g) => g.id), nextAct(trip, day))}>
                <Board items={present(o, all)} />
                <b>{o.name}</b>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}

/** As "An idea for today" on the page of outfits, for what is done on this day */
function DayIdea({ trip, day, act, all, outfits, taste, onAct, onWear }: { trip: Trip; day: string; act: ActName; all: Garment[]; outfits: Outfit[]; taste: Taste; onAct: (a: ActName) => void; onWear: (items: string[]) => void }) {
  const { work } = useProfile() ?? {}
  const plan = planOf(trip, act, work)
  const find = (skip: string[]) => ideasFor(trip, act, all, taste, { seed: Math.floor(Math.random() * 1e6), skip, work })[0] as Idea | undefined
  const [now, setNow] = useState(() => ({ idea: find([]), seen: [] as string[], fresh: undefined as string | undefined }))
  const { idea } = now
  const worn = useRef(false)
  const others = ACT_NAMES.filter((a) => a !== act)
  return (
    <section className="idea" style={idea && tint(idea.items)} aria-label="An idea">
      <h2>An idea for {weekday(day)}</h2>
      {idea && (
        <p className="why">
          <Dots items={idea.items} />
          <span>
            {idea.why}
            {idea.note && <small>{idea.note}</small>}
            {missingText(idea) && <small>{missingText(idea)}</small>}
          </span>
        </p>
      )}
      <div className="pills" role="group" aria-label="What is it for?">
        {[act, ...others].map((a) => (
          <button key={a} aria-pressed={a === act} onClick={() => a !== act && onAct(a)}>
            {ACTS[a].label}
          </button>
        ))}
      </div>
      {idea ? (
        <>
          <Board
            items={idea.items}
            fresh={now.fresh}
            onSwap={(out) => {
              const next = swap(idea, out, all, plan, taste)
              if (next) setNow({ ...now, idea: next, fresh: next.items.find((x) => !idea.items.includes(x))?.id })
            }}
          />
          <div className="trio">
            <button
              className="btn"
              onClick={() => {
                const seen = [...now.seen, key(idea.items.map((g) => g.id))]
                // When all were shown, it begins again.
                const next = find(seen)
                setNow({ idea: next ?? find([]) ?? idea, seen: next ? seen : [], fresh: undefined })
              }}
            >
              <Chance />
              Another
            </button>
            <Keep idea={idea} outfits={outfits} event={ACTS[act].saved} />
            <button
              className="btn main"
              onClick={() => {
                if (worn.current) return
                worn.current = true
                onWear(idea.items.map((g) => g.id))
              }}
            >
              <Tick />
              Wear this
            </button>
          </div>
        </>
      ) : tooStrict(all, taste) ? (
        <TooStrict />
      ) : (
        <p>Add at least a top, a bottom and a pair of shoes that could suit this. Ideas then appear here.</p>
      )}
    </section>
  )
}

// --- The packing list ----------------------------------------------------------------------------------

function Packing({ trip, list }: { trip: Trip; list: ReturnType<typeof packing> }) {
  const [typed, setTyped] = useState('')
  // In more than a week there are two of some weekdays.
  const long = daysOfTrip(trip).length > 7
  const short = (d: string) => dateOf(d).toLocaleDateString('en-GB', { weekday: 'short', ...(long && { day: 'numeric' }) })
  const tick = (name: string) =>
    changeTrip(trip.id, (t) => {
      const there = t.others.find((x) => x.name === name)
      if (there) there.packed = !there.packed
    })
  function add() {
    const name = typed.trim().replace(/\s+/g, ' ')
    if (!name) return
    setTyped('')
    void changeTrip(trip.id, (t) => {
      if (!t.others.some((o) => o.name.toLowerCase() === name.toLowerCase())) t.others.push({ name, packed: false })
    })
  }
  return (
    <>
      <section className="case" aria-label="Your suitcase">
        <h2>
          Your suitcase{' '}
          <span>
            {list.done} of {list.of}
          </span>
        </h2>
        {!list.clothes.length && <p>What you plan to wear appears here by itself.</p>}
        <ul>
          {list.clothes.map(({ g, days }) => (
            <li key={g.id}>
              <button aria-pressed={trip.packed.includes(g.id)} aria-label={`${title(g)}, ${days.map(short).join(', ')}`} onClick={() => changeTrip(trip.id, (t) => void (t.packed = toggle(t.packed, g.id)))}>
                <Piece g={g} />
                <Tick />
              </button>
            </li>
          ))}
          {trip.others.map((o) => (
            <li key={`other ${o.name}`}>
              <button aria-pressed={o.packed} onClick={() => tick(o.name)}>
                {o.name}
                <Tick />
              </button>
              <button className="case-x" aria-label={`Remove ${o.name}`} onClick={() => changeTrip(trip.id, (t) => void (t.others = t.others.filter((x) => x.name !== o.name)))}>
                <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
                  <path d="m7 7 10 10M17 7 7 17" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
        <form
          className="pack-add"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <input value={typed} maxLength={60} placeholder="Add something else" aria-label="Add something else" autoComplete="off" enterKeyHint="done" onChange={(e) => setTyped(e.target.value)} />
          <button className="btn" disabled={!typed.trim()}>
            Add
          </button>
        </form>
      </section>
      <p className="saved">Things you add yourself, such as your passport, are kept for your next trip.</p>
    </>
  )
}

// --- Changing one planned outfit -----------------------------------------------------------------------

const TITLE = 'What You’ll Wear'

/** Like the page for changing a day of the diary */
export function LookScreen({ id, look, see }: { id: string; look: string; /** The item that is shown large */ see?: string }) {
  const trip = useStored(async () => (await db.trips.get(id)) ?? null, [id])
  const all = useStored(liveGarments)
  const today = useToday()
  /** Only what the owner has changed */
  const [items, setItems] = useState<string[] | null>(null)
  const [act, setAct] = useState<ActName | null>(null)
  const [day, setDay] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [])
  const leave = () => back(`trip/${id}`)
  const l = trip && !trip.deleted ? trip.looks.find((x) => x.id === look) : undefined
  const on = items ?? l?.items ?? []
  const changed = !!l && on.length > 0 && ((items !== null && key(items) !== key(l.items)) || (act !== null && act !== l.act) || (day !== null && day !== l.day))
  async function save(): Promise<boolean> {
    try {
      await changeTrip(id, (t) => {
        const there = t.looks.find((x) => x.id === look)
        if (!there) return
        Object.assign(there, { items: on, act: act ?? there.act })
        // On another day it comes after what is there already.
        if (day && day !== there.day) t.looks = [...t.looks.filter((x) => x !== there), { ...there, day }]
      })
      if (day) openTripOn(id, day)
      return true
    } catch (e) {
      await ask({ title: 'This could not be saved', text: explain(e), yes: 'OK', only: true })
      return false
    }
  }
  const release = useUnsaved({ changed, save, drop: () => {} })

  if (trip === undefined || !all) return <Waiting title={TITLE} onBack={leave} />
  if (!l)
    return (
      <>
        <Bar title={TITLE} onBack={leave} />
        <main className="done">
          <p>This is no longer in your trip.</p>
        </main>
      </>
    )
  const page = `look/${id}/${look}`
  const shown = listed(all, on)
  const first = shown.findIndex((g) => g.id === see)
  const now = actOf(act ?? l.act)
  return (
    <>
      {see && first >= 0 && <Viewer shots={shotsOf({}, shown)} start={first} onClose={() => back(page)} />}
      <Bar title={TITLE} onBack={leave}>
        <button
          className="link"
          disabled={!on.length}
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
        <ItemList on={on} all={all} onChange={setItems} onSee={(g) => go(`${page}/${g.id}`)} say="Tap everything you want to wear." />
        <section aria-label="What is it for?">
          <h2>What is it for?</h2>
          <p className="day-date">
            <span>{now?.label ?? 'Not set'}</span>
            <button className="link" aria-label="Change what it is for" onClick={() => setAsking(true)}>
              Change
            </button>
          </p>
        </section>
        {trip!.from !== trip!.to && (
          <section aria-label="Date">
            <h2>Date</h2>
            <p className="day-date">
              <span>{dayName(day ?? l.day, today)}</span>
              <button
                className="link"
                aria-label="Change date"
                onClick={async () => setDay((await askDay({ id: look, day: day ?? l.day, trip: { from: trip!.from, to: trip!.to, taken: trip!.looks.filter((x) => x.id !== look).map((x) => x.day) } })) ?? day)}
              >
                Change
              </button>
            </p>
          </section>
        )}
      </main>
      {asking && <ActWindow on={now?.name ?? null} onPick={(a) => (setAct(a), setAsking(false))} onClose={() => setAsking(false)} />}
    </>
  )
}

function ActWindow({ on, onPick, onClose }: { on: ActName | null; onPick: (a: ActName) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  return (
    <dialog ref={box} className="ask" aria-label="What is it for?" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <h2>What is it for?</h2>
        <Acts on={on ? [on] : []} onTap={onPick} />
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </dialog>
  )
}
