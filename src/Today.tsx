// The first page: what to wear today, large. Everything about it can be changed from here.
import { useEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { Board, Laid, Piece, ground, groundOf, groundOfTrip } from './Board'
import { deleteWorn, liveGarments, liveOutfits, liveTrips, tripsMade } from './db'
import { hasAi, useDevice } from './device'
import { askAi, choose, inShort, stop, useDress, type Dress } from './dressing'
import { EVENTS, PLAIN, SKIES, again, guess, planOutfits, weatherOnly, wishFor, type EventName, type PlainDay, type Plan, type Sky } from './events'
import { FindWindow } from './Finding'
import { EVENT_ICON, Line, RAIN, SKY_ICON } from './icons'
import { Keep, ids, missingText, savedAs } from './Idea'
import { showToday } from './chosenday'
import { labelOfEvent } from './labels'
import { freshIdeas, inOrder, judge, key, others, slotOf, type Idea } from './match'
import { leaning, useProfile } from './mine'
import { title, type Garment, type Worn } from './model'
import { TooStrict } from './Profile'
import { go, goInstead } from './router'
import { useStored } from './store'
import { useSuggestions } from './suggestions'
import { tasteOf, tooStrict } from './taste'
import { noteShown, useVisit, type Visit } from './today'
import { nameOfTrip } from './trips'
import { Waiting } from './Trouble'
import { Chance, Spark, TestBadge, Tick, explain } from './ui'
import { ask } from './ask'
import { record, useHistory } from './Wearing'
import { WISH_LENGTH } from './wish'
import { daysBetween, longAgo, reminder, whileFor } from './worn'

// Kept outside the screen, so that coming back shows the same idea.
let last = { at: 0, turn: 0, seen: [] as string[], visit: null as Visit | null, /** What it was for */ what: '', /** Asked for, where ideas do not come by themselves */ wanted: false, /** Today's outfit is known, and this is another */ more: false }

const dateNow = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')

export function TodayScreen() {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const trips = useStored(liveTrips)
  const history = useHistory()
  const profile = useProfile()
  const device = useDevice()
  const on = useSuggestions()
  const visit = useVisit()
  const d = useDress()
  const what = JSON.stringify([d.plain, d.event, d.sky, d.rain, d.inside])
  const [picked, setView] = useState(last)
  const view = picked.visit !== visit ? { ...last, visit, what, at: 0, turn: 0, seen: [], more: false, wanted: false } : picked.what !== what ? { ...picked, what, at: 0, turn: 0, seen: [] } : picked
  const change = (part: Partial<typeof last>) => setView((last = { ...view, ...part }))
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [fresh, setFresh] = useState<string>()
  const [sheet, setSheet] = useState(false)
  const [out, setOut] = useState<Garment | null>(null)

  const ready = !!all && !!outfits && !!history && !!profile
  const failed = d.ai.is === 'failed'
  // An event in the owner's own words is recognised by the app's rules, which also help when the AI cannot.
  const event = d.ai.is === 'done' || d.ai.is === 'failed' ? guess(d.ai.text) : d.plain ? null : d.event
  const plan: Plan = { ...(event ? { event, sky: d.sky, rain: d.rain, inside: d.inside } : weatherOnly(d)), work: profile?.work }
  const taste = useMemo(() => tasteOf(profile, { event: !!event }), [profile, !!event])
  useEffect(() => {
    scrollTo(0, 0)
  }, [])
  useEffect(() => {
    if (!all || !outfits || !history || !profile) return
    setFresh(undefined)
    if (d.ai.is === 'done') return setIdeas(d.ai.ideas)
    const seed = visit.seed + view.turn
    // What is recorded while looking at it does not change the idea.
    if (event) setIdeas(planOutfits(all, plan, { seed: seed + d.seed, count: 6, ...leaning(history, taste) }))
    else if (failed) setIdeas([])
    else setIdeas(freshIdeas(all, { ...leaning(history, taste), wish: wishFor(plan), occasion: PLAIN[d.plain ?? 'everyday'].occasion, seed, shown: [...visit.before, ...view.seen], skip: outfits.map((o) => key(o.items)) }))
  }, [ready, d.ai, what, failed, all?.length, visit, view.turn, taste])

  const worn = history?.worn.filter((w) => w.day === history.today && w.items.length > 1).sort((a, b) => b.created - a.created)[0]
  const wearing = worn && !view.more ? worn : undefined
  const at = Math.min(view.at, Math.max(0, (ideas?.length ?? 1) - 1))
  const idea = ideas?.[at]
  const asked = on || view.wanted || !d.plain || d.ai.is !== 'off'
  const shownKey = !wearing && asked && idea && key(ids(idea.items))
  useEffect(() => {
    if (shownKey) noteShown(shownKey)
  }, [shownKey])
  // With nothing in it there is nothing to wear. The wardrobe says how to begin.
  useEffect(() => {
    if (all && !all.length && history && !history.worn.length) goInstead('')
  }, [all?.length, !!history])
  if (!all || !outfits || !history || !profile || !ideas || !device || !trips) return <Waiting title="Today" />

  const ai = hasAi(device)
  const byId = new Map(all.map((g) => [g.id, g]))
  const mine = wearing && inOrder(wearing.items.flatMap((id) => byId.get(id) ?? []).filter(slotOf))
  const items = mine ?? (asked ? idea?.items : undefined)
  const colour = items?.length ? groundOf(items) : 'stone'
  const step = (by: 1 | -1) => {
    setFresh(undefined)
    if (by < 0) return at > 0 && change({ at: at - 1 })
    if (at + 1 < ideas!.length) return change({ at: at + 1 })
    if (d.ai.is === 'done') return change({ at: 0 })
    change({ at: 0, turn: view.turn + 1, seen: [...view.seen, ...ideas!.map((o) => key(ids(o.items)))] })
  }
  const show = () => (setSheet(false), change({ more: !!worn, wanted: true }))

  const openSheet = () => setSheet(true)
  return (
    <main className="today">
      <i className="stage-ground" style={ground(colour)} aria-hidden="true" />
      <header className="today-top">
        <span>{dateNow()}</span>
        <TestBadge />
        <span className="space" />
        {!wearing && asked && idea && <Keep small idea={idea} outfits={outfits} event={event && labelOfEvent(event)} />}
        <button className="icon" onClick={() => go('settings')} aria-label="Settings">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h9m5 0h2M4 17h2m5 0h9" />
            <circle cx="15.5" cy="7" r="2.5" />
            <circle cx="8.5" cy="17" r="2.5" />
          </svg>
        </button>
      </header>
      {wearing && mine ? (
        <Wearing w={wearing} items={mine} onMore={openSheet} />
      ) : d.ai.is === 'asking' ? (
        <Said title={d.ai.waiting ? 'The Host PC is finishing something else first' : `Looking through your ${all.length} items`} text="Only their details are sent, no photos. This can take a moment.">
          <span className="spin" aria-hidden="true" />
          <button className="btn glass" onClick={() => (stop(), openSheet())}>
            Cancel
          </button>
        </Said>
      ) : !asked ? (
        <Said title="What are you dressing for?" text="The app puts an outfit together from your own clothes.">
          <button className="btn main" onClick={openSheet}>
            Choose
          </button>
        </Said>
      ) : !idea || (failed && !event) ? (
        <Said title={failed && !event ? 'The AI could not be asked' : 'Nothing to put together yet'} text={failed && !event ? `${(d.ai as { why: string }).why} Choose the occasion that comes closest to see the app’s own suggestions.` : event ? 'Add at least a top, a bottom and a pair of shoes that could suit this.' : 'Add at least a top, a bottom and a pair of shoes. Ideas for what to wear then appear here.'}>
          {tooStrict(all, taste) && <TooStrict />}
          {failed && (
            <button className="btn" onClick={() => askAi(all)}>
              Try again
            </button>
          )}
          <For d={d} onClick={openSheet} />
          {!event && !failed && (
            <button className="btn main" onClick={() => go('')}>
              Go to your items
            </button>
          )}
        </Said>
      ) : (
        <Suggested
          idea={idea}
          history={history}
          outfits={outfits}
          fresh={fresh}
          first={at === 0}
          note={failed ? `The AI could not be asked. ${(d.ai as { why: string }).why} This is the app’s own suggestion for ${EVENTS[event as EventName].a}.` : d.ai.is === 'done' ? 'Picked by AI from your wardrobe' : null}
          onRetry={failed ? () => askAi(all) : undefined}
          onOut={setOut}
          onStep={step}
          what={<For d={d} onClick={openSheet} />}
          onWear={() => change({ more: false })}
        />
      )}
      <div className="today-more">
        <ComingUp trips={trips} today={history.today} />
        <OnceMore items={longAgo(all, history, 8)} days={whileFor(all)} />
      </div>
      {sheet && <WhatFor ai={ai} pc={!!device.pc} all={all} onShow={show} onClose={() => setSheet(false)} />}
      {out && idea && (
        <FindWindow
          slot={slotOf(out)!}
          heading="Instead of this"
          sorting="What goes best with the rest comes first"
          items={others(all, idea.items, out, wishFor(plan), taste)}
          onPick={(g) => {
            const next = idea.items.map((x) => (x === out ? g : x))
            setIdeas(ideas.map((x, i) => (i === at ? { ...x, items: next, ...(event && d.ai.is !== 'done' ? again(next, plan, all) : { ...judge(next), note: undefined }) } : x)))
            setFresh(g.id)
            setOut(null)
          }}
          onClose={() => setOut(null)}
        />
      )}
    </main>
  )
}

/** What it is for and the weather, in one button */
const For = ({ d, onClick }: { d: Dress; onClick: () => void }) => (
  <button className="btn glass what-for" aria-label={`What is it for? Now: ${inShort(d)}`} onClick={onClick}>
    {inShort(d)}
    <Line>
      <path d="m6 9.500 6 6 6-6" />
    </Line>
  </button>
)

/** In place of an outfit */
const Said = ({ title: text, text: more, children }: { title: string; text: string; children: ReactNode }) => (
  <section className="said" role="status">
    <h1>{text}</h1>
    <p>{more}</p>
    {children}
  </section>
)

const long = (text: string) => (text.length > 52 ? 'long' : undefined)

function Suggested({ idea, history, outfits, fresh, first, note, what, onOut, onStep, onWear, onRetry }: { idea: Idea; history: NonNullable<ReturnType<typeof useHistory>>; outfits: Parameters<typeof savedAs>[1]; fresh?: string; first: boolean; note: string | null; what: ReactNode; onOut: (g: Garment) => void; onStep: (by: 1 | -1) => void; onWear: () => void; onRetry?: () => void }) {
  const busy = useRef(false)
  const from = useRef<[number, number] | null>(null)
  const more = [note, idea.note, missingText(idea), reminder(idea.items, history)].filter(Boolean)[0]
  async function wear() {
    if (busy.current) return
    busy.current = true
    try {
      await record(ids(idea.items), savedAs(idea.items, outfits)?.name ?? '')
      onWear()
      scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      ask({ title: 'This could not be saved', text: explain(e), yes: 'OK', only: true })
    }
    busy.current = false
  }
  return (
    <>
      <div className="today-head">
        <h1 className={long(idea.why)}>{idea.why}</h1>
        {more && (
          <p>
            {more}{' '}
            {onRetry && (
              <button className="link" onClick={onRetry}>
                Try again
              </button>
            )}
          </p>
        )}
      </div>
      <div
        className="today-look"
        key={key(ids(idea.items).filter((id) => id !== fresh))}
        // A swipe leads on, and back to the one before.
        onTouchStart={(e: TouchEvent) => (from.current = [e.touches[0].clientX, e.touches[0].clientY])}
        onTouchEnd={(e: TouchEvent) => {
          const [x, y] = [e.changedTouches[0].clientX - (from.current?.[0] ?? 0), e.changedTouches[0].clientY - (from.current?.[1] ?? 0)]
          if (from.current && Math.abs(x) > 60 && Math.abs(x) > 2 * Math.abs(y) && !(x > 0 && first)) onStep(x < 0 ? 1 : -1)
          from.current = null
        }}
      >
        <Board items={idea.items} onSwap={onOut} fresh={fresh} />
      </div>
      <div className="today-acts">
        {what}
        <button className="btn glass" onClick={() => onStep(1)}>
          <Chance />
          Another
        </button>
        <button className="btn main" onClick={wear}>
          Wear this
        </button>
      </div>
      <ul className="today-pieces">
        {idea.items.map((g) => (
          <li key={g.id}>
            <button onClick={() => onOut(g)}>
              <span className="part">
                <Piece g={g} />
              </span>
              <span>{title(g)}</span>
              <em>Change</em>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Today is settled. It can be taken back, or something else be planned for later. */
function Wearing({ w, items, onMore }: { w: Worn; items: Garment[]; onMore: () => void }) {
  const diary = () => (showToday(), go('diary'))
  return (
    <>
      <div className="today-head">
        <h1>Looking good today</h1>
      </div>
      <div className="today-look">
        <Board items={items} onSee={(g) => go(`garment/${g.id}`)} />
      </div>
      <div className="today-acts">
        <button className="btn glass what-for" onClick={onMore}>
          Dress for something else
          <Line>
            <path d="m6 9.500 6 6 6-6" />
          </Line>
        </button>
        {/* With a photo, there is more to it than this outfit. */}
        {w.photo ? (
          <button className="btn glass" onClick={diary}>
            See diary
          </button>
        ) : (
          <button className="btn glass" onClick={() => deleteWorn(w.id)}>
            Undo
          </button>
        )}
        <button className="btn main wearing-this" aria-pressed="true" onClick={diary}>
          <Tick />
          Wearing this
        </button>
      </div>
      <ul className="today-pieces">
        {items.map((g) => (
          <li key={g.id}>
            <button onClick={() => go(`garment/${g.id}`)}>
              <span className="part">
                <Piece g={g} />
              </span>
              <span>{title(g)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function ComingUp({ trips, today }: { trips: NonNullable<Awaited<ReturnType<typeof liveTrips>>>; today: string }) {
  const made = useStored(tripsMade)
  const t = trips.find((x) => x.to >= today)
  if (!t || !made) return null
  const away = daysBetween(today, t.from)
  const days = daysBetween(t.from, t.to) + 1
  const planned = new Set(t.looks.map((l) => l.day)).size
  return (
    <section aria-label="Coming up">
      <h2>Coming up</h2>
      <button className="next-trip" style={ground(groundOfTrip(made.get(t.id) ?? 0))} onClick={() => go(`trip/${t.id}`)}>
        <span>
          <b>{nameOfTrip(t)}</b>
          {away > 1 ? `In ${away} days` : away === 1 ? 'Tomorrow' : 'Now'}, {planned} of {days} {days === 1 ? 'day' : 'days'} planned
        </span>
        <Line>
          <path d="m9.500 5 7 7-7 7" />
        </Line>
      </button>
    </section>
  )
}

function OnceMore({ items, days }: { items: Garment[]; days: number }) {
  if (!items.length) return null
  return (
    <section aria-label="Give these another go">
      <h2>Give these another go</h2>
      <p className="since">Not worn in the last {days} days</p>
      <div className="side-row">
        {items.map((g) => (
          <button key={g.id} onClick={() => go(`garment/${g.id}`)}>
            <Laid g={g} />
            <b>{title(g)}</b>
          </button>
        ))}
      </div>
    </section>
  )
}

/** One question for the occasion and the weather */
function WhatFor({ ai, pc, all, onShow, onClose }: { ai: boolean; pc: boolean; all: Garment[]; onShow: () => void; onClose: () => void }) {
  const d = useDress()
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  const own = d.text.trim()
  const asks = ai && !!own
  const plain = (Object.keys(PLAIN) as PlainDay[]).filter((p) => !PLAIN[p].occasion || all.some((g) => g.occasions.includes(PLAIN[p].occasion!)))
  return (
    <dialog ref={box} className="ask sheet" aria-label="What is it for?" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <h2>What is it for?</h2>
        <div className="pills all" role="group" aria-label="Occasion">
          {plain.map((p) => (
            <button key={p} aria-pressed={d.plain === p && !own} onClick={() => choose({ plain: p })}>
              {PLAIN[p].label}
            </button>
          ))}
          {(Object.keys(EVENTS) as EventName[]).map((e) => (
            <button key={e} aria-pressed={!d.plain && d.event === e && !own} onClick={() => choose({ event: e })}>
              <Line>{EVENT_ICON[e]}</Line>
              {EVENTS[e].label}
            </button>
          ))}
        </div>
        {ai ? (
          <label className="own-words">
            <textarea id="own-words" rows={2} maxLength={WISH_LENGTH} aria-label="Or describe it in your own words" placeholder="Or describe it: “Beach wedding at 4 pm, batik theme”" value={d.text} onChange={(e) => choose({ text: e.target.value })} />
            <small>
              <Spark />
              {pc ? 'Uses AI on the Host PC' : 'Uses AI'}
            </small>
          </label>
        ) : (
          <p className="own-hint">
            With AI you can also describe an event in your own words.{' '}
            <button className="link" onClick={() => go('settings/ai')}>
              Set up in Settings
            </button>
          </p>
        )}
        <h3>And the weather?</h3>
        <div className="skies" role="group" aria-label="Weather">
          {(Object.keys(SKIES) as Sky[]).map((s) => (
            <button key={s} data-sky={s} aria-pressed={d.sky === s} onClick={() => choose({ sky: s })}>
              <Line>{SKY_ICON[s]}</Line>
              {SKIES[s]}
            </button>
          ))}
        </div>
        <div className="also">
          <button aria-pressed={d.rain} onClick={() => choose({ rain: !d.rain })}>
            <Line>{RAIN}</Line>
            It may rain
          </button>
          <button aria-pressed={d.inside} onClick={() => choose({ inside: !d.inside })}>
            <Line>{EVENT_ICON.family}</Line>
            Mostly indoors with air-con
          </button>
        </div>
        <button
          className="btn main"
          onClick={() => {
            if (asks) askAi(all)
            else stop()
            onShow()
          }}
        >
          {asks && <Spark />}
          {asks ? 'Ask the AI' : 'Show outfits'}
        </button>
      </div>
    </dialog>
  )
}
