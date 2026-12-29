// Adds photos from any screen. The wardrobe shows how far it is.
import { useSyncExternalStore } from 'react'
import { addGarment } from './db'
import { newPhotoJob } from './device'
import { go } from './router'
import { explain } from './ui'

let state: { progress: string | null; problem: string | null } = { progress: null, problem: null }
const listeners = new Set<() => void>()
const set = (next: Partial<typeof state>) => {
  state = { ...state, ...next }
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useAdding = () => useSyncExternalStore(subscribe, () => state)

export async function addPhotos(files: File[]) {
  if (state.progress) return
  set({ progress: 'Adding photo', problem: null })
  go('')
  // Ask before storing anything, so the browser is less likely to clear it when space is short.
  navigator.storage?.persist?.().catch(() => {})
  const failed: string[] = []
  let added = 0
  let job: Awaited<ReturnType<typeof newPhotoJob>> = null
  try {
    job = await newPhotoJob()
    for (const [i, f] of files.entries()) {
      if (files.length > 1) set({ progress: `Adding ${i + 1} of ${files.length}` })
      try {
        await addGarment(f, job)
        added++
      } catch (e) {
        failed.push(`${f.name}: ${explain(e)}`)
      }
    }
  } catch (e) {
    failed.push(explain(e))
  }
  set({ progress: null, problem: failed.length ? failed.join('\n') : null })
  // With AI the details fill themselves in, so there is nothing to ask.
  if (!failed.length && added && !job) go('sort')
}
