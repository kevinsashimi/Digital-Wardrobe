// Day, night, or whatever the device uses. Read before the first screen is drawn, so nothing flashes.
import { useSyncExternalStore } from 'react'

export const APPEARANCES = { auto: 'Automatic', light: 'Day', dark: 'Night' } as const
export type Appearance = keyof typeof APPEARANCES

const KEY = `wardrobe-appearance-${__CHANNEL__}`
const listeners = new Set<() => void>()
let chosen: Appearance = 'auto'
try {
  const saved = localStorage.getItem(KEY)
  if (saved === 'light' || saved === 'dark') chosen = saved
} catch {
  // Without storage the app simply follows the device.
}

const system = [...document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')].map((meta) => ({ meta, own: meta.content }))
function apply() {
  const root = document.documentElement
  if (chosen === 'auto') delete root.dataset.theme
  else root.dataset.theme = chosen
  // The bar around the app follows too.
  for (const { meta, own } of system) meta.content = chosen === 'auto' ? own : chosen === 'dark' ? '#170d1c' : '#ffffff'
}
apply()

export function setAppearance(a: Appearance) {
  chosen = a
  try {
    localStorage.setItem(KEY, a)
  } catch {
    // Kept until the app closes.
  }
  apply()
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useAppearance = () => useSyncExternalStore(subscribe, () => chosen)
