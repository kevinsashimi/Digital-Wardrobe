// Notices above the wardrobe that the owner has dismissed on this device. Each comes back when there is something new to it.
import { useSyncExternalStore } from 'react'

const KEY = `wardrobe-notices-${__CHANNEL__}`
/** `about` is what it was about then, mostly ids of items. `at` is when it was dismissed. */
type Hidden = Record<string, { about: string[]; at: number }>

const listeners = new Set<() => void>()
let hidden: Hidden = {}
try {
  const found = JSON.parse(localStorage.getItem(KEY) ?? '{}')
  for (const [k, v] of Object.entries<any>(found)) if (Array.isArray(v?.about) && Number.isFinite(v.at)) hidden[k] = { about: v.about.map(String), at: v.at }
} catch {
  // Without storage they come back the next time the app is opened.
}
function keep(next: Hidden) {
  hidden = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // As above
  }
  listeners.forEach((f) => f())
}

export const dismiss = (name: string, about: string[]) => keep({ ...hidden, [name]: { about, at: Date.now() } })

/** What has been settled is forgotten, so that it counts as new if it happens again. */
export function forgetSettled(now: Record<string, string[]>) {
  const next: Hidden = {}
  for (const [name, { about, at }] of Object.entries(hidden)) {
    const still = name in now ? about.filter((a) => now[name].includes(a)) : about
    if (still.length) next[name] = { about: still, at }
  }
  if (JSON.stringify(next) !== JSON.stringify(hidden)) keep(next)
}

const DAY = 86_400_000
/** Whether to show it: never dismissed, something new since, or dismissed more than `days` ago. */
export function isDue(all: Hidden, name: string, about: string[], days?: number): boolean {
  const gone = all[name]
  if (!about.length) return false
  return !gone || about.some((a) => !gone.about.includes(a)) || (!!days && Date.now() - gone.at > days * DAY)
}

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useDismissed = () => useSyncExternalStore(subscribe, () => hidden)
