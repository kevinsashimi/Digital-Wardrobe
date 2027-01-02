// What was just added from a photo of several things. The wardrobe says so until the AI is done with it, or the app closes.
import { useSyncExternalStore } from 'react'

interface Added {
  ids: string[]
  outfit: boolean
  /** Items the owner had already, which got the photos */
  had?: string[]
}
let added: Added | null = null
const listeners = new Set<() => void>()
export function told(next: Added) {
  added = next
  listeners.forEach((f) => f())
}
/** One more, besides those that the AI is still busy with */
export const toldToo = async (id: string, busy: (ids: string[]) => Promise<string[]>) =>
  told({ ids: [...(added ? await busy(added.ids.filter((i) => i !== id)) : []), id], outfit: false })
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useAdded = () => useSyncExternalStore(subscribe, () => added)
