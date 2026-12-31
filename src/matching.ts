// Many new photos at once: keeps them, finds out which show the same item, and makes the items when the owner agrees.
import { isOnline } from './pretend'
import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { db, itemFrom } from './db'
import { countDollars, hasAi, newPhotoJob, readDevice } from './device'
import type { Rendered } from './images'
import { MAX_PHOTOS } from './model'
import { matchPhotos } from './openai'
import { alone, firstParts, matchesOf, moreParts, readPairs, together, type Match, type Part } from './pairs'
import { PcError, forget, sendOverview, status, type Pc } from './pc'
import { inTime } from './time'
import { explain } from './ui'

export type { Batch } from './db'
import type { Batch } from './db'

export const liveBatches = () => db.batches.orderBy('created').toArray()
const change = (id: string, work: (b: Batch) => void) => db.batches.where('id').equals(id).modify((b) => void work(b))

// --- Adding ----------------------------------------------------------------------------------------

/** The one that photos are being added to right now */
let filling: string | null = null
export async function beginBatch(count: number): Promise<string> {
  const id = (filling = crypto.randomUUID())
  await db.batches.add({ id, created: Date.now(), state: 'adding', expected: count, photos: [], parts: [], matches: [], note: null })
  return id
}
export async function addToBatch(id: string, made: Rendered) {
  const ids = { full: crypto.randomUUID(), thumb: crypto.randomUUID() }
  await inTime(
    db.transaction('rw', db.batches, db.images, async () => {
      if (!(await db.batches.get(id))) return // the owner has deleted it meanwhile
      await db.images.bulkAdd([{ id: ids.full, blob: made.full }, { id: ids.thumb, blob: made.thumb }])
      await change(id, (b) => {
        b.photos.push({ ...ids, view: null, category: null, name: '' })
      })
    }),
    20_000,
    'saving',
  )
}
/** Answers with how many photos there are. */
export async function endBatch(id: string): Promise<number> {
  if (filling === id) filling = null
  const ai = hasAi(await readDevice())
  const count = (await db.batches.get(id))?.photos.length ?? 0
  if (!count) await db.batches.delete(id)
  else if (ai && count > 1) await change(id, (b) => Object.assign(b, { state: 'asking', parts: firstParts(b.photos.length) }))
  else await change(id, (b) => Object.assign(b, { state: 'ready', matches: alone(b.photos.length) }))
  return count
}

// --- What the owner decides ------------------------------------------------------------------------

/** Without waiting for the AI */
export async function matchByHand(id: string) {
  const remote = (await db.batches.get(id))?.parts.flatMap((p) => p.remote ?? []) ?? []
  await change(id, (b) => Object.assign(b, { state: 'ready', parts: [], matches: alone(b.photos.length), note: null }))
  const { pc } = await readDevice()
  if (pc) for (const r of remote) forget(pc, r)
}
export const askAgain = (id: string) =>
  change(id, (b) => {
    b.note = null
    for (const p of b.parts) if (!p.found) delete p.remote
  })

const nextId = (b: Batch) => Math.max(...b.matches.map((m) => m.id)) + 1
export const confirmMatch = (id: string, match: number) => change(id, (b) => void (b.matches.find((m) => m.id === match)!.ask = false))
export const splitMatch = (id: string, match: number) =>
  change(id, (b) => {
    const at = b.matches.findIndex((m) => m.id === match)
    const first = nextId(b)
    if (at >= 0) b.matches.splice(at, 1, ...b.matches[at].photos.map((p, i): Match => ({ id: first + i, photos: [p], ask: false })))
  })
export const canJoin = (a: Match, b: Match) => a.photos.length + b.photos.length <= MAX_PHOTOS
/** The first goes into the second. */
export const joinMatches = (id: string, from: number, into: number) =>
  change(id, (b) => {
    const [a, c] = [from, into].map((m) => b.matches.find((x) => x.id === m))
    if (!a || !c || a === c || !canJoin(a, c)) return
    c.photos = [...c.photos, ...a.photos].sort((x, y) => x - y)
    c.ask = false
    b.matches = b.matches.filter((m) => m !== a)
  })
export const deleteBatch = (id: string) =>
  db.transaction('rw', db.batches, db.images, async () => {
    const b = await db.batches.get(id)
    await db.images.bulkDelete((b?.photos ?? []).flatMap((p) => [p.full, p.thumb]))
    await db.batches.delete(id)
  })

/** Makes the items, all or none. Answers with whether the AI fills them in. */
export async function createItems(id: string): Promise<boolean> {
  const job = await newPhotoJob()
  await inTime(
    db.transaction('rw', db.batches, db.garments, async () => {
      const b = await db.batches.get(id)
      if (!b) return
      const now = Date.now()
      await db.garments.bulkAdd(b.matches.map((m, i) => itemFrom(m.photos.map((p) => b.photos[p]), job, now + i)))
      await db.batches.delete(id)
    }),
    20_000,
    'saving',
  )
  return !!job
}

// --- Asking the AI ---------------------------------------------------------------------------------

const COLUMNS = 8
const TILE = [220, 264] as const
const HEAD = 34
const GAP = 10

/** All photos of a part in one picture, each with its number */
async function overview(b: Batch, part: Part): Promise<Blob> {
  const rows = Math.ceil(part.photos.length / COLUMNS)
  const canvas = Object.assign(document.createElement('canvas'), {
    width: COLUMNS * (TILE[0] + GAP) + GAP,
    height: rows * (TILE[1] + HEAD + GAP) + GAP,
  })
  const c = canvas.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.font = 'bold 24px Arial, sans-serif'
  c.textAlign = 'center'
  c.imageSmoothingQuality = 'high'
  for (const [i, place] of part.photos.entries()) {
    const x = GAP + (i % COLUMNS) * (TILE[0] + GAP)
    const y = GAP + Math.floor(i / COLUMNS) * (TILE[1] + HEAD + GAP)
    c.fillStyle = '#000'
    c.fillText(String(i + 1), x + TILE[0] / 2, y + 25)
    const row = await db.images.get(b.photos[place].thumb)
    if (!row) continue
    const picture = await createImageBitmap(row.blob)
    const scale = Math.min(TILE[0] / picture.width, TILE[1] / picture.height)
    const [w, h] = [picture.width * scale, picture.height * scale]
    c.drawImage(picture, x + (TILE[0] - w) / 2, y + HEAD + (TILE[1] - h) / 2, w, h)
    picture.close()
  }
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88))
  canvas.width = canvas.height = 0
  if (!blob) throw new Error('This browser could not process the pictures.')
  return blob
}

/** Stores an answer. With the last one, the next questions or the result follow. */
async function useAnswer(id: string, at: number, answer: unknown) {
  await change(id, (b) => {
    const part = b.parts[at]
    if (b.state !== 'asking' || !part || part.found) return
    const found = readPairs(answer, part.photos)
    if (!found) return void (b.note = 'The AI could not compare these photos.')
    part.found = found
    delete part.remote
    if (b.parts.some((p) => !p.found)) return
    const more = moreParts(b.parts)
    if (more.length) return void b.parts.push(...more)
    const all = together(b.parts)
    for (const f of all) f.photos.forEach((p, i) => Object.assign(b.photos[p], { view: f.views[i], category: f.category, name: f.name }))
    Object.assign(b, { state: 'ready', matches: matchesOf(all), parts: [] })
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
export const useHoldup = () =>
  useSyncExternalStore(
    (f) => (listeners.add(f), () => listeners.delete(f)),
    () => holdup,
  )

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let running = false
let again = false

async function step(b: Batch, pc: Pc | null, key: string | null) {
  for (const [at, part] of b.parts.entries()) {
    if (part.found) continue
    if (!pc) {
      const got = await matchPhotos(await overview(b, part), part.photos.length, part.ordered, key!)
      await countDollars(got.dollars)
      await useAnswer(b.id, at, got.answer)
      return
    }
    if (!part.remote) {
      // Stored before it is sent. If the answer gets lost, the same id is sent again.
      const remote = crypto.randomUUID()
      const picture = await overview(b, part)
      await change(b.id, (x) => void (x.state === 'asking' && x.parts[at] && (x.parts[at].remote = remote)))
      await sendOverview(pc, remote, part.ordered, picture)
      continue
    }
    let now
    try {
      now = await status(pc, part.remote)
    } catch (e) {
      if (!(e instanceof PcError && e.kind === 'gone')) throw e
      await sendOverview(pc, part.remote, part.ordered, await overview(b, part))
      continue
    }
    if (now.state === 'done') {
      await useAnswer(b.id, at, now.result)
      forget(pc, part.remote)
    } else if (now.state === 'failed') {
      forget(pc, part.remote)
      await change(b.id, (x) => void (x.note = now.note ?? 'The Host PC could not do this.'))
      return
    } else if (now.problem) throw new PcError('away', now.problem)
  }
}

async function run() {
  if (running) return void (again = true)
  running = true
  const work = async () => {
    for (;;) {
      const open = (await liveBatches()).filter((b) => b.state === 'asking' && !b.note)
      if (!open.length) return setHoldup(null)
      const { pc, key } = await readDevice()
      if (!pc && !key) return setHoldup('AI is not set up on this device.')
      if (!isOnline()) return setHoldup('This device has no connection.')
      for (const b of open) {
        try {
          await step(b, pc, key)
          setHoldup(null)
        } catch (e) {
          if (e instanceof PcError && e.kind === 'away') return setHoldup(e.message)
          await change(b.id, (x) => void (x.note = explain(e)))
        }
      }
      if (document.visibilityState !== 'visible') return
      if (pc) await wait(1500)
    }
  }
  try {
    if (navigator.locks) await navigator.locks.request(`wardrobe-${__CHANNEL__}-matching`, { ifAvailable: true }, (lock) => lock && work())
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

/** Starts watching for photos to match. Returns a function that stops watching. */
export function watchMatching(): () => void {
  // The app was closed while it was adding photos. What is there is not lost.
  liveBatches().then((all) => all.filter((b) => b.state === 'adding' && b.id !== filling).forEach((b) => endBatch(b.id))).catch(() => {})
  const timer = setInterval(() => document.visibilityState === 'visible' && run(), 15_000)
  const sub = liveQuery(async () => [(await liveBatches()).filter((b) => b.state === 'asking' && !b.note).map((b) => b.id), (await db.device.toArray()).map((d) => d.value)]).subscribe({ next: () => run(), error: () => {} })
  addEventListener('online', run)
  document.addEventListener('visibilitychange', run)
  return () => {
    clearInterval(timer)
    sub.unsubscribe()
    removeEventListener('online', run)
    document.removeEventListener('visibilitychange', run)
  }
}
