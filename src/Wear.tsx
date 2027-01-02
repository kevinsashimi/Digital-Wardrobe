import { useEffect, useMemo, useState } from 'react'
import { Board, tint } from './Board'
import { liveGarments, liveOutfits } from './db'
import { FindWindow } from './Finding'
import { Keep, ids, missingText, savedAs } from './Idea'
import { judge, key, occasionsOf, others, slotOf, suggest, type Idea } from './match'
import { leaning, useProfile } from './mine'
import { TooStrict } from './Profile'
import { tasteOf, tooStrict } from './taste'
import { OCCASIONS, isFilling, type Garment, type Occasion, type Outfit } from './model'
import { OutfitCard } from './Outfits'
import { go } from './router'
import { Sheet } from './Sheet'
import { useStored } from './store'
import { useSuggestions } from './suggestions'
import { Chance } from './ui'
import { WearButton, useHistory } from './Wearing'
import { reminder } from './worn'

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
  /** The one that is looked at closely */
  const [seen, setSeen] = useState<number | null>(null)

  const ready = !!all && !!outfits && !!history && !!profile
  // Only what matters for matching. A heart or a new name must not deal the cards again.
  const details = JSON.stringify([g.category, g.type, g.colours, g.pattern, g.warmth, g.occasions, g.condition])
  useEffect(() => {
    if (!all || !outfits || !history || !profile) return
    // What is recorded while looking at them does not deal the cards again.
    setIdeas(suggest(all, { around: all.find((x) => x.id === g.id), occasion, seed, ...leaning(history, tasteOf(profile, { occasion })), skip: outfits.map((o) => key(o.items)) }))
  }, [ready, details, occasion, seed])

  const mine = useMemo(() => (outfits ?? []).filter((o) => o.items.includes(g.id)), [outfits, g.id])
  if (!all || !outfits || !ideas || !profile || (!slotOf(g) && isFilling(g))) return null

  const taste = tasteOf(profile, { occasion })
  const fits = occasionsOf(g)
  const idea = seen === null ? undefined : ideas[seen]
  return (
    <>
      {!on ? (
        slotOf(g) && (
          <button className="btn with-this" onClick={() => go(`create/with/${g.id}`)}>
            Create an outfit with this
          </button>
        )
      ) : (
        <section className="with-it" aria-label="Wear it with">
          <div className="with-head">
            <h2>Wear it with</h2>
            {ideas.length > 0 && (
              <button className="link" onClick={() => setSeed(seed + 1)}>
                <Chance />
                Another
              </button>
            )}
          </div>
          {!slotOf(g) ? (
            <p>Choose a category below to see what goes with this item.</p>
          ) : (
            <>
              {fits.length > 1 && (
                <div className="pills" role="group" aria-label="Occasion">
                  {[null, ...fits].map((o) => (
                    <button key={o ?? 'any'} aria-pressed={occasion === o} onClick={() => setOccasion(o)}>
                      {o ? OCCASIONS[o] : 'Any'}
                    </button>
                  ))}
                </div>
              )}
              {ideas.length ? (
                <div className="side-row look-row">
                  {ideas.map((o, i) => (
                    <button key={i} className="look-card" onClick={() => setSeen(i)}>
                      <span className="ground" style={tint(o.items)}>
                        <Board items={o.items} />
                      </span>
                      <b>{o.why}</b>
                    </button>
                  ))}
                </div>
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
          <div className="side-row look-row">
            {mine.map((o) => (
              <OutfitCard key={o.id} o={o} wardrobe={all} />
            ))}
          </div>
        </section>
      )}
      {idea && (
        <IdeaSheet
          idea={idea}
          fixed={g}
          outfits={outfits}
          offer={(out) => others(all, idea.items, out, undefined, taste)}
          onChange={(next) => setIdeas(ideas.map((x, i) => (i === seen ? next : x)))}
          onClose={() => setSeen(null)}
        />
      )}
    </>
  )
}

/** One idea, large. Each piece but the item itself can be changed. */
function IdeaSheet({ idea, fixed, outfits, offer, onChange, onClose }: { idea: Idea; fixed: Garment; outfits: Outfit[]; offer: (out: Garment) => Garment[]; onChange: (next: Idea) => void; onClose: () => void }) {
  const h = useHistory()
  const [out, setOut] = useState<Garment | null>(null)
  const [fresh, setFresh] = useState<string>()
  const more = [idea.note, missingText(idea), h && reminder(idea.items, h)].filter(Boolean)[0]
  return (
    <Sheet label="Wear it with" className="peek" onClose={onClose}>
      <div className="peek-look" style={tint(idea.items)}>
        <Board items={idea.items} fixed={fixed.id} onSwap={setOut} fresh={fresh} />
        <Keep small idea={idea} outfits={outfits} />
      </div>
      <h2>{idea.why}</h2>
      <p>{more ?? 'Tap a piece to change it.'}</p>
      <div className="two">
        <button className="btn" onClick={() => go(`create/with/${ids(idea.items).join(',')}`)}>
          Edit
        </button>
        <WearButton items={idea.items} name={savedAs(idea.items, outfits)?.name ?? ''} />
      </div>
      {out && (
        <FindWindow
          slot={slotOf(out)!}
          heading="Instead of this"
          sorting="What goes best with the rest comes first"
          items={offer(out)}
          onPick={(x) => {
            const items = idea.items.map((y) => (y === out ? x : y))
            onChange({ ...idea, items, ...judge(items), note: undefined })
            setFresh(x.id)
            setOut(null)
          }}
          onClose={() => setOut(null)}
        />
      )}
    </Sheet>
  )
}
