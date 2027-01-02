// A photo of what is worn on a day: finds the things in it, and then which of the owner's they are.
import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { changeSeen, db, deleteWorn, dropWornPhoto, retakeWornPhoto } from './db'
import { countDollars, countSpend, readDevice } from './device'
import { cutOut } from './images'
import type { Found, Seen, Worn } from './model'
import { findItems, findWorn, readFound } from './openai'
import { PcError, canRecognise, forget, send, sendWorn, status, type Pc } from './pc'
import { isOnline } from './pretend'
import { readWorn, toCompare } from './recognise'
import { sideBySide } from './sidebyside'
import { explain } from './ui'

const open = async () => (await db.worn.filter((w) => !w.deleted && !!w.seen && w.seen.state !== 'ready' && !w.seen.note).toArray()).sort((a, b) => a.created - b.created)

// --- What the owner decides ------------------------------------------------------------------------

export const lookOnceMore = (id: string) =>
  changeSeen(id, (seen) => {
    delete seen.note
    delete seen.remote
  })
/** The PC need not go on with what it was asked. */
async function callOff(w: Worn) {
  const { pc } = await readDevice()
  if (pc && w.seen?.remote) forget(pc, w.seen.remote)
}
export async function retake(w: Worn, file: Blob) {
  await retakeWornPhoto(w.id, file)
  await callOff(w)
}
export async function forgetPhoto(w: Worn) {
  await dropWornPhoto(w.id)
  await callOff(w)
}
/** With its photo */
export async function forgetWorn(w: Worn) {
  await deleteWorn(w.id)
  await callOff(w)
}

// --- Asking the AI ---------------------------------------------------------------------------------

/** One row for each thing: the part of the photo, and beside it what it could be */
async function compared(photo: Blob, seen: Seen): Promise<Blob> {
  const cuts = await cutOut(photo, seen.rows.map((r) => seen.items[r.n].box), 3)
  return sideBySide(seen.rows.map(({ n, ids }, i) => ({ name: seen.items[n].name, cut: cuts[i], ids })))
}

const nothing = 'No clothes were recognised in this photo.'
async function useFound(id: string, { items }: Omit<Found, 'then'>) {
  const wardrobe = await db.garments.toArray()
  await changeSeen(id, (seen) => {
    if (seen.state !== 'finding') return
    delete seen.remote
    if (!items.length) return void (seen.note = nothing)
    Object.assign(seen, { items, ...toCompare(items, wardrobe) })
    seen.state = seen.rows.length ? 'comparing' : 'ready'
  })
}
async function useWorn(id: string, answer: unknown) {
  const outfits = (await db.outfits.toArray()).filter((o) => !o.deleted)
  await changeSeen(id, (seen, w) => {
    if (seen.state !== 'comparing') return
    delete seen.remote
    const got = readWorn(answer, seen.rows)
    if (!got) return void (seen.note = 'The AI could not compare this photo with your wardrobe.')
    w.items = [...new Set([...w.items, ...got.worn])]
    w.name = outfits.find((o) => [...o.items].sort().join() === [...w.items].sort().join())?.name ?? ''
    // After another photo of that day, the owner is not asked again about what is there.
    const ask = got.ask.filter((a) => !a.ids.some((i) => w.items.includes(i)))
    Object.assign(seen, { state: 'ready', rows: [], ask, news: [...seen.news, ...got.news].sort((a, b) => a - b), left: [...seen.left, ...got.left] })
  })
}

/** Why nothing moves right now. It goes on by itself once that is over. */
let holdup: string | null = null
const listeners = new Set<() => void>()
function setHoldup(why: string | null) {
  if (why === holdup) return
  holdup = why
  listeners.forEach((f) => f())
}
export const useWornHoldup = () =>
  useSyncExternalStore(
    (f) => (listeners.add(f), () => listeners.delete(f)),
    () => holdup,
  )

async function step(w: Worn, pc: Pc | null, key: string | null) {
  const seen = w.seen!
  const finding = seen.state === 'finding'
  const photo = (await db.images.get(w.photo!.full))?.blob
  if (!photo) throw new Error('The photo is missing.')
  if (!pc) {
    if (finding) {
      const { found, dollars } = await findItems(photo, key!)
      await countSpend('details', dollars)
      return useFound(w.id, found)
    }
    const { answer, dollars } = await findWorn(await compared(photo, seen), key!)
    await countDollars(dollars)
    return useWorn(w.id, answer)
  }
  const ask = async (remote: string) => (finding ? send(pc, remote, 'items', photo) : sendWorn(pc, remote, await compared(photo, seen)))
  if (!seen.remote) {
    await canRecognise(pc)
    // Stored before it is sent. If the answer gets lost, the same id is sent again.
    const remote = crypto.randomUUID()
    await changeSeen(w.id, (s) => void (s.state === seen.state && (s.remote = remote)))
    return void (await ask(remote))
  }
  let now
  try {
    now = await status(pc, seen.remote)
  } catch (e) {
    if (!(e instanceof PcError && e.kind === 'gone')) throw e
    return void (await ask(seen.remote))
  }
  if (now.state === 'failed') throw new Error(now.note ?? 'The Host PC could not do this.')
  if (now.state !== 'done') {
    if (now.problem) throw new PcError('away', now.problem)
    return
  }
  if (finding) {
    const found = readFound(JSON.stringify(now.result ?? null))
    if (!found) throw new Error('The items in this photo could not be told apart.')
    await useFound(w.id, found)
  } else await useWorn(w.id, now.result)
  forget(pc, seen.remote)
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let running = false
let again = false
async function run() {
  if (running) return void (again = true)
  running = true
  const work = async () => {
    for (;;) {
      const all = await open()
      if (!all.length) return setHoldup(null)
      const { pc, key } = await readDevice()
      if (!pc && !key) return setHoldup('AI is not set up on this device.')
      if (!isOnline()) return setHoldup('It goes on when there is internet.')
      for (const w of all) {
        try {
          await step(w, pc, key)
          setHoldup(null)
        } catch (e) {
          if (e instanceof PcError && (e.kind === 'away' || e.kind === 'code')) return setHoldup(e.message)
          await changeSeen(w.id, (s) => {
            s.note = explain(e)
            delete s.remote
          })
        }
      }
      if (document.visibilityState !== 'visible') return
      if (pc) await wait(1500)
    }
  }
  try {
    if (navigator.locks) await navigator.locks.request(`wardrobe-${__CHANNEL__}-worn`, { ifAvailable: true }, (lock) => lock && work())
    else await work()
  } catch {
    // Storage was closed under us. Reopening it starts this again.
  }
  running = false
  if (again) {
    again = false
    run()
  }
}

/** Starts watching for photos of days. Returns a function that stops watching. */
export function watchWorn(): () => void {
  const timer = setInterval(() => document.visibilityState === 'visible' && run(), 15_000)
  const sub = liveQuery(async () => [(await open()).map((w) => w.id), (await db.device.toArray()).map((d) => d.value)]).subscribe({ next: () => run(), error: () => {} })
  addEventListener('online', run)
  document.addEventListener('visibilitychange', run)
  return () => {
    clearInterval(timer)
    sub.unsubscribe()
    removeEventListener('online', run)
    document.removeEventListener('visibilitychange', run)
  }
}
