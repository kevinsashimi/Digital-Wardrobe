// Which day and month the diary shows. Kept outside the screen, so that it is still there after a look at an item.
import { useSyncExternalStore } from 'react'
import { currentVisit, useToday, useVisit } from './today'
import { addDays, weekOf } from './worn'

/** A week belongs to the month with most of its days. This one belongs to the month it is now. */
export const weekMonth = (week: string, today: string) => (week === weekOf(today) ? today : addDays(week, 3)).slice(0, 7)

interface View {
  /** Null is today, also when midnight passes */
  day: string | null
  month: string | null
  /** The Monday of the week that is shown. Null is that of the day. */
  week: string | null
  /** On a phone: the whole month instead of one week */
  whole: boolean
}
const START: View = { day: null, month: null, week: null, whole: false }
let now = { ...START, visit: currentVisit() } as View & { visit: unknown }
const listeners = new Set<() => void>()
const set = (next: View) => {
  now = { ...next, visit: currentVisit() }
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => (listeners.add(f), () => listeners.delete(f))

/** How far the page was scrolled */
export const place = { page: 0, results: 0 }
/** What was typed in the search of the diary, and the one item it was narrowed down to */
export const looking = { find: '', only: null as string | null }
export const showToday = () => {
  place.page = place.results = 0
  looking.find = ''
  looking.only = null
  set(START)
}
/** Where the owner was in a trip, for when they come back to it */
const inTrip = { id: '', day: '', y: 0 }
export const openTripOn = (id: string, day: string) => void Object.assign(inTrip, { id, day, y: inTrip.id === id && inTrip.day === day ? inTrip.y : 0 })
export const placeInTrip = (id: string) => (inTrip.id === id ? inTrip : null)
export const scrolledInTrip = (id: string, y: number) => void (inTrip.id === id && (inTrip.y = y))

export const showDay = (day: string) => set({ ...now, day, month: day.slice(0, 7), week: null })

export function useDiary() {
  const today = useToday()
  const visit = useVisit()
  const kept = useSyncExternalStore(subscribe, () => now)
  // A new visit starts with today again.
  const view: View = kept.visit === visit ? kept : START
  const day = view.day ?? today
  const month = view.month ?? day.slice(0, 7)
  const week = view.week ?? weekOf(day)
  return {
    today,
    day,
    month,
    week,
    whole: view.whole,
    turn: (month: string) => set({ ...view, month }),
    turnWeek: (by: number) => set({ ...view, week: addDays(week, by * 7) }),
    /** Both show the same time. */
    setWhole: (whole: boolean) => {
      if (whole) return set({ ...view, whole, month: weekMonth(week, today) })
      const first = `${month}-01`
      set({ ...view, whole, week: day.slice(0, 7) === month ? weekOf(day) : weekOf(first) })
    },
  }
}
