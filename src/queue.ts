// Does the AI work that is waiting, while the app is open and online: with the owner's PC, or else with OpenAI.
import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { askForMissing, db, detailsDone, fillIn, keepFound, mainOf, moveJob, onlyThis, proposeFlatlay, setJob, setView, stillWanted, stopDrawing } from './db'
import { countSpend, hasAi, pause, readDevice } from './device'
import { toldToo } from './found'
import { LISTED, inWords, maySeveral, meant, toFillIn, type Detail, type Found, type Garment, type ItemPicture, type Job } from './model'
import { AiError, drawFlatlay, findItems, readFound, seeDetails, tidy, type Seen } from './openai'
import { isOnline } from './pretend'
import { OLD, PcError, canFind, forget, picture, send, status, type Pc } from './pc'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let running = false
let again = false

interface Task {
  g: Garment
  p: ItemPicture
  job: Job
}
/** Open work, oldest item first */
async function tasks(states: Job['state'][]): Promise<Task[]> {
  const items = await db.garments.filter((g) => !g.deleted && g.pictures.some((p) => !!p.job)).toArray()
  return items
    .sort((a, b) => a.created - b.created)
    .flatMap((g) => g.pictures.flatMap((p) => (p.job && states.includes(p.job.state) ? [{ g, p, job: p.job }] : [])))
}

/** Starts watching for work. Returns a function that stops watching. */
export function watchQueue(): () => void {
  // The PC may come back at any time, and cannot tell us.
  const timer = setInterval(() => document.visibilityState === 'visible' && run(), 20_000)
  // Any change to waiting work or to the settings wakes the queue, from any screen.
  const empty = () => db.garments.filter((g) => !!toFillIn(g)).primaryKeys()
  const sub = liveQuery(async () => [(await tasks(['queued'])).map((t) => t.p.full), await empty(), await db.device.toArray()]).subscribe({
    next: () => run(),
    error: () => {},
  })
  addEventListener('online', run)
  document.addEventListener('visibilitychange', run)
  return () => {
    clearInterval(timer)
    sub.unsubscribe()
    removeEventListener('online', run)
    document.removeEventListener('visibilitychange', run)
  }
}

async function run() {
  if (running) {
    again = true
    return
  }
  running = true
  try {
    // Only one window of the app may do the work, or an item could be paid for twice.
    const work = async () => {
      const device = await readDevice()
      if (hasAi(device) && !device.paused.details) await askForMissing()
      await (device.pc ? workWithPc() : workWithKey())
    }
    if (navigator.locks) await navigator.locks.request(`wardrobe-${__CHANNEL__}-work`, { ifAvailable: true }, (lock) => lock && work())
    else await work()
  } catch {
    // Storage was closed under us. Reopening it starts the queue again.
  }
  running = false
  if (again) {
    again = false
    run()
  }
}

/** For an item that is still empty: when to try again without being asked. Three times, each after a longer while. */
function later(job: Job): Pick<Job, 'tries' | 'again'> {
  const tries = job.tries ?? 0
  const minutes = [5, 30, 120][tries]
  return job.fill && minutes ? { tries: tries + 1, again: Date.now() + minutes * 60_000 } : {}
}

/** Stores what a photo was found to show, and fills in the item if that was asked for. */
async function useSeen({ g, p, job }: Task, seen: Omit<Seen, 'dollars'>) {
  if (job.fill && !seen.isClothing) throw new AiError('other', 'No clothing, shoes, bag or accessory was recognised in this photo.')
  if (!job.renew || !p.view) await setView(g.id, p.full, seen.view)
  if (!job.fill) return
  if (job.renew) {
    // Only better answers: nothing is emptied, and what has nothing to do with the lists is filled in if missing.
    const empty = (v: unknown) => !v || (Array.isArray(v) && !v.length)
    const better = Object.entries(seen.details).filter(([d, v]) => !empty(v) && ((LISTED as readonly string[]).includes(d) || empty(g[d as Detail])))
    return void (await fillIn(g.id, Object.fromEntries(better)))
  }
  await fillIn(g.id, seen.details)
}

/** A further photo of an item shows others as well, and it is not known yet that only this one is meant. */
const showsOthers = ({ g, p, job }: Task, seen: Pick<Seen, 'several'>) => seen.several && !job.fill && !p.only && !p.one && !p.found && !!inWords(g)

/** The photo shows several things, so they are found first. What was asked for waits until the owner has chosen. */
const findFirst = (job: Job): Job => ({ kind: 'items', state: 'queued', fill: true, then: job.kind === 'details' ? 'details' : 'photo' })
async function useFound({ g, p, job }: Task, found: Omit<Found, 'then'>) {
  await keepFound(g.id, p.full, { ...found, then: job.then ?? 'details' })
  const stillBusy = async (ids: string[]) => (await db.garments.bulkGet(ids)).flatMap((x) => (x?.pictures.some((y) => y.job) ? [x.id] : []))
  if (mainOf(found) && !g.wish) await toldToo(g.id, stillBusy)
}

async function useFlatlay({ g, p }: Task, made: Blob, begun: Job) {
  const now = await db.garments.get(g.id)
  if (!now || now.deleted || !now.pictures.some((x) => x.full === p.full)) return
  // One after another: a phone has little memory for large pictures.
  const mine = storing.then(() => proposeFlatlay(g.id, made, p.full, begun))
  storing = mine.catch(() => {})
  await mine
}
let storing: Promise<void> = Promise.resolve()

/** Calls off the flat-lays that are being made for an item. What the PC has not begun is never made, and the rest is thrown away. */
export async function cancelFlatlay(id: string) {
  const known = await stopDrawing(id)
  const { pc } = await readDevice()
  if (pc) await Promise.all(known.map((k) => forget(pc, k)))
}

// --- With an OpenAI key --------------------------------------------------------------------------

const MAY_BE_CHARGED = 'The flat-lay was interrupted. OpenAI may already have charged for it, so it was not sent again by itself.'

async function workWithKey() {
  // Nothing else holds the lock, so work marked as under way was cut off when the app closed.
  for (const { g, p, job } of await tasks(['working']))
    await setJob(g.id, p.full, job.kind === 'flatlay' ? { ...job, state: 'failed', note: MAY_BE_CHARGED } : { ...job, state: 'queued' })
  for (;;) {
    const { key, pc, paused } = await readDevice()
    if (!key || pc || !isOnline()) return
    const open = (await tasks(['queued'])).filter((t) => !paused[t.job.kind === 'flatlay' ? 'flatlay' : 'details'])
    // Finding out what the photos show is quick, so it goes before the flat-lays.
    const next = open.find((t) => t.job.kind !== 'flatlay') ?? open[0]
    if (!next || !(await doOne(next, key))) return
  }
}

/** Returns false when the queue should stop for now. */
async function doOne(t: Task, key: string): Promise<boolean> {
  const { g, p, job } = t
  // Does nothing if the owner has cancelled it in the meantime.
  const put = (next: Job | null) => moveJob(g.id, p.full, job, next)
  const photo = await db.images.get(p.full)
  if (!photo) {
    await put({ ...job, state: 'failed', note: 'The photo is missing.' })
    return true
  }
  const drawing = job.kind === 'flatlay'
  await put({ ...job, state: 'working' })
  const awake = drawing ? await keepAwake() : undefined
  try {
    for (let attempt = 1; ; attempt++) {
      const began = Date.now()
      try {
        if (drawing) {
          const { picture, dollars } = await drawFlatlay(photo.blob, key, meant(g, p, job))
          await countSpend('flatlay', dollars)
          await useFlatlay(t, picture, job)
        } else if (job.kind === 'items') {
          const { found, dollars } = await findItems(photo.blob, key)
          await countSpend('details', dollars)
          await useFound(t, found)
        } else {
          const seen = await seeDetails(photo.blob, key, p.only)
          await countSpend('details', seen.dollars)
          if (!(await stillWanted(g.id, p.full, job))) return true
          if (seen.several && maySeveral(g, p)) return await put(findFirst(job)), true
          if (showsOthers(t, seen)) return await onlyThis(g.id, p.full, job), true
          await useSeen(t, seen)
          const side = seen.view === 'front' || seen.view === 'back' || (!!p.only && seen.isClothing)
          if (job.kind === 'photo' && side) await put({ kind: 'flatlay', state: 'queued', fill: false })
          else await detailsDone(g.id, p.full, job)
        }
        return true
      } catch (e) {
        const known = e instanceof AiError ? e : new AiError('other', e instanceof Error ? e.message : 'Something went wrong.')
        // Hold everything that would fail the same way, and keep the item waiting.
        if (known.kind === 'key' || known.kind === 'credit' || known.kind === 'access') {
          for (const k of known.kind === 'access' ? ([drawing ? 'flatlay' : 'details'] as const) : (['details', 'flatlay'] as const))
            await pause(k, known.message)
          await put({ ...job, state: 'queued' })
          return known.kind === 'access'
        }
        // A request that failed at once never left the device.
        const unsent = known.kind === 'network' && Date.now() - began < 1500
        const safe = known.kind === 'busy' || unsent || (known.kind === 'network' && !drawing)
        if (safe && !isOnline()) {
          await put({ ...job, state: 'queued' })
          return false
        }
        if (safe && attempt < 4) {
          await wait(attempt * (known.kind === 'busy' ? 10_000 : 2000))
          continue
        }
        // A second look that finds nothing changes nothing.
        if (job.renew && known.kind === 'other') return await put(null), true
        await put({
          ...job,
          state: 'failed',
          note: known.kind === 'network' && !safe ? MAY_BE_CHARGED : known.message,
          // Only what costs nothing to repeat
          ...(known.kind === 'network' || known.kind === 'busy' ? later(job) : {}),
        })
        return true
      }
    }
  } finally {
    awake?.release().catch(() => {})
  }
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

/** Why the PC cannot be used right now, or null. The wardrobe says in general words that things wait. */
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

/** Results that were already used while the PC still works on the flat-lay */
const used = new Set<string>()

async function workWithPc() {
  for (;;) {
    const { pc, paused } = await readDevice()
    if (!pc || paused.details || paused.flatlay || !isOnline()) return setPcProblem(null)
    const open = await tasks(['queued', 'working'])
    if (!open.length) return setPcProblem(null)
    let problem: string | null = null
    try {
      // What the PC does not have yet goes first. Once it is there, the app may be closed.
      open.sort((a, b) => Number(b.job.state === 'queued') - Number(a.job.state === 'queued'))
      const finds = open.some((t) => t.job.state === 'queued') && (await canFind(pc))
      await several(open, async (t) => void (problem = (await advance(pc, t, finds)) ?? problem))
    } catch (e) {
      if (!(e instanceof PcError)) throw e
      if (e.kind === 'code') for (const k of ['details', 'flatlay'] as const) await pause(k, e.message)
      return setPcProblem(e.kind === 'away' ? e.message : null) // tried again by the timer
    }
    setPcProblem(problem)
    if (document.visibilityState !== 'visible') return
    // One answer can lead to the next question, which need not wait.
    await wait((await tasks(['queued'])).length ? 300 : 4000)
  }
}

const AT_ONCE = 6
/** Does this for all of them, a few at a time. After an error no more are started, and it is passed on at the end. */
async function several<T>(all: T[], work: (one: T) => Promise<void>) {
  let next = 0
  const errors: unknown[] = []
  const lane = async () => {
    while (next < all.length && !errors.length) await work(all[next++]).catch((e) => void errors.push(e))
  }
  await Promise.all(Array.from({ length: AT_ONCE }, lane))
  if (errors.length) throw errors[0]
}

/** Moves one piece of work a step on. Answers with what is holding the PC up, if anything. */
async function advance(pc: Pc, t: Task, finds: boolean): Promise<string | null> {
  const { g, p, job } = t
  // The id is stored before the photo is sent. If the answer gets lost, the same id is sent again.
  const id = job.remote ?? crypto.randomUUID()
  /** What is asked for, as the PC knows it */
  const begun: Job = { ...job, remote: id }
  // Does nothing if the owner has cancelled it in the meantime.
  const put = (next: Job | null, from = begun) => moveJob(g.id, p.full, from, next)
  const { remote: _, note: __, technical: ___, again: ____, ...plain } = job
  const fail = async (note: string, technical = true, left = plain) => {
    await put(left.renew && !technical ? null : { ...left, state: 'failed', note, technical, ...(technical ? later(left) : {}) })
    await forget(pc, id)
    return null
  }
  if (job.state === 'queued') {
    if (!job.remote && !(await put({ ...plain, remote: id }, job))) return null
    const photo = await db.images.get(p.full)
    if (!photo) return fail('The photo is missing.', false)
    try {
      const only = meant(g, p, job)
      if (!finds && (only || job.kind === 'items')) throw new PcError('away', OLD)
      await send(pc, id, job.kind, photo.blob, { only, several: finds && job.kind !== 'items' && maySeveral(g, p) })
    } catch (e) {
      if (e instanceof PcError && e.kind === 'other') return fail(e.message)
      throw e
    }
    if (!(await put({ ...plain, state: 'working', remote: id }))) await forget(pc, id)
    return null
  }
  try {
    const now = await status(pc, id)
    if (!(await stillWanted(g.id, p.full, begun))) {
      await forget(pc, id)
      return null
    }
    if (job.kind === 'items' && now.state === 'done') {
      const found = readFound(JSON.stringify(now.result ?? null))
      if (!found) return fail('The items in this photo could not be told apart.', false)
      await useFound(t, found)
      await countSpend('details', 0)
      await forget(pc, id)
      return null
    }
    if (now.result && !used.has(id)) {
      const seen = tidy(JSON.stringify(now.result))
      if (!seen) return fail('This photo could not be described.', false)
      if (seen.several && maySeveral(g, p)) {
        await countSpend('details', 0)
        await put(findFirst(job))
        await forget(pc, id)
        return null
      }
      if (showsOthers(t, seen) && (await canFind(pc))) {
        await countSpend('details', 0)
        await onlyThis(g.id, p.full, begun)
        await forget(pc, id)
        return null
      }
      await useSeen(t, seen)
      await countSpend('details', 0)
      used.add(id)
    }
    // What is known already is not asked again.
    if (now.state === 'failed')
      return fail(now.note ?? 'The Host PC could not do this.', true, now.result ? { ...plain, kind: 'flatlay', fill: false } : plain)
    if (now.state !== 'done') return now.problem ?? null
    if (job.kind === 'flatlay' || now.picture) {
      await useFlatlay(t, await picture(pc, id), begun)
      await countSpend('flatlay', 0)
    }
    await detailsDone(g.id, p.full, begun)
    await forget(pc, id)
    return null
  } catch (e) {
    if (e instanceof PcError && e.kind === 'gone') {
      await put({ ...plain, state: 'queued' })
      return null
    }
    if (e instanceof PcError) throw e
    return fail(e instanceof Error ? e.message : 'Something went wrong.', !(e instanceof AiError))
  }
}
