import { useSyncExternalStore } from 'react'

// Addresses live after the # so that every screen opens offline and the phone's Back button works.
const read = () => location.hash.replace(/^#\/?/, '')
const subscribe = (f: () => void) => {
  addEventListener('hashchange', f)
  addEventListener('popstate', f)
  return () => {
    removeEventListener('hashchange', f)
    removeEventListener('popstate', f)
  }
}
export const useRoute = () => useSyncExternalStore(subscribe, read).split('/')

/** The screens that led here. Kept with the page itself, so it is still there after a reload. */
const trail = (): string[] => (history.state as { trail?: string[] } | null)?.trail ?? []
/** The screen that led to this one */
export const behind = () => trail().at(-1)
const tellAll = () => dispatchEvent(new HashChangeEvent('hashchange'))

export const go = (path: string) => {
  if (path === read()) return
  history.pushState({ trail: [...trail(), read()] }, '', `#/${path}`)
  tellAll()
}
/** Changes screen without leaving the current one in the Back history. */
export const goInstead = (path: string) => {
  history.replaceState({ trail: trail() }, '', `#/${path}`)
  tellAll()
}
/**
 * For the app's own Back, Done and Close buttons. Really goes back when that screen is behind this one,
 * so that the phone's Back button never returns to something that was just closed.
 */
export const back = (path: string) => {
  const behind = trail().lastIndexOf(path)
  if (behind >= 0) history.go(behind - trail().length)
  else goInstead(path)
}
/** From an item to where it was opened: the duplicates or an outfit, or else the wardrobe */
export const leaveItem = () => {
  const from = trail().findLast((p) => !p.startsWith('garment/'))
  back(from && /^(duplicates$|outfits$|outfit\/)/.test(from) ? from : '')
}
