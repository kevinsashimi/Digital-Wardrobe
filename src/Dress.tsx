import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { tint } from './Board'
import { liveGarments, liveOutfits } from './db'
import { hasAi, useDevice } from './device'
import { askAi, choose, stop, useDress } from './dressing'
import { EVENTS, SKIES, guess, planOutfits, type EventName, type Plan, type Sky } from './events'
import { Act, Reel, swap } from './Idea'
import type { Idea } from './match'
import { labelOfEvent } from './labels'
import { leaning, useProfile } from './mine'
import type { Garment } from './model'
import { TooStrict } from './Profile'
import { tasteOf, tooStrict } from './taste'
import { back, behind, go } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Chance, Spark, useWide } from './ui'
import { useHistory } from './Wearing'
import { WISH_LENGTH } from './wish'

export const EVENT_ICON: Record<EventName, ReactNode> = {
  wedding: <><circle cx="8.5" cy="14.5" r="5" /><circle cx="15.5" cy="14.5" r="5" /><path d="M7 4.500h3L8.500 7Z" /></>,
  party: <path d="M4 20 9 8.500l6.500 6.500ZM12 4v2M17 7l1.500-1.500M18 12h2.500M14 8c2-1 1-3 3-4M16 10.500c1.500-2 3 0 4.500-2" />,
  dinner: <path d="M7.500 4v16M5 4v4.500a2.500 2.500 0 0 0 5 0V4M17 20V4c-2.500 1.500-3.500 5-3.500 9H17" />,
  date: <path d="M12 19.500 5 12.300a4.400 4.400 0 0 1 6.200-6.200l.8.8.8-.8a4.400 4.400 0 0 1 6.200 6.200Z" />,
  interview: <path d="M4 5h16v11H11l-4 4v-4H4ZM8 9h8M8 12h5" />,
  office: <><rect x="4" y="8" width="16" height="11" rx="2" /><path d="M9 8V6.500A1.500 1.500 0 0 1 10.500 5h3A1.500 1.500 0 0 1 15 6.500V8M4 13h16" /></>,
  family: <path d="M4 11.500 12 5l8 6.500V20H4ZM10 20v-5h4v5" />,
  festive: <path d="M9.500 5h5M12 2.500V5M6 11.500C6 7 9 5 12 5s6 2 6 6.500S15 18 12 18s-6-2-6-6.500ZM12 5v13M9 6c-1.500 3-1.500 8 0 11M15 6c1.500 3 1.500 8 0 11M12 18v3.500" />,
  funeral: <path d="M12 21v-9M12 12c-3.500-1-4.500-5-3-8.500 3.500 1 5 4.500 3 8.500ZM12 12c3.500-1 4.500-5 3-8.500M12 17c2.800 0 4.500-1.700 4.500-4M12 19c-2.800 0-4.500-1.700-4.500-4" />,
  outdoors: <path d="M2.500 19 9 7.500l4.200 7.200 2-3L21.500 19Z" />,
  beach: <path d="M4 12.500a8 8 0 0 1 16 0ZM12 12.500V20M12 4.500V3M3 20.500h18" />,
  travel: <><rect x="6" y="8" width="12" height="11" rx="2" /><path d="M9.500 8V4.500h5V8M9.500 11.500v4M14.500 11.500v4M8.500 19v1.500M15.500 19v1.500" /></>,
}
export const SKY_ICON: Record<Sky, ReactNode> = {
  hot: <><circle cx="12" cy="12" r="4.3" /><path d="M12 2.500v2.200M12 19.300v2.200M2.500 12h2.200M19.300 12h2.200M5.300 5.300l1.500 1.500M17.200 17.200l1.500 1.500M18.700 5.300l-1.500 1.500M6.800 17.200l-1.500 1.500" /></>,
  warm: <path d="M9 5.200V3M4.600 7 3 5.400M3 11H1M13.400 7 15 5.400M5.500 12.500a4 4 0 1 1 7.300-3M8 20h9.500a3.700 3.700 0 0 0 .5-7.400A5.500 5.500 0 0 0 7.600 14 3 3 0 0 0 8 20Z" />,
  cool: <path d="M3 9h11a2.700 2.700 0 1 0-2.600-3.500M3 13h15a2.700 2.700 0 1 1-2.600 3.500M3 17h7.500a2 2 0 1 1-1.900 2.600" />,
  cold: <path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 6.500l2.500-2M9.500 19.500l2.500-2 2.500 2M4 11l3-.8-.8-3M20 13l-3 .8.8 3M20 11l-3-.8.8-3M4 13l3 .8-.8 3" />,
}
export const RAIN = <path d="M7 14.500h10a3.600 3.600 0 0 0 .5-7.200A5.500 5.500 0 0 0 7 8.500a3 3 0 0 0 0 6ZM8.500 18l-1 2.500M12.500 18l-1 2.500M16.500 18l-1 2.500" />
export const Line = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    {children}
  </svg>
)

const show = () => (behind() === 'dress/show' ? back('dress/show') : go('dress/show'))
const change = () => (behind() === 'dress' ? back('dress') : go('dress'))

/** The way in, on the page with outfits */
export function DressFor() {
  return (
    <section className="dress-for" aria-label="Dress me for">
      <h2>Dress me for…</h2>
      <div>
        {(['wedding', 'party', 'dinner', 'interview'] as const).map((e) => (
          <button key={e} onClick={() => (choose({ event: e }), go('dress/show'))}>
            <span>
              <Line>{EVENT_ICON[e]}</Line>
            </span>
            {EVENTS[e].label}
          </button>
        ))}
        <button onClick={() => go('dress')}>
          <span>
            <Line>
              <path d="M12 5v14M5 12h14" />
            </Line>
          </span>
          Something else
        </button>
      </div>
    </section>
  )
}

export function DressScreen({ part }: { part?: string }) {
  const all = useStored(liveGarments)
  const device = useDevice()
  const wide = useWide()
  const results = wide || part === 'show'
  useEffect(() => {
    scrollTo(0, 0)
  }, [results])
  if (!all || !device) return <Waiting title="Dress me for…" onBack={() => back('outfits')} />
  return results ? <Looks all={all} ai={hasAi(device)} wide={wide} /> : <Choices all={all} ai={hasAi(device)} write={part === 'tell'} />
}

/** On a phone the choices have a page of their own. */
function Choices({ all, ai, write }: { all: Garment[]; ai: boolean; write: boolean }) {
  return (
    <>
      <Bar title="Dress me for…" onBack={() => back('outfits')} />
      <main className="dress">
        <Choose ai={ai} write={write} />
      </main>
      <div className="dress-foot">
        <Start all={all} ai={ai} />
      </div>
    </>
  )
}

function Start({ all, ai }: { all: Garment[]; ai: boolean }) {
  const d = useDress()
  const asks = ai && !!d.text.trim()
  return (
    <button
      className="btn main"
      disabled={d.ai.is === 'asking'}
      onClick={() => {
        if (asks) askAi(all)
        else stop()
        show()
      }}
    >
      {asks && <Spark />}
      {asks ? 'Ask the AI' : 'Show outfits'}
    </button>
  )
}

function Choose({ ai, write }: { ai: boolean; write: boolean }) {
  const d = useDress()
  const device = useDevice()
  return (
    <>
      <section>
        <h2>What is the occasion?</h2>
        <div className="events">
          {(Object.keys(EVENTS) as EventName[]).map((e) => (
            <button key={e} aria-pressed={d.event === e && !d.text.trim() && d.ai.is === 'off'} onClick={() => choose({ event: e })}>
              <span>
                <Line>{EVENT_ICON[e]}</Line>
              </span>
              {EVENTS[e].label}
            </button>
          ))}
        </div>
        {ai ? (
          <label className="own-words">
            <textarea
              id="own-words"
              autoFocus={write}
              rows={2}
              maxLength={WISH_LENGTH}
              aria-label="Or describe it in your own words"
              placeholder="Or describe it: “Beach wedding at 4 pm, batik theme”"
              value={d.text}
              onChange={(e) => choose({ text: e.target.value })}
            />
            <small>
              <Spark />
              {device?.pc ? 'Uses AI on the Host PC' : 'Uses AI'}
            </small>
          </label>
        ) : (
          <p className="own-hint">
            With AI you can also describe an event in your own words.{' '}
            <button className="link" onClick={() => go('settings')}>
              Set up in Settings
            </button>
          </p>
        )}
      </section>
      <section>
        <h2>What is the weather like?</h2>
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
            Rain
          </button>
          <button aria-pressed={d.inside} onClick={() => choose({ inside: !d.inside })}>
            <Line>{EVENT_ICON.family}</Line>
            Mostly indoors with air-con
          </button>
        </div>
      </section>
    </>
  )
}

/** The outfits. With room for it, the choices stay beside them. */
function Looks({ all, ai, wide }: { all: Garment[]; ai: boolean; wide: boolean }) {
  const d = useDress()
  const asked = d.ai.is === 'done' || d.ai.is === 'failed' ? d.ai.text : d.text.trim()
  // When the AI cannot help, the app's own rules do, if they recognise the event.
  const event = d.ai.is === 'failed' ? guess(d.ai.text) : d.event
  const icon = d.ai.is === 'off' ? d.event : guess(asked)
  const says = [SKIES[d.sky], d.rain && 'rain', d.inside && 'mostly indoors'].filter(Boolean).join(', ')
  const heading = d.ai.is === 'asking' ? 'Asking the AI' : d.ai.is === 'done' ? 'The AI suggests' : event ? `For ${EVENTS[event].a}` : 'Dress me for…'
  return (
    <>
      <Bar title={heading} onBack={() => back(!wide && behind() === 'dress' ? 'dress' : 'outfits')} />
      <main className="looks">
        {wide && (
          <div className="dress">
            <Choose ai={ai} write={false} />
            {d.text.trim() && ai && <Start all={all} ai={ai} />}
          </div>
        )}
        <div className="looks-main">
          {!wide && d.ai.is !== 'asking' && (
            <div className="looks-for">
              {icon ? <Line>{EVENT_ICON[icon]}</Line> : <Spark />}
              <p>
                {d.ai.is === 'off' ? EVENTS[d.event].label : asked}
                <small>{says}</small>
              </p>
              <button className="link" onClick={change}>
                Change
              </button>
            </div>
          )}
          {d.ai.is === 'asking' ? (
            <section className="asking" role="status">
              <span className="spin" aria-hidden="true" />
              <h2>{d.ai.waiting ? 'The Host PC is finishing something else first' : `Looking through your ${all.length} items`}</h2>
              <p>Only their details are sent, no photos. This can take a moment.</p>
              <button className="btn" onClick={() => (stop(), wide || change())}>
                Cancel
              </button>
            </section>
          ) : (
            <>
              {d.ai.is === 'failed' && (
                <div className="looks-trouble" role="status">
                  <p>
                    <b>The AI could not be asked.</b> {d.ai.why}
                    {event ? ` These are the app’s own suggestions for ${EVENTS[event].a}.` : ' Choose the occasion that comes closest to see the app’s own suggestions.'}
                  </p>
                  <button className="btn" onClick={() => askAi(all)}>
                    Try again
                  </button>
                </div>
              )}
              {d.ai.is === 'done' ? (
                <Results all={all} given={d.ai.ideas} event={icon} deal={d.ai} onAgain={() => askAi(all)} />
              ) : (
                event && <Results all={all} event={event} plan={{ event, sky: d.sky, rain: d.rain, inside: d.inside }} seed={d.seed} onAgain={() => choose({ seed: d.seed + 1 })} />
              )}
              {ai && d.ai.is === 'off' && (
                <section className="second">
                  <h2>
                    <Spark />
                    Not quite right?
                  </h2>
                  <p>Tell the AI more, such as the theme, the place or the dress code.</p>
                  <button className="btn" onClick={() => (wide ? document.getElementById('own-words')?.focus() : go('dress/tell'))}>
                    Ask the AI
                  </button>
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </>
  )
}

/** Ideas from the AI are given. Those from the app's own rules are made here. */
function Results({ all, given, event, plan, seed = 0, deal, onAgain }: { all: Garment[]; given?: Idea[]; event?: EventName | null; plan?: Plan; seed?: number; deal?: unknown; onAgain: () => void }) {
  const outfits = useStored(liveOutfits)
  const history = useHistory()
  const profile = useProfile()
  const taste = useMemo(() => tasteOf(profile, { event: true }), [profile])
  const reel = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const [fresh, setFresh] = useState<string>()
  const made = useMemo(() => given ?? (history && profile ? planOutfits(all, { ...plan!, work: profile.work }, { seed, ...leaning(history, taste) }) : []), [!!history, taste, deal, JSON.stringify(plan), seed, all.length])
  const [mine, setMine] = useState({ made, ideas: made })
  // New ideas replace those that were changed by hand.
  const ideas = mine.made === made ? mine.ideas : made
  useEffect(() => {
    setAt(0)
    setFresh(undefined)
    reel.current?.scrollTo({ left: 0, behavior: 'instant' })
  }, [made])
  if (!outfits || !history || !profile) return null
  const idea = ideas[Math.min(at, ideas.length - 1)] as Idea | undefined
  if (!idea)
    return (
      <section className="with">
        {tooStrict(all, taste) ? <TooStrict /> : <p>Add at least a top, a bottom and a pair of shoes that could suit this. Outfits then appear here.</p>}
      </section>
    )
  return (
    <section className="with" style={tint(idea.items)} aria-label="Outfits">
      {given && (
        <p className="by-ai">
          <Spark />
          Picked by AI from your wardrobe
        </p>
      )}
      <Reel
        ref={reel}
        ideas={ideas}
        at={at}
        onAt={setAt}
        fresh={fresh}
        onSwap={(i, out) => {
          const next = swap(ideas[i], out, all, plan && { ...plan, work: profile.work }, taste)
          if (!next) return
          setMine({ made, ideas: ideas.map((x, j) => (j === i ? next : x)) })
          setFresh(next.items.find((x) => !ideas[i].items.includes(x))?.id)
        }}
      />
      <Act idea={idea} outfits={outfits} event={event && labelOfEvent(event)}>
        <button className="btn" onClick={onAgain}>
          {given ? <Spark /> : <Chance />}
          {given ? 'Ask again' : 'Shuffle'}
        </button>
      </Act>
    </section>
  )
}
