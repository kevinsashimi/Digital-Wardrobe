// What the AI is told when it is asked for outfits, and how its answer is read. No photos are involved.
import { type Weather } from './events.ts'
import { MOST, inOrder, judge, key, sharedOccasions, slotOf, type Idea } from './match.ts'
import { aboutText, type Profile } from './taste.ts'
import { CATEGORIES, COLOURS, CONDITIONS, MATERIALS, OCCASIONS, PATTERNS, TYPES, WARMTH, title, type Garment } from './model.ts'

export interface WishText {
  event: string
  weather: string
  items: string[]
  /** What the owner's profile says about them, without the name. Left out when it says nothing. */
  about?: string
}

/** As many as helper.py accepts */
export const MOST_ITEMS = 400
export const WISH_LENGTH = 300

const HOT = { hot: 'Hot, 30 degrees Celsius or more', warm: 'Warm, 22 to 30 degrees Celsius', cool: 'Cool, 14 to 22 degrees Celsius', cold: 'Cold, below 14 degrees Celsius' }

const ids = (items: Garment[]) => items.map((g) => g.id)

export function lineOf(g: Garment): string {
  const parts = [
    title(g),
    g.category && g.type && g.type !== 'other' ? TYPES[g.category][g.type] : g.category && CATEGORIES[g.category],
    g.colours.map((c) => COLOURS[c][0]).join(' and '),
    g.pattern && g.pattern !== 'plain' && g.pattern !== 'other' && PATTERNS[g.pattern],
    g.material && g.material !== 'other' && MATERIALS[g.material].toLowerCase(),
    g.warmth && `${WARMTH[g.warmth]} warmth`,
    g.occasions.length && `for ${g.occasions.map((o) => OCCASIONS[o]).join(', ')}`,
    g.rain && 'good in the rain',
    g.condition === 'worn' && `condition: ${CONDITIONS.worn}`,
    g.tags.length && `tags: ${g.tags.join(', ')}`,
  ]
  return parts.filter(Boolean).join('; ').replace(/\s+/g, ' ').slice(0, 300)
}

export const wishText = (event: string, w: Weather, items: Garment[], profile?: Profile): WishText => ({
  event: event.trim().replace(/\s+/g, ' ').slice(0, WISH_LENGTH),
  weather: [HOT[w.sky], w.rain && 'rain', w.inside && 'mostly indoors with air conditioning'].filter(Boolean).join(', '),
  items: items.map(lineOf),
  ...(profile && aboutText(profile) && { about: aboutText(profile) }),
})

/** Keeps only outfits made of these very items, whatever came back. */
export function readAnswer(answer: unknown, items: Garment[]): Idea[] {
  const list = (answer as { outfits?: unknown } | null)?.outfits
  if (!Array.isArray(list)) return []
  const found: Idea[] = []
  for (const o of list) {
    if (!Array.isArray(o?.items)) continue
    const picked = [...new Set<Garment>(o.items.flatMap((n: unknown) => items[Number(n) - 1] ?? []))]
    const has = (...slots: string[]) => picked.some((g) => slots.includes(slotOf(g)!))
    if (picked.length > MOST || !(has('piece') || (has('top') && has('bottom')))) continue
    const set = inOrder(picked)
    if (found.some((x) => key(ids(x.items)) === key(ids(set)))) continue
    const verdict = judge(set)
    const why = typeof o.why === 'string' ? o.why.trim().replace(/\s+/g, ' ').slice(0, 260) : ''
    found.push({ ...verdict, items: set, occasions: sharedOccasions(set), missing: [], why: why || verdict.why } as Idea)
  }
  return found.slice(0, 5)
}
