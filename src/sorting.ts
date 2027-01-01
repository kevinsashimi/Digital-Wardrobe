// How the wishlist is sorted. A choice for this device, like day and night.
import { useSyncExternalStore } from 'react'

export const SORTINGS = { newest: 'Newest', advice: 'Advice' } as const
export type Sorting = keyof typeof SORTINGS

const KEY = `wardrobe-wishlist-${__CHANNEL__}`
const listeners = new Set<() => void>()
let by: Sorting = 'newest'
try {
  if (localStorage.getItem(KEY) === 'advice') by = 'advice'
} catch {
  // Without storage it starts with the newest every time.
}

export function setSorting(to: Sorting) {
  by = to
  try {
    localStorage.setItem(KEY, to)
  } catch {
    // Kept until the app closes.
  }
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useSorting = () => useSyncExternalStore(subscribe, () => by)
