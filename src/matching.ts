// Many new photos at once: keeps them, finds out which show the same item, and makes the items when the owner agrees.
import { isOnline } from './pretend'
import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { addStored, db, giveTo, itemFrom, keepFound, mainOf, picturesOf, regroup, stillBusy, takeApart, type NewPhoto } from './db'
import { countDollars, countSpend, hasAi, newPhotoJob, readDevice } from './device'
import { makePicture, type Rendered } from './images'
import { told, toldToo } from './found'
import { MAX_PHOTOS, photosOf, together as inOne, type Found, type FoundItem, type Garment } from './model'
import { AiError, findItems, findWorn, matchPhotos, readFound } from './openai'
import { alone, firstParts, matchesOf, moreParts, partsOf, readPairs, together, type Match, type Part } from './pairs'
import { OLD, PcError, canFind, canTell, forget, send, sendOverview, sendWorn, status, type Pc } from './pc'
import { piecesOf } from './pieces'
import { LETTERS, ROWS, readOwned, similar } from './recognise'
import { sideBySide, toSend } from './sidebyside'
import { onMove } from './router'
import { inTime } from './time'
import { explain } from './ui'

export type { Batch } from './db'
import type { Batch } from './db'

const everyBatch = () => db.batches.orderBy('created').toArray()
/** What the owner has added. Looking for more in a further photo of an item is not shown among it. */
export const liveBatches = async () => (await everyBatch()).filter((b) => !b.also && !b.again)
/** How many photos the owner has added, whatever was found in them */
export const countOf = (b: Batch) => b.count ?? b.photos.length
/** Small pictures of the first photos that were added */
export const facesOf = (b: Batch) => b.faces ?? b.photos.slice(0, 2).map((p) => p.thumb)
const change = (id: string, work: (b: Batch) => void) => db.batches.where('id').equals(id).modify((b) => void work(b))

// --- Adding ----------------------------------------------------------------------------------------

/** The one that photos are being added to right now */
let filling: string | null = null
/** Whether a photo that is added alone may show something the owner has already, and the AI can tell right now */
export async function mayBeOwned(): Promise<boolean> {
  const device = await readDevice()
  return hasAi(device) && !device.paused.details && isOnline() && !!(await db.garments.filter((g) => !g.deleted && !g.wish && !g.found).first())
}
export async function beginBatch(count: number, single = false): Promise<string> {
  const id = (filling = crypto.randomUUID())
  await db.batches.add({ id, created: Date.now(), state: 'adding', expected: count, photos: [], parts: [], matches: [], note: null, ...(single && { single }) })
  return id
}
/** The same file always has the same one. */
const markOf = async (file: Blob) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((n) => n.toString(16).padStart(2, '0')).join('')
/** `file` is what the owner chose, and `made` what is kept of it. */
export async function addToBatch(id: string, file: Blob, made: Rendered) {
  const mark = await markOf(file)
  const ids = { full: crypto.randomUUID(), thumb: crypto.randomUUID() }
  await inTime(
    db.transaction('rw', db.batches, db.images, async () => {
      if (!(await db.batches.get(id))) return // the owner has deleted it meanwhile
      await db.images.bulkAdd([{ id: ids.full, blob: made.full }, { id: ids.thumb, blob: made.thumb }])
      await change(id, (b) => {
        b.photos.push({ ...ids, view: null, category: null, name: '' })
        ;(b.marks ??= []).push(mark)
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
  const now = await db.batches.get(id)
  const count = now?.photos.length ?? 0
  // An older upload that was never finished is of no use any more if all of its photos are here again.
  for (const b of count ? await liveBatches() : []) if (b.id !== id && b.state !== 'adding' && b.marks?.length && b.marks.every((m) => now!.marks?.includes(m))) await deleteBatch(b.id)
  if (!count) await db.batches.delete(id)
  else if (ai) await change(id, (b) => void (b.state = 'finding'))
  else await change(id, (b) => Object.assign(b, { state: 'ready', matches: alone(b.photos.length) }))
  return count
}

// --- What the owner decides ------------------------------------------------------------------------

/** Without waiting for the AI */
export async function matchByHand(id: string) {
  const now = await db.batches.get(id)
  const remote = [...(now?.parts ?? []), ...(now?.photos ?? []), ...(now?.own ?? [])].flatMap((p) => p.remote ?? [])
  // What belongs together is known by then.
  if (now?.state === 'owning') await change(id, (b) => Object.assign(b, { state: 'ready', own: undefined, note: null }))
  else await apart(id, (b) => Object.assign(b, { state: 'ready', parts: [], matches: alone(b.photos.length), note: null }))
  const { pc } = await readDevice()
  if (pc) for (const r of remote) forget(pc, r)
}
export const askAgain = (id: string) =>
  change(id, (b) => {
    b.note = null
    for (const p of b.parts) if (!p.found) delete p.remote
    for (const p of b.photos) if (!p.seen) delete p.remote
    for (const p of b.own ?? []) if (!p.found) delete p.remote
  })

const nextId = (b: Batch) => Math.max(...b.matches.map((m) => m.id)) + 1
export const confirmMatch = (id: string, match: number) => change(id, (b) => void (b.matches.find((m) => m.id === match)!.ask = false))
export const splitMatch = (id: string, match: number) =>
  change(id, (b) => {
    const at = b.matches.findIndex((m) => m.id === match)
    const first = nextId(b)
    if (at >= 0) b.matches.splice(at, 1, ...b.matches[at].photos.map((p, i): Match => ({ id: first + i, photos: [p], ask: false })))
  })
/** It does not become an item, and its photo is not kept. */
export const leaveOut = (id: string, match: number) => change(id, (b) => void (b.matches.find((m) => m.id === match)!.out = true))
export const takeBack = (id: string) => change(id, (b) => b.matches.forEach((m) => delete m.out))
/** The owner has it already, and its photos go there, or it is another one. */
export const setOwn = (id: string, match: number, add: boolean) =>
  change(id, (b) => {
    const own = b.matches.find((m) => m.id === match)?.own
    if (own) own.add = add
  })
export const canJoin = (a: Match, b: Match) => a.photos.length + b.photos.length <= MAX_PHOTOS
/** The first goes into the second. */
export const joinMatches = (id: string, from: number, into: number) =>
  change(id, (b) => {
    const [a, c] = [from, into].map((m) => b.matches.find((x) => x.id === m))
    if (!a || !c || a === c || !canJoin(a, c)) return
    c.photos = [...c.photos, ...a.photos].sort((x, y) => x - y)
    c.ask = false
    delete c.own
    b.matches = b.matches.filter((m) => m !== a)
  })
export const deleteBatch = (id: string) =>
  db.transaction('rw', db.batches, db.images, async () => {
    const b = await db.batches.get(id)
    if (b) await db.images.bulkDelete(picturesOf(b))
    await db.batches.delete(id)
  })

/** It was deleted or moved to the wishlist meanwhile: then there is nothing to add to. */
export const isOwned = (g: Garment | undefined) => !!g && !g.deleted && !g.wish

/** Makes the items, all or none, and adds photos to what the owner has. Answers with whether the AI fills them in. */
export async function createItems(id: string): Promise<boolean> {
  const job = await newPhotoJob()
  const ids: string[] = []
  const had: string[] = []
  await inTime(
    db.transaction('rw', db.batches, db.garments, db.images, async () => {
      const b = await db.batches.get(id)
      if (!b) return
      const now = Date.now()
      const photos = (m: Match) => m.photos.map((p) => b.photos[p])
      await db.images.bulkDelete(b.matches.filter((m) => m.out).flatMap((m) => photos(m).flatMap((p) => [p.full, p.thumb])))
      const kept = b.matches.filter((m) => !m.out)
      const owned = new Set((await db.garments.bulkGet(kept.flatMap((m) => (m.own?.add ? m.own.id : [])))).flatMap((g) => (isOwned(g) ? g!.id : [])))
      const there = (m: Match) => !!m.own?.add && owned.has(m.own.id)
      for (const m of kept.filter(there)) {
        await giveTo(m.own!.id, photos(m), job)
        had.push(m.own!.id)
      }
      const fresh = kept.filter((m) => !there(m)).map((m, i) => itemFrom(photos(m), job, now + i))
      ids.push(...fresh.map((g) => g.id))
      await db.garments.bulkAdd(fresh)
      await db.images.bulkDelete(b.spare ?? [])
      await db.batches.delete(id)
    }),
    20_000,
    'saving',
  )
  if (job && ids.length + had.length) told({ ids, had: [...new Set(had)], outfit: false })
  return !!job
}

/** For a further photo of an item: another thing in it is the owner's too, and gets its part of the photo, or not. */
export async function answerAlso(id: string, match: number, add: boolean) {
  const job = await newPhotoJob()
  await db.transaction('rw', db.batches, db.garments, db.images, async () => {
    const b = await db.batches.get(id)
    const m = b?.matches.find((x) => x.id === match)
    if (!b || !m?.own) return
    const photos = m.photos.map((p) => b.photos[p])
    if (add) await giveTo(m.own.id, photos, job)
    else await db.images.bulkDelete(photos.flatMap((p) => [p.full, p.thumb]))
    if (b.matches.length > 1) await change(id, (x) => void (x.matches = x.matches.filter((y) => y.id !== match)))
    else await db.batches.delete(id)
  })
}
export const alsoIn = async (garment: string) => (await db.batches.toArray()).filter((b) => b.also?.id === garment && b.state === 'ready')

// --- Photos that wait for the owner, compared once more --------------------------------------------

const isWaiting = (g: Garment | undefined): g is Garment & { found: Found } => isOwned(g) && !!g!.found
/** Up to when each of them was compared. What came later may be in it. */
const COMPARED = 'compared'
const readCompared = async () => ((await db.device.get(COMPARED))?.value ?? {}) as Record<string, number>
const noteCompared = (id: string, since: number) =>
  db.transaction('rw', db.device, db.garments, async () => {
    const all = { ...(await readCompared()), [id]: since }
    const there = await db.garments.bulkGet(Object.keys(all))
    await db.device.put({ id: COMPARED, value: Object.fromEntries(Object.entries(all).filter(([k], i) => k === id || isWaiting(there[i]))) })
  })
/** The photo that the owner is looking at. It does not change under their hands. */
const looking = () => /^#\/found\/([^/]+)/.exec(location.hash)?.[1]
const isHeld = (b: Batch) => !!b.again && !b.asked && b.again === looking()

/** For the page of such a photo: nothing in it was recognised when the owner asked. */
let nothing: string | null = null
export const nothingIn = (id: string) => nothing === id
export const forgetNothing = () => void (nothing = null)

/** Compares a waiting photo with the wardrobe as it is now. `on` says what belongs to what. Answers with where it is done. */
export async function compareAgain(id: string, asked: boolean, on?: (number | null)[]): Promise<string | null> {
  nothing = null
  if (on) await regroup(id, on)
  const g = await db.garments.get(id)
  if (!isWaiting(g)) return null
  const { items } = g.found
  const whole = (await db.images.get(g.pictures[0].full))?.blob
  if (!whole) throw new Error('The photo is missing.')
  const mains = items.flatMap((i, n) => (i.on === undefined ? [n] : []))
  const images: { id: string; blob: Blob }[] = []
  const photos: NewPhoto[] = []
  for (const c of await piecesOf(whole, items, mains, (n) => items.flatMap((i, k) => (i.on === n ? [k] : [])))) {
    const made = await inTime(makePicture(c.cut), 40_000, 'preparing the picture')
    const ids = { full: crypto.randomUUID(), thumb: crypto.randomUUID() }
    images.push({ id: ids.full, blob: made.full }, { id: ids.thumb, blob: made.thumb })
    photos.push({ ...ids, view: null, category: c.item.category, name: c.item.name, only: c.only, like: seenIn(c.item), from: 0 })
  }
  const batch = crypto.randomUUID()
  return db.transaction('rw', db.batches, db.images, async () => {
    const same = (await db.batches.toArray()).filter((b) => b.again === id)
    if (same.length && !asked) return null
    for (const b of same) await deleteBatch(b.id)
    await db.images.bulkAdd(images)
    await db.batches.add({ id: batch, created: Date.now(), state: 'owning', expected: 1, count: 1, photos, parts: [], matches: alone(photos.length), note: null, again: id, ...(asked && { asked }) })
    return batch
  })
}

const isFilling = (g: Garment) => !g.category && !g.found && g.pictures.some((p) => p.job && p.job.state !== 'failed')
/** Waiting photos that were compared before something was added. What is worn can become an outfit, and stays as it is. */
async function due(): Promise<string[]> {
  const device = await readDevice()
  if (!hasAi(device) || device.paused.details || !isOnline()) return []
  const all = (await db.garments.toArray()).filter(isOwned)
  const waiting = all.filter((g) => isWaiting(g) && !g.found.worn && g.id !== looking())
  // All that was added together is known first.
  if (!waiting.length || all.some(isFilling)) return []
  const compared = await readCompared()
  const under = new Set((await db.batches.toArray()).map((b) => b.again))
  const things = all.filter((g) => !g.found && g.category && toSend(g))
  return waiting.filter((g) => !under.has(g.id) && things.some((t) => t.created > (compared[g.id] ?? 0))).map((g) => g.id)
}
let checking = false
async function compareDue() {
  if (checking) return
  checking = true
  try {
    for (const id of await due()) await compareAgain(id, false).catch(() => noteCompared(id, Date.now()))
  } catch {
    // Storage was closed under us. Reopening it starts this again.
  }
  checking = false
}

// --- Asking the AI ---------------------------------------------------------------------------------

const inOrder = (part: Part) => part.ordered && !part.mixed
const AT_ONCE = 6

/** Every thing that was found gets a place of its own, and the photo it was found in goes. Then `work` goes on with them. */
const apart = (id: string, work: (b: Batch) => void) =>
  db.transaction('rw', db.batches, db.images, async () => {
    const b = await db.batches.get(id)
    if (!b) return
    const faces = facesOf(b)
    const gone = b.single ? [] : b.photos.filter((p) => p.things).flatMap((p) => [p.full, p.thumb])
    await db.images.bulkDelete(gone.filter((i) => !faces.includes(i)))
    await change(id, (x) => {
      Object.assign(x, { faces, spare: [...(x.spare ?? []), ...gone.filter((i) => faces.includes(i))] })
      if (x.single) x.whole = { ...x.photos[0], things: undefined }
      const count = x.count ?? x.photos.length
      const photos = x.photos.flatMap((p, from) => (p.things ?? [p]).map(({ remote: _, seen: __, things: ___, found: ____, ...rest }): NewPhoto => ({ ...rest, from: rest.from ?? from })))
      Object.assign(x, { photos, count })
      work(x)
    })
  })

const seenIn = ({ type, colour, pattern }: FoundItem): NewPhoto['like'] => ({ type, colour, pattern })

/** What one photo shows. With several things, each is cut out with what is attached to it. */
async function useFound(id: string, at: number, photo: Blob, found: Omit<Found, 'then'>) {
  const { items } = found
  const mains = items.flatMap((i, n) => (i.on === undefined ? [n] : []))
  const withIt = (n: number) => items.flatMap((i, k) => (i.on === n ? [k] : []))
  const things: NewPhoto[] = []
  const images: { id: string; blob: Blob }[] = []
  if (mains.length > 1)
    for (const c of await piecesOf(photo, items, mains, withIt)) {
      const made = await inTime(makePicture(c.cut), 40_000, 'preparing the picture')
      const ids = { full: crypto.randomUUID(), thumb: crypto.randomUUID() }
      images.push({ id: ids.full, blob: made.full }, { id: ids.thumb, blob: made.thumb })
      things.push({ ...ids, view: null, category: c.item.category, name: c.item.name, only: c.only, like: seenIn(c.item) })
    }
  await db.transaction('rw', db.batches, db.images, async () => {
    const b = await db.batches.get(id)
    if (b?.state !== 'finding' || !b.photos[at] || b.photos[at].seen) return
    await db.images.bulkAdd(images)
    await change(id, (x) => {
      const p = x.photos[at]
      p.seen = true
      delete p.remote
      if (x.single) p.found = found
      if (things.length) p.things = things
      else if (mains.length) {
        const main = items[mains[0]]
        Object.assign(p, { one: true, category: main.category, name: main.name, like: seenIn(main) })
        if (items.length > 1) p.only = inOne([items[mains[0]].name, ...withIt(mains[0]).map((n) => items[n].name)])
      }
    })
  })
}
/** A photo that could not be looked at counts as one item, as it may well be. */
const notFound = (id: string, at: number) =>
  change(id, (b) => {
    if (b.photos[at]) b.photos[at].seen = true
  })

/** First, what is there? Once all photos are known, their things are compared. */
async function find(b: Batch, pc: Pc | null, key: string | null) {
  // A PC that cannot do this compares whole photos, as it always did.
  const open = pc && !(await canFind(pc)) ? [] : b.photos.flatMap((p, at) => (p.seen ? [] : [{ p, at }]))
  const one = async ({ p, at }: (typeof open)[number]) => {
    const photo = (await db.images.get(p.full))?.blob
    if (!photo) return notFound(b.id, at)
    if (!pc) {
      try {
        const { found, dollars } = await findItems(photo, key!)
        await countSpend('details', dollars)
        return await useFound(b.id, at, photo, found)
      } catch (e) {
        if (e instanceof AiError && e.kind === 'other') return notFound(b.id, at)
        throw e
      }
    }
    if (!p.remote) {
      // Stored before it is sent. If the answer gets lost, the same id is sent again.
      const remote = crypto.randomUUID()
      await change(b.id, (x) => void (x.state === 'finding' && x.photos[at] && (x.photos[at].remote = remote)))
      return send(pc, remote, 'items', photo)
    }
    let now
    try {
      now = await status(pc, p.remote)
    } catch (e) {
      if (!(e instanceof PcError && e.kind === 'gone')) throw e
      return send(pc, p.remote, 'items', photo)
    }
    if (now.state === 'done' || now.state === 'failed') {
      const found = now.state === 'done' && readFound(JSON.stringify(now.result ?? null))
      await (found ? useFound(b.id, at, photo, found) : notFound(b.id, at))
      await countSpend('details', 0)
      forget(pc, p.remote)
    } else if (now.problem) throw new PcError('away', now.problem)
  }
  if (open.length) {
    let next = 0
    const lane = async () => {
      while (next < open.length) await one(open[next++])
    }
    await Promise.all(Array.from({ length: AT_ONCE }, lane))
    const now = await db.batches.get(b.id)
    if (now?.state !== 'finding' || now.photos.some((p) => !p.seen)) return
  }
  if (b.single) {
    // What is worn can become an outfit, and that is asked elsewhere.
    const { found } = (await db.batches.get(b.id))!.photos[0]
    if (!found?.items.length || (found.worn && found.items.length > 1)) return handOver(b.id)
  }
  await apart(b.id, (x) => {
    const mixed = x.photos.length !== x.count
    // Things in the same photo are not the same one, so there is nothing to match.
    if (x.count === 1) Object.assign(x, { state: 'owning', matches: alone(x.photos.length) })
    else Object.assign(x, { state: 'asking', parts: mixed ? partsOf(x.photos) : firstParts(x.photos.length) })
  })
}

/** Nothing in a photo that was added alone is the owner's yet, or that cannot be told: it goes the usual way. */
export async function handOver(id: string) {
  const job = await newPhotoJob()
  const b = await db.batches.get(id)
  if (!b) return
  const photo = b.whole ?? b.photos[0]
  const g = addStored(photo, job)
  await db.transaction('rw', db.batches, db.garments, db.images, async () => {
    await db.images.bulkDelete(picturesOf(b).filter((i) => i !== photo.full && i !== photo.thumb))
    await db.garments.add(g)
    await db.batches.delete(id)
  })
  if (b.since) await noteCompared(g.id, b.since)
  // It is not looked for again what it shows.
  if (job && photo.found) {
    await keepFound(g.id, photo.full, { ...photo.found, then: job === 'details' ? 'details' : 'photo' })
    if (mainOf(photo.found)) await toldToo(g.id, stillBusy)
  }
  const { pc } = await readDevice()
  if (pc) for (const p of [...b.photos, ...(b.own ?? [])]) if (p.remote) forget(pc, p.remote)
}

/** The picture of a match that says the most */
const faceOf = (b: Batch, m: Match) => b.photos[m.photos.find((p) => b.photos[p].view === 'front') ?? m.photos[0]]

/** Which of them does the owner have already? If that cannot be told, all are new, as they may well be. */
async function own(b: Batch, pc: Pc | null, key: string | null): Promise<void> {
  if (!b.own) {
    const able = !pc || (await canTell(pc))
    if (!able && b.asked) throw new PcError('away', OLD)
    const everything = await db.garments.toArray()
    // What is not known yet was not compared either.
    const since = Math.min(Date.now(), ...everything.filter((g) => isOwned(g) && isFilling(g)).map((g) => g.created - 1))
    await change(b.id, (x) => void (x.since = since))
    const wardrobe = able ? everything.filter(toSend) : []
    const rows = b.matches.flatMap((m) => {
      const { name, category, like } = faceOf(b, m)
      if (!category) return []
      const thing = { name, category, type: null, colour: null, pattern: null, box: [0, 0, 100, 100], ...like } as FoundItem
      const ids = similar(thing, wardrobe.filter((g) => photosOf(g).length + m.photos.length <= MAX_PHOTOS), LETTERS.length).map((g) => g.id)
      return ids.length ? [{ m: m.id, ids }] : []
    })
    if (!rows.length) return settle(b.id)
    await change(b.id, (x) => {
      if (x.state === 'owning') x.own = Array.from({ length: Math.ceil(rows.length / ROWS) }, (_, i) => ({ rows: rows.slice(i * ROWS, (i + 1) * ROWS) }))
    })
    const next = await db.batches.get(b.id)
    return next?.own && own(next, pc, key)
  }
  const use = (at: number, answer: unknown) =>
    change(b.id, (x) => {
      const part = x.own?.[at]
      if (!part) return
      if (x.asked && !readOwned(answer, part.rows)) return void (x.note = 'The AI could not compare this photo with your wardrobe.')
      part.found = (readOwned(answer, part.rows) ?? []).map(({ m, id }) => ({ m, id }))
      delete part.remote
    })
  for (const [at, part] of b.own.entries()) {
    if (part.found) continue
    const ask = async () =>
      sideBySide(
        await Promise.all(
          part.rows.map(async ({ m, ids }) => {
            const face = faceOf(b, b.matches.find((x) => x.id === m)!)
            const row = await db.images.get(face.full)
            if (!row) throw new Error('The photo is missing.')
            return { name: face.name, cut: row.blob, ids }
          }),
        ),
      )
    if (!pc) {
      try {
        const { answer, dollars } = await findWorn(await ask(), key!)
        await countDollars(dollars)
        await use(at, answer)
      } catch (e) {
        if (!(e instanceof AiError) || b.asked) throw e
        await use(at, null)
      }
      continue
    }
    if (!part.remote) {
      // Stored before it is sent. If the answer gets lost, the same id is sent again.
      const remote = crypto.randomUUID()
      const picture = await ask()
      await change(b.id, (x) => void (x.state === 'owning' && x.own?.[at] && (x.own[at].remote = remote)))
      await sendWorn(pc, remote, picture)
      continue
    }
    let now
    try {
      now = await status(pc, part.remote)
    } catch (e) {
      if (!(e instanceof PcError && e.kind === 'gone')) throw e
      await sendWorn(pc, part.remote, await ask())
      continue
    }
    if (now.state === 'done' || now.state === 'failed') {
      await use(at, now.state === 'done' ? now.result : null)
      forget(pc, part.remote)
    } else if (now.problem) throw new PcError('away', now.problem)
  }
  const now = await db.batches.get(b.id)
  if (now?.own?.every((p) => p.found)) await settle(b.id)
}

/** All is known. The owner is asked, unless there is nothing to ask. */
async function settle(id: string) {
  const b = await db.batches.get(id)
  if (b?.state !== 'owning' || isHeld(b)) return
  const known = new Map<number, string>()
  for (const { m, id: garment } of (b.own ?? []).flatMap((p) => p.found ?? [])) {
    const from = (n: number) => b.matches.find((x) => x.id === n)!.photos.map((p) => b.photos[p].from)
    // Two things in the same photo are not the same item.
    if (![...known].some(([n, g]) => g === garment && from(n).some((f) => from(m).includes(f)))) known.set(m, garment)
  }
  if (b.single && !known.size) return handOver(id)
  const g = b.again && (await db.garments.get(b.again))
  if (b.again && (!g || !isWaiting(g) || !known.size)) {
    if (g && isWaiting(g)) {
      await noteCompared(g.id, b.since ?? Date.now())
      if (b.asked) nothing = g.id
    }
    return deleteBatch(id)
  }
  const matches = b.matches.map((m): Match => (known.has(m.id) ? { ...m, own: { id: known.get(m.id)!, add: true } } : m))
  if (g) {
    // It is an upload like any other from here on.
    await db.transaction('rw', db.batches, db.garments, db.images, async () => {
      const thumb = await takeApart(g)
      await change(id, (x) => {
        Object.assign(x, { state: 'ready', matches, created: g.created, faces: [thumb], spare: [thumb] })
        for (const k of ['own', 'again', 'asked', 'since'] as const) delete x[k]
      })
    })
    return
  }
  if (!b.also) {
    await db.transaction('rw', db.batches, db.images, async () => {
      const unused = b.whole && !b.photos.some((p) => p.full === b.whole!.full) ? b.whole : null
      if (unused) await db.images.delete(unused.full)
      await change(id, (x) => {
        Object.assign(x, { state: 'ready', matches })
        if (unused) x.spare = [unused.thumb]
        delete x.own
        delete x.whole
      })
    })
    return
  }
  // The item that the photo was added to is in it, of course.
  const others = matches.filter((m) => m.own && m.own.id !== b.also!.id)
  if (!others.length) return deleteBatch(id)
  const used = new Set(others.flatMap((m) => m.photos.flatMap((p) => [b.photos[p].full, b.photos[p].thumb])))
  await db.transaction('rw', db.batches, db.images, async () => {
    await db.images.bulkDelete(picturesOf(b).filter((i) => !used.has(i)))
    await change(id, (x) => {
      Object.assign(x, { state: 'ready', matches: others })
      delete x.own
    })
  })
}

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
    const found = readPairs(answer, part.photos, part.mixed && b.photos.map((p) => p.from))
    if (!found) return void (b.note = 'The AI could not compare these photos.')
    part.found = found
    delete part.remote
    if (b.parts.some((p) => !p.found)) return
    const more = moreParts(b.parts)
    if (more.length) return void b.parts.push(...more.map((p) => (part.mixed ? { ...p, mixed: true as const } : p)))
    const all = together(b.parts)
    for (const f of all) f.photos.forEach((p, i) => Object.assign(b.photos[p], { view: f.views[i], category: f.category ?? b.photos[p].category, name: f.name || b.photos[p].name }))
    Object.assign(b, { state: 'owning', matches: matchesOf(all), parts: [] })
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

const isOpen = (b: Batch) => (b.state === 'finding' || b.state === 'asking' || b.state === 'owning') && !b.note
/** A photo that was added alone does not wait longer than this to become an item. */
const PATIENCE = 120_000
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let running = false
let again = false

async function step(b: Batch, pc: Pc | null, key: string | null) {
  if (b.state === 'finding') return find(b, pc, key)
  if (b.state === 'owning') return own(b, pc, key)
  for (const [at, part] of b.parts.entries()) {
    if (part.found) continue
    if (!pc) {
      const got = await matchPhotos(await overview(b, part), part.photos.length, inOrder(part), key!)
      await countDollars(got.dollars)
      await useAnswer(b.id, at, got.answer)
      return
    }
    if (!part.remote) {
      // Stored before it is sent. If the answer gets lost, the same id is sent again.
      const remote = crypto.randomUUID()
      const picture = await overview(b, part)
      await change(b.id, (x) => void (x.state === 'asking' && x.parts[at] && (x.parts[at].remote = remote)))
      await sendOverview(pc, remote, inOrder(part), picture)
      continue
    }
    let now
    try {
      now = await status(pc, part.remote)
    } catch (e) {
      if (!(e instanceof PcError && e.kind === 'gone')) throw e
      await sendOverview(pc, part.remote, inOrder(part), await overview(b, part))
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
      const open = (await everyBatch()).filter((b) => isOpen(b) && !isHeld(b))
      if (!open.length) return setHoldup(null)
      const { pc, key } = await readDevice()
      const why = !pc && !key ? 'AI is not set up on this device.' : !isOnline() ? 'This device has no connection.' : null
      // One photo alone never waits for this.
      for (const b of open) if (b.single && (why || Date.now() - b.created > PATIENCE)) await handOver(b.id)
      if (why) return setHoldup(why)
      for (const b of open) {
        try {
          await step(b, pc, key)
          setHoldup(null)
        } catch (e) {
          if (b.single) {
            await handOver(b.id)
            continue
          }
          if (e instanceof PcError && e.kind === 'away') {
            // Those after this one would not get an answer either.
            for (const x of open) if (x.single) await handOver(x.id)
            return setHoldup(e.message)
          }
          if (b.also) {
            await deleteBatch(b.id)
            continue
          }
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
  const tidyUp = async () => {
    for (const b of await everyBatch()) {
      if (b.state === 'adding' && b.id !== filling) await endBatch(b.id)
      // The photo it is about was deleted.
      if (b.again && !isWaiting(await db.garments.get(b.again))) await deleteBatch(b.id)
      if (b.also && !(await db.garments.get(b.also.id))?.pictures.some((p) => p.full === b.also!.full)) await deleteBatch(b.id)
    }
  }
  tidyUp().catch(() => {})
  const timer = setInterval(() => document.visibilityState === 'visible' && run(), 15_000)
  const sub = liveQuery(async () => [(await everyBatch()).filter((b) => isOpen(b)).map((b) => b.id), (await db.device.toArray()).map((d) => d.value)]).subscribe({ next: () => run(), error: () => {} })
  const more = liveQuery(due).subscribe({ next: (ids) => void (ids.length && compareDue()), error: () => {} })
  // A photo is left alone while its page is open.
  const moved = () => void (run(), compareDue())
  const still = onMove(moved)
  addEventListener('online', moved)
  document.addEventListener('visibilitychange', run)
  return () => {
    clearInterval(timer)
    sub.unsubscribe()
    more.unsubscribe()
    still()
    removeEventListener('online', moved)
    document.removeEventListener('visibilitychange', run)
  }
}
