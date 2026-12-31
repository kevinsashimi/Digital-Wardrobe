// Only in the test app, and only for a while: behaves as if the Host PC or the internet were not there.
// Whatever needs a connection asks here, so the rest of the app reacts as it really would.
import { useSyncExternalStore } from 'react'

export const PRETEND = { none: 'All is well', pc: 'Host PC is offline', net: 'No internet' } as const
export type Pretend = keyof typeof PRETEND

const KEY = `wardrobe-pretend-${__CHANNEL__}`
const listeners = new Set<() => void>()
let now: Pretend = 'none'
try {
  const saved = localStorage.getItem(KEY)
  if (__CHANNEL__ === 'test' && (saved === 'pc' || saved === 'net')) now = saved
} catch {
  // Without storage it lasts until the app closes.
}

export const pretended = () => now
export const isOnline = () => navigator.onLine && now !== 'net'

export function setPretend(to: Pretend) {
  now = to
  try {
    localStorage.setItem(KEY, to)
  } catch {
    // As above
  }
  listeners.forEach((f) => f())
  // What waits for a connection hears of it in the usual way.
  dispatchEvent(new Event(isOnline() ? 'online' : 'offline'))
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const usePretend = () => useSyncExternalStore(subscribe, () => now)
