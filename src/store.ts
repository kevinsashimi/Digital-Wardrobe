import { useSyncExternalStore } from 'react'
import { db } from './db'
import { inTime } from './time'

// Opens the storage before any screen asks for clothes. Dexie does not tell a waiting screen when
// opening fails or when the browser closes the storage, so without this it would wait for ever.

type State = { is: 'opening' } | { is: 'ready' } | { is: 'failed'; error: unknown }
let state: State = { is: 'opening' }
const listeners = new Set<() => void>()
const set = (s: State) => {
  state = s
  listeners.forEach((f) => f())
}

const TRIES = 3
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

let busy = false
export async function openStore() {
  if (busy) return
  busy = true
  set({ is: 'opening' })
  let error: unknown
  for (let i = 0; i < TRIES; i++) {
    try {
      if (i) await wait(400 * i)
      await inTime(Promise.resolve(db.open()), 5000, 'opening storage')
      // Opening is not proof that reading works, so read something too.
      await inTime(Promise.resolve(db.garments.count()), 5000, 'reading storage')
      busy = false
      return set({ is: 'ready' })
    } catch (e) {
      error = e
      // A plain close also cancels an attempt that never got an answer. The gentler
      // { disableAutoOpen: false } does not, and the next try would wait for the same dead attempt.
      db.close()
    }
  }
  busy = false
  set({ is: 'failed', error })
}

// The browser can close storage at any time, for example while the phone is short of memory.
// The short delay also covers the browser setting the page aside: it reopens on return, not before.
db.on('close', () => {
  if (state.is === 'ready') setTimeout(openStore, 50)
})

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useStore = () => useSyncExternalStore(subscribe, () => state)
