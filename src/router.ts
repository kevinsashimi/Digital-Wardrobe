import { useSyncExternalStore } from 'react'
import { isInstalled } from './install'

// Addresses live after the # so that every screen opens offline and the phone's Back button works.
const read = () => location.hash.replace(/^#\/?/, '')
// Opened without an address, as from the home screen: the app begins with today.
if (!location.hash) history.replaceState(history.state, '', '#/today')
/** The screens that led here. Kept with the page itself, so it is still there after a reload. */
const trail = (): string[] => (history.state as { trail?: string[] } | null)?.trail ?? []

/** The screen that is shown. Differs from the address only while a page with unsaved changes asks what to do. */
let shown = read()
let depth = trail().length
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
/** The first screen, or one opened from an address, did not come from `go`. Marked, it is known when coming back to it. */
const mark = () => history.state || history.replaceState({ trail: [] }, '')
const settle = () => {
  mark()
  shown = read()
  depth = trail().length
  listeners.forEach((f) => f())
}

// --- Main tabs -----------------------------------------------------------------------------------------

export type Tab = 'today' | 'wardrobe' | 'diary' | 'trips'
/** The main page of each tab. Going back never leads past it into another tab. */
const MAIN: Record<string, Tab> = { today: 'today', '': 'wardrobe', diary: 'diary', trips: 'trips' }
const isMain = (path: string) => Object.hasOwn(MAIN, path)
/** These belong to the wardrobe, wherever they are opened from. */
const inWardrobe = (path: string) => /^(wishlist$|outfits$|match\/)/.test(path)
const KIN: Record<string, Tab> = { worn: 'diary', trip: 'trips', look: 'trips', settings: 'today' }
const tabOf = (path: string): Tab => MAIN[path] ?? MAIN[path.split('/')[0]] ?? KIN[path.split('/')[0]] ?? 'wardrobe'
/** The tab the owner is in. An item that was opened from the diary belongs to the diary. */
export const currentTab = (): Tab => tabOf(trail()[0] ?? shown)
/** The main page below this screen */
export const mainPage = () => (isMain(trail()[0] ?? '') ? (trail()[0] ?? '') : '')

/** On the way down to where another tab begins, and what is opened there */
let landing: { main: string; then: string[] } | null = null
let late = 0
function land() {
  const { main, then } = landing!
  landing = null
  clearTimeout(late)
  history.replaceState({ trail: [] }, '', `#/${main}`)
  then.forEach((path, i) => history.pushState({ trail: [main, ...then.slice(0, i)] }, '', `#/${path}`))
  settle()
}
/** To a main page, which then takes the place of everything before it. The browser answers a moment later. */
function toTab(main: string, ...then: string[]) {
  const steps = trail().length
  landing = { main, then }
  if (!steps) return land()
  history.go(-steps)
  late = window.setTimeout(land, 600)
}

// --- Closing the app -----------------------------------------------------------------------------------

// On an Android phone, going back at a main page closes an installed app. One more entry lies below the first screen,
// so that this is said before it happens. From there, the phone closes the app. Elsewhere there is nothing to close.
const closes = isInstalled() && /Android/.test(navigator.userAgent)
const onFloor = () => (history.state as { floor?: boolean } | null)?.floor === true
let hinting = false
let hint = 0
/** Back above the floor, on the same screen */
function rise() {
  clearTimeout(hint)
  if (onFloor()) history.pushState({ trail: [] }, '', `#/${shown}`)
  if (!hinting) return
  hinting = false
  listeners.forEach((f) => f())
}
function touchFloor() {
  history.replaceState({ floor: true }, '', `#/${shown}`)
  depth = 0
  clearTimeout(hint)
  hint = window.setTimeout(rise, 2200)
  if (hinting) return
  hinting = true
  listeners.forEach((f) => f())
}
/** Whether going back once more closes the app */
export const useClosing = () => useSyncExternalStore(subscribe, () => hinting)

if (!history.state && closes) {
  history.replaceState({ floor: true }, '', '#/')
  history.pushState({ trail: [] }, '', `#/${shown}`)
} else if (onFloor()) rise()
mark()
// A tap means that the owner stays.
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => onFloor() && rise(), true)

// --- Leaving a page ------------------------------------------------------------------------------------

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
  if (landing) return land()
  if (onFloor()) return touchFloor()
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

/** Hears of every change of page. Answers with how to stop. */
export const onMove = subscribe

export const useRoute = () => useSyncExternalStore(subscribe, () => shown).split('/')

/** The screen that led to this one */
export const behind = () => trail().at(-1)

/** The last screen on the way here that is not one of these */
export const cameFrom = (not: RegExp) => trail().findLast((p) => !not.test(p))

export const go = (path: string) => {
  if (onFloor()) rise()
  if (landing) return void (isMain(path) ? (landing = { main: path, then: [] }) : landing.then.push(path))
  if (path === read()) return
  leaving(() => {
    if (isMain(path)) return toTab(path)
    if (inWardrobe(path) && currentTab() !== 'wardrobe') return toTab('', path)
    history.pushState({ trail: [...trail(), read()] }, '', `#/${path}`)
    settle()
  }, path)
}
/** Changes screen without leaving the current one in the Back history. */
export const goInstead = (path: string) =>
  leaving(() => {
    if (onFloor()) rise()
    if (isMain(path)) return toTab(path)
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
/** Between the lists of the wardrobe. They lie side by side, so going back leads to the items, and not through all of them. */
export const beside = (path: string) => (isMain(path) ? back(path) : inWardrobe(shown) && trail().length ? goInstead(path) : go(path))
/** From an item to where it was opened: the duplicates, an outfit, the diary, a trip or the wishlist, or else the main page of the tab */
export const leaveItem = () => {
  const from = trail().findLast((p) => !p.startsWith('garment/'))
  back(from && /^(duplicates$|wishlist$|check\/|outfits$|today$|diary(\/day)?$|trip\/[^/]+$|outfit\/)/.test(from) ? from : mainPage())
}
