import Dexie, { type Table } from 'dexie'
import {
  DETAILS, MAX_PHOTOS, anew, asWorn, cleanTag, flatFor, fromOlder, hasSide, inOrder, inWords, lookingAt, mainPhoto, nameCase, pairId, photosOf, settle, severalIn, sideOf, tagKey, toFillIn, toRenew, withFlat,
  type Apart, type Category, type Detail, type Found, type FoundItem, type Fresh, type Garment, type ItemPicture, type Job, type Outfit, type Picture, type Look, type Seen, type StoredImage, type Trip, type View, type Worn, together,
} from './model'
import { evenMargins, makePicture, type Rendered } from './images'
import type { Match, Part } from './pairs'
import { NOBODY, type Profile } from './taste'
import { inTime } from './time'

export interface NewPhoto extends Picture {
  view: View | null
  category: Category | null
  name: string
  /** The photo that it is a part of, by its place. Two things in one photo are never the same item. */
  from?: number
  /** What the AI is told is meant, as the photo or the part may show more */
  only?: string
  /** What was seen in it, to find something like it in the wardrobe */
  like?: Pick<FoundItem, 'type' | 'colour' | 'pattern'>
  /** It was looked at, and shows one item */
  one?: true
  // --- while the things in it are being found
  /** The id of the question on the PC */
  remote?: string
  seen?: true
  things?: NewPhoto[]
  /** Kept for a photo that was added alone */
  found?: Omit<Found, 'then'>
}
/** The stored pictures of a batch */
export const picturesOf = (b: Batch) => [...[...b.photos, ...(b.whole ? [b.whole] : [])].flatMap((p) => [p, ...(p.things ?? [])]).flatMap((p) => [p.full, p.thumb]), ...(b.spare ?? [])]

/** New photos that are not items yet, because several may show the same one */
export interface Batch {
  id: string
  created: number
  /** `owning`: it is being found out which of the things the owner has already */
  state: 'adding' | 'finding' | 'asking' | 'owning' | 'ready'
  /** How many are being added */
  expected: number
  /** One item each, once it is known what the photos show: a photo of several things is replaced by a part of it for each. */
  photos: NewPhoto[]
  /** How many photos the owner has added, if some of them showed several things */
  count?: number
  /** What the files were, to know them again. From before this was kept, there is none. */
  marks?: string[]
  /** Small pictures of the first photos, as they were taken, and those of them that nothing else needs */
  faces?: string[]
  spare?: string[]
  /** What is asked of the AI */
  parts: Part[]
  matches: Match[]
  /** What each match could be, by its id, and what the AI said */
  own?: { rows: { m: number; ids: string[] }[]; remote?: string; found?: { m: number; id: string }[] }[]
  /** One photo, added alone. It is only shown here if the owner has something in it already. */
  single?: true
  /** That photo as it was taken, until this is known */
  whole?: NewPhoto
  /** A further photo of this item shows other things too. Those the owner has are offered where it is edited. */
  also?: { id: string; full: string }
  /** A new photo of several things that waits for the owner, by the id it has in the wardrobe. It is compared once more. */
  again?: string
  /** The owner is waiting for it */
  asked?: true
  /** Everything from before this time was compared */
  since?: number
  /** Why the AI could not do it. Nothing goes on until the owner says so. */
  note: string | null
}

// The test and real versions share one web address, so each needs its own database name.
class WardrobeDB extends Dexie {
  garments!: Table<Garment, string>
  images!: Table<StoredImage, string>
  /** Tags the owner has made. Kept apart from the clothes, so that one nobody wears yet is not lost. */
  tags!: Table<{ key: string; name: string }, string>
  outfits!: Table<Outfit, string>
  /** The diary */
  worn!: Table<Worn, string>
  trips!: Table<Trip, string>
  /** For this device only, until they are items. Never part of a backup. */
  batches!: Table<Batch, string>
  /** Pairs that the owner has said are not duplicates */
  apart!: Table<Apart, string>
  /** One row at most: what the owner has said about themselves */
  profile!: Table<Profile, string>
  /** Settings for this device only, the AI key included. Never part of a backup. */
  device!: Table<{ id: string; value: unknown }, string>

  constructor() {
    super(__CHANNEL__ === 'real' ? 'digital-wardrobe' : 'digital-wardrobe-test')
    // Never edit a published version. Add another, with an upgrade that converts existing records.
    this.version(1).stores({ garments: 'id, category, updated', images: 'id' })
    this.version(2)
      .stores({ device: 'id' })
      .upgrade((t) =>
        t.table('garments').toCollection().modify((g) => {
          g.jobs = { details: null, flatlay: null }
          g.edited = DETAILS.filter((d) => (Array.isArray(g[d]) ? (g[d] as unknown[]).length > 0 : !!g[d]))
        }),
      )
    this.version(3).upgrade((t) =>
      t.table('garments').toCollection().modify((g: Garment) => {
        g.brand ??= ''
      }),
    )
    // Favourites replaced the archive. Archived clothes return to the wardrobe, where they can be seen.
    this.version(4).upgrade((t) =>
      t.table('garments').toCollection().modify((g: Garment & { archived?: boolean }) => {
        g.favourite = false
        delete g.archived
      }),
    )
    this.version(5).upgrade((t) =>
      t.table('garments').toCollection().modify((g) => {
        g.photos ??= g.original ? [{ ...g.original, kind: 'front' }] : []
        delete g.original
      }),
    )
    // Every photo has its own view and flat-lay, and all pictures are in one list that can be arranged.
    this.version(6).upgrade((t) =>
      t.table('garments').toCollection().modify((g) => {
        Object.assign(g, fromOlder(g))
        for (const old of ['photos', 'flatlay', 'jobs']) delete g[old]
      }),
    )
    // Names the AI gave now have a capital for each word. Names typed by the owner stay as typed.
    this.version(7).upgrade((t) =>
      t.table('garments').toCollection().modify((g: Garment) => {
        if (!g.edited.includes('name')) g.name = nameCase(g.name)
      }),
    )
    this.version(8)
      .stores({ tags: 'key' })
      .upgrade((t) =>
        t.table('garments').toCollection().modify((g: Garment) => {
          g.tags ??= []
        }),
      )
    this.version(9).upgrade((t) =>
      t.table('garments').toCollection().modify((g: Garment) => {
        g.type ??= null
      }),
    )
    this.version(10).upgrade((t) =>
      t.table('garments').toCollection().modify((g: Garment) => {
        g.condition ??= null
      }),
    )
    this.version(11).stores({ outfits: 'id' })
    this.version(12)
      .stores({ apart: 'id' })
      .upgrade((t) =>
        t.table('garments').toCollection().modify((g: Garment) => {
          g.material ??= null
        }),
      )
    this.version(13).stores({ worn: 'id, day' })
    this.version(14).stores({ batches: 'id, created' })
    this.version(15).stores({ profile: 'id' })
    // Things used to be checked before they came onto the wishlist. Now they are on it at once.
    this.version(16).upgrade((t) =>
      t.table('garments').toCollection().modify((g) => {
        if (g.wish === 'checking') g.wish = 'kept'
      }),
    )
    // Every flat-lay used to wait for the owner. Now only one that would replace another does.
    this.version(17).upgrade((t) => t.table('garments').toCollection().modify((g: Garment) => void settle(g)))
    this.version(18).stores({ trips: 'id' })
  }
}

export const db = new WardrobeDB()

const inBoth = <T>(work: () => Promise<T>) =>
  inTime(Promise.resolve(db.transaction('rw', db.garments, db.images, work)), 20_000, 'saving')

async function save(p: Rendered): Promise<Picture> {
  const ids = { full: crypto.randomUUID(), thumb: crypto.randomUUID() }
  await db.images.bulkAdd([
    { id: ids.full, blob: p.full },
    { id: ids.thumb, blob: p.thumb },
  ])
  return ids
}

const drop = (p: Picture) => db.images.bulkDelete([p.full, p.thumb])

const photo = (p: Picture, job: Job | null, mine = false): ItemPicture => ({ ...p, flat: false, view: mine ? 'worn' : null, of: null, mine, job })

/** Saves the photo first. Anything asked of the AI is done later, when there is a connection. */
export async function addGarment(file: Blob, kind: Job['kind'] | null = null, wish?: Garment['wish']): Promise<string> {
  const made = await inTime(makePicture(file), 40_000, 'preparing the picture')
  const now = Date.now()
  const id = crypto.randomUUID()
  await inBoth(async () => {
    await db.garments.add({ ...empty(id, now, [photo(await save(made), kind && { kind, state: 'queued', fill: true })]), ...(wish && { wish }) })
  })
  return id
}
const empty = (id: string, now: number, pictures: ItemPicture[]): Garment => ({
  id,
  name: '',
  brand: '',
  category: null,
  type: null,
  colours: [],
  pattern: null,
  material: null,
  warmth: null,
  occasions: [],
  rain: false,
  condition: null,
  tags: [],
  pictures,
  pending: [],
  arranged: false,
  edited: [],
  favourite: false,
  created: now,
  updated: now,
  deleted: null,
})

/** New photos that are stored already, as pictures of an item */
const asPictures = (photos: NewPhoto[]) =>
  photos.map((p): ItemPicture => ({ full: p.full, thumb: p.thumb, flat: false, view: p.view, of: null, mine: false, job: null, ...(p.only && { only: p.only }), ...(p.one && { one: true }) }))

/** The same for an item that the owner has. A side that has no flat-lay yet gets one. Part of a larger piece of work. */
export async function giveTo(id: string, photos: NewPhoto[], kind: Job['kind'] | null) {
  const g = await db.garments.get(id)
  if (!g || g.deleted) throw new Error('That item no longer exists.')
  if (photosOf(g).length + photos.length > MAX_PHOTOS) throw new Error(`An item can have ${MAX_PHOTOS} photos.`)
  const fresh = asPictures(photos)
  const pictures = [...g.pictures, ...fresh]
  for (const p of kind ? fresh : [])
    if (!p.view) p.job = recognise(kind!)
    else if (kind === 'photo' && (p.view === 'front' || p.view === 'back') && !hasSide({ ...g, pictures }, p)) p.job = { kind: 'flatlay', state: 'queued', fill: false }
  await db.garments.update(id, { pictures: g.arranged ? pictures : inOrder(pictures), updated: Date.now() })
}
/** An item from one photo that is stored already, as if it had just been added */
export function addStored(p: Picture, kind: Job['kind'] | null): Garment {
  return empty(crypto.randomUUID(), Date.now(), [photo({ full: p.full, thumb: p.thumb }, kind && { kind, state: 'queued', fill: true })])
}

/** An item from photos that are stored already. It is filled in from its front, and each side gets a flat-lay. */
export function itemFrom(photos: NewPhoto[], kind: Job['kind'] | null, now: number): Garment {
  const pictures = inOrder(asPictures(photos))
  const g = empty(crypto.randomUUID(), now, pictures)
  // Recognised while it was matched. The AI may say it better once it has looked closer.
  g.name = nameCase((photos.find((p) => p.view === 'front') ?? photos[0]).name)
  const main = mainPhoto(g)
  for (const p of kind ? pictures : [])
    if (p === main) p.job = { kind: kind!, state: 'queued', fill: true }
    else if (kind === 'photo' && (p.view === 'front' || p.view === 'back')) p.job = hasSide(g, p) ? null : { kind: 'flatlay', state: 'queued', fill: false }
    // Joined by hand, without the AI having seen it
    else if (kind === 'photo' && !p.view) p.job = recognise(kind)
  return g
}

export type Editable = Partial<Pick<Garment, Detail | 'brand' | 'favourite' | 'condition'>>
const change = (id: string, work: (g: Garment) => void) =>
  db.garments.where('id').equals(id).modify((g) => {
    if (g.deleted) return
    work(g)
    g.updated = Date.now()
  })

export const editGarment = (id: string, edit: Editable) =>
  change(id, (g) => {
    // A type belongs to its category: another category clears it, and choosing a type settles both.
    if ('category' in edit && edit.category !== g.category) {
      g.type = null
      g.edited = g.edited.filter((d) => d !== 'type')
    }
    Object.assign(g, edit)
    g.edited = [...new Set([...g.edited, ...DETAILS.filter((d) => d in edit || (d === 'category' && edit.type))])]
  })

/** The owner says that an item is in the right category, whatever its name suggests. */
export const keepCategory = (id: string) =>
  change(id, (g) => {
    if (g.category) g.rightly = g.category
  })

/** An answer the AI did not have. "Not good in the rain" is one it did have. */
const nothing = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length)

/** Fills in what the AI saw, except anything the owner has set. Nothing is emptied. */
export const fillIn = (id: string, seen: Partial<Pick<Garment, Detail>>) =>
  change(id, (g) => {
    const before = g.category
    for (const d of DETAILS) if (d !== 'type' && d in seen && !g.edited.includes(d) && !(nothing(seen[d]) && !nothing(g[d]))) Object.assign(g, { [d]: seen[d] })
    // The AI's type is of no use when the owner says it is something else altogether.
    if (!g.edited.includes('type')) {
      if (seen.type && seen.category === g.category) g.type = seen.type
      else if (g.category !== before) g.type = null
    }
    g.asked = true
  })

// --- Outfits ---

export const liveOutfits = async () => (await db.outfits.filter((o) => !o.deleted).toArray()).sort((a, b) => b.created - a.created)

export async function addOutfit(o: Pick<Outfit, 'name' | 'items' | 'occasions'>): Promise<Outfit> {
  const now = Date.now()
  const made: Outfit = { ...o, id: crypto.randomUUID(), favourite: false, created: now, updated: now, deleted: null }
  await inTime(Promise.resolve(db.outfits.add(made)), 20_000, 'saving')
  return made
}
export const editOutfit = (id: string, change: Partial<Pick<Outfit, 'name' | 'items' | 'occasions' | 'favourite'>>) =>
  db.outfits.update(id, { ...change, updated: Date.now() })
export const deleteOutfit = (id: string) => db.outfits.update(id, { items: [], bin: undefined, deleted: Date.now(), updated: Date.now() })
/** One that was deleted, just as it was */
export async function bringBack(o: Outfit): Promise<Outfit> {
  const back = { ...o, deleted: null, updated: Date.now() }
  await inTime(Promise.resolve(db.outfits.put(back)), 20_000, 'saving')
  return back
}

// --- Diary ---

export const liveWorn = async () => (await db.worn.filter((w) => !w.deleted).toArray()).sort((a, b) => b.day.localeCompare(a.day) || a.created - b.created)

/** One after the other, in this order. All of them, or none. */
export async function addWorn(...list: Pick<Worn, 'day' | 'items' | 'name'>[]): Promise<void> {
  const now = Date.now()
  await inTime(Promise.resolve(db.worn.bulkAdd(list.map((w, i): Worn => ({ ...w, id: crypto.randomUUID(), created: now + i, updated: now + i, deleted: null })))), 20_000, 'saving')
}
/** In words, where items would be missed: "2 outfits and 1 trip". Empty when nowhere. And how many of them. */
async function missedFrom(ids: string[]) {
  const some = (items: string[]) => items.some((i) => ids.includes(i))
  const outfits = (await liveOutfits()).filter((o) => some(o.items))
  const trips = (await liveTrips()).filter((t) => t.looks.some((l) => some(l.items)))
  const used = new Set([...outfits.flatMap((o) => o.items), ...trips.flatMap((t) => t.looks.flatMap((l) => l.items))])
  const parts = [outfits.length && (outfits.length === 1 ? '1 outfit' : `${outfits.length} outfits`), trips.length && (trips.length === 1 ? '1 trip' : `${trips.length} trips`)].filter(Boolean)
  return { where: parts.join(' and '), many: ids.filter((i) => used.has(i)).length, worn: (await liveWorn()).some((w) => some(w.items)) }
}
export const whereUsed = async (id: string): Promise<string> => (await missedFrom([id])).where
/** What deleting items means elsewhere, in whole sentences */
export async function ifDeleted(ids: string[]): Promise<string> {
  const { where, many, worn } = await missedFrom(ids)
  const one = ids.length === 1
  return [
    where && (one ? `It is in ${where}, and would be missing there.` : `${many === ids.length ? 'All' : many} of them ${many === 1 ? 'is' : 'are'} in ${where}, and would be missing there.`),
    worn && `Your diary still shows ${one ? 'it' : 'them'}.`,
  ].filter(Boolean).join(' ')
}
export async function editWorn(id: string, change: Partial<Pick<Worn, 'day' | 'items' | 'name'>>) {
  await db.worn.update(id, { ...change, updated: Date.now() })
  if (change.items) await dropTraces()
}
const withPhoto = <T>(work: () => Promise<T>) => inTime(Promise.resolve(db.transaction('rw', db.worn, db.images, db.garments, work)), 20_000, 'saving')
export async function deleteWorn(id: string) {
  await withPhoto(async () => {
    const w = await db.worn.get(id)
    if (!w) return
    if (w.photo) await drop(w.photo)
    const { photo: _, seen: __, ...rest } = w
    await db.worn.put({ ...rest, items: [], deleted: Date.now(), updated: Date.now() })
  })
  await dropTraces()
}

// --- A photo of what is worn ---

const unseen = (): Seen => ({ state: 'finding', items: [], rows: [], ask: [], news: [], left: [] })
/** A day that starts with a photo. What is worn on it is found out from there. */
export async function addWornPhoto(day: string, file: Blob): Promise<string> {
  const made = await inTime(makePicture(file), 40_000, 'preparing the picture')
  const id = crypto.randomUUID()
  const now = Date.now()
  await withPhoto(async () => {
    await db.worn.add({ id, day, items: [], name: '', photo: await save(made), seen: unseen(), created: now, updated: now, deleted: null })
  })
  return id
}
/** Changes what is known of the photo. Nothing happens if the day or the photo is gone. */
export const changeSeen = (id: string, work: (seen: Seen, w: Worn) => void) =>
  db.worn.where('id').equals(id).modify((w) => {
    if (w.deleted || !w.photo || !w.seen) return
    work(w.seen, w)
    w.updated = Date.now()
  })
/** The items of that day stay. Without any, nothing is left of it. */
export const dropWornPhoto = (id: string) =>
  withPhoto(async () => {
    const w = await db.worn.get(id)
    if (!w?.photo) return
    await drop(w.photo)
    const { photo: _, seen: __, ...rest } = w
    await db.worn.put({ ...rest, updated: Date.now(), ...(!w.items.length && { deleted: Date.now() }) })
  })
/** Another photo of the same day, which is looked at like the first. What is worn already stays. */
export async function retakeWornPhoto(id: string, file: Blob) {
  const made = await inTime(makePicture(file), 40_000, 'preparing the picture')
  await withPhoto(async () => {
    const w = await db.worn.get(id)
    if (!w || w.deleted) throw new Error('This is no longer in your diary.')
    if (w.photo) await drop(w.photo)
    await db.worn.put({ ...w, photo: await save(made), seen: unseen(), updated: Date.now() })
  })
}
/** Which one of several lookalikes it is. Without an answer it is none of them, so it may be new. */
export const settleWorn = (id: string, n: number, is?: string) =>
  changeSeen(id, (seen, w) => {
    if (!seen.ask.some((a) => a.n === n) && !seen.news.includes(n) && !seen.left.includes(n)) return
    for (const k of ['news', 'left'] as const) seen[k] = seen[k].filter((x) => x !== n)
    seen.ask = seen.ask.filter((a) => a.n !== n)
    if (is) w.items = [...new Set([...w.items, is])]
    else seen.news.push(n)
  })
/** The owner has chosen what was worn. What was found until then can still be added. */
export const stopLooking = (id: string) =>
  changeSeen(id, (seen) => {
    if (seen.state === 'ready') return
    Object.assign(seen, { state: 'ready', left: [...seen.left, ...seen.rows.map((r) => r.n)], rows: [] })
    delete seen.note
    delete seen.remote
  })
export const leaveOut = (id: string) =>
  changeSeen(id, (seen) => {
    seen.left.push(...seen.news)
    seen.news = []
  })
/** Things in the photo become items, and are worn on that day. All of it, or nothing. */
export async function addFromDay(id: string, chosen: (Chosen & { n: number })[], kind: Job['kind'] | null): Promise<string[]> {
  const ready: { c: Chosen; made: Rendered }[] = []
  for (const c of chosen) ready.push({ c, made: await inTime(makePicture(c.cut), 40_000, 'preparing the picture') })
  const now = Date.now()
  const ids = ready.map(() => crypto.randomUUID())
  const ns = chosen.map((c) => c.n)
  await withPhoto(async () => {
    const w = await db.worn.get(id)
    if (!w?.seen || w.deleted || !ns.every((n) => w.seen!.news.includes(n) || w.seen!.left.includes(n))) throw new Error('These items have been added already.')
    for (const [i, { c, made }] of ready.entries()) await addChosen(ids[i], now + ready.length - i, c, made, kind)
    const rest = (l: number[]) => l.filter((n) => !ns.includes(n))
    // What was not ticked is left out, and can still be added later.
    await db.worn.put({ ...w, items: [...w.items, ...ids], updated: now, seen: { ...w.seen, news: [], left: [...rest(w.seen.left), ...rest(w.seen.news)] } })
  })
  return ids
}

// --- Trips ---

/** The one that comes first is first. */
export const liveTrips = async () => (await db.trips.filter((t) => !t.deleted).toArray()).sort((a, b) => a.from.localeCompare(b.from) || a.created - b.created)

/** How many trips were made before each. Also counts those that are deleted by now, so that it never changes. */
export const tripsMade = async () => new Map((await db.trips.toArray()).sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)).map((t, i) => [t.id, i]))
export type TripPlan = Pick<Trip, 'name' | 'from' | 'to' | 'sky' | 'rain' | 'acts'>
export async function addTrip(plan: TripPlan, others: string[]): Promise<string> {
  const now = Date.now()
  const id = crypto.randomUUID()
  await inTime(Promise.resolve(db.trips.add({ ...plan, id, looks: [], packed: [], others: others.map((name) => ({ name, packed: false })), created: now, updated: now, deleted: null })), 20_000, 'saving')
  return id
}
/** Nothing happens if it is gone. */
export const changeTrip = (id: string, work: (t: Trip) => void) =>
  inTime(
    Promise.resolve(
      db.trips.where('id').equals(id).modify((t) => {
        if (t.deleted) return
        work(t)
        t.updated = Date.now()
      }),
    ),
    20_000,
    'saving',
  )
/** What else to take stays, because the next trip starts with it. */
export const deleteTrip = (id: string) => changeTrip(id, (t) => void Object.assign(t, { looks: [], packed: [], deleted: Date.now() }))
/** The list of other things from the trip that was made last, also if it is deleted by now */
export async function lastOthers(): Promise<string[] | null> {
  const all = (await db.trips.toArray()).sort((a, b) => b.created - a.created)
  return all[0]?.others.map((o) => o.name) ?? null
}
export const addLooks = (id: string, looks: Omit<Look, 'id'>[]) => changeTrip(id, (t) => void t.looks.push(...looks.map((l) => ({ ...l, id: crypto.randomUUID() }))))

// --- Profile ---

export const myProfile = async () => (await db.profile.get('me')) ?? NOBODY
export const saveProfile = (p: Omit<Profile, 'updated'>) => inTime(Promise.resolve(db.profile.put({ ...p, updated: Date.now() })), 20_000, 'saving')

// --- Duplicates ---

const savePairs = (pairs: [Garment, Garment][], apart: boolean) => {
  const updated = Date.now()
  return inTime(Promise.resolve(db.apart.bulkPut(pairs.map(([a, b]): Apart => ({ id: pairId(a.id, b.id), apart, updated })))), 20_000, 'saving')
}
/** Remembers for each pair of these items whether they are different things. */
export const setApart = (items: Garment[], apart: boolean) => savePairs(items.flatMap((a, i) => items.slice(i + 1).map((b): [Garment, Garment] => [a, b])), apart)
/** Takes some items out of a group. Those may still be duplicates of each other, and so may the rest. */
export const separate = (some: Garment[], rest: Garment[]) => savePairs(some.flatMap((a) => rest.map((b): [Garment, Garment] => [a, b])), true)
export const pairsApart = async () => new Set((await db.apart.toArray()).filter((p) => p.apart).map((p) => p.id))

// --- Tags ---

const withTags = <T>(work: () => Promise<T>) => inTime(Promise.resolve(db.transaction('rw', db.garments, db.tags, work)), 20_000, 'saving')
const nameOf = async (key: string) => (await db.tags.get(key))?.name ?? key

/** Gives the item these tags, and makes those that are new. */
async function writeTags(id: string, names: string[]) {
  const g = await db.garments.get(id)
  // A tag that came with an item, without having been made here, must not vanish when it is taken off.
  for (const name of [...(g?.tags ?? []), ...names]) if (tagKey(name) && !(await db.tags.get(tagKey(name)))) await db.tags.put({ key: tagKey(name), name: cleanTag(name) })
  const written = await Promise.all([...new Set(names.map(tagKey))].filter(Boolean).slice(0, 50).map(nameOf))
  await change(id, (x) => {
    x.tags = written
  })
}
export const changeTags = (id: string, work: (names: string[]) => string[]) =>
  withTags(async () => writeTags(id, work((await db.garments.get(id))?.tags ?? [])))

/** What was changed on the page for editing an item, before it is saved */
export type Edits = Editable & { tags?: string[] }
/** Saves all of it, or nothing. */
export const saveEdits = (id: string, { tags, ...edit }: Edits) =>
  withTags(async () => {
    if (Object.keys(edit).length) await editGarment(id, edit)
    if (tags) await writeTags(id, tags)
  })

const replaceTag = (key: string, by: string[]) =>
  db.garments
    .filter((g) => !g.deleted && g.tags.some((t) => tagKey(t) === key))
    .modify((g) => {
      const others = g.tags.filter((t) => tagKey(t) !== key && !by.some((b) => tagKey(b) === tagKey(t)))
      g.tags = [...others, ...by]
      g.updated = Date.now()
    })

export const deleteTag = (key: string) =>
  withTags(async () => {
    await replaceTag(key, [])
    await db.tags.delete(key)
  })

/** To a name that exists already, this combines the two. */
export const renameTag = (key: string, typed: string) =>
  withTags(async () => {
    const name = cleanTag(typed)
    if (!name) return
    await replaceTag(key, [name])
    await db.tags.delete(key)
    await db.tags.put({ key: tagKey(name), name })
  })

const changePhoto = (id: string, full: string, work: (p: ItemPicture, g: Garment) => void) =>
  change(id, (g) => {
    const p = g.pictures.find((x) => x.full === full && !x.flat)
    if (p) work(p, g)
  })

export const setJob = (id: string, full: string, job: Job | null) =>
  changePhoto(id, full, (p) => {
    p.job = job
  })
/** Whether the work that was begun is still wanted. The owner may have cancelled it since, or asked for something else. */
const isStill = (p: ItemPicture | undefined, begun: Job) => !!p?.job && p.job.state !== 'failed' && p.job.kind === begun.kind && p.job.remote === begun.remote
export const stillWanted = async (id: string, full: string, begun: Job) => {
  const g = await db.garments.get(id)
  return !!g && !g.deleted && isStill(g.pictures.find((p) => p.full === full), begun)
}
/** For those who do the work: moves it on, unless it is no longer wanted. Answers whether it was. */
export async function moveJob(id: string, full: string, begun: Job, next: Job | null): Promise<boolean> {
  let wanted = false
  await changePhoto(id, full, (p) => {
    wanted = isStill(p, begun)
    if (wanted) p.job = next && p.job!.kind === next.kind && p.job!.then ? { then: p.job!.then, ...next } : next
  })
  return wanted
}
/** Calls off all flat-lays that are being made for an item. Details still come. Answers with what the PC knows the work by. */
export async function stopDrawing(id: string): Promise<string[]> {
  const known: string[] = []
  await change(id, (g) => {
    for (const p of g.pictures) {
      const { job } = p
      if (!job || job.state === 'failed') continue
      if (job.kind === 'details') delete job.then
      if (job.kind !== 'flatlay' && job.kind !== 'photo') continue
      if (job.remote) known.push(job.remote)
      const seen = job.kind === 'flatlay' || (job.fill ? g.asked : p.view)
      p.job = seen ? null : { kind: 'details', state: 'queued', fill: job.fill }
    }
  })
  return known
}
/** Whether a flat-lay can be made of this photo. If someone wears it there, the AI is told which item is meant. */
function canDraw(g: Garment, p: ItemPicture): boolean {
  if (p.view === 'worn' && !p.only && !p.found) p.only = inWords(g)
  return !!p.only || !!p.found || p.view === 'front' || p.view === 'back'
}
/** The only photo of an item shows someone wearing it. There is no flat-lay yet, and no other photo that may still get one. */
const onlyWorn = (g: Garment, p: ItemPicture) => p.view === 'worn' && !g.pictures.some((x) => x !== p && (x.flat || (x.job && x.job.state !== 'failed')))
/** The details are there. Goes on with a flat-lay if it was bought while they were being filled in, or if the item is worn in its photo. */
export const detailsDone = (id: string, full: string, begun: Job) =>
  changePhoto(id, full, (p, g) => {
    if (!isStill(p, begun)) return
    const wanted = p.job!.kind === 'photo' ? onlyWorn(g, p) : p.job!.kind === 'details' && p.job!.then === 'photo' && (p.view !== 'worn' || onlyWorn(g, p))
    const draw = wanted && canDraw(g, p) && !hasSide(g, p)
    p.job = draw ? { kind: 'flatlay', state: 'queued', fill: false } : null
  })

/** A further photo of an item shows other things too. It is looked at once more, for this item alone. */
export async function onlyThis(id: string, full: string, begun: Job) {
  let mine = false
  await changePhoto(id, full, (p, g) => {
    if (!isStill(p, begun)) return
    p.only = inWords(g)
    p.job = anew(p.job!)
    mine = !g.wish
  })
  const blobs = mine ? (await db.images.bulkGet([full, (await db.garments.get(id))?.pictures.find((p) => p.full === full)?.thumb ?? ''])).map((r) => r?.blob) : []
  if (!blobs[0] || !blobs[1]) return
  // The others may be the owner's as well. A copy is looked at, so that both can be changed or deleted on their own.
  const copy = { full: crypto.randomUUID(), thumb: crypto.randomUUID() }
  await db.transaction('rw', db.batches, db.images, async () => {
    await db.images.bulkAdd([{ id: copy.full, blob: blobs[0]! }, { id: copy.thumb, blob: blobs[1]! }])
    await db.batches.add({ id: crypto.randomUUID(), created: Date.now(), state: 'finding', expected: 1, photos: [{ ...copy, view: null, category: null, name: '' }], parts: [], matches: [], note: null, also: { id, full } })
  })
}

/** The owner has seen that it did not work, and does not want another try. */
export const dismissJob = (id: string, full: string) =>
  changePhoto(id, full, (p, g) => {
    if (p.job?.fill) g.asked = true
    p.job = null
  })

/** Queues every item that is still empty: from before there was a PC, or because something went wrong. */
export async function askForMissing() {
  const ids = (await db.garments.filter((g) => !!toFillIn(g)).toArray()).map((g) => g.id)
  if (!ids.length) return
  await db.garments.where('id').anyOf(ids).modify((g) => {
    const p = toFillIn(g)
    if (p) p.job = p.job ? { ...anew(p.job), tries: p.job.tries ?? 0 } : { kind: 'details', fill: true, state: 'queued' }
  })
}

/** Has the AI look at the clothes again. What the owner has set stays, and so do names. */
export const lookAgain = () =>
  db.garments.toCollection().modify((g) => {
    const p = g.wish ? undefined : toRenew(g)
    if (p) p.job = { kind: 'details', fill: true, renew: true, state: 'queued' }
  })

/**
 * Asks for all details. With `everything` the owner gives up their own choices, but not a name they typed. The old
 * ones stay until there are new ones, and what is set in the meantime counts as the owner's again.
 */
export const askAi = (id: string, full: string, everything: boolean, one = false) =>
  changePhoto(id, full, (p, g) => {
    // Whoever edits it takes it for one item.
    if (one) p.one = true
    if (everything) g.edited = g.edited.filter((d) => d === 'name' && g.name.trim())
    p.job = { kind: 'details', fill: true, state: 'queued', ...(everything && { everything }) }
  })

export const setView = (id: string, full: string, view: View) =>
  changePhoto(id, full, (p, g) => {
    p.view = view
    for (const f of [...g.pictures, ...g.pending]) if (f.of === full) f.view = sideOf(p, view)
    if (!g.arranged) g.pictures = inOrder(g.pictures)
  })

/**
 * The first flat-lay of a side takes its place by itself. One that would replace another is held next to the photo
 * until the owner decides. With `begun` it comes from the AI, and is dropped if that is no longer wanted.
 */
export async function proposeFlatlay(id: string, file: Blob, of: string | null, begun?: Job) {
  const made = await inTime(evenMargins(file).then(makePicture), 40_000, 'preparing the picture')
  await inBoth(async () => {
    const g = await db.garments.get(id)
    if (!g || g.deleted) throw new Error('That item no longer exists.')
    const source = g.pictures.find((p) => p.full === of)
    if (begun && !isStill(source, begun)) return
    const older = g.pending.filter((p) => p.of === of)
    await Promise.all(older.map(drop))
    const fresh: Fresh = { ...(await save(made)), of: source ? of : null, view: source ? sideOf(source) : null }
    const done = { ...g, pending: g.pending.filter((p) => p.of !== of), pictures: g.pictures.map((p) => (p === source ? { ...p, job: null } : p)) }
    const first = !flatFor(g, fresh)
    await db.garments.update(id, {
      pending: first ? done.pending : [...done.pending, fresh],
      pictures: first ? withFlat(done, fresh).pictures : done.pictures,
      updated: Date.now(),
    })
  })
}

export const decideFlatlay = (id: string, full: string, accept: boolean) =>
  inBoth(async () => {
    const g = await db.garments.get(id)
    const fresh = g?.pending.find((p) => p.full === full)
    if (!g || !fresh) return
    let pictures = g.pictures
    if (!accept) await drop(fresh)
    else {
      const placed = withFlat(g, fresh)
      if (placed.gone) await drop(placed.gone)
      pictures = placed.pictures
    }
    await db.garments.update(id, { pictures, pending: g.pending.filter((p) => p !== fresh), updated: Date.now() })
  })

/** Finds out first what a further photo shows. A flat-lay follows only if it is of a side that has none. */
const recognise = (kind: Job['kind']): Job => ({ kind: 'details', state: 'queued', fill: false, ...(kind === 'photo' && { then: 'photo' }) })

/** `mine` keeps the photo on this device: nothing is asked of the AI. */
export async function addPhoto(id: string, file: Blob, kind: Job['kind'] | null, mine = false) {
  const made = await inTime(makePicture(file), 40_000, 'preparing the picture')
  await inBoth(async () => {
    const g = await db.garments.get(id)
    if (!g || g.deleted) throw new Error('That item no longer exists.')
    if (photosOf(g).length >= MAX_PHOTOS) throw new Error(`An item can have ${MAX_PHOTOS} photos.`)
    const next = [...g.pictures, photo(await save(made), kind && !mine ? recognise(kind) : null, mine)]
    await db.garments.update(id, { pictures: g.arranged ? next : inOrder(next), updated: Date.now() })
  })
}

/** Does nothing if it would leave the item without a picture. */
export const removePicture = (id: string, full: string) =>
  inBoth(async () => {
    const g = await db.garments.get(id)
    const gone = g?.pictures.find((p) => p.full === full)
    if (!g || !gone || g.pictures.length === 1) return
    await drop(gone)
    await db.garments.update(id, { pictures: g.pictures.filter((p) => p !== gone), updated: Date.now() })
  })

export const arrange = (id: string, order: string[]) =>
  change(id, (g) => {
    const place = (p: ItemPicture) => (order.includes(p.full) ? order.indexOf(p.full) : order.length)
    g.pictures = [...g.pictures].sort((a, b) => place(a) - place(b))
    g.arranged = true
  })

export const deleteGarment = (id: string) => deleteForGood([id])

// --- Deleting, and bringing back -----------------------------------------------------------------

/** So long can deleted items and outfits be restored */
export const KEPT_DAYS = 30
const DAY = 86_400_000
export const daysLeft = (deleted: number, now = Date.now()) => Math.max(1, Math.ceil((deleted + KEPT_DAYS * DAY - now) / DAY))

const inBin = <T>(work: () => Promise<T>) => inTime(Promise.resolve(db.transaction('rw', db.garments, db.images, db.outfits, db.worn, work)), 30_000, 'saving')
/** Items and outfits alike. All of them, or none. */
export const putInBin = (ids: string[]) =>
  inBin(async () => {
    const now = Date.now()
    for (const table of [db.garments, db.outfits] as Table<Garment | Outfit, string>[]) await table.where('id').anyOf(ids).modify((x) => void (x.deleted || Object.assign(x, { deleted: now, updated: now, bin: true })))
  })
export const takeFromBin = (ids: string[]) =>
  inBin(async () => {
    const now = Date.now()
    for (const table of [db.garments, db.outfits] as Table<Garment | Outfit, string>[])
      await table.where('id').anyOf(ids).modify((x) => {
        if (!x.bin) return
        delete x.bin
        Object.assign(x, { deleted: null, updated: now })
      })
  })
/** What can be restored, the latest first */
export const liveBin = async () => {
  const last = <T extends { deleted: number | null }>(list: T[]) => list.sort((a, b) => b.deleted! - a.deleted!)
  return { garments: last(await db.garments.filter((g) => !!g.bin).toArray()), outfits: last(await db.outfits.filter((o) => !!o.bin).toArray()) }
}
const wornItems = async () => new Set((await liveWorn()).flatMap((w) => w.items))
/** Only a mark is left, and one small picture if the diary shows it. */
// An async function, or the transaction would not wait for what is in it.
export const deleteForGood = (ids: string[]) => inBin(async () => await leaveMarks(ids))
/** Part of a larger piece of work */
async function leaveMarks(ids: string[]) {
  const now = Date.now()
  const worn = await wornItems()
  for (const g of (await db.garments.bulkGet(ids)).flatMap((g) => g ?? [])) {
    const flats = g.pictures.filter((p) => p.flat)
    const flat = flats.find((p) => p.view === 'front') ?? flats[0]
    const face = worn.has(g.id) ? (flat ?? g.pictures[0] ?? g.pending[0]) : undefined
    await db.images.bulkDelete([...g.pictures, ...g.pending].flatMap((p) => [p.full, p.thumb]).filter((i) => i !== face?.thumb))
    const { bin: _, found: __, ...rest } = g
    await db.garments.put({ ...rest, pictures: [], pending: [], ...(face && { trace: { id: face.thumb, flat: !!flat } }), deleted: g.deleted ?? now, updated: now })
  }
  for (const o of (await db.outfits.bulkGet(ids)).flatMap((o) => o ?? [])) {
    const { bin: _, ...rest } = o
    await db.outfits.put({ ...rest, items: [], deleted: o.deleted ?? now, updated: now })
  }
}
/** Small pictures that no day shows any more */
const dropTraces = () =>
  inBin(async () => {
    const worn = await wornItems()
    for (const g of await db.garments.filter((g) => !!g.trace && !worn.has(g.id)).toArray()) {
      await db.images.delete(g.trace!.id)
      const { trace: _, ...rest } = g
      await db.garments.put(rest)
    }
  })
/** What was deleted long ago goes for good. */
export async function emptyBin(now = Date.now()) {
  const { garments, outfits } = await liveBin()
  const old = [...garments, ...outfits].filter((x) => x.deleted! + KEPT_DAYS * DAY <= now).map((x) => x.id)
  if (old.length) await deleteForGood(old)
  await dropTraces()
}
/** Everything that can still be shown, with what is deleted or only wished for. For looking back. */
export const pastGarments = async () => (await db.garments.toArray()).flatMap((g) => asWorn(g) ?? [])

// --- Several items in one photo ---

/** The one thing that everything else in the photo is attached to, such as a bag with its keyrings */
export const mainOf = ({ items }: Omit<Found, 'then'>): FoundItem | undefined => {
  const mains = items.filter((i) => i.on === undefined)
  return items.length > 1 && mains.length === 1 ? mains[0] : undefined
}
/**
 * Holds what the AI found until the owner has chosen. There is nothing to choose if it is one thing with what is attached
 * to it. One thing alone, or none, makes it an ordinary photo after all.
 */
export const keepFound = (id: string, full: string, found: Found) =>
  changePhoto(id, full, (p, g) => {
    const main = mainOf(found)
    if (main) beOne(g, p, { item: main, only: together([main.name, ...found.items.filter((i) => i !== main).map((i) => i.name)]) }, { ...found, auto: true })
    else if (found.items.length > 1) {
      g.found = found
      p.job = null
    } else isOne(p, found.then)
  })
const isOne = (p: ItemPicture, kind: Found['then']) => {
  p.one = true
  p.job = { kind, state: 'queued', fill: true }
}
/** The owner does not wait for the AI, and says that a new photo shows one item. It is looked at as such later. */
export const itIsOne = (id: string) =>
  change(id, (g) => {
    const p = g.pictures[0]
    if (!p || !lookingAt(g)) return
    p.one = true
    p.job = { kind: p.job!.kind === 'items' ? (p.job!.then ?? 'details') : p.job!.kind, state: 'queued', fill: true }
  })

/** What is chosen in a photo: one thing, or several that belong together, of which `item` is the main one */
export interface Chosen {
  item: FoundItem
  /** What the AI is told is meant */
  only: string
  cut: Blob
}
type Meant = Omit<Chosen, 'cut'>
const known = ({ item }: Meant) => ({ name: item.name, category: item.category, type: item.type, colours: item.colour ? [item.colour] : [], pattern: item.pattern })
/** The name of several things together stays that of the main one. */
const named = (c: Meant): Pick<Garment, 'edited'> => ({ edited: c.only === c.item.name ? [] : ['name'] })

/** Everything in the photo is one item. It keeps the whole photo and what was found, so the owner can still think again. */
export const allAsOne = (id: string, chosen: Chosen, found: Found) =>
  change(id, (g) => {
    const p = severalIn(g)?.photo
    if (p) beOne(g, p, chosen, found)
  })
function beOne(g: Garment, p: ItemPicture, meant: Meant, found: Found) {
  takeOver(g, meant)
  Object.assign(p, { one: true, only: meant.only, found, job: { kind: found.then, state: 'queued', fill: true } satisfies Job })
  delete g.found
}
/** What the owner has set stays. */
function takeOver(g: Garment, chosen: Meant) {
  const now = known(chosen)
  for (const d of ['name', 'category', 'type', 'colours', 'pattern'] as const) if (!g.edited.includes(d)) Object.assign(g, { [d]: now[d] })
  g.edited = [...new Set([...g.edited, ...named(chosen).edited])]
  g.asked = false
}

/** What was saved as one item becomes one of its things. It is still the same item, so it stays in outfits and the diary. */
export async function insteadOf(id: string, chosen: Chosen): Promise<void> {
  const made = await inTime(makePicture(chosen.cut), 40_000, 'preparing the picture')
  const work = async () => {
    const g = await db.garments.get(id)
    const several = g && !g.deleted && severalIn(g)
    if (!g || !several) throw new Error('This photo is no longer there.')
    const gone = g.pictures.filter((p) => p === several.photo || (p.flat && p.of === several.photo.full))
    const p: ItemPicture = { ...photo(await save(made), { kind: several.found.then, state: 'queued', fill: true }), only: chosen.only }
    await Promise.all([...gone, ...g.pending].map(drop))
    takeOver(g, chosen)
    await db.garments.put({ ...g, pictures: [p, ...g.pictures.filter((x) => !gone.includes(x))], pending: [], updated: Date.now() })
  }
  await inTime(Promise.resolve(db.transaction('rw', db.garments, db.images, work)), 20_000, 'saving')
}

const addChosen = async (id: string, created: number, c: Chosen, made: Rendered, kind: Job['kind'] | null, wish?: Garment['wish']) =>
  db.garments.add({
    ...empty(id, created, [{ ...photo(await save(made), kind && { kind, state: 'queued', fill: true }), only: c.only }]),
    ...known(c),
    ...named(c),
    ...(wish && { wish }),
  })

/** Makes an item of each thing that was chosen, and takes away the photo they were found in, or the one item it was saved as. All of it, or nothing. */
export async function addFound(id: string, chosen: Chosen[], outfit?: { name: string; occasions: string[]; items: (string | number)[] }): Promise<string[]> {
  const ready: { c: Chosen; made: Rendered }[] = []
  for (const c of chosen) ready.push({ c, made: await inTime(makePicture(c.cut), 40_000, 'preparing the picture') })
  const now = Date.now()
  const ids = ready.map(() => crypto.randomUUID())
  const work = async () => {
    const g = await db.garments.get(id)
    const then = g && !g.deleted && severalIn(g)?.found.then
    if (!g || !then) throw new Error('These items have been added already.')
    // The first one comes first in the wardrobe, which shows the newest first.
    for (const [n, { c, made }] of ready.entries()) await addChosen(ids[n], now + ready.length - n, c, made, then, g.wish)
    if (outfit) await db.outfits.add({ ...outfit, items: outfit.items.map((i) => (typeof i === 'number' ? ids[i] : i)), id: crypto.randomUUID(), favourite: false, created: now, updated: now, deleted: null })
    await leaveMarks([id])
  }
  await inTime(Promise.resolve(db.transaction('rw', db.garments, db.images, db.outfits, db.worn, work)), 20_000, 'saving')
  return ids
}

/** Which things in a new photo belong together, as the owner has sorted them */
export const regroup = (id: string, on: (number | null)[]) =>
  change(id, (g) => {
    if (g.found) g.found.items = g.found.items.map(({ on: _, ...i }, n) => ({ ...i, ...(on[n] !== null && { on: on[n]! }) }))
  })
/** A new photo is no longer waiting: its things go on without it. Answers with its small picture, which stays. Part of a larger piece of work. */
export async function takeApart(g: Garment): Promise<string> {
  const { thumb } = g.pictures[0]
  await db.images.bulkDelete([...g.pictures, ...g.pending].flatMap((p) => [p.full, p.thumb]).filter((i) => i !== thumb))
  const now = Date.now()
  await db.garments.put({ ...empty(g.id, g.created, []), updated: now, deleted: now })
  return thumb
}

/** What the owner has. Everything but the wishlist works with these. */
export const liveGarments = () => db.garments.filter((g) => !g.deleted && !g.wish).toArray()

// --- Wishlist ---

export const liveWishes = async () => (await db.garments.filter((g) => !g.deleted && !!g.wish).toArray()).sort((a, b) => b.created - a.created)
/** It was bought, or was the owner's all along. With `draw` it gets a flat-lay, like any new item. */
export const nowMine = (id: string, draw: boolean) =>
  change(id, (g) => {
    delete g.wish
    g.created = Date.now()
    const p = mainPhoto(g)
    if (draw && p && !g.pictures.some((x) => x.flat))
      if (p.job) {
        if ((p.job.kind === 'details' || p.job.kind === 'items') && p.job.fill) p.job.then = 'photo'
      } else if (canDraw(g, p)) p.job = { kind: 'flatlay', state: 'queued', fill: false }
      else if (!p.view) p.job = { kind: 'photo', state: 'queued', fill: false }
  })
/** Added as an item, but not bought yet. A flat-lay that was only ordered is called off. */
export const notMine = (id: string) =>
  change(id, (g) => {
    g.wish = 'kept'
    for (const p of g.pictures) if (p.job && !p.job.fill) p.job = null
  })

/** Those of these items that the AI is not done with */
export const stillBusy = async (ids: string[]) => (await db.garments.bulkGet(ids)).flatMap((g) => (g?.pictures.some((p) => p.job) ? [g.id] : []))
