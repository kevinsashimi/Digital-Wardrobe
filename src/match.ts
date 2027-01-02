// Decides what goes together. Works from the details of the items alone, so it needs no connection and no AI.
import { COLOURS, OCCASIONS, brandKey, type Category, type Colour, type Garment, type Occasion } from './model.ts'

/** The places in an outfit. A one-piece takes the place of top and bottom. */
export const SLOTS = { outer: 'Outerwear', piece: 'One-piece', top: 'Top', bottom: 'Bottom', shoes: 'Shoes', bag: 'Bag', extra: 'Accessory' } as const
export type Slot = keyof typeof SLOTS
export const ORDER = Object.keys(SLOTS) as Slot[]
const PLACE: Record<Category, Slot> = { outerwear: 'outer', onepieces: 'piece', tops: 'top', bottoms: 'bottom', shoes: 'shoes', bags: 'bag', accessories: 'extra' }
export const slotOf = (g: Garment): Slot | null => (g.category ? PLACE[g.category] : null)
export const inOrder = (items: Garment[]) => [...items].sort((a, b) => ORDER.indexOf(slotOf(a)!) - ORDER.indexOf(slotOf(b)!))

/** How dressy each type is, from 0 for the sofa to 3.5 for a wedding */
const DRESS: Record<string, number> = {
  tshirt: 1, polo: 1.8, shirt: 2.5, blouse: 2.5, sweater: 2, hoodie: 0.7, tanktop: 0.5,
  jeans: 1.3, trousers: 3, chinos: 2, casualpants: 1.2, joggers: 0.4, leggings: 0.4, shorts: 0.6, skirt: 2,
  dress: 2.6, jumpsuit: 2.2, swimsuit: 0,
  blazer: 2.9, jacket: 1.4, coat: 2.4, cardigan: 2, gilet: 1.3,
  trainers: 1.1, dressshoes: 3.3, loafers: 2.4, boots: 1.7, heels: 3, sandals: 0.9, slippers: 0.2,
  backpack: 1.2, tote: 1.6, handbag: 2.3, crossbody: 1.5, briefcase: 3, travelbag: 1,
  belt: 2, hat: 1, scarf: 2, gloves: 2, tie: 3.2, watch: 2, sunglasses: 1.5, jewellery: 2.4, wallet: 2,
}
const NEUTRAL: Colour[] = ['black', 'white', 'cream', 'grey', 'beige', 'brown', 'navy', 'metallic']
const FAMILY: Partial<Record<Colour, string>> = { lightblue: 'blue', blue: 'blue', burgundy: 'red', red: 'red', pink: 'pink', olive: 'green', green: 'green' }
/** Strong colours that are known to look good side by side */
const PAIRS = ['blue+red', 'blue+pink', 'blue+orange', 'blue+yellow', 'blue+green', 'green+pink', 'green+orange', 'orange+purple', 'pink+red', 'purple+yellow']
const WARM: Colour[] = ['beige', 'brown', 'cream']
const DRESSY: Occasion[] = ['work', 'smart', 'formal']

/** Worn over another item of its category: a sweater over a shirt, a coat over a cardigan */
const OVER = ['sweater', 'hoodie', 'coat', 'jacket']
export const isOver = (g: Garment) => !!g.type && OVER.includes(g.type)
/** What the app puts together has no more than this. An outfit of the owner's own can have any number. */
export const MOST = 8

/** A pattern that is seen from afar */
export const bold = (g: Garment) => !!g.pattern && !['plain', 'textured'].includes(g.pattern)
export const is = (g: Garment, ...types: string[]) => !!g.type && types.includes(g.type)
/** What an item is good for. Something visibly worn is not for work or a dinner. */
export const occasionsOf = (g: Garment) => (g.condition === 'worn' ? g.occasions.filter((o) => !DRESSY.includes(o)) : g.occasions)
export const dress = (g: Garment) => {
  const known = g.type && DRESS[g.type]
  if (typeof known === 'number') return known
  return g.occasions.includes('formal') ? 3 : g.occasions.some((o) => o === 'smart' || o === 'work') ? 2.2 : 1.3
}

/** Occasions that every item of an outfit is good for. Items without any do not count. */
export function sharedOccasions(items: Garment[]): Occasion[] {
  const told = items.filter((g) => g.occasions.length)
  return told.length ? (Object.keys(OCCASIONS) as Occasion[]).filter((o) => told.every((g) => occasionsOf(g).includes(o))) : []
}

export interface Verdict {
  /** 0 to 100 */
  score: number
  /** The main reason, for the owner */
  why: string
  occasions: Occasion[]
}

const name = (c: Colour) => COLOURS[c][0]

export function judge(items: Garment[]): Verdict {
  let score = 60
  const faults: [number, string][] = []
  const fault = (points: number, why: string) => {
    score -= points
    faults.push([points, why])
  }
  const big = items.filter((g) => ['outer', 'top', 'bottom', 'piece'].includes(slotOf(g)!))
  const has = (...types: string[]) => items.some((g) => is(g, ...types))

  // --- things that do not go together, whatever their colour
  if (has('hoodie') && has('blazer')) fault(40, 'A hoodie does not go under a blazer')
  if (has('tie') && !has('shirt')) fault(45, 'A tie needs a shirt')
  if (has('joggers', 'leggings') && has('shirt', 'blazer', 'dressshoes', 'loafers', 'heels')) fault(38, 'Sports bottoms with dressy pieces')
  if (has('swimsuit') && has('blazer', 'coat', 'trousers', 'dressshoes', 'loafers', 'heels', 'boots')) fault(45, 'A swimsuit is for the beach')
  if (has('shorts') && has('coat', 'blazer', 'boots', 'dressshoes')) fault(28, 'Shorts are too light for the rest')
  if (has('sandals', 'slippers') && has('coat', 'scarf', 'gloves', 'tie')) fault(38, 'Open shoes with warm clothes')
  if (has('slippers') && has('shirt', 'blazer', 'trousers', 'chinos', 'dress', 'briefcase')) fault(30, 'Slippers are too casual for the rest')
  if (has('gloves', 'scarf') && !items.some((g) => slotOf(g) === 'outer' && g.type !== 'gilet')) fault(26, 'A scarf or gloves need a coat or jacket')
  if (has('wallet', 'travelbag')) fault(20, 'Not something that is seen with an outfit')

  // --- more than one of a kind
  const kind = (s: Slot) => items.filter((g) => slotOf(g) === s)
  const [tops, layers, extras] = [kind('top'), kind('outer'), kind('extra')]
  if (tops.length > 2) fault(30, 'Many tops at once')
  else if (tops.length === 2 && isOver(tops[0]) === isOver(tops[1]) && tops.every((g) => g.type)) fault(32, 'Two similar tops together')
  if (layers.length > 1 && (layers.length > 2 || isOver(layers[0]) === isOver(layers[1]))) fault(22, 'Two similar layers together')
  if (kind('shoes').length > 1) fault(40, 'Two pairs of shoes')
  if (kind('piece').length > 1) fault(36, 'Two one-pieces together')
  if (kind('bottom').length > 1 && !has('leggings')) fault(32, 'Two bottoms together')
  if (extras.some((g, i) => g.type && g.type !== 'jewellery' && extras.findIndex((x) => x.type === g.type) < i)) fault(24, 'Two accessories of the same kind')

  // --- how dressy
  const levels = items.map(dress)
  const gap = Math.max(...levels) - Math.min(...levels)
  score -= 6 * gap
  if (gap > 1.5) fault(14 + 26 * (gap - 1.5), 'One piece is much dressier than the rest')

  // --- warmth
  const warmth = big.flatMap((g) => g.warmth ?? [])
  if (warmth.length > 1 && Math.max(...warmth) - Math.min(...warmth) > 1) fault(18, 'Warm and light pieces together')

  // --- colour: the main one of each item
  const main = items.flatMap((g) => g.colours[0] ?? [])
  const strong = [...new Set(main.filter((c) => !NEUTRAL.includes(c)))]
  const families = [...new Set(strong.map((c) => FAMILY[c] ?? c))].sort()
  const known = big.flatMap((g) => g.colours[0] ?? [])
  if (families.length === 1) score += 20
  else if (!families.length) score += known.length ? 14 : 0
  else if (families.length === 2 && PAIRS.includes(families.join('+'))) score += 6
  else if (families.length === 2) fault(16, `${name(strong[0])} and ${name(strong[1]).toLowerCase()} compete a little`)
  else fault(30 + 6 * (families.length - 3), 'Many strong colours at once')
  const same = known.length - new Set(known).size
  if (same && new Set(known).size === 1 && known[0] !== 'black') fault(12 * same, 'The same colour from top to bottom')
  else if (same) score -= 7 * same
  if (new Set(main).size > 1 && new Set(main).size < 5) score += 8

  // --- pattern
  const prints = big.filter(bold)
  if (prints.length > 1) fault(20 * (prints.length - 1), 'More than one bold pattern')
  else if (prints.length === 1) score += 4

  // --- leather
  const shoe = items.find((g) => is(g, 'dressshoes', 'loafers', 'heels', 'boots'))
  const belt = items.find((g) => is(g, 'belt', 'briefcase'))
  if (shoe && belt) score += shoe.colours[0] === belt.colours[0] ? 6 : -6

  const occasions = sharedOccasions(items)
  if (occasions.length) score += 8
  else if (items.some((g) => g.occasions.length)) fault(24, 'These are for different occasions')

  score = Math.round(Math.max(0, Math.min(100, score)))
  const worst = faults.sort((a, b) => b[0] - a[0])[0]
  return { score, occasions, why: worst ? worst[1] : praise(families, strong, main, prints) }
}

function praise(families: string[], strong: Colour[], main: Colour[], bold: Garment[]) {
  if (bold.length === 1) return `The ${PATTERN_NAME[bold[0].pattern!] ?? 'pattern'} stand${bold[0].pattern === 'stripes' || bold[0].pattern === 'checks' || bold[0].pattern === 'dots' ? '' : 's'} out, the rest stays calm`
  if (families.length === 1) return `${name(strong[0])} stands out, the rest stays calm`
  if (families.length === 2) return `${name(strong[0])} and ${name(strong[1]).toLowerCase()} bring each other out`
  if (main.includes('navy') && main.some((c) => WARM.includes(c))) return 'Navy with warm tones always works'
  if (main.length && main.every((c) => c === 'black' || c === 'white' || c === 'grey')) return 'Black, white and grey: simple and sharp'
  return 'Quiet colours that go well together'
}
const PATTERN_NAME: Record<string, string> = { stripes: 'stripes', checks: 'checks', dots: 'dots', floral: 'floral print', camouflage: 'camouflage', colourblock: 'colour block', graphic: 'print', other: 'pattern' }

export interface Idea extends Verdict {
  items: Garment[]
  /** Needed to finish the outfit, but not in the wardrobe */
  missing: Slot[]
  /** Not there because the owner's profile leaves all of them out */
  leftOut?: Slot[]
  /** Something the owner should know about it */
  note?: string
}

/** More to go by than the items themselves: an event, the weather. */
export interface Wish {
  /** Items that are out of the question */
  allow?: (g: Garment) => boolean
  /** Items to use only when there is nothing else for that place */
  avoid?: (g: Garment) => boolean
  /** Points on top of those for how well the items go together */
  rate: (items: Garment[]) => number
}

/** Points on top of everything else, for what has nothing to do with looks: when it was worn last */
export type Tilt = (items: Garment[]) => number

/** The same numbers for the same seed, so an idea can be made again */
export function dice(seed: number) {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function some<T>(list: T[], n: number, random: () => number): T[] {
  const left = [...list]
  const out: T[] = []
  while (left.length && out.length < n) out.push(...left.splice(Math.floor(random() * left.length), 1))
  return out
}

export const key = (ids: string[]) => [...ids].sort().join()

/**
 * Up to `count` different outfits, best first. With `around` each of them has that item.
 * A big wardrobe is not tried in full: a different handful of each kind is taken every time.
 */
export function suggest(
  wardrobe: Garment[],
  { around, occasion, count = 5, seed = 1, skip = [], wish, tilt, allow = () => true, sure }: { around?: Garment; occasion?: Occasion | null; count?: number; seed?: number; skip?: string[]; wish?: Wish; tilt?: Tilt; /** Leaves items out. The one it is built around stays. */ allow?: (g: Garment) => boolean; /** Items that are always tried, however big the wardrobe is */ sure?: (g: Garment) => boolean } = {},
): Idea[] {
  const random = dice(seed)
  const value = (items: Garment[]) => judge(items).score + (wish?.rate(items) ?? 0) + (tilt?.(items) ?? 0)
  const fixed = around && slotOf(around)
  if (around && !fixed) return []
  const usable = wardrobe.filter((g) => slotOf(g) && (wish?.allow?.(g) ?? true) && allow(g) && !is(g, 'wallet', 'travelbag') && (!occasion || !g.occasions.length || occasionsOf(g).includes(occasion)))
  const pool = (s: Slot, n: number) => {
    const there = usable.filter((g) => slotOf(g) === s)
    const better = wish?.avoid ? there.filter((g) => !wish.avoid!(g)) : there
    const from = better.length ? better : there
    const first = sure ? from.filter(sure) : []
    return [...first, ...some(first.length ? from.filter((g) => !first.includes(g)) : from, Math.max(0, n - first.length), random)]
  }
  const of = (s: Slot, n: number) => (s === fixed ? [around!] : pool(s, n))
  const [tops, bottoms, pieces, shoes] = [of('top', 26), of('bottom', 20), of('piece', 14), of('shoes', 12)]

  // The body of the outfit, with whatever part there is when one is missing
  const bodies: Garment[][] = []
  if (fixed !== 'piece') {
    if (tops.length && bottoms.length) for (const t of tops) for (const b of bottoms) bodies.push([t, b])
    else for (const g of [...tops, ...bottoms]) bodies.push([g])
  }
  if (fixed !== 'top' && fixed !== 'bottom') for (const p of pieces) bodies.push([p])
  const outfits: Garment[][] = []
  for (const body of bodies) {
    const whole = fixed && !['top', 'bottom', 'piece', 'shoes'].includes(fixed) ? [...body, around!] : body
    if (shoes.length) for (const s of shoes) outfits.push([...whole, s])
    else outfits.push(whole)
  }
  const rated = outfits
    .map((items) => ({ items, rank: value(items) + random() * (wish ? 9 : 16) }))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 60)
    .map(({ items, rank }, i) => {
      // One or two finishing touches, where they make it better
      const wanted = (['outer', 'bag', 'extra'] as Slot[]).filter((s) => s !== fixed && ((wish && s === 'outer') || (i + s.length) % 3 !== 0))
      let best = items
      for (const s of wanted) {
        const now = value(best)
        const more = of(s, 8).map((g) => ({ g, score: value([...best, g]) })).sort((a, b) => b.score - a.score)[0]
        if (more && more.score >= now - (wish && s === 'outer' ? 0 : 2) && (wish || more.score > 45) && best.length < 5) best = [...best, more.g]
      }
      // A watch and a belt, say
      const one = best.filter((g) => slotOf(g) === 'extra')
      if (one.length === 1 && best.length < 6 && i % 2 === 0) {
        const now = value(best)
        const more = pool('extra', 8).filter((g) => g.type && g.type !== one[0].type && g.id !== one[0].id).map((g) => ({ g, score: value([...best, g]) })).sort((a, b) => b.score - a.score)[0]
        if (more && more.score >= now - 1) best = [...best, more.g]
      }
      return { items: best, rank: rank + (value(best) - value(items)) }
    })
    .map(({ items, rank }) => ({ items: inOrder(items), rank, ...judge(items) }))
    .filter((o) => o.items.length > 1 && o.score >= 40 && (!occasion || o.occasions.includes(occasion) || !o.items.some((g) => g.occasions.length)))
    .sort((a, b) => b.rank - a.rank)
    // For an event, nothing far behind the best: three good ones are better than five.
    .filter((o, _, all) => !wish || o.rank > all[0].rank - 34)

  // Clearly different ones first. In a small wardrobe they may have more in common.
  const seen = new Set(skip)
  const out: Idea[] = []
  for (let alike = around ? 2 : 1; alike < 6 && out.length < count; alike++)
    for (const o of rated) {
      if (out.length === count) break
      const id = key(o.items.map((g) => g.id))
      if (seen.has(id)) continue
      if (out.some((x) => x.items.filter((g) => o.items.includes(g)).length > alike)) continue
      seen.add(id)
      const slots = o.items.map((g) => slotOf(g)!)
      const absent = (['top', 'bottom', 'shoes'] as Slot[]).filter((s) => !slots.includes(s) && !(s !== 'shoes' && slots.includes('piece')))
      const leftOut = absent.filter((s) => wardrobe.some((g) => slotOf(g) === s) && !wardrobe.some((g) => slotOf(g) === s && allow(g)))
      out.push({ items: o.items, score: o.score, why: o.why, occasions: o.occasions, missing: absent.filter((s) => !leftOut.includes(s)), ...(leftOut.length && { leftOut }) })
    }
  return out
}

/** Other items for one place in an outfit, best first. What the owner's profile leaves out comes last. */
export function others(wardrobe: Garment[], items: Garment[], out: Garment, wish?: Wish, taste?: { allow: (g: Garment) => boolean; rate: Tilt }): Garment[] {
  const rest = items.filter((g) => g !== out)
  return wardrobe
    .filter((g) => slotOf(g) === slotOf(out) && !items.some((x) => x.id === g.id) && !is(g, 'wallet', 'travelbag') && (wish?.allow?.(g) ?? true))
    .map((g) => ({ g, score: judge([...rest, g]).score + (wish?.rate([...rest, g]) ?? 0) + (taste ? taste.rate([...rest, g]) - (taste.allow(g) ? 0 : 1000) : 0) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.g)
}

const NAMES: Partial<Record<Occasion, string[]>> = {
  work: ['Monday Meeting', 'Office Classic', 'Desk to Dinner', 'Big Presentation', 'Easy Office'],
  smart: ['Dinner Plans', 'City Evening', 'Gallery Night', 'Table for Two', 'After Dark'],
  formal: ['Best Dressed', 'The Big Day', 'Black Tie Night', 'Guest of Honour'],
  sport: ['Morning Run', 'Gym Day', 'On the Move', 'Extra Mile'],
  outdoor: ['Trail Day', 'Fresh Air', 'Into the Woods', 'Weather Ready'],
  beach: ['Sea Breeze', 'Sandy Feet', 'Beach Day'],
  home: ['Slow Sunday', 'Sofa Season', 'Lazy Morning'],
  casual: ['Weekend Coffee', 'Market Run', 'Sunday Stroll', 'Slow Saturday', 'Coffee Date', 'Around Town'],
}
/** A name to start from. Never one that is taken. */
const EVENT_NAMES: Record<string, string[]> = {
  wedding: ['Guest of Honour', 'The Big Day', 'Happily Ever After'],
  party: ['Party People', 'Night Out', 'Good Company', 'After Dark'],
  dinner: ['Dinner Plans', 'Table for Two', 'Second Helping'],
  date: ['Date Night', 'Table for Two', 'Butterflies'],
  interview: ['First Impression', 'Dream Job', 'Big Interview'],
  family: ['Family Gathering', 'Sunday Lunch', 'All Together'],
  festive: ['Festive Cheer', 'Holiday Best', 'Season of Joy'],
  funeral: ['Quiet Respect', 'In Memory'],
  travel: ['Long Flight', 'On the Road', 'Window Seat'],
}
export function newName(occasions: string[], taken: string[], random = Math.random) {
  const used = new Set(taken.map(brandKey))
  const free = occasions.flatMap((o) => NAMES[o as Occasion] ?? EVENT_NAMES[o] ?? []).filter((n) => !used.has(brandKey(n)))
  if (free.length) return free[Math.floor(random() * Math.min(free.length, 4))]
  for (let n = 1; ; n++) if (!used.has(brandKey(`Outfit ${n}`))) return `Outfit ${n}`
}

/** Ideas that were not shown lately. When there are too few of those, the ones shown longest ago come next. */
export function freshIdeas(wardrobe: Garment[], { shown, skip = [], count = 6, ...rest }: { shown: string[]; skip?: string[]; count?: number; seed?: number; occasion?: Occasion | null; tilt?: Tilt; wish?: Wish; allow?: (g: Garment) => boolean }): Idea[] {
  const keyOf = (o: Idea) => key(o.items.map((g) => g.id))
  const fresh = suggest(wardrobe, { ...rest, count, skip: [...skip, ...shown] })
  if (fresh.length >= count) return fresh
  const old = suggest(wardrobe, { ...rest, count: count + shown.length, skip: [...skip, ...fresh.map(keyOf)] })
  return [...fresh, ...old.sort((a, b) => shown.indexOf(keyOf(a)) - shown.indexOf(keyOf(b)))].slice(0, count)
}
