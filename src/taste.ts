// The owner's profile, and what follows from it for suggestions. Works offline, like match.ts. Everything in it is optional.
import { bold, dress, is, slotOf, type Tilt } from './match.ts'
import { COLOURS, TYPES, type Colour, type Garment, type Occasion } from './model.ts'

export const GENDERS = { male: 'Male', female: 'Female' } as const
export const CLIMATES = { hot: 'Hot all year', mild: 'Mild', seasons: 'Four seasons' } as const
export const FEELS = { cold: 'Cold', between: 'In between', warm: 'Warm' } as const
export const STYLES = { relaxed: 'Relaxed', classic: 'Classic', smart: 'Smart', sporty: 'Sporty', minimal: 'Minimal', colourful: 'Colourful' } as const
export const LIKES = { plain: 'Plain only', few: 'A few', love: 'I love them' } as const
export const WORK = { casual: 'Casual', smartcasual: 'Smart casual', business: 'Business', formal: 'Formal' } as const
export type Style = keyof typeof STYLES
export type WorkCode = keyof typeof WORK

export interface Profile {
  /** There is only one */
  id: 'me'
  name: string
  gender: keyof typeof GENDERS | null
  climate: keyof typeof CLIMATES | null
  feel: keyof typeof FEELS | null
  styles: Style[]
  patterns: keyof typeof LIKES | null
  work: WorkCode | null
  love: Colour[]
  avoid: Colour[]
  /** Types never to suggest. Each is in one category only. */
  never: string[]
  updated: number
}
export const NOBODY: Profile = { id: 'me', name: '', gender: null, climate: null, feel: null, styles: [], patterns: null, work: null, love: [], avoid: [], never: [], updated: 0 }

/** Every type by name. "Other" says nothing, so it cannot be left out. */
export const TYPE_NAMES: Record<string, string> = Object.assign({}, ...Object.values(TYPES).map(({ other: _, ...rest }) => rest))

/** Whatever was stored or came with a backup, as a profile the app understands */
export function readProfile(x: any): Profile | null {
  if (!x || typeof x !== 'object') return null
  const one = <K extends string>(v: unknown, known: Record<K, unknown>) => (typeof v === 'string' && Object.hasOwn(known, v) ? (v as K) : null)
  const many = <K extends string>(v: unknown, known: Record<K, unknown>) => (Array.isArray(v) ? [...new Set(v)].filter((k): k is K => one(k, known) !== null) : [])
  const love = many<Colour>(x.love, COLOURS)
  return {
    id: 'me',
    name: String(x.name ?? '').slice(0, 30),
    gender: one(x.gender, GENDERS),
    climate: one(x.climate, CLIMATES),
    feel: one(x.feel, FEELS),
    styles: many<Style>(x.styles, STYLES),
    patterns: one(x.patterns, LIKES),
    work: one(x.work, WORK),
    love,
    avoid: many<Colour>(x.avoid, COLOURS).filter((c) => !love.includes(c)),
    never: many(x.never, TYPE_NAMES),
    updated: Number.isFinite(x.updated) ? x.updated : 0,
  }
}

/** Whether it changes what is suggested. A name and a gender alone do not. */
export const guides = (p: Profile) => !!(p.climate || p.feel || p.styles.length || p.patterns || p.love.length || p.avoid.length || p.never.length)

// --- What suits the owner ----------------------------------------------------------------------------

/** How dressy, on the scale of match.ts. The other two styles are about colour. */
const LEVEL: Partial<Record<Style, number>> = { relaxed: 1.2, classic: 2.1, smart: 2.7, sporty: 0.8 }
const WORK_LEVEL: Record<WorkCode, number> = { casual: 1.3, smartcasual: 2, business: 2.7, formal: 3 }
const VIVID: Colour[] = ['blue', 'green', 'yellow', 'orange', 'red', 'burgundy', 'pink', 'purple']

const cloth = (items: Garment[]) => items.filter((g) => ['outer', 'top', 'bottom', 'piece'].includes(slotOf(g)!))
const levelOf = (items: Garment[]) => {
  const big = cloth(items)
  return big.reduce((n, g) => n + dress(g), 0) / Math.max(1, big.length)
}
const vivid = (items: Garment[]) => cloth(items).filter((g) => g.colours.some((c) => VIVID.includes(c))).length
const patterned = (items: Garment[]) => cloth(items).filter(bold)
const hasOuter = (items: Garment[]) => items.some((g) => slotOf(g) === 'outer')
const thick = (g: Garment) => (g.warmth ?? 1) > 2 || is(g, 'sweater', 'hoodie')
const airy = (items: Garment[]) => !hasOuter(items) && !cloth(items).some(thick) && !items.some((g) => is(g, 'gloves') || (is(g, 'scarf', 'hat') && (g.warmth ?? 1) > 1))
const bare = (items: Garment[]) => items.filter((g) => is(g, 'shorts', 'skirt', 'dress', 'swimsuit', 'tanktop', 'sandals')).length

/** Whether an outfit really is that style */
export function isStyle(s: Style, items: Garment[]): boolean {
  if (s === 'minimal') return !vivid(items) && !patterned(items).length
  if (s === 'colourful') return vivid(items) > 0
  return Math.abs(levelOf(items) - LEVEL[s]!) <= (s === 'sporty' ? 0.5 : 0.6)
}
const fit = (s: Style, items: Garment[]) => {
  if (s === 'minimal') return -14 * vivid(items) - 14 * patterned(items).length
  if (s === 'colourful') return vivid(items) ? 12 : -14
  const sporty = s === 'sporty' ? (items.some((g) => is(g, 'trainers')) ? 6 : -10) : 0
  return -20 * Math.max(0, Math.abs(levelOf(items) - LEVEL[s]!) - 0.2) + sporty
}

export interface Taste {
  /** What the owner never wants suggested: some types and colours. They can still choose those themselves. */
  allow: (g: Garment) => boolean
  /** Points on top of those for how well the items go together */
  rate: Tilt
}

/**
 * For an event, the occasion and the weather that were chosen come first: the climate then says nothing, and the
 * style only a little.
 */
export function tasteOf(p: Profile | null | undefined, { occasion, event = false }: { occasion?: Occasion | null; event?: boolean } = {}): Taste {
  if (!p) return { allow: () => true, rate: () => 0 }
  const never = new Set(p.never)
  const avoid = new Set<Colour>(p.avoid)
  const climate = event ? null : p.climate
  return {
    allow: (g) => !(g.type && never.has(g.type)) && !g.colours.some((c) => avoid.has(c)),
    rate(items) {
      let n = 0
      const outer = items.filter((g) => slotOf(g) === 'outer')
      const big = cloth(items)
      const knit = big.filter((g) => slotOf(g) !== 'outer' && thick(g)).length
      if (climate === 'hot') {
        // A blazer may be expected at work or a dinner.
        for (const g of outer) n -= is(g, 'blazer') && occasion && ['work', 'smart', 'formal'].includes(occasion) ? 22 : 60
        n -= 50 * knit + 40 * items.filter((g) => slotOf(g) === 'extra' && (is(g, 'gloves') || (is(g, 'scarf', 'hat') && (g.warmth ?? 1) > 1))).length
        if (big.some((g) => g.material === 'linen')) n += 6
      }
      if (climate === 'mild') n -= 40 * outer.filter((g) => is(g, 'coat') || (g.warmth ?? 1) > 2).length + 30 * items.filter((g) => is(g, 'gloves')).length
      if (p.feel === 'cold') n += (climate === 'hot' ? 0 : outer.length || knit ? 14 : -6) - 13 * bare(items)
      if (p.feel === 'warm') n -= (event ? 5 : 16) * (outer.length + knit)

      // One of the chosen styles is enough, so that more of them give more variety and not a mixture.
      const levels = p.styles.filter((s) => LEVEL[s])
      const looks = p.styles.filter((s) => !LEVEL[s])
      const work = occasion === 'work' && p.work
      if (work) n -= 20 * Math.max(0, Math.abs(levelOf(items) - WORK_LEVEL[work]) - 0.2)
      if (levels.length) n += (event || work ? 0.3 : 1) * Math.max(...levels.map((s) => fit(s, items)))
      if (looks.length) n += (event ? 0.5 : 1) * Math.max(...looks.map((s) => fit(s, items)))

      const prints = patterned(items).length
      if (p.patterns === 'plain') n -= 50 * prints
      if (p.patterns === 'few') n -= 4 * prints // the rules of match.ts like one pattern in an outfit
      if (p.patterns === 'love' && prints) n += 8
      const liked = new Set(big.flatMap((g) => g.colours).filter((c) => p.love.includes(c))).size
      return n + (liked ? 5 + 3 * Math.min(2, liked - 1) : 0)
    },
  }
}

const enough = (items: Garment[]) => {
  const has = (s: string) => items.some((g) => slotOf(g) === s)
  return has('piece') || (has('top') && has('bottom'))
}
/** The wardrobe has enough for an outfit, but not without what the profile leaves out. */
export const tooStrict = (wardrobe: Garment[], taste: Taste) => enough(wardrobe) && !enough(wardrobe.filter(taste.allow))

// --- In words ------------------------------------------------------------------------------------------

const plural = (type: string) =>
  ({ dress: 'dresses', scarf: 'scarves', watch: 'watches', crossbody: 'crossbody bags', jewellery: 'jewellery' })[type] ??
  TYPE_NAMES[type].toLowerCase().replace(/^t-/, 'T-').replace(/s?$/, 's')
export const typesOf = plural
const colour = (c: Colour) => COLOURS[c][0].toLowerCase()
const list = (words: string[], by: string) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${by} ${words.at(-1)}`)
const some = (words: string[]) => (words.length > 3 ? `${words.slice(0, 2).join(', ')} and ${words.length - 2} more` : list(words, 'or'))

/** Why this outfit suits the owner. Says only what is true of these very items. `styles` are those it was made for. */
export function told(p: Profile, items: Garment[], styles: Style[] = p.styles): string[] {
  const out: string[] = []
  const names = (s: Style[]) => s.map((x) => STYLES[x]).join(' and ')
  const are = styles.filter((s) => isStyle(s, items))
  const none = styles.filter((s) => !isStyle(s, items))
  if (are.length) out.push(are.length === p.styles.length ? `${names(are)}, as you like it` : `This one is ${names(are)}, from your ${p.styles.length} styles`)
  if (none.length) out.push(`Nothing ${names(none)} with these items and choices`)
  if (p.climate === 'hot' && airy(items)) out.push(p.feel === 'cold' && !bare(items) ? 'Light for the heat, but nothing short, as you easily feel cold' : 'Light, as it is hot where you live')
  if (p.climate === 'mild' && p.feel !== 'cold' && !items.some((g) => is(g, 'coat'))) out.push('No heavy coat, as it is mild where you live')
  const layer = hasOuter(items) || cloth(items).some(thick)
  if (p.climate !== 'hot' && p.feel === 'cold' && layer) out.push('A warm layer, as you easily feel cold')
  if (p.climate !== 'hot' && p.feel === 'warm' && !layer) out.push('No extra layer, as you easily feel warm')
  const liked = [...new Set(cloth(items).flatMap((g) => g.colours))].filter((c) => p.love.includes(c))
  if (liked.length) out.push(`With ${list(liked.map(colour), 'and')}, which you like`)
  const prints = patterned(items).length
  if (p.patterns === 'love' && prints) out.push('With a pattern, which you love')
  const without = [...p.avoid.map(colour), ...p.never.map(plural), ...(p.patterns === 'plain' && !prints ? ['patterns'] : [])]
  if (without.length) out.push(`Without ${some(without)}`)
  return out
}

/** A few words about the profile, for Settings */
export const summary = (p: Profile) =>
  [p.climate && CLIMATES[p.climate], p.styles.map((s) => STYLES[s]).join(', '), p.love.length && `likes ${list(p.love.slice(0, 4).map(colour), 'and')}`].filter(Boolean).join(' · ')

/** What the AI is told about the wearer when it is asked for outfits. Never the name. */
export function aboutText(p: Profile): string {
  const lower = (s: string) => s.toLowerCase()
  return [
    p.gender && lower(GENDERS[p.gender]),
    p.climate && `lives where it is ${{ hot: 'hot all year', mild: 'mild all year', seasons: 'warm in summer and cold in winter' }[p.climate]}`,
    p.feel && p.feel !== 'between' && `easily feels ${p.feel}`,
    p.styles.length && `likes any of these styles: ${p.styles.map((s) => lower(STYLES[s])).join(', ')}`,
    p.patterns && { plain: 'wears plain clothes only', few: 'likes a few patterns', love: 'loves patterns' }[p.patterns],
    p.love.length && `likes the colours ${p.love.map(colour).join(', ')}`,
    p.avoid.length && `avoids the colours ${p.avoid.map(colour).join(', ')}`,
    p.work && `dress code at work: ${lower(WORK[p.work])}`,
  ]
    .filter(Boolean)
    .join('; ')
    .slice(0, 600)
}
