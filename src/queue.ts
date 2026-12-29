// Does the AI work that is waiting, one item at a time for each kind, while the app is open and online.
import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { db, fillIn, proposeFlatlay, setJob } from './db'
import { countSpend, pause, readDevice } from './device'
import { tell } from './notice'
import { AiError, drawFlatlay, seeDetails, tidy } from './openai'
import { PcError, forget, picture, send, status, type Pc } from './pc'
import { front, title, type Garment, type Job, type JobKind } from './model'

const KINDS: JobKind[] = ['details', 'flatlay']
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
type Lane = JobKind | 'pc'
const LANES: Lane[] = ['details', 'flatlay', 'pc']
const running: Partial<Record<Lane, boolean>> = {}
const again: Partial<Record<Lane, boolean>> = {}

/** Starts watching for work. Returns a function that stops watching. */
export function watchQueue(): () => void {
  const poke = () => LANES.forEach(run)
  // The PC may come back at any time, and cannot tell us.
  const timer = setInterval(() => document.visibilityState === 'visible' && run('pc'), 20_000)
  // Any change to waiting work or to the settings wakes the queue, from any screen.
  const sub = liveQuery(async () => [
    await db.garments.filter((g) => KINDS.some((k) => g.jobs[k]?.state === 'queued')).primaryKeys(),
    await db.device.toArray(),
  ]).subscribe({ next: poke, error: () => {} })
  addEventListener('online', poke)
  document.addEventListener('visibilitychange', poke)
  return () => {
    clearInterval(timer)
    sub.unsubscribe()
    removeEventListener('online', poke)
    document.removeEventListener('visibilitychange', poke)
  }
}

async function run(kind: Lane) {
  if (running[kind]) {
    again[kind] = true
    return
  }
  running[kind] = true
  try {
    // Only one window of the app may do the work, or an item could be paid for twice.
    const name = `wardrobe-${__CHANNEL__}-${kind}`
    const work = () => (kind === 'pc' ? workWithPc() : workThrough(kind))
    if (navigator.locks) await navigator.locks.request(name, { ifAvailable: true }, (lock) => lock && work())
    else await work()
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
  if ((await readDevice()).pc) return
  await tidyInterrupted(kind)
  for (;;) {
    const { key, pc, paused } = await readDevice()
    if (!key || pc || paused[kind] || !navigator.onLine) return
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
  const photo = await db.images.get(front(g)?.full ?? '')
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
  await useDetails(g, seen)
}

async function useDetails(g: Garment, seen: Pick<Awaited<ReturnType<typeof seeDetails>>, 'isClothing' | 'details'>) {
  if (!seen.isClothing) throw new AiError('other', 'No clothing was recognised in this photo.')
  await fillIn(g.id, seen.details)
  const now = await db.garments.get(g.id)
  if (now && !now.deleted) tell({ text: `${title(now)} filled in`, to: `garment/${g.id}`, action: 'See' })
}

async function flatlay(g: Garment, photo: Blob, key: string) {
  const { picture, dollars } = await drawFlatlay(photo, key)
  await countSpend('flatlay', dollars)
  await useFlatlay(g, picture)
}

async function useFlatlay(g: Garment, picture: Blob) {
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

// --- With a PC ---------------------------------------------------------------------------------
// The photo is handed over and the PC does the work in its own time, so the app can be closed.
// Later the app asks how it went and collects the result.

/** Why the PC cannot be used right now, or null. Shown in the wardrobe. */
let pcProblem: string | null = null
const pcListeners = new Set<() => void>()
function setPcProblem(p: string | null) {
  if (p === pcProblem) return
  pcProblem = p
  pcListeners.forEach((f) => f())
}
const pcSubscribe = (f: () => void) => {
  pcListeners.add(f)
  return () => pcListeners.delete(f)
}
export const usePcProblem = () => useSyncExternalStore(pcSubscribe, () => pcProblem)

async function workWithPc() {
  for (;;) {
    const { pc, paused } = await readDevice()
    if (!pc || paused.details || paused.flatlay || !navigator.onLine) return setPcProblem(null)
    const open = (await db.garments.filter((g) => !g.deleted && KINDS.some((k) => isOpen(g.jobs[k]))).toArray()).sort(
      (a, b) => a.created - b.created,
    )
    if (!open.length) return setPcProblem(null)
    let problem: string | null = null
    try {
      for (const k of KINDS)
        for (const g of open) if (isOpen(g.jobs[k])) problem = (await advance(pc, g, k)) ?? problem
    } catch (e) {
      if (!(e instanceof PcError)) throw e
      if (e.kind === 'code') for (const k of KINDS) await pause(k, e.message)
      return setPcProblem(e.kind === 'away' ? e.message : null) // tried again by the timer
    }
    setPcProblem(problem)
    if (document.visibilityState !== 'visible') return
    await wait(PC_POLL)
  }
}
const PC_POLL = 4000
const isOpen = (j: Job | null) => j?.state === 'queued' || j?.state === 'working'

/** Moves one piece of work a step on. Answers with what is holding the PC up, if anything. */
async function advance(pc: Pc, g: Garment, kind: JobKind): Promise<string | null> {
  const job = g.jobs[kind]!
  // The id is stored before the photo is sent. If the answer gets lost, the same id is sent again.
  const id = job.remote ?? crypto.randomUUID()
  const fail = async (note: string, technical = true) => {
    await setJob(g.id, kind, { state: 'failed', note, technical })
    await forget(pc, id)
    return null
  }
  if (job.state === 'queued') {
    const photo = await db.images.get(front(g)?.full ?? '')
    if (!photo) return fail('The photo is missing.')
    if (!job.remote) await setJob(g.id, kind, { state: 'queued', remote: id })
    try {
      await send(pc, id, kind, photo.blob)
    } catch (e) {
      if (e instanceof PcError && e.kind === 'other') return fail(e.message)
      throw e
    }
    await setJob(g.id, kind, { state: 'working', remote: id })
    return null
  }
  try {
    const now = await status(pc, id)
    if (now.state === 'failed') return fail(now.note ?? 'Your PC could not do this.')
    if (now.state !== 'done') return now.problem ?? null
    if (kind === 'details') {
      const seen = tidy(JSON.stringify(now.result))
      if (!seen) return fail('This photo could not be described.')
      await useDetails(g, seen)
    } else await useFlatlay(g, await picture(pc, id))
    await countSpend(kind, 0)
    await forget(pc, id)
    return null
  } catch (e) {
    if (e instanceof PcError && e.kind === 'gone') {
      await setJob(g.id, kind, { state: 'queued' })
      return null
    }
    if (e instanceof PcError) throw e
    return fail(e instanceof Error ? e.message : 'Something went wrong.', !(e instanceof AiError))
  }
}
