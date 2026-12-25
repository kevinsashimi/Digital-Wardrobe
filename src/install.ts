import { useSyncExternalStore } from 'react'

interface InstallEvent extends Event {
  prompt(): Promise<void>
}

// Chrome offers installation once, early. It is kept so a button can use it later.
let offer: InstallEvent | null = null
const listeners = new Set<() => void>()
const set = (e: InstallEvent | null) => {
  offer = e
  listeners.forEach((f) => f())
}
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  set(e as InstallEvent)
})
addEventListener('appinstalled', () => set(null))

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

/** iPads present themselves as Macs, so touch is what tells them apart. */
export const isApple = () =>
  /iPad|iPhone/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

export function useInstall() {
  const e = useSyncExternalStore(subscribe, () => offer)
  return e ? () => e.prompt().finally(() => set(null)) : null
}
