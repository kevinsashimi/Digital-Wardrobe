import type { RefObject } from 'react'
import { Board, Dots } from './Board'
import { addOutfit } from './db'
import { again, wishFor, type Plan } from './events'
import { SLOTS, judge, key, newName, others, type Idea } from './match'
import type { Garment, Outfit } from './model'
import { tell } from './notice'
import { Heart, Turn } from './ui'

/** Changes one piece of an idea. Going on gives the next best, and in the end the first again. */
export function swap(idea: Idea & { tried?: string[] }, out: Garment, wardrobe: Garment[], plan?: Plan): (Idea & { tried?: string[] }) | null {
  const list = others(wardrobe, idea.items, out, plan && wishFor(plan))
  if (!list.length) return null
  const tried = [...(idea.tried ?? []), out.id]
  const next = list.find((g) => !tried.includes(g.id)) ?? list[0]
  const items = idea.items.map((g) => (g === out ? next : g))
  return { ...idea, items, ...(plan ? again(items, plan, wardrobe) : { ...judge(items), note: undefined }), tried: list.every((g) => tried.includes(g.id)) ? [out.id] : tried }
}

export const ids = (items: Garment[]) => items.map((g) => g.id)

/** Saves an idea as an outfit, unless there is one like it. */
export function Keep({ idea, outfits }: { idea: Idea; outfits: Outfit[] }) {
  const there = outfits.some((o) => key(o.items) === key(ids(idea.items)))
  async function add() {
    const o = await addOutfit({ name: newName(idea.occasions, outfits.map((x) => x.name)), items: ids(idea.items), occasions: idea.occasions })
    tell({ text: `Added “${o.name}”`, to: `outfit/${o.id}`, action: 'See' })
  }
  return (
    <button className={there ? 'btn kept' : 'btn main'} disabled={there} onClick={add}>
      <Heart full={there} />
      {there ? 'Saved' : 'Add to Outfits'}
    </button>
  )
}

export const missingText = (idea: Idea) =>
  idea.missing.length ? `Add ${idea.missing.map((s) => (s === 'shoes' ? 'shoes' : `a ${SLOTS[s].toLowerCase()}`)).join(' and ')} to your wardrobe to finish this outfit.` : null

/** Ideas side by side, to swipe through */
export function Reel({ ref, ideas, at, onAt, fixed, fresh, onSwap }: { ref: RefObject<HTMLDivElement | null>; ideas: Idea[]; at: number; onAt: (i: number) => void; fixed?: string; fresh?: string; onSwap: (i: number, out: Garment) => void }) {
  const show = (i: number) => ref.current?.children[i]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  return (
    <>
      <div className="reel-frame">
        <div
          ref={ref}
          className="reel"
          onScroll={(e) => {
            const r = e.currentTarget
            const [a, b] = r.children as unknown as HTMLElement[]
            const step = b ? b.offsetLeft - a.offsetLeft : r.clientWidth
            onAt(Math.max(0, Math.min(ideas.length - 1, Math.round(r.scrollLeft / step))))
          }}
        >
          {ideas.map((o, i) => (
            <div key={i}>
              <Board items={o.items} fixed={fixed} fresh={i === at ? fresh : undefined} onSwap={(x) => onSwap(i, x)} />
              <p className="why">
                <Dots items={o.items} />
                <span>
                  {o.why}
                  {o.note && <small>{o.note}</small>}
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
    </>
  )
}
