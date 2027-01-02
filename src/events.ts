// What to wear for an event in a certain weather. Like match.ts it works from the details alone, offline.
import { dress, is, judge, slotOf, suggest, type Idea, type Tilt, type Wish } from './match.ts'
import type { WorkCode } from './taste.ts'
import { TYPES, type Colour, type Garment, type Occasion } from './model.ts'

export const SKIES = { hot: 'Hot', warm: 'Warm', cool: 'Cool', cold: 'Cold' } as const
export type Sky = keyof typeof SKIES
export interface Weather {
  sky: Sky
  rain: boolean
  inside: boolean
}

interface Event {
  label: string
  /** For a heading: "For a wedding" */
  a: string
  /** How dressy, on the scale of match.ts */
  from: number
  to: number
  /** Occasions of the app that come closest */
  like: Occasion[]
  /** The end of a sentence such as "Light pieces for the heat, right for a nice table" */
  says: string
}
export const EVENTS = {
  wedding: { label: 'Wedding', a: 'a wedding', from: 2.3, to: 3.3, like: ['formal', 'smart'], says: 'dressy enough for a wedding' },
  party: { label: 'Party', a: 'a party', from: 1.5, to: 2.8, like: ['smart', 'casual'], says: 'smart but relaxed' },
  dinner: { label: 'Dinner', a: 'a dinner', from: 1.8, to: 2.9, like: ['smart'], says: 'right for a nice table' },
  date: { label: 'Date', a: 'a date', from: 1.5, to: 2.7, like: ['smart', 'casual'], says: 'smart without trying too hard' },
  interview: { label: 'Interview', a: 'an interview', from: 2.3, to: 3.3, like: ['work', 'formal'], says: 'sharp and serious' },
  office: { label: 'Office', a: 'a day at the office', from: 1.8, to: 3, like: ['work'], says: 'right for the office' },
  family: { label: 'Family', a: 'a family day', from: 1.1, to: 2.3, like: ['casual', 'smart'], says: 'neat and easy' },
  festive: { label: 'Festive', a: 'a festive day', from: 1.5, to: 2.8, like: ['smart', 'casual', 'formal'], says: 'good for a celebration' },
  funeral: { label: 'Funeral', a: 'a funeral', from: 2.1, to: 3.4, like: ['formal', 'work', 'smart'], says: 'dark and restrained' },
  outdoors: { label: 'Outdoors', a: 'a day outdoors', from: 0.5, to: 1.6, like: ['outdoor', 'sport', 'casual'], says: 'easy to move in' },
  beach: { label: 'Beach', a: 'the beach', from: 0, to: 1.2, like: ['beach', 'casual'], says: 'easy to take off' },
  travel: { label: 'Travel', a: 'a journey', from: 0.8, to: 2, like: ['casual', 'outdoor'], says: 'comfortable for hours of sitting' },
} satisfies Record<string, Event>
export type EventName = keyof typeof EVENTS

/** Days without an event. `occasion` is what the items have to be for, if anything. */
export const PLAIN = {
  everyday: { label: 'Everyday', occasion: null },
  sport: { label: 'Sport', occasion: 'sport' },
  home: { label: 'At home', occasion: 'home' },
} as const satisfies Record<string, { label: string; occasion: Occasion | null }>
export type PlainDay = keyof typeof PLAIN
/** Only the weather counts. How dressy it is, is up to the owner. */
export const weatherOnly = (w: Weather): Plan => ({ ...w, event: 'family', as: { from: 0, to: 4, like: ['casual', 'work', 'smart', 'formal', 'sport', 'outdoor', 'beach', 'home'] } })

export interface Plan extends Weather {
  event: EventName
  /** The dress code at the owner's work, if it is known */
  work?: WorkCode | null
  /** Where something else differs from that event, such as a theme park from a day outdoors */
  as?: Partial<Event>
  /** Types that are out of the question for it, and those to use only when there is nothing else */
  never?: readonly string[]
  rather?: readonly string[]
}
const OFFICE: Record<WorkCode, Partial<Event>> = {
  casual: { from: 1, to: 2.1, like: ['work', 'casual'] },
  smartcasual: { from: 1.8, to: 2.5 },
  business: { from: 2.3, to: 3.1 },
  formal: { from: 2.6, to: 3.4, like: ['work', 'formal'] },
}
const eventOf = ({ event, work, as }: Plan): Event => ({ ...EVENTS[event], ...(event === 'office' && work && OFFICE[work]), ...as })

const QUIET: Colour[] = ['black', 'white', 'grey', 'navy']
const BRIGHT: Colour[] = ['red', 'burgundy', 'pink', 'orange', 'yellow', 'green', 'purple', 'metallic']
const typeName = (g: Garment) => (g.category && g.type && g.type !== 'other' ? TYPES[g.category][g.type].toLowerCase() : 'item')
const main = (items: Garment[]) => items.filter((g) => !['bag', 'extra'].includes(slotOf(g)!))
const part = (items: Garment[], ...slots: string[]) => items.filter((g) => slots.includes(slotOf(g)!))
const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / Math.max(1, n.length)

export function wishFor(plan: Plan): Wish {
  const { event, sky, rain, inside } = plan
  const e = eventOf(plan)
  const dressy = e.from >= 1.8
  // On an ordinary warm day nobody expects a jacket.
  const ordinary = e.from === 0 && e.to === 4
  return {
    allow: (g) =>
      !(plan.never && is(g, ...plan.never)) &&
      !(g.condition === 'worn' && dressy) &&
      !(is(g, 'swimsuit') && event !== 'beach') &&
      !(is(g, 'slippers') && event !== 'beach') &&
      !(is(g, 'sandals') && (dressy || rain || sky === 'cool' || sky === 'cold')) &&
      !(is(g, 'briefcase') && !['interview', 'office'].includes(event)) &&
      !(is(g, 'backpack', 'travelbag') && dressy && event !== 'office') &&
      !(is(g, 'handbag') && event === 'outdoors') &&
      !(is(g, 'tie') && !['wedding', 'interview', 'funeral', 'office'].includes(event)) &&
      // No gloves, wool hats or warm scarves without the cold. A silk scarf is fine.
      !((sky === 'hot' || sky === 'warm') && slotOf(g) === 'extra' && (is(g, 'gloves') || (g.warmth ?? (is(g, 'scarf') ? 3 : 1)) > 1)),
    avoid: (g) =>
      (!!plan.rather && is(g, ...plan.rather)) ||
      (dressy && is(g, 'tshirt', 'tanktop', 'hoodie', 'joggers', 'leggings', 'shorts', 'casualpants')) ||
      (e.from > 2 && is(g, 'jeans', 'polo', 'trainers')) ||
      (event === 'outdoors' && is(g, 'heels', 'dressshoes', 'loafers', 'skirt', 'dress', 'blazer')),
    rate(items) {
      let p = 0
      const worn = main(items)
      const level = mean(worn.map(dress))
      const has = (...types: string[]) => items.some((g) => is(g, ...types))

      // --- the event
      p -= 42 * Math.max(0, e.from - level, level - e.to) + 4 * Math.abs(level - (e.from + e.to) / 2)
      for (const g of worn) {
        if (dress(g) < e.from - 1) p -= 14
        if (g.occasions.length) p += g.occasions.some((o) => e.like.includes(o)) ? 3 : -9
        if (dressy && g.pattern === 'graphic') p -= 18
      }
      if (e.from > 2 && has('jeans', 'tshirt', 'polo')) p -= 20
      const colours = worn.flatMap((g) => g.colours[0] ?? [])
      const cloth = part(items, 'top', 'piece').flatMap((g) => g.colours[0] ?? [])
      if (event === 'wedding') {
        // White is for the couple. A white shirt under a jacket or with dark trousers is not.
        if (part(items, 'piece').some((g) => g.colours[0] === 'white' || g.colours[0] === 'cream')) p -= 45
        else if (part(items, 'bottom').some((g) => g.colours[0] === 'white')) p -= 14
        if (part(items, 'top', 'bottom').length && part(items, 'top', 'bottom').every((g) => g.colours[0] === 'white' || g.colours[0] === 'cream')) p -= 40
      }
      if (event === 'funeral') {
        // Brown shoes are all right, a red shirt is not.
        p -= 60 * worn.filter((g) => g.colours[0] && !QUIET.includes(g.colours[0]) && !(slotOf(g) === 'shoes' && g.colours[0] === 'brown')).length
        p -= 25 * items.filter((g) => ['bag', 'extra'].includes(slotOf(g)!) && BRIGHT.includes(g.colours[0]) && g.colours[0] !== 'metallic').length
        if (worn.some((g) => g.pattern && !['plain', 'textured'].includes(g.pattern))) p -= 20
        if (part(items, 'bottom', 'piece').some((g) => ['white', 'cream', 'beige'].includes(g.colours[0]))) p -= 50
        if (part(items, 'outer', 'bottom', 'piece').some((g) => ['black', 'navy', 'grey'].includes(g.colours[0]))) p += 8
      }
      if (event === 'festive') p += cloth.some((c) => BRIGHT.includes(c)) ? 14 : colours.length > 1 && colours.every((c) => c === 'black') ? -14 : 0
      if (event === 'beach') p += (has('swimsuit', 'shorts') ? 10 : 0) + (has('sandals', 'slippers') ? 8 : 0) - (has('jeans', 'trousers', 'chinos') ? 10 : 0)
      if (event === 'travel' && has('heels', 'dressshoes')) p -= 10
      if (event === 'outdoors' && has('heels', 'dressshoes', 'loafers', 'skirt', 'dress')) p -= 32

      // --- the weather
      const outer = part(items, 'outer')
      const warmth = part(items, 'top', 'piece').map((g) => g.warmth ?? (is(g, 'sweater', 'hoodie') ? 3 : 1))
      const thick = Math.max(0, ...warmth)
      const made = (m: string) => worn.filter((g) => g.material === m && slotOf(g) !== 'shoes').length
      if (sky === 'hot') {
        p += 7 * made('linen') - 9 * made('wool') - 9 * made('leather') - 4 * made('synthetic') * (event === 'beach' || event === 'outdoors' ? 0 : 1)
        p -= (inside ? 6 : 14) * Math.max(0, thick - 1)
        if (has('sweater', 'hoodie')) p -= inside ? 8 : 26
        // A blazer may be expected. It can come off.
        for (const g of outer) p -= is(g, 'blazer') && e.from > 2 ? (inside ? 0 : 7) : inside && (g.warmth ?? 2) < 3 ? 4 : 28
      } else if (sky === 'warm') {
        p += 3 * made('linen') - 5 * made('wool')
        p -= 9 * Math.max(0, thick - 2)
        for (const g of outer) p -= (g.warmth ?? 2) > 2 ? 22 : (is(g, 'blazer', 'cardigan', 'gilet') || inside ? 0 : 5) + (ordinary && !inside ? 11 : 0)
      } else if (sky === 'cool') {
        p += outer.length ? 10 : thick > 1 ? 4 : inside ? -4 : -14
        if (has('shorts')) p -= 26
        if (outer.some((g) => (g.warmth ?? 2) > 2) && thick > 2) p -= 8
      } else {
        p += outer.some((g) => is(g, 'coat', 'jacket') || (g.warmth ?? 2) > 2) ? 18 : outer.length ? 4 : -34
        p += 5 * made('wool') - 10 * made('linen')
        p += 5 * (thick - 1) - (has('shorts') ? 45 : 0) + (has('scarf', 'gloves') ? 6 : 0) + (has('boots') ? 4 : 0)
      }
      if (rain) p += 7 * [...outer, ...part(items, 'shoes')].filter((g) => g.rain).length - (has('heels') ? 8 : 0)
      return p
    },
  }
}

/** Why this suits the event and the weather. Says only what is true of these very items. */
export function describe(items: Garment[], plan: Plan, wardrobe: Garment[]): { why: string; note?: string } {
  const e = eventOf(plan)
  const outer = part(items, 'outer')[0]
  const tops = part(items, 'top', 'piece')
  const light = tops.every((g) => (g.warmth ?? 1) === 1 && !is(g, 'sweater', 'hoodie'))
  const linen = [...tops, ...part(items, 'bottom')].some((g) => g.material === 'linen')
  const cool = {
    hot: outer ? `The ${typeName(outer)} can come off in the heat` : linen ? 'Linen stays cool in the heat' : light ? 'Light pieces for the heat' : 'As light as it gets',
    warm: outer ? `A light layer over it, in case it gets cooler` : 'Comfortable in the warmth',
    cool: outer ? `The ${typeName(outer)} keeps the cool air out` : light ? 'Enough if you keep moving' : 'Warm enough without a jacket',
    cold: outer ? `The ${typeName(outer)} keeps the cold out` : 'As warm as it gets',
  }[plan.sky]
  const level = mean(main(items).map(dress))
  const fits = level >= e.from - 0.3 ? e.says : `the closest you have for ${e.a}`

  const shoes = part(items, 'shoes')[0]
  const dressyShoes = (g: Garment) => slotOf(g) === 'shoes' && dress(g) >= 2.3
  const notes: string[] = []
  if (e.from >= 2.1 && shoes && !dressyShoes(shoes) && !wardrobe.some(dressyShoes)) notes.push(`You have no dressy shoes yet, so this uses ${typeName(shoes) === 'item' ? 'others' : typeName(shoes)}.`)
  if (plan.sky === 'cold' && !outer && !wardrobe.some((g) => slotOf(g) === 'outer')) notes.push('You have no coat or jacket yet for the cold.')
  if (plan.rain && ![outer, shoes].some((g) => g?.rain)) notes.push('Nothing here is good in the rain, so take an umbrella.')
  return { why: `${cool}, ${fits}`, note: notes.length ? notes.join(' ') : undefined }
}

export function planOutfits(wardrobe: Garment[], plan: Plan, options: { seed?: number; count?: number; skip?: string[]; tilt?: Tilt; allow?: (g: Garment) => boolean; sure?: (g: Garment) => boolean } = {}): Idea[] {
  return suggest(wardrobe, { ...options, wish: wishFor(plan) }).map((o) => ({ ...o, ...describe(o.items, plan, wardrobe) }))
}

/** After a piece was changed */
export const again = (items: Garment[], plan: Plan, wardrobe: Garment[]) => ({ ...judge(items), note: undefined, ...describe(items, plan, wardrobe) })

/** For when the AI cannot be asked: the event that a description sounds like */
export function guess(text: string): EventName | null {
  const t = text.toLowerCase()
  const signs: [EventName, RegExp][] = [
    ['wedding', /wedding|solemni[sz]|marri|bridal/],
    ['funeral', /funeral|wake\b|memorial/],
    ['interview', /interview/],
    ['festive', /new year|christmas|xmas|hari raya|\braya\b|\beid\b|deepavali|diwali|festiv|mid-?autumn/],
    ['dinner', /dinner|lunch|brunch|restaurant|gala|banquet/],
    ['date', /\bdate\b|anniversary/],
    ['party', /party|birthday|club|concert|celebrat/],
    ['office', /office|meeting|client|work\b|conference|presentation/],
    ['beach', /beach|pool|swim|seaside/],
    ['outdoors', /hik|camp|trail|picnic|outdoor|zoo|park\b|cycl/],
    ['travel', /travel|flight|airport|trip|journey/],
    ['family', /family|parents|relatives|baby shower|reunion/],
  ]
  return signs.find(([, sign]) => sign.test(t))?.[0] ?? null
}
