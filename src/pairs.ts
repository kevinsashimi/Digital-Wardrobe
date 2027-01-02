// Which photos show the same item: what is asked of the AI for many photos, and what its answers mean.
import { CATEGORIES, VIEWS, nameCase, type Category, type Colour, type View } from './model.ts'

/** What the AI is asked about in one go: the places of some photos, and whether their order says something */
export interface Part {
  photos: number[]
  /** They are in the order in which they were taken. Without it, this is the second look. */
  ordered: boolean
  /** Parts of photos with several things are among them, so the order says nothing */
  mixed?: true
  /** The id of the question on the PC */
  remote?: string
  found?: Found[]
}
export interface Found {
  /** Places in the batch */
  photos: number[]
  views: (View | null)[]
  sure: boolean
  category: Category | null
  name: string
}
/** Photos that will be one item */
export interface Match {
  id: number
  photos: number[]
  /** The owner has to say whether this is right */
  ask: boolean
  /** The owner has this already. With `add` its photos go there, and it does not become an item. */
  own?: { id: string; add: boolean }
  /** The owner does not want it in the wardrobe */
  out?: true
}

/** So many fit in one overview, still large enough to tell clothes apart */
export const MOST = 40

const split = (photos: number[], ordered: boolean): Part[] => {
  const parts = Math.ceil(photos.length / MOST)
  // Of about the same size, and even, as most items have two photos.
  const size = Math.min(MOST, Math.ceil(photos.length / parts / 2) * 2)
  return Array.from({ length: Math.ceil(photos.length / size) }, (_, i) => ({ photos: photos.slice(i * size, (i + 1) * size), ordered }))
}
export const firstParts = (count: number) => split(Array.from({ length: count }, (_, i) => i), true)
const KINDS = [...Object.keys(CATEGORIES), 'null']
/** For things that were found in photos. If they do not fit in one overview, those of a kind are kept together. */
export function partsOf(things: Pick<Known, 'category' | 'name'>[]): Part[] {
  const all = things.map((_, i) => i)
  const last = (i: number) => things[i].name.toLowerCase().split(' ').at(-1)!
  if (all.length > MOST) all.sort((a, b) => KINDS.indexOf(String(things[a].category)) - KINDS.indexOf(String(things[b].category)) || last(a).localeCompare(last(b)) || a - b)
  return split(all, true).map((p) => ({ ...p, mixed: true }))
}

/** Colours that a photo in poor light can turn into each other */
const NEAR: Colour[][] = [['white', 'cream', 'beige', 'lightblue', 'grey'], ['black', 'navy', 'grey', 'brown'], ['navy', 'blue', 'lightblue'], ['red', 'burgundy', 'pink'], ['green', 'olive'], ['beige', 'brown', 'olive']]
const alikeColour = (a: string, b: string) => a === b || NEAR.some((g) => g.includes(a as Colour) && g.includes(b as Colour))
const kindOf = (name: string) => (name.toLowerCase().split(' ').at(-1) ?? '').replace(/^(tee|t-?shirt|top)$/, 'tee')

/**
 * Takes the answer for a part. Whatever it says, every photo ends up in exactly one item. `from` says for each place
 * which photo it is a part of, if there were several things in some.
 */
export function readPairs(answer: unknown, photos: number[], from?: (number | undefined)[]): Found[] | null {
  const items = (answer as { items?: unknown })?.items
  if (!Array.isArray(items)) return null
  const left = new Set(photos)
  const out: Found[] = []
  const colours = new Map<Found, string>()
  /** Nothing about them contradicts itself. */
  const clean = new Set<Found>()
  for (const item of items) {
    const taken: number[] = []
    const views: (View | null)[] = []
    let twice = false
    for (const p of Array.isArray(item?.photos) ? item.photos : []) {
      const place = photos[Number(typeof p === 'object' ? p?.n : p) - 1]
      if (place === undefined) continue
      // One that was given away already makes both doubtful.
      if (!left.delete(place)) {
        twice = true
        for (const o of out) if (o.photos.includes(place)) (o.sure = false), clean.delete(o)
        continue
      }
      taken.push(place)
      views.push(Object.hasOwn(VIEWS, String(p?.view)) ? (p.view as View) : null)
    }
    if (!taken.length) continue
    // Two things that lie in the same photo are not the same one. Which of them was meant, the owner can tell.
    const source = (place: number) => from?.[place] ?? -1 - place
    if (new Set(taken.map(source)).size < taken.length) {
      const one = new Set(taken.map(source)).size === 1
      for (let i = taken.length - 1; i > 0; i--)
        if (one || taken.slice(0, i).some((p) => source(p) === source(taken[i]))) {
          left.add(taken[i])
          taken.splice(i, 1)
          views.splice(i, 1)
        }
      twice ||= !one
    }
    const crowded = (['front', 'back'] as const).some((v) => views.filter((x) => x === v).length > 1)
    const made: Found = {
      photos: taken,
      views,
      sure: item.sure !== false && !twice && !crowded,
      category: Object.hasOwn(CATEGORIES, String(item.category)) ? (item.category as Category) : null,
      name: nameCase(String(item.name ?? '').trim().slice(0, 60)),
    }
    out.push(made)
    if (!twice && !crowded) clean.add(made)
    colours.set(made, String(item.colour ?? ''))
  }
  // An answer about none of the photos is not an answer.
  if (!out.length) return null
  // The AI can be certain and wrong where two items look alike from behind, and careful where the order settles it.
  // A front with its back taken right after it is proof enough. So is an item that nothing else resembles.
  for (const f of out) {
    const places = [...f.photos].sort((a, b) => a - b)
    if (places.length < 2) continue
    if (!from && places.at(-1)! - places[0] < places.length && f.views[f.photos.indexOf(places[0])] === 'front') {
      f.sure ||= clean.has(f)
      continue
    }
    const colour = colours.get(f)
    if (!colour || out.some((o) => o !== f && o.category === f.category && kindOf(o.name) === kindOf(f.name) && alikeColour(colours.get(o)!, colour))) f.sure = false
  }
  for (const p of left) out.push({ photos: [p], views: [null], sure: false, category: null, name: '' })
  return out
}

/**
 * The next questions, once all parts have an answer. A front and its back can be in different parts, so photos that
 * found no partner are compared once more, with those of the same kind together.
 */
export function moreParts(parts: Part[]): Part[] {
  if (parts.length < 2 || parts.some((p) => !p.ordered)) return []
  const alone = parts.flatMap((p) => p.found!.filter((f) => f.photos.length === 1))
  const last = (name: string) => name.split(' ').at(-1)!
  alone.sort((a, b) => KINDS.indexOf(String(a.category)) - KINDS.indexOf(String(b.category)) || last(a.name).localeCompare(last(b.name)) || a.photos[0] - b.photos[0])
  return alone.length < 2 ? [] : split(alone.map((f) => f.photos[0]), false)
}

/** What all answers say together. The second look decides about the photos in it. */
export function together(parts: Part[]): Found[] {
  const again = parts.filter((p) => !p.ordered)
  const seen = new Set(again.flatMap((p) => p.photos))
  const all = [...parts.filter((p) => p.ordered).flatMap((p) => p.found!).filter((f) => !(f.photos.length === 1 && seen.has(f.photos[0]))), ...again.flatMap((p) => p.found!)]
  return all.sort((a, b) => Math.min(...a.photos) - Math.min(...b.photos))
}
/** Only pairs can be wrong. A photo by itself can be joined to another at any time. */
export const matchesOf = (found: Found[]): Match[] => found.map((f, id) => ({ id, photos: f.photos, ask: f.photos.length > 1 && !f.sure }))
export const alone = (count: number): Match[] => Array.from({ length: count }, (_, id) => ({ id, photos: [id], ask: false }))

interface Known {
  view: View | null
  category: Category | null
  name: string
}
/** How well another match goes with this one, for putting the likeliest first */
export function likeness(a: Match, b: Match, photos: Known[]): number {
  const [p, q] = [photos[a.photos[0]], photos[b.photos[0]]]
  const words = (k: Known) => k.name.toLowerCase().split(/\s+/).filter(Boolean)
  const sides = (m: Match) => m.photos.map((i) => photos[i].view)
  const other = (['front', 'back'] as const).some((v, i) => sides(a).includes(v) && sides(b).includes((['back', 'front'] as const)[i]))
  const near = Math.min(...a.photos.flatMap((x) => b.photos.map((y) => Math.abs(x - y))))
  return (p.category && p.category === q.category ? 9 : 0) + words(p).filter((w) => words(q).includes(w)).length * 2 + (other ? 2 : 0) + (near === 1 ? 1.5 : 0) - (b.photos.length > 1 ? 4 : 0) - near / 1000
}
