// What was just added from a photo of several things. The wardrobe says so until the AI is done with it, or the app closes.
import { useSyncExternalStore } from 'react'

interface Added {
  ids: string[]
  outfit: boolean
}
let added: Added | null = null
const listeners = new Set<() => void>()
export function told(next: Added) {
  added = next
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useAdded = () => useSyncExternalStore(subscribe, () => added)
