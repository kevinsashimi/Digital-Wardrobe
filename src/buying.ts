// Whether something new would earn its place in the wardrobe. Works from details alone, offline, like match.ts.
import { bold, is, judge, slotOf, type Slot } from './match.ts'
import { COLOURS, type Category, type Colour, type Garment, type Occasion, type Warmth } from './model.ts'
import { TYPE_NAMES, tasteOf, typesOf, type Profile } from './taste.ts'
import type { History } from './worn.ts'

/** From this score on, items go together well enough to count */
const GOOD = 84
/** Something warm over light clothes loses points, although that is what a coat is for */
const GOOD_OVER = 78
/** With fewer things to wear it with, nobody can tell */
const ENOUGH = 6
/** Beyond this the number says nothing any more */
export const MANY = 50

/** early: too few items to tell. no: may not be needed. maybe: think it over. yes: a good addition */
export type Level = 'early' | 'no' | 'maybe' | 'yes'

export interface Advice {
  level: Level
  title: string
  why: string
  /** What the owner has that is like it, those most like it first */
  like: Garment[]
  /** How many of the items it could be worn with go with it. Null for what is not part of an outfit, such as a wallet. */
  goes: { with: number; of: number; kind: string; outfits: number } | null
  /** How often each of the owner's others of its type is worn in a month. Null when the diary cannot tell yet. */
  monthly: number | null
  /** What the profile says about it */
  mine: { good: boolean; text: string }[]
}

const NEAR: Colour[][] = [['white', 'cream'], ['cream', 'beige']]
/** 2: very like it. 1: close to it. 0: something else */
function alike(a: Garment, b: Garment): 0 | 1 | 2 {
  if (!a.category || a.category !== b.category || (a.type ?? 'other') !== (b.type ?? 'other') || bold(a) !== bold(b)) return 0
  const [x, y] = [a.colours[0], b.colours[0]]
  if (!x || !y) return 0
  if (bold(a) && a.pattern !== b.pattern) return 0
  const cloth = !a.material || !b.material || a.material === b.material
  if (x === y) return cloth && !(a.type === 'other' || !a.type) ? 2 : 1
  return NEAR.some((n) => n.includes(x) && n.includes(y)) ? 1 : 0
}

const KIND: Partial<Record<Slot, string>> = { top: 'bottoms and shoes', bottom: 'tops and shoes', piece: 'shoes' }

/** What goes with it, out of all it could be worn with */
export function goesWith(g: Garment, wardrobe: Garment[]): NonNullable<Advice['goes']> {
  const slot = slotOf(g)!
  const of = (s: Slot) => wardrobe.filter((x) => x.id !== g.id && slotOf(x) === s)
  const [tops, bottoms, pieces, shoes] = (['top', 'bottom', 'piece', 'shoes'] as Slot[]).map(of)
  const pairs = <T, U>(a: T[], b: U[]) => a.flatMap((x) => b.map((y): [T, U] => [x, y]))
  const bodies = [...pairs(tops, bottoms), ...pieces.map((p) => [p])]
  const sets: Garment[][] =
    slot === 'top' ? (shoes.length ? pairs(bottoms, shoes) : bottoms.map((b) => [b]))
    : slot === 'bottom' ? (shoes.length ? pairs(tops, shoes) : tops.map((t) => [t]))
    : slot === 'piece' ? shoes.map((s) => [s])
    : bodies
  const enough = slot === 'outer' ? GOOD_OVER : GOOD
  const good = sets.filter((s) => judge([...s, g]).score >= enough)
  return { with: new Set(good.flat()).size, of: new Set(sets.flat()).size, outfits: good.length, kind: KIND[slot] ?? 'items' }
}

const colour = (c: Colour) => COLOURS[c][0].toLowerCase()
const isWarm = (g: Garment) => slotOf(g) === 'outer' || (g.warmth ?? 1) > 2 || is(g, 'sweater', 'hoodie', 'gloves')

export function advise(g: Garment, all: Garment[], h: History, profile: Profile): Advice {
  const taste = tasteOf(profile)
  const wardrobe = all.filter((x) => x.id !== g.id)
  const like = wardrobe
    .map((x) => ({ x, n: alike(g, x) }))
    .filter(({ n }) => n)
    .sort((a, b) => b.n - a.n || h.item(b.x.id).count - h.item(a.x.id).count)
  const same = like.filter(({ n }) => n === 2).length
  const seen = !is(g, 'wallet', 'travelbag') && !!slotOf(g)
  const goes = seen ? goesWith(g, wardrobe.filter(taste.allow)) : null

  const peers = g.type && g.type !== 'other' ? wardrobe.filter((x) => x.type === g.type) : []
  const monthly = h.kept >= 30 && peers.length ? (peers.reduce((n, x) => n + h.item(x.id).count, 0) / peers.length / h.kept) * 30 : null

  const mine: Advice['mine'] = []
  const avoided = g.colours.filter((c) => profile.avoid.includes(c))
  if (avoided.length) mine.push({ good: false, text: `You avoid ${avoided.map(colour).join(' and ')}` })
  if (g.type && profile.never.includes(g.type)) mine.push({ good: false, text: `You do not want ${typesOf(g.type)} suggested` })
  const hot = (profile.climate === 'hot' && isWarm(g)) || (profile.climate === 'mild' && is(g, 'coat', 'gloves'))
  if (hot) mine.push({ good: false, text: `Warm for where you live` })
  const liked = g.colours.filter((c) => profile.love.includes(c))
  if (liked.length) mine.push({ good: true, text: `In ${liked.map(colour).join(' and ')}, which you like` })

  const share = goes && goes.of ? goes.with / goes.of : 0
  const [level, title, why]: [Level, string, string] =
    same ? ['no', 'You may not need it', same === 1 ? 'You already have something very like it.' : `You already have ${same} very like it.`]
    : avoided.length || (g.type && profile.never.includes(g.type)) ? ['no', 'It may not be for you', 'Your profile says you would rather not wear this.']
    : goes && goes.of < ENOUGH ? ['early', 'Too early to say', 'Add more of your own clothes first, so the app can tell what it goes with.']
    : hot ? ['maybe', 'Think it over', 'You would rarely need something this warm.']
    : like.length ? ['maybe', 'Think it over', like.length === 1 ? 'It is close to something you have.' : `It is close to ${like.length} you have.`]
    : goes && !goes.with ? ['maybe', 'Think it over', 'It hardly goes with anything you have.']
    : goes && share < (slotOf(g) === 'piece' ? 0.25 : 0.4) ? ['maybe', 'Think it over', 'It goes with only some of what you have.']
    : ['yes', 'A good addition', goes ? 'It goes well with what you have, and you have nothing like it.' : 'You have nothing like it yet.']
  return { level, title, why, like: like.map(({ x }) => x), goes, monthly, mine }
}

/** "1,299.00", "S$ 45" or "39,90" as a number */
export function readPrice(typed: string): number | null {
  let t = typed.replace(/[^\d.,]/g, '')
  const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','))
  // The last sign is a decimal one if one or two digits follow. The others only group thousands.
  const cents = last >= 0 && /^\d{1,2}$/.test(t.slice(last + 1))
  t = cents ? `${t.slice(0, last).replace(/[.,]/g, '')}.${t.slice(last + 1)}` : t.replace(/[.,]/g, '')
  const n = Number(t)
  return t && Number.isFinite(n) && n > 0 && n < 1e7 ? n : null
}
/** What it would cost each time in the first year, worn as often as the others of its type */
export function perWear(price: number, monthly: number): string {
  const each = price / Math.max(1, Math.round(monthly * 12))
  return each >= 100 ? String(Math.round(each)) : each.toFixed(2)
}
export const outfitsText = (n: number) => (n > MANY ? `More than ${MANY} new outfits` : n === 1 ? '1 new outfit' : `${n} new outfits`)
export const oftenText = (monthly: number) => (monthly < 0.75 ? 'less than once a month' : monthly < 1.5 ? 'once a month' : `${Math.round(monthly)} times a month`)

// --- What would help most ------------------------------------------------------------------------------

export interface Basic {
  category: Category
  type: string
  colour: Colour
  occasions: Occasion[]
  warmth: Warmth
  /** Offered only to those who have not said otherwise */
  not?: 'male'
}
const basic = (category: Category, type: string, colours: Colour[], occasions: Occasion[], warmth: Warmth = 1, not?: 'male'): Basic[] =>
  colours.map((colour) => ({ category, type, colour, occasions, warmth, ...(not && { not }) }))
/** Plain things that most wardrobes can use */
const BASICS: Basic[] = [
  ...basic('tops', 'tshirt', ['white', 'black', 'navy', 'grey'], ['casual']),
  ...basic('tops', 'polo', ['white', 'navy'], ['casual', 'work', 'smart']),
  ...basic('tops', 'shirt', ['white', 'lightblue'], ['work', 'smart', 'casual']),
  ...basic('tops', 'sweater', ['navy', 'grey', 'cream'], ['casual', 'work', 'smart'], 3),
  ...basic('bottoms', 'jeans', ['navy', 'black'], ['casual', 'smart'], 2),
  ...basic('bottoms', 'chinos', ['beige', 'navy', 'grey', 'olive'], ['casual', 'work', 'smart']),
  ...basic('bottoms', 'trousers', ['grey', 'black', 'navy'], ['work', 'smart', 'formal']),
  ...basic('bottoms', 'shorts', ['beige', 'navy'], ['casual']),
  ...basic('bottoms', 'skirt', ['black', 'beige'], ['casual', 'work', 'smart'], 1, 'male'),
  ...basic('outerwear', 'jacket', ['navy', 'olive'], ['casual'], 2),
  ...basic('outerwear', 'blazer', ['navy', 'grey'], ['work', 'smart', 'formal'], 2),
  ...basic('shoes', 'trainers', ['white', 'black', 'grey'], ['casual']),
  ...basic('shoes', 'loafers', ['brown', 'black'], ['work', 'smart', 'casual']),
]
export const basicName = (b: Basic) => `${COLOURS[b.colour][0]} ${TYPE_NAMES[b.type]}`

const asGarment = (b: Basic): Garment => ({
  id: `basic-${b.type}-${b.colour}`, name: '', brand: '', category: b.category, type: b.type, colours: [b.colour], pattern: 'plain', material: null, warmth: b.warmth,
  occasions: b.occasions, rain: false, condition: null, tags: [], pictures: [], pending: [], arranged: false, edited: [], favourite: false, created: 0, updated: 0, deleted: null,
})
/** The basics that would make the most new outfits, each for another place. Nothing the owner has, wants already or avoids. */
export function helpful(all: Garment[], wishes: Garment[], profile: Profile, count = 3): { basic: Basic; goes: NonNullable<Advice['goes']> }[] {
  const taste = tasteOf(profile)
  const own = all.filter(taste.allow)
  const found = BASICS.filter((b) => b.not !== profile.gender || !b.not)
    .map((basic) => ({ basic, g: asGarment(basic) }))
    .filter(({ g }) => taste.allow(g) && !(profile.climate === 'hot' && isWarm(g)) && ![...all, ...wishes].some((x) => alike(g, x)))
    .map(({ basic, g }) => ({ basic, goes: goesWith(g, own) }))
    .filter(({ goes }) => goes.of >= ENOUGH && goes.with / goes.of >= 0.4)
    .sort((a, b) => b.goes.outfits - a.goes.outfits)
  return found.filter((f, i) => found.findIndex((x) => x.basic.category === f.basic.category) === i).slice(0, count)
}
