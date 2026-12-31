import { useEffect, useMemo, useRef, useState } from 'react'
import { tint } from './Board'
import { liveGarments, liveOutfits } from './db'
import { Act, Reel, swap } from './Idea'
import { key, occasionsOf, slotOf, suggest, type Idea } from './match'
import { leaning, useProfile } from './mine'
import { TooStrict } from './Profile'
import { tasteOf, tooStrict } from './taste'
import { OCCASIONS, isFilling, type Garment, type Occasion } from './model'
import { OutfitCard } from './Outfits'
import { go } from './router'
import { useStored } from './store'
import { useSuggestions } from './suggestions'
import { Chance } from './ui'
import { useHistory } from './Wearing'

/** On the page of an item: outfits built around it, and those it is in already */
export function Wear({ g }: { g: Garment }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const history = useHistory()
  const profile = useProfile()
  const on = useSuggestions()
  const [occasion, setOccasion] = useState<Occasion | null>(null)
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6))
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [at, setAt] = useState(0)
  const [fresh, setFresh] = useState<string>()
  const reel = useRef<HTMLDivElement>(null)

  const ready = !!all && !!outfits && !!history && !!profile
  // Only what matters for matching. A heart or a new name must not deal the cards again.
  const details = JSON.stringify([g.category, g.type, g.colours, g.pattern, g.warmth, g.occasions, g.condition])
  useEffect(() => {
    if (!all || !outfits || !history || !profile) return
    // What is recorded while looking at them does not deal the cards again.
    setIdeas(suggest(all, { around: all.find((x) => x.id === g.id), occasion, seed, ...leaning(history, tasteOf(profile, { occasion })), skip: outfits.map((o) => key(o.items)) }))
    setAt(0)
    setFresh(undefined)
    reel.current?.scrollTo({ left: 0, behavior: 'instant' })
  }, [ready, details, occasion, seed])

  const mine = useMemo(() => (outfits ?? []).filter((o) => o.items.includes(g.id)), [outfits, g.id])
  if (!all || !outfits || !ideas || !profile || (!slotOf(g) && isFilling(g))) return null

  const taste = tasteOf(profile, { occasion })
  const now = ideas[Math.min(at, ideas.length - 1)]
  const fits = occasionsOf(g)
  function change(i: number, out: Garment) {
    const next = swap(ideas![i], out, all!, undefined, taste)
    if (!next) return
    setIdeas(ideas!.map((x, j) => (j === i ? next : x)))
    setFresh(next.items.find((x) => !ideas![i].items.includes(x))?.id)
  }

  return (
    <div className="wear">
      {!on ? (
        slotOf(g) && (
          <button className="btn main with-this" onClick={() => go(`create/with/${g.id}`)}>
            Create an outfit with this
          </button>
        )
      ) : (
      <section className="with" style={now ? tint(now.items) : undefined} aria-label="Wear it with">
        <h2>Wear it with</h2>
        {!slotOf(g) ? (
          <p>Choose a category in Edit to see what goes with this item.</p>
        ) : (
          <>
            {now && <p>Tap a piece to swap it</p>}
            {fits.length > 1 && (
              <div className="pills" role="group" aria-label="Occasion">
                {[null, ...fits].map((o) => (
                  <button key={o ?? 'any'} aria-pressed={occasion === o} onClick={() => setOccasion(o)}>
                    {o ? OCCASIONS[o] : 'Any'}
                  </button>
                ))}
              </div>
            )}
            {now ? (
              <>
                <Reel ref={reel} ideas={ideas} at={at} onAt={setAt} fixed={g.id} fresh={fresh} onSwap={change} />
                <Act idea={now} outfits={outfits}>
                  <button className="btn" onClick={() => setSeed(seed + 1)}>
                    <Chance />
                    Shuffle
                  </button>
                </Act>
              </>
            ) : tooStrict(all, { ...taste, allow: (x) => x.id === g.id || taste.allow(x) }) ? (
              <TooStrict />
            ) : (
              <p>
                {occasion
                  ? `Nothing in your wardrobe goes with it for ${OCCASIONS[occasion]} yet.`
                  : 'Add a few more items, such as tops, bottoms and shoes, to see outfits with this one.'}
              </p>
            )}
          </>
        )}
      </section>
      )}
      {mine.length > 0 && (
        <section className="mine" aria-label="In your outfits">
          <h2>In your outfits</h2>
          <div className="side-row">
            {mine.map((o) => (
              <OutfitCard key={o.id} o={o} wardrobe={all} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
