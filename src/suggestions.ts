// Whether the app shows outfit ideas by itself. A choice for this device, like day and night.
import { useSyncExternalStore } from 'react'

const KEY = `wardrobe-suggestions-${__CHANNEL__}`
const listeners = new Set<() => void>()
let on = true
try {
  on = localStorage.getItem(KEY) !== 'off'
} catch {
  // Without storage it starts with ideas every time.
}

export function setSuggestions(to: boolean) {
  on = to
  try {
    localStorage.setItem(KEY, to ? 'on' : 'off')
  } catch {
    // Kept until the app closes.
  }
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useSuggestions = () => useSyncExternalStore(subscribe, () => on)
