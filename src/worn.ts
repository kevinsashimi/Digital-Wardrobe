// The diary: what was worn when, and what follows from that for suggestions. Knows only what the owner records.
import { key, slotOf } from './match.ts'
import { title, type Garment, type Worn } from './model.ts'

// --- Days are written as 2026-12-31, in the owner's own time zone. -----------------------------------

const two = (n: number) => String(n).padStart(2, '0')
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
/** At noon, so that a change to summer time never moves it to another day */
export const dateOf = (day: string) => new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), 12)
export const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && dayOf(dateOf(x)) === x
export const daysBetween = (from: string, to: string) => Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / 86_400_000)
const written = (day: string, today: string, style: Intl.DateTimeFormatOptions) =>
  dateOf(day).toLocaleDateString('en-GB', { ...style, ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) }).replace(',', '')
export function dayName(day: string, today: string): string {
  const ago = daysBetween(day, today)
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : written(day, today, { weekday: 'long', day: 'numeric', month: 'long' })
}
/** When something was added: "Today, 10:53", "Yesterday, 18:20", "27 September, 9:05" */
export function addedAt(time: number, now = Date.now()): string {
  const d = new Date(time)
  const [day, today] = [dayOf(d), dayOf(new Date(now))]
  return `${daysBetween(day, today) < 2 ? dayName(day, today) : written(day, today, { day: 'numeric', month: 'long' })}, ${d.getHours()}:${two(d.getMinutes())}`
}
export const addDays = (day: string, by: number) => {
  const d = dateOf(day)
  return dayOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + by, 12))
}
/** Weeks start on Monday, and go by that day. */
export const weekOf = (day: string) => addDays(day, -((dateOf(day).getDay() + 6) % 7))
/** For the end of a sentence: "today", "on 27 September" */
export function onDay(day: string, today: string): string {
  const ago = daysBetween(day, today)
  return ago === 0 ? 'today' : ago === 1 ? 'yesterday' : `on ${written(day, today, { day: 'numeric', month: 'long' })}`
}

// --- Looking back ------------------------------------------------------------------------------------

export interface Times {
  count: number
  last: string | null
}
export interface History {
  today: string
  /** For how many days the diary has been kept */
  kept: number
  item: (id: string) => Times
  outfit: (ids: string[]) => Times
}
const NEVER: Times = { count: 0, last: null }

export function historyOf(worn: Worn[], today = dayOf()): History {
  const items = new Map<string, Times>()
  const outfits = new Map<string, Times>()
  const note = (map: Map<string, Times>, id: string, day: string) => {
    const t = map.get(id)
    map.set(id, { count: (t?.count ?? 0) + 1, last: t?.last && t.last > day ? t.last : day })
  }
  let first = today
  // An item worn morning and evening was worn on one day.
  const seen = new Set<string>()
  for (const w of worn) {
    if (w.deleted || w.day > today) continue
    if (w.day < first) first = w.day
    for (const id of w.items) if (!seen.has(`${id} ${w.day}`)) (seen.add(`${id} ${w.day}`), note(items, id, w.day))
    if (w.items.length > 1) note(outfits, key(w.items), w.day)
  }
  return { today, kept: daysBetween(first, today), item: (id) => items.get(id) ?? NEVER, outfit: (ids) => outfits.get(key(ids)) ?? NEVER }
}

export function tale({ count, last }: Times, today: string): string {
  return last ? `Worn ${count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`}, last ${onDay(last, today)}` : 'Not worn yet'
}

// --- For suggestions ---------------------------------------------------------------------------------

const AGAIN = 14 // days before the same outfit is suggested once more
const WASH = 3
const LONG = 60
/** The parts that make an outfit look different */
const shows = (g: Garment) => ['top', 'piece', 'bottom', 'outer'].includes(slotOf(g)!)
const rested = (g: Garment, h: History): boolean => {
  const { last } = h.item(g.id)
  // Before the diary has been kept that long, nobody can tell.
  return h.kept >= LONG && (last ? daysBetween(last, h.today) >= LONG : (Date.now() - g.created) / 86_400_000 >= LONG)
}

/** Points for an outfit: repeats come later, and what was not worn for long comes sooner. */
export const byWear = (h: History) => (items: Garment[]) => {
  let points = 0
  const same = h.outfit(items.map((g) => g.id)).last
  if (same && daysBetween(same, h.today) < AGAIN) points -= 60
  for (const g of items) {
    const { last } = h.item(g.id)
    const ago = last ? daysBetween(last, h.today) : Infinity
    if (ago < WASH && ['top', 'piece'].includes(slotOf(g)!)) points -= 16
    else if (ago < 2 && shows(g)) points -= 3
    if (shows(g) && rested(g, h)) points += 5
  }
  return points
}
/** Why it may be time for this one */
export function reminder(items: Garment[], h: History): string | null {
  const g = items.find((x) => shows(x) && h.item(x.id).last && rested(x, h))
  return g ? `You last wore the ${title(g)} ${onDay(h.item(g.id).last!, h.today)}.` : null
}

// --- For filling in the diary ------------------------------------------------------------------------

/**
 * What was probably worn on a past day, the likeliest first: what is worn most often, then favourites, then the newest.
 * Those saved only after that day come later, and those recorded within three days of it last.
 */
export function likely<T extends { items: string[]; favourite: boolean; created: number }>(outfits: T[], worn: Worn[], day: string): T[] {
  const days = new Map<string, Set<string>>()
  for (const w of worn) if (!w.deleted) days.set(key(w.items), (days.get(key(w.items)) ?? new Set()).add(w.day))
  const rank = (o: T) => {
    const on = [...(days.get(key(o.items)) ?? [])]
    return [on.some((d) => Math.abs(daysBetween(d, day)) <= 3) ? 1 : 0, dayOf(new Date(o.created)) > day ? 1 : 0, -on.length, o.favourite ? 0 : 1, -o.created]
  }
  return outfits
    .map((o) => ({ o, rank: rank(o) }))
    .sort((a, b) => a.rank.map((n, i) => n - b.rank[i]).find((n) => n) ?? 0)
    .map(({ o }) => o)
}

// --- For the page ------------------------------------------------------------------------------------

/**
 * After so many days it counts as not worn for a while. With few items each has its turn sooner: 30 days for up to 30
 * of them, half a day more for each one above that, and never more than 90. Accessories do not count.
 */
export const whileFor = (all: Garment[]) => {
  const n = all.filter((g) => slotOf(g) && slotOf(g) !== 'extra').length
  return Math.min(90, Math.max(30, Math.round((30 + (n - 30) / 2) / 5) * 5))
}
export function notWornLately(g: Garment, h: History, days: number): boolean {
  if (h.kept < days || !slotOf(g)) return false
  const { last } = h.item(g.id)
  return last ? daysBetween(last, h.today) >= days : (Date.now() - g.created) / 86_400_000 >= days
}
export const wornMost = (all: Garment[], h: History, count = 8) =>
  all.filter((g) => h.item(g.id).count > 1).sort((a, b) => h.item(b.id).count - h.item(a.id).count || title(a).localeCompare(title(b))).slice(0, count)
/**
 * Those not worn for longest first, but one of each kind in turn: a top, then shoes, then a bag, and not ten T-shirts
 * in a row. Those never worn are all the same in this, so every day begins with others.
 */
export function longAgo(all: Garment[], h: History, count = 12): Garment[] {
  const days = whileFor(all)
  const last = (g: Garment) => h.item(g.id).last ?? ''
  const luck = (g: Garment) => {
    const n = [...`${h.today}${g.id}`].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261)
    return Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) >>> 0
  }
  const order = (a: Garment, b: Garment) => last(a).localeCompare(last(b)) || luck(a) - luck(b)
  const kinds = new Map<string, Garment[]>()
  for (const g of all.filter((g) => notWornLately(g, h, days)).sort(order)) kinds.set(slotOf(g)!, [...(kinds.get(slotOf(g)!) ?? []), g])
  const turns = [...kinds.values()]
  return Array.from({ length: Math.max(0, ...turns.map((k) => k.length)) }, (_, n) => turns.flatMap((k) => k[n] ?? []).sort(order))
    .flat()
    .slice(0, count)
}
/** How many of the items were worn in the last 30 days */
export const inMonth = (all: Garment[], h: History) => all.filter((g) => (([last]) => last && daysBetween(last, h.today) < 30)([h.item(g.id).last])).length
