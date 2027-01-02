// Deleting items and outfits: the one question before it, and the way back right after it.
import { useSyncExternalStore } from 'react'
import { ask } from './ask'
import { KEPT_DAYS, ifDeleted, putInBin, takeFromBin } from './db'
import { explain } from './ui'

/** The lists that things are deleted from */
export type From = 'items' | 'wishes' | 'outfits'
export const counted = (n: number, what: 'item' | 'outfit') => `${n} ${what}${n === 1 ? '' : 's'}`

interface Deleted {
  from: From
  ids: string[]
}
/** What was deleted last, until the owner has read it or the app closes */
let last: Deleted | null = null
const listeners = new Set<() => void>()
const set = (next: Deleted | null) => {
  last = next
  listeners.forEach((f) => f())
}
export const useLastDeleted = () =>
  useSyncExternalStore(
    (f) => (listeners.add(f), () => listeners.delete(f)),
    () => last,
  )
export const hushDeleted = () => set(null)
export async function undoDeleted() {
  const back = last
  set(null)
  if (back) await takeFromBin(back.ids)
}

/** A second tap while it is being found out where things are used does not ask twice. */
let asking = false
/** Asks, and then deletes. A single thing is called by its name. Answers whether it was done. */
export async function askDelete(from: From, ids: string[], name?: string): Promise<boolean> {
  if (asking) return false
  asking = true
  return await askOnce(from, ids, name).finally(() => (asking = false))
}
async function askOnce(from: From, ids: string[], name?: string): Promise<boolean> {
  const outfits = from === 'outfits'
  const one = ids.length === 1
  const text = [outfits ? `The items ${one ? 'themselves ' : ''}will stay, and so does your diary.` : await ifDeleted(ids), `You can restore ${one ? 'it' : 'them'} for ${KEPT_DAYS} days.`].filter(Boolean).join(' ')
  if (!(await ask({ title: one && name ? `Delete “${name}”?` : `Delete ${counted(ids.length, outfits ? 'outfit' : 'item')}?`, text, yes: 'Delete', danger: true }))) return false
  try {
    await putInBin(ids)
  } catch (e) {
    await ask({ title: 'Nothing was deleted', text: explain(e), yes: 'OK', only: true })
    return false
  }
  set({ from, ids })
  return true
}
