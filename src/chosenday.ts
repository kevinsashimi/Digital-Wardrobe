// Which day and month the diary shows. Kept outside the screen, so that it is still there after a look at an item.
import { useSyncExternalStore } from 'react'
import { currentVisit, useToday, useVisit } from './today'

interface View {
  /** Null is today, also when midnight passes */
  day: string | null
  month: string | null
}
let now = { day: null, month: null, visit: currentVisit() } as View & { visit: unknown }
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
  set({ day: null, month: null })
}
export const showDay = (day: string) => set({ day, month: day.slice(0, 7) })

export function useDiary() {
  const today = useToday()
  const visit = useVisit()
  const kept = useSyncExternalStore(subscribe, () => now)
  // A new visit starts with today again.
  const view: View = kept.visit === visit ? kept : { day: null, month: null }
  const day = view.day ?? today
  return { today, day, month: view.month ?? day.slice(0, 7), turn: (month: string) => set({ day: view.day, month }) }
}
