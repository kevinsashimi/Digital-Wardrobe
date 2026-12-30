// When "An idea for today" gives way to a new one: each time the app is opened, after an hour away, and at midnight.
import { useSyncExternalStore } from 'react'
import { dayOf } from './worn'

const HOUR = 3_600_000
const KEY = `wardrobe-ideas-${__CHANNEL__}`
/** So many ideas are remembered, to show others first */
const MEMORY = 20

/** The outfits that were shown, the latest last */
function remembered(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((k) => typeof k === 'string') : []
  } catch {
    return []
  }
}
export function noteShown(outfit: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...remembered().filter((k) => k !== outfit), outfit].slice(-MEMORY)))
  } catch {
    // Then an idea may come back sooner.
  }
}

export interface Visit {
  seed: number
  /** What was shown before this visit. Within it nothing changes, so that an idea is still there after a look elsewhere. */
  before: string[]
}
const begin = (): Visit => ({ seed: Math.floor(Math.random() * 1e9), before: remembered() })
let visit = begin()

/** The day where the owner is */
const day = () => new Date().toDateString()
let today = day()
let left: number | null = null
const listeners = new Set<() => void>()
const renew = () => {
  today = day()
  visit = begin()
  listeners.forEach((f) => f())
}
const nextMidnight = () => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - d.getTime()
}
let timer: ReturnType<typeof setTimeout>
const look = () => {
  if (document.visibilityState === 'hidden') {
    left ??= Date.now()
    return
  }
  if (today !== day() || (left !== null && Date.now() - left >= HOUR)) renew()
  left = null
  clearTimeout(timer)
  timer = setTimeout(look, nextMidnight() + 1000)
}
document.addEventListener('visibilitychange', look)
look()

export const useVisit = () =>
  useSyncExternalStore(
    (f) => (listeners.add(f), () => listeners.delete(f)),
    () => visit,
  )
/** The day where the owner is, as 2026-12-31. Changes at midnight. */
export const useToday = () =>
  useSyncExternalStore(
    (f) => (listeners.add(f), () => listeners.delete(f)),
    () => dayOf(),
  )
export const currentVisit = () => visit
