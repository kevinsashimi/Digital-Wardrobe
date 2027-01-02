// Adds photos from any screen. The wardrobe shows how far it is.
import { useSyncExternalStore } from 'react'
import { addGarment } from './db'
import { newPhotoJob } from './device'
import { makePicture } from './images'
import { addToBatch, beginBatch, endBatch, mayBeOwned } from './matching'
import { go } from './router'
import { inOrderTaken } from './taken'
import { inTime } from './time'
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

/** One photo is an item at once, unless it may show what the owner has already. Several may show the same one, so they are compared first. */
export async function addPhotos(files: Blob[]) {
  if (state.progress || !files.length) return
  set({ progress: 'Adding photo', problem: null })
  if (files.length === 1) go('')
  // Ask before storing anything, so the browser is less likely to clear it when space is short.
  navigator.storage?.persist?.().catch(() => {})
  const failed: string[] = []
  try {
    if (files.length > 1) await addMany(files, failed)
    else if (await mayBeOwned()) {
      const made = await inTime(makePicture(files[0]), 40_000, 'preparing the picture')
      const id = await beginBatch(1, true)
      try {
        await addToBatch(id, files[0], made)
      } finally {
        await endBatch(id)
      }
    }
    else {
      const job = await newPhotoJob()
      await addGarment(files[0], job)
      // With AI the details fill themselves in, so there is nothing to ask.
      if (!job) go('sort')
    }
  } catch (e) {
    failed.push(problemWith(files.length > 1 ? null : files[0], e))
  }
  set({ progress: null, problem: failed.length ? failed.join('\n') : null })
}
const problemWith = (f: Blob | null, e: unknown) => (f instanceof File ? `${f.name}: ${explain(e)}` : explain(e))

async function addMany(files: Blob[], failed: string[]) {
  const id = await beginBatch(files.length)
  go(`match/${id}`)
  try {
    for (const [i, f] of (await inOrderTaken(files)).entries()) {
      set({ progress: `Adding ${i + 1} of ${files.length}` })
      try {
        await addToBatch(id, f, await inTime(makePicture(f), 40_000, 'preparing the picture'))
      } catch (e) {
        failed.push(problemWith(f, e))
      }
    }
  } finally {
    await endBatch(id)
  }
}
