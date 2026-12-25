import { useSyncExternalStore } from 'react'

// Addresses live after the # so that every screen opens offline and the phone's Back button works.
const read = () => location.hash.replace(/^#\/?/, '')
const subscribe = (f: () => void) => {
  addEventListener('hashchange', f)
  return () => removeEventListener('hashchange', f)
}
export const useRoute = () => useSyncExternalStore(subscribe, read).split('/')

export const go = (path: string) => {
  location.hash = `#/${path}`
}
/** Changes screen without leaving the current one in the Back history. */
export const goInstead = (path: string) => location.replace(`#/${path}`)
