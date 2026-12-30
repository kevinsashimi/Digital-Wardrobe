// Changes that are not saved yet: asking about them before a page is left, and keeping them if the app is closed.
import { useCallback, useEffect, useRef } from 'react'
import { choose } from './ask'
import { guardLeaving } from './router'

const START = `wardrobe-unsaved-${__CHANNEL__}-`
const DAYS = 14

/** What was being changed when the app was closed, for example by the phone while the camera was open */
export function kept<T>(key: string): T | null {
  try {
    const found = JSON.parse(localStorage.getItem(START + key) ?? 'null')
    return found && Date.now() - found.time < DAYS * 86_400_000 ? found.what : null
  } catch {
    return null
  }
}
export function keep(key: string, what: unknown) {
  try {
    if (what == null) localStorage.removeItem(START + key)
    else localStorage.setItem(START + key, JSON.stringify({ time: Date.now(), what }))
  } catch {
    // Without storage the changes last as long as the page does.
  }
}
/** Old ones, that nobody came back for */
export function tidyUnsaved() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(START) && kept(k.slice(START.length)) === null) localStorage.removeItem(k)
  } catch {
    // Nothing to tidy
  }
}

/**
 * Asks what to do with changes before the page is left, also with the phone's Back button. `save` says whether that
 * was all, so that the page can be left. Answers with a function for when the page itself saved or dropped them.
 */
export function useUnsaved({ changed, save, drop }: { changed: boolean; save: () => boolean | Promise<boolean>; drop: () => void }): () => void {
  const now = useRef({ save, drop })
  now.current = { save, drop }
  const settled = useRef(false)
  const asking = useRef(false)
  const release = useCallback(() => {
    settled.current = true
    guardLeaving(null)
  }, [])
  useEffect(() => {
    if (!changed || settled.current) return
    guardLeaving(async (leave) => {
      if (asking.current) return
      asking.current = true
      const answer = await choose(
        'Save your changes?',
        [
          { value: 'save', label: 'Save', main: true },
          { value: 'drop', label: 'Don’t save' },
        ],
        'Keep editing',
      )
      asking.current = false
      if (answer === 'drop') now.current.drop()
      else if (answer !== 'save' || !(await now.current.save())) return
      release()
      leave()
    })
    return () => guardLeaving(null)
  }, [changed, release])
  return release
}
