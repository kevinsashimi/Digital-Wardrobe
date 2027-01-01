import { useSyncExternalStore } from 'react'

// Addresses live after the # so that every screen opens offline and the phone's Back button works.
const read = () => location.hash.replace(/^#\/?/, '')
/** The screens that led here. Kept with the page itself, so it is still there after a reload. */
const trail = (): string[] => (history.state as { trail?: string[] } | null)?.trail ?? []

/** The screen that is shown. Differs from the address only while a page with unsaved changes asks what to do. */
let shown = read()
let depth = trail().length
const listeners = new Set<() => void>()
/** The first screen, or one opened from an address, did not come from `go`. Marked, it is known when coming back to it. */
const mark = () => history.state || history.replaceState({ trail: [] }, '')
mark()
const settle = () => {
  mark()
  shown = read()
  depth = trail().length
  listeners.forEach((f) => f())
}

/** Asks before a page is left. Calls `leave` if that is all right. */
type Guard = (leave: () => void) => void
let guard: Guard | null = null
export const guardLeaving = (g: Guard | null) => {
  guard = g
}
/** An enlarged picture lies over the page it belongs to, so it is not another page. */
const pageOf = (path: string) => path.replace(/^(garment\/[^/]+\/edit|worn\/[^/]+|look\/[^/]+\/[^/]+)\/.*/, '$1')
/** For everything in the app that goes somewhere else */
const leaving = (move: () => void, to?: string) => (guard && !(to !== undefined && pageOf(to) === pageOf(shown)) ? guard(move) : move())

// The phone's Back button has moved already when this hears of it. The way forward is still there, so it goes back to
// the page, which has stayed on the screen, and asks. An address that was typed or opened from outside is followed.
let returning = false
const moved = () => {
  if (read() === shown && trail().length === depth) return void (returning = false)
  if (returning) return
  const steps = depth - trail().length
  if (!guard || !history.state || steps <= 0 || pageOf(read()) === pageOf(shown)) return settle()
  const ask = guard
  returning = true
  setTimeout(() => (returning = false), 1000)
  history.go(steps)
  ask(() => history.go(-steps))
}
addEventListener('popstate', moved)
addEventListener('hashchange', moved)

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useRoute = () => useSyncExternalStore(subscribe, () => shown).split('/')

/** The screen that led to this one */
export const behind = () => trail().at(-1)

export const go = (path: string) => {
  if (path === read()) return
  leaving(() => {
    history.pushState({ trail: [...trail(), read()] }, '', `#/${path}`)
    settle()
  }, path)
}
/** Changes screen without leaving the current one in the Back history. */
export const goInstead = (path: string) =>
  leaving(() => {
    history.replaceState({ trail: trail() }, '', `#/${path}`)
    settle()
  })
/**
 * For the app's own Back, Done and Close buttons. Really goes back when that screen is behind this one,
 * so that the phone's Back button never returns to something that was just closed.
 */
export const back = (path: string) =>
  leaving(() => {
    const behind = trail().lastIndexOf(path)
    if (behind >= 0) history.go(behind - trail().length)
    else goInstead(path)
  }, path)
/** From an item to where it was opened: the duplicates, an outfit, the diary, a trip or the wishlist, or else the wardrobe */
export const leaveItem = () => {
  const from = trail().findLast((p) => !p.startsWith('garment/'))
  back(from && /^(duplicates$|wishlist$|check\/|outfits$|diary(\/day)?$|trip\/[^/]+$|outfit\/)/.test(from) ? from : '')
}
