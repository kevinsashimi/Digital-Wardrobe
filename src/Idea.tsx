import { addOutfit } from './db'
import { SLOTS, judge, key, newName, others, type Idea } from './match'
import type { Garment, Outfit } from './model'
import { tell } from './notice'
import { Heart } from './ui'

/** Changes one piece of an idea. Going on gives the next best, and in the end the first again. */
export function swap(idea: Idea & { tried?: string[] }, out: Garment, wardrobe: Garment[]): (Idea & { tried?: string[] }) | null {
  const list = others(wardrobe, idea.items, out)
  if (!list.length) return null
  const tried = [...(idea.tried ?? []), out.id]
  const next = list.find((g) => !tried.includes(g.id)) ?? list[0]
  const items = idea.items.map((g) => (g === out ? next : g))
  return { ...idea, items, ...judge(items), tried: list.every((g) => tried.includes(g.id)) ? [out.id] : tried }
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
