// Does the AI work that is waiting, one item at a time for each kind, while the app is open and online.
import { liveQuery } from 'dexie'
import { db, fillIn, proposeFlatlay, setJob } from './db'
import { countSpend, pause, readDevice } from './device'
import { tell } from './notice'
import { AiError, drawFlatlay, seeDetails } from './openai'
import { title, type Garment, type JobKind } from './model'

const KINDS: JobKind[] = ['details', 'flatlay']
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const running: Partial<Record<JobKind, boolean>> = {}
const again: Partial<Record<JobKind, boolean>> = {}

/** Starts watching for work. Returns a function that stops watching. */
export function watchQueue(): () => void {
  const poke = () => KINDS.forEach(run)
  // Any change to waiting work or to the settings wakes the queue, from any screen.
  const sub = liveQuery(async () => [
    await db.garments.filter((g) => KINDS.some((k) => g.jobs[k]?.state === 'queued')).primaryKeys(),
    await db.device.toArray(),
  ]).subscribe({ next: poke, error: () => {} })
  addEventListener('online', poke)
  document.addEventListener('visibilitychange', poke)
  return () => {
    sub.unsubscribe()
    removeEventListener('online', poke)
    document.removeEventListener('visibilitychange', poke)
  }
}

async function run(kind: JobKind) {
  if (running[kind]) {
    again[kind] = true
    return
  }
  running[kind] = true
  try {
    // Only one window of the app may do the work, or an item could be paid for twice.
    const name = `wardrobe-${__CHANNEL__}-${kind}`
    if (navigator.locks) await navigator.locks.request(name, { ifAvailable: true }, (lock) => lock && workThrough(kind))
    else await workThrough(kind)
  } catch {
    // Storage was closed under us. Reopening it starts the queue again.
  }
  running[kind] = false
  if (again[kind]) {
    again[kind] = false
    run(kind)
  }
}

async function workThrough(kind: JobKind) {
  await tidyInterrupted(kind)
  for (;;) {
    const { key, paused } = await readDevice()
    if (!key || paused[kind] || !navigator.onLine) return
    const waiting = await db.garments.filter((g) => !g.deleted && g.jobs[kind]?.state === 'queued').toArray()
    const g = waiting.sort((a, b) => a.created - b.created)[0]
    if (!g) return
    if (!(await doOne(kind, g, key))) return
  }
}

const MAY_BE_CHARGED = 'The flat-lay was interrupted. OpenAI may already have charged for it, so it was not sent again by itself.'

/** Nothing else holds the lock, so work marked as under way was cut off when the app closed. */
async function tidyInterrupted(kind: JobKind) {
  const cut = await db.garments.filter((g) => g.jobs[kind]?.state === 'working').toArray()
  for (const g of cut)
    await setJob(g.id, kind, kind === 'details' ? { state: 'queued' } : { state: 'failed', note: MAY_BE_CHARGED })
}

/** Returns false when the queue should stop for now. */
async function doOne(kind: JobKind, g: Garment, key: string): Promise<boolean> {
  const photo = await db.images.get(g.original.full)
  if (!photo) {
    await setJob(g.id, kind, { state: 'failed', note: 'The photo is missing.' })
    return true
  }
  await setJob(g.id, kind, { state: 'working' })
  const awake = kind === 'flatlay' ? await keepAwake() : undefined
  try {
    for (let attempt = 1; ; attempt++) {
      const began = Date.now()
      try {
        if (kind === 'details') await details(g, photo.blob, key)
        else await flatlay(g, photo.blob, key)
        return true
      } catch (e) {
        const known = e instanceof AiError ? e : new AiError('other', e instanceof Error ? e.message : 'Something went wrong.')
        // Hold everything that would fail the same way, and keep the item waiting.
        if (known.kind === 'key' || known.kind === 'credit' || known.kind === 'access') {
          for (const k of known.kind === 'access' ? [kind] : KINDS) await pause(k, known.message)
          await setJob(g.id, kind, { state: 'queued' })
          return false
        }
        // A request that failed at once never left the device.
        const unsent = known.kind === 'network' && Date.now() - began < 1500
        const safe = known.kind === 'busy' || unsent || (known.kind === 'network' && kind === 'details')
        if (safe && !navigator.onLine) {
          await setJob(g.id, kind, { state: 'queued' })
          return false
        }
        if (safe && attempt < 4) {
          await wait(attempt * (known.kind === 'busy' ? BUSY_WAIT : 2000))
          continue
        }
        const note = known.kind === 'network' && !safe ? MAY_BE_CHARGED : known.message
        await setJob(g.id, kind, { state: 'failed', note })
        return true
      }
    }
  } finally {
    awake?.release().catch(() => {})
  }
}
const BUSY_WAIT = 10_000

async function details(g: Garment, photo: Blob, key: string) {
  const seen = await seeDetails(photo, key)
  await countSpend('details', seen.dollars)
  if (!seen.isClothing) throw new AiError('other', 'No clothing was recognised in this photo.')
  await fillIn(g.id, seen.details)
  const now = await db.garments.get(g.id)
  if (now && !now.deleted) tell({ text: `${title(now)} filled in`, to: `garment/${g.id}`, action: 'Edit' })
}

async function flatlay(g: Garment, photo: Blob, key: string) {
  const { picture, dollars } = await drawFlatlay(photo, key)
  await countSpend('flatlay', dollars)
  const now = await db.garments.get(g.id)
  if (!now || now.deleted) return
  await proposeFlatlay(g.id, picture)
  tell({ text: `Flat-lay ready for ${title(now)}`, to: `garment/${g.id}`, action: 'Check' })
}

/** A phone that goes to sleep cuts the request off. */
async function keepAwake() {
  try {
    return await navigator.wakeLock?.request('screen')
  } catch {
    return undefined
  }
}
