import { useSyncExternalStore } from 'react'

/** A short message at the bottom of the screen, with something to do about it. */
export interface Notice {
  text: string
  /** A screen to go to, and what the button for it says */
  to?: string
  action?: string
  /** Or other buttons */
  actions?: [label: string, act: () => void][]
}
let notice: Notice | null = null
let timer: ReturnType<typeof setTimeout>
const listeners = new Set<() => void>()

export function tell(n: Notice | null) {
  notice = n
  listeners.forEach((f) => f())
  clearTimeout(timer)
  if (n) timer = setTimeout(() => tell(null), 8000)
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useNotice = () => useSyncExternalStore(subscribe, () => notice)
