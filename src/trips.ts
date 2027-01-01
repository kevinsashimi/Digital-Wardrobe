// Planning a trip: what is done on which day, and what to wear for it. Like match.ts it works offline, without any AI.
import { SKIES, planOutfits, type EventName, type Plan, type Sky } from './events.ts'
import { inOrder, is, key, slotOf, type Idea, type Slot } from './match.ts'
import type { Garment, Look, Trip } from './model.ts'
import type { Taste, WorkCode } from './taste.ts'
import { addDays, dateOf, daysBetween } from './worn.ts'

interface ActInfo {
  label: string
  /** The event that comes closest, and where it differs */
  event: EventName
  as?: Plan['as']
  never?: Plan['never']
  rather?: Plan['rather']
  /** What an outfit for it is called when it is saved, see labels.ts */
  saved: string
  /** Done after something else, so it is another outfit for the same day */
  evening?: true
  /** Only shown after a tap on More */
  rare?: true
}
/** Too hard to walk in all day */
const HARD = ['heels', 'dressshoes'] as const
/** Not for moving, or for getting wet */
const STIFF = ['jeans', 'trousers', 'chinos', 'skirt', 'dress', 'jumpsuit', 'blazer', 'loafers', 'belt', 'tie', 'handbag', 'briefcase'] as const
/** What can be done on a trip */
export const ACTS = {
  travel: { label: 'Travel', event: 'travel', saved: 'travel' },
  sightseeing: { label: 'Sightseeing', event: 'family', as: { a: 'a day of sightseeing', from: 0.9, to: 2.2 }, rather: HARD, saved: 'travel' },
  beach: { label: 'Beach', event: 'beach', never: ['heels', 'dressshoes', 'boots', 'tie', 'belt'], rather: [...STIFF, 'casualpants', 'joggers', 'leggings', 'shirt', 'blouse', 'sweater'], saved: 'beach' },
  hiking: { label: 'Hiking', event: 'outdoors', as: { a: 'a hike', like: ['outdoor', 'sport'] }, never: ['heels', 'dressshoes', 'slippers'], rather: [...STIFF, 'sandals', 'shirt', 'blouse'], saved: 'outdoor' },
  work: { label: 'Work', event: 'office', saved: 'work' },
  shopping: { label: 'Shopping', event: 'family', as: { a: 'a day of shopping', from: 0.9, to: 2.3 }, rather: HARD, saved: 'casual' },
  dinner: { label: 'Dinner', event: 'dinner', saved: 'dinner', evening: true },
  nightout: { label: 'Night Out', event: 'party', as: { a: 'a night out' }, saved: 'party', evening: true },
  outdoors: { label: 'Outdoors', event: 'outdoors', rather: HARD, saved: 'outdoor', rare: true },
  themepark: { label: 'Theme Park', event: 'outdoors', as: { a: 'a theme park', from: 0.6, to: 1.7, like: ['casual', 'outdoor'] }, never: ['heels', 'dressshoes', 'slippers'], saved: 'casual', rare: true },
  sport: { label: 'Sport', event: 'outdoors', as: { a: 'sport', from: 0.2, to: 1.3, like: ['sport'] }, never: ['heels', 'dressshoes', 'sandals', 'slippers', 'belt'], rather: [...STIFF, 'casualpants', 'boots', 'shirt', 'blouse', 'polo', 'sweater', 'coat', 'cardigan', 'scarf'], saved: 'sport', rare: true },
  relaxing: { label: 'Relaxing', event: 'family', as: { a: 'a quiet day', from: 0.5, to: 1.8, like: ['casual', 'home'], says: 'comfortable and easy' }, rather: HARD, saved: 'casual', rare: true },
  worship: { label: 'Place of Worship', event: 'family', as: { a: 'a place of worship', from: 1.5, to: 3, like: ['smart', 'work', 'casual'], says: 'neat and respectful' }, never: ['shorts', 'tanktop', 'swimsuit'], saved: 'smart', rare: true },
  celebration: { label: 'Celebration', event: 'festive', as: { a: 'a celebration', from: 1.9, to: 3.1, like: ['smart', 'formal'] }, saved: 'festive', evening: true, rare: true },
} as const satisfies Record<string, ActInfo>
export type ActName = keyof typeof ACTS
export const ACT_NAMES = Object.keys(ACTS) as ActName[]
export const actOf = (act: string | null): (ActInfo & { name: ActName }) | null => (act && Object.hasOwn(ACTS, act) ? { ...ACTS[act as ActName], name: act as ActName } : null)

// --- Days ----------------------------------------------------------------------------------------------

export const daysOfTrip = ({ from, to }: Pick<Trip, 'from' | 'to'>) => Array.from({ length: Math.max(0, daysBetween(from, to)) + 1 }, (_, i) => addDays(from, i))

/** "7 to 11 January", and with the year when it is not this one */
export function spanOf({ from, to }: Pick<Trip, 'from' | 'to'>, today: string): string {
  const year = to.slice(0, 4) !== today.slice(0, 4) || from.slice(0, 4) !== to.slice(0, 4)
  const write = (day: string, month: 'long' | 'short', y: boolean) => dateOf(day).toLocaleDateString('en-GB', { day: 'numeric', month, ...(y && { year: 'numeric' }) })
  if (from === to) return write(to, 'long', year)
  if (from.slice(0, 7) === to.slice(0, 7)) return `${+from.slice(8)} to ${write(to, 'long', year)}`
  return `${write(from, 'short', from.slice(0, 4) !== to.slice(0, 4))} to ${write(to, 'short', year)}`
}
export const weekday = (day: string) => dateOf(day).toLocaleDateString('en-GB', { weekday: 'long' })
export const nameOfTrip = (t: Pick<Trip, 'name'>) => t.name || 'My Trip'
export const skyOf = (t: Pick<Trip, 'sky'>): Sky => (Object.hasOwn(SKIES, t.sky) ? (t.sky as Sky) : 'warm')

/** What is done on each day. The first and last are for the journey, and an evening comes on top of a day. */
export function actsOfDays(trip: Pick<Trip, 'from' | 'to' | 'acts'>): Map<string, ActName[]> {
  const days = daysOfTrip(trip)
  const acts = trip.acts.flatMap((a) => actOf(a) ?? [])
  const there = acts.filter((a) => !a.evening && a.name !== 'travel').map((a) => a.name)
  const evenings = acts.filter((a) => a.evening).map((a) => a.name)
  const by = there.length ? there : (['sightseeing'] as ActName[])
  const between = days.length > 2 ? days.slice(1, -1) : days.slice(0, 1)
  const plan = new Map<string, ActName[]>(days.map((d, i) => [d, days.length > 1 && (i === 0 || i === days.length - 1) ? ['travel'] : [by[(days.length > 1 ? i - 1 : i) % by.length]]]))
  // Every other evening first
  const free = [...between.filter((_, i) => i % 2 === 0), ...between.filter((_, i) => i % 2 === 1)]
  evenings.forEach((a, i) => plan.get(free[i % free.length])!.push(a))
  return plan
}
/** What the next outfit of a day is for */
export const nextAct = (trip: Trip, day: string): ActName | null => {
  const there = trip.looks.filter((l) => l.day === day).map((l) => l.act)
  return actsOfDays(trip).get(day)?.find((a) => !there.includes(a)) ?? null
}

/** Other dates for a trip. Where old and new overlap, every outfit keeps its date. Otherwise it keeps its place in the trip. */
export function moveLooks(trip: Trip, from: string, to: string): { looks: Look[]; lost: number } {
  const overlap = from <= trip.to && to >= trip.from
  const moved = overlap ? trip.looks : trip.looks.map((l) => ({ ...l, day: addDays(from, daysBetween(trip.from, l.day)) }))
  const looks = moved.filter((l) => l.day >= from && l.day <= to)
  return { looks, lost: moved.length - looks.length }
}

// --- Outfits -------------------------------------------------------------------------------------------

export const planOf = (trip: Trip, act: ActName, work?: WorkCode | null): Plan => {
  const { event, as, never, rather = [] }: ActInfo = ACTS[act]
  const sky = skyOf(trip)
  return { event, as, never, rather: sky === 'hot' ? [...rather, 'boots'] : rather, sky, rain: trip.rain, inside: false, work }
}

/** So often one pair of trousers is worn before another one is as good */
const OFTEN = 3
/** What it is worth to wear something again that is in the bag already. Less than what suits the day better. */
const AGAIN: Partial<Record<Slot, number>> = { bottom: 7, shoes: 8, outer: 9, bag: 4, extra: 3 }
/** Ideas for one outfit. What is in the bag comes first where it suits the day, so that the bag stays small, but a top is worn once. */
export function ideasFor(trip: Trip, act: ActName, all: Garment[], taste: Taste, { seed, skip = [], count = 1, work }: { seed: number; skip?: string[]; count?: number; work?: WorkCode | null }): Idea[] {
  const times = new Map<string, number>()
  for (const id of trip.looks.flatMap((l) => l.items)) times.set(id, (times.get(id) ?? 0) + 1)
  const sky = skyOf(trip)
  return planOutfits(all, planOf(trip, act, work), {
    seed,
    count,
    skip: [...trip.looks.map((l) => key(l.items)), ...skip],
    allow: taste.allow,
    sure: (g) => times.has(g.id) && !!AGAIN[slotOf(g)!],
    tilt: (items) => {
      let points = taste.rate(items)
      for (const g of items) {
        const slot = slotOf(g)!
        const n = times.get(g.id) ?? 0
        const worth = AGAIN[slot]
        if (!worth) points -= n ? 45 : 0
        else if (n) points += slot === 'bottom' && n >= OFTEN ? 0 : worth
        else if (times.size) points -= worth / 2
        // All day outside, and not only on the way to an event
        if (sky === 'cold' && !worth && (g.warmth ?? 2) < 2) points -= 14
        if (sky === 'cold' && slot === 'outer' && (g.warmth ?? 2) < 3) points -= 8
        if (sky === 'hot' && slot === 'bottom' && is(g, 'jeans', 'casualpants')) points -= 7
      }
      return points
    },
  })
}

/** An outfit for everything on the days that have none yet */
export function planAll(trip: Trip, all: Garment[], taste: Taste, seed: number, work?: WorkCode | null): Omit<Look, 'id'>[] {
  const made: Look[] = []
  for (const [day, acts] of actsOfDays(trip))
    if (!trip.looks.some((l) => l.day === day))
      for (const act of acts) {
        const [idea] = ideasFor({ ...trip, looks: [...trip.looks, ...made] }, act, all, taste, { seed: seed + made.length, work })
        if (idea) made.push({ id: '', day, act, items: idea.items.map((g) => g.id) })
      }
  return made.map(({ id: _, ...l }) => l)
}

// --- Packing -------------------------------------------------------------------------------------------

/** What a new trip starts with, when there was none before it */
export const OTHERS = ['Passport', 'Phone charger', 'Toiletries', 'Underwear and socks']

/** Each item once, with the days it is worn */
export function toPack(trip: Trip, all: Garment[]): { g: Garment; days: string[] }[] {
  const worn = new Map<string, Set<string>>()
  for (const l of [...trip.looks].sort((a, b) => a.day.localeCompare(b.day))) for (const id of l.items) worn.set(id, (worn.get(id) ?? new Set()).add(l.day))
  return inOrder(all.filter((g) => worn.has(g.id) && slotOf(g))).map((g) => ({ g, days: [...worn.get(g.id)!] }))
}
export const packing = (trip: Trip, all: Garment[]) => {
  const clothes = toPack(trip, all)
  const inBag = clothes.filter(({ g }) => trip.packed.includes(g.id)).length
  return { clothes, inBag, done: inBag + trip.others.filter((o) => o.packed).length, of: clothes.length + trip.others.length }
}
