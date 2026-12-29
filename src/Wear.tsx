import { useEffect, useMemo, useRef, useState } from 'react'
import { Board, Dots, tint } from './Board'
import { liveGarments, liveOutfits } from './db'
import { Keep, missingText, swap } from './Idea'
import { key, occasionsOf, slotOf, suggest, type Idea } from './match'
import { OCCASIONS, isFilling, type Garment, type Occasion } from './model'
import { OutfitCard } from './Outfits'
import { useStored } from './store'
import { Chance, Turn } from './ui'

/** On the page of an item: outfits built around it, and those it is in already */
export function Wear({ g }: { g: Garment }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const [occasion, setOccasion] = useState<Occasion | null>(null)
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6))
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [at, setAt] = useState(0)
  const [fresh, setFresh] = useState<string>()
  const reel = useRef<HTMLDivElement>(null)

  const ready = !!all && !!outfits
  // Only what matters for matching. A heart or a new name must not deal the cards again.
  const details = JSON.stringify([g.category, g.type, g.colours, g.pattern, g.warmth, g.occasions, g.condition])
  useEffect(() => {
    if (!all || !outfits) return
    setIdeas(suggest(all, { around: all.find((x) => x.id === g.id), occasion, seed, skip: outfits.map((o) => key(o.items)) }))
    setAt(0)
    setFresh(undefined)
    reel.current?.scrollTo({ left: 0, behavior: 'instant' })
  }, [ready, details, occasion, seed])

  const mine = useMemo(() => (outfits ?? []).filter((o) => o.items.includes(g.id)), [outfits, g.id])
  if (!all || !outfits || !ideas || (!slotOf(g) && isFilling(g))) return null

  const now = ideas[Math.min(at, ideas.length - 1)]
  const fits = occasionsOf(g)
  const show = (i: number) => {
    const r = reel.current
    r?.children[i]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  }
  function change(i: number, out: Garment) {
    const next = swap(ideas![i], out, all!)
    if (!next) return
    setIdeas(ideas!.map((x, j) => (j === i ? next : x)))
    setFresh(next.items.find((x) => !ideas![i].items.includes(x))?.id)
  }

  return (
    <div className="wear">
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
                <div className="reel-frame">
                  <div
                    ref={reel}
                    className="reel"
                    onScroll={(e) => {
                      const r = e.currentTarget
                      const [a, b] = r.children as unknown as HTMLElement[]
                      const step = b ? b.offsetLeft - a.offsetLeft : r.clientWidth
                      setAt(Math.max(0, Math.min(ideas.length - 1, Math.round(r.scrollLeft / step))))
                    }}
                  >
                    {ideas.map((o, i) => (
                      <div key={i}>
                        <Board items={o.items} fixed={g.id} fresh={i === at ? fresh : undefined} onSwap={(x) => change(i, x)} />
                        <p className="why">
                          <Dots items={o.items} />
                          <span>
                            {o.why}
                            {o.missing.length > 0 && <small>{missingText(o)}</small>}
                          </span>
                        </p>
                      </div>
                    ))}
                  </div>
                  <Turn at={at} count={ideas.length} show={show} />
                </div>
                {ideas.length > 1 && (
                  <div className="pages" aria-hidden="true">
                    {ideas.map((_, i) => (
                      <i key={i} className={i === at ? 'on' : ''} />
                    ))}
                  </div>
                )}
                <div className="duo">
                  <button className="btn" onClick={() => setSeed(seed + 1)}>
                    <Chance />
                    Shuffle
                  </button>
                  <Keep idea={now} outfits={outfits} />
                </div>
              </>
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
