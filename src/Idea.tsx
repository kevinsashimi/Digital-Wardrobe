import { useRef, type ReactNode, type RefObject } from 'react'
import { Board, Dots } from './Board'
import { ask } from './ask'
import { addOutfit, bringBack, deleteOutfit, putInBin } from './db'
import { again, wishFor, type Plan } from './events'
import { SLOTS, judge, key, newName, others, type Idea } from './match'
import type { Garment, Outfit } from './model'
import type { Taste } from './taste'
import { Bookmark, Heart, Turn } from './ui'
import { WearButton, useHistory } from './Wearing'
import { reminder } from './worn'

/** Changes one piece of an idea. Going on gives the next best, and in the end the first again. */
export function swap(idea: Idea & { tried?: string[] }, out: Garment, wardrobe: Garment[], plan: Plan | undefined, taste: Taste): (Idea & { tried?: string[] }) | null {
  const list = others(wardrobe, idea.items, out, plan && wishFor(plan), taste)
  if (!list.length) return null
  const tried = [...(idea.tried ?? []), out.id]
  const next = list.find((g) => !tried.includes(g.id)) ?? list[0]
  const items = idea.items.map((g) => (g === out ? next : g))
  return { ...idea, items, ...(plan ? again(items, plan, wardrobe) : { ...judge(items), note: undefined }), tried: list.every((g) => tried.includes(g.id)) ? [out.id] : tried }
}

export const ids = (items: Garment[]) => items.map((g) => g.id)

/** The outfit with these items, if it is saved */
export const savedAs = (items: Garment[], outfits: Outfit[]) => outfits.find((o) => key(o.items) === key(ids(items)))

/** Outfits that were taken out this way, by their items, for when it is tapped again */
const letGo = new Map<string, Outfit>()
/** Those the owner has not touched since they were saved this way, with the time of that */
const fresh = new Map<string, number>()

/** Saves an idea as an outfit, or takes it out again. For an event, the outfit is marked for that alone. */
export function Keep({ idea, outfits, event, small = false }: { idea: Idea; outfits: Outfit[]; event?: string | null; /** Only the heart */ small?: boolean }) {
  const there = savedAs(idea.items, outfits)
  const busy = useRef(false)
  const items = ids(idea.items)
  async function add() {
    const before = letGo.get(key(items))
    if (before) {
      const same = fresh.get(before.id) === before.updated
      const o = await bringBack(event && !before.occasions.includes(event) ? { ...before, occasions: [...before.occasions, event] } : before)
      if (same) fresh.set(o.id, o.updated)
      return
    }
    const occasions = event ? [event] : idea.occasions
    const o = await addOutfit({ name: newName(occasions, outfits.map((x) => x.name)), items, occasions })
    fresh.set(o.id, o.updated)
  }
  async function remove(o: Outfit) {
    // Just saved by mistake: gone at once. Anything the owner has put work into is asked about.
    const untouched = fresh.get(o.id) === o.updated && !o.favourite
    if (!untouched && !(await ask({ title: `Remove “${o.name}” from your outfits?`, text: 'The items and your diary stay as they are.', yes: 'Remove', danger: true }))) return
    letGo.set(key(items), o)
    await (untouched ? deleteOutfit(o.id) : putInBin([o.id]))
  }
  return (
    <button
      className={small ? (there ? 'icon loved' : 'icon') : there ? 'btn keep on' : 'btn keep'}
      aria-pressed={!!there}
      aria-label={small ? (there ? 'Saved' : 'Save') : undefined}
      onClick={async () => {
        if (busy.current) return
        busy.current = true
        await (there ? remove(there) : add()).finally(() => (busy.current = false))
      }}
    >
      {small ? <Heart full={!!there} /> : <Bookmark full={!!there} />}
      {!small && (there ? 'Saved' : 'Save')}
    </button>
  )
}

/** What can be done with an idea: another one, keep it, wear it */
export const Act = ({ idea, outfits, event, children }: { idea: Idea; outfits: Outfit[]; event?: string | null; children: ReactNode }) => (
  <div className="trio">
    {children}
    <Keep idea={idea} outfits={outfits} event={event} />
    <WearButton items={idea.items} name={savedAs(idea.items, outfits)?.name ?? ''} />
  </div>
)

/** Why now may be the time for it */
export function Reminder({ items }: { items: Garment[] }) {
  const h = useHistory()
  const text = h && reminder(items, h)
  return text ? <p className="nudge">{text}</p> : null
}

export function missingText(idea: Idea): string | null {
  const add = idea.missing.map((s) => (s === 'shoes' ? 'shoes' : `a ${SLOTS[s].toLowerCase()}`)).join(' and ')
  const out = idea.leftOut?.map((s) => (s === 'shoes' ? 'shoes' : `${SLOTS[s].toLowerCase()}s`)).join(' and ')
  return [out && `Your profile leaves out all your ${out}.`, add && `Add ${add} to your wardrobe to finish this outfit.`].filter(Boolean).join(' ') || null
}

/** Ideas side by side, to swipe through */
export function Reel({ ref, ideas, at, onAt, fixed, fresh, onSwap }: { ref: RefObject<HTMLDivElement | null>; ideas: Idea[]; at: number; onAt: (i: number) => void; fixed?: string; fresh?: string; /** Without it they can only be looked at. */ onSwap?: (i: number, out: Garment) => void }) {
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
              <Board items={o.items} fixed={fixed} fresh={i === at ? fresh : undefined} onSwap={onSwap && ((x) => onSwap(i, x))} />
              <p className="why">
                <Dots items={o.items} />
                <span>
                  {o.why}
                  {o.note && <small>{o.note}</small>}
                  {missingText(o) && <small>{missingText(o)}</small>}
                </span>
              </p>
              <Reminder items={o.items} />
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
