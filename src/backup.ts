// One file holds the whole wardrobe. It can be merged into another device, or put back on this one.
import { db, picturesOf } from './db'
import { countForBackup, noteBackup } from './device'
import {
  CATEGORIES, COLOURS, CONDITIONS, DETAILS, MATERIALS, OCCASIONS, PATTERNS, VIEWS, cleanTag, fromOlder, nameCase, settle, tagKey, typeIn,
  type Apart, type Category, type Colour, type Condition, type Detail, type Garment, type Material, type Occasion, type Outfit, type Pattern, type Picture, type Seen, type Trip, type View, type Warmth, type Worn,
} from './model'
import { readLabels } from './labels'
import { readFound } from './openai'
import { isSample } from './samples'
import { readProfile, type Profile } from './taste'
import { isDay } from './worn'
import { makeZip, openZip, type ZipFile } from './zip'

const APP = 'digital-wardrobe'
/** Raise this when older versions of the app could not read a new backup, and keep reading the old ones. */
// 2: several photos for each item. 3: one list of pictures, in the owner's order. 4: more categories and such. 5: tags. 6: types. 7: condition. 8: outfits. 9: several items of a category in one outfit. 10: material, and pairs that are not duplicates. 11: diary, and more occasions for outfits. 12: profile. 13: wishlist. 14: photos in the diary. 15: trips. 16: what was deleted lately, and what the diary shows of the rest
const FORMAT = 16

const imageIds = (g: Garment) => (g.deleted && !g.bin ? (g.trace ? [g.trace.id] : []) : [...g.pictures, ...g.pending].flatMap((p) => [p.full, p.thumb]))
const dayImages = (w: Worn) => (w.deleted || !w.photo ? [] : [w.photo.full, w.photo.thumb])
const imageName = (id: string) => `images/${id}.jpg`

export const backupName = () => {
  const d = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  const test = __CHANNEL__ === 'test' ? '-test' : ''
  return `wardrobe${test}-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.zip`
}

/** Settings of this device, the connection to the PC and any key included, are deliberately left out. */
export async function makeBackup(onProgress: (text: string) => void): Promise<Blob> {
  // Sample items stay out of it, and so do outfits made only of them.
  const garments = (await db.garments.toArray()).filter((g) => !isSample(g.id)).map((g) => ({ ...g, pictures: g.pictures.map((p) => ({ ...p, job: null })) }))
  const outfits = (await db.outfits.toArray())
    .filter((o) => !o.items.length || !o.items.every(isSample))
    .map((o) => ({ ...o, items: o.items.filter((id) => !isSample(id)) }))
  const worn = (await db.worn.toArray())
    .filter((w) => w.photo || !w.items.length || !w.items.every(isSample))
    // What this device has asked of the PC is of no use to another.
    .map((w) => ({ ...w, items: w.items.filter((id) => !isSample(id)), ...(w.seen && { seen: { ...w.seen, remote: undefined } }) }))
  const trips = (await db.trips.toArray()).map((t) => ({ ...t, packed: t.packed.filter((id) => !isSample(id)), looks: t.looks.map((l) => ({ ...l, items: l.items.filter((id) => !isSample(id)) })).filter((l) => l.items.length) }))
  const ids = [...garments.flatMap(imageIds), ...worn.flatMap(dayImages)]
  const apart = (await db.apart.toArray()).filter((p) => !p.id.split(' ').some(isSample))
  const json = (value: unknown) => async () => new Blob([JSON.stringify(value)])
  const zip = await makeZip(
    [
      {
        name: 'manifest.json',
        read: json({ app: APP, format: FORMAT, made: Date.now(), by: __VERSION__, items: garments.filter((g) => !g.deleted && !g.wish).length }),
      },
      { name: 'data.json', read: json({ garments, tags: await db.tags.toArray(), outfits, apart, worn, trips, profile: (await db.profile.get('me')) ?? null }) },
      ...ids.map((id) => ({
        name: imageName(id),
        read: async () => {
          const row = await db.images.get(id)
          if (!row) throw new Error('A picture is missing, so the backup would not be complete.')
          return row.blob
        },
      })),
    ],
    (done) => onProgress(`Packing ${done} of ${ids.length + 2}`),
  )
  return zip
}

export interface Opened {
  made: number
  items: number
  garments: Garment[]
  tags: { key: string; name: string }[]
  outfits: Outfit[]
  apart: Apart[]
  worn: Worn[]
  trips: Trip[]
  /** Undefined when it was made before there was one */
  profile: Profile | null | undefined
  files: Map<string, ZipFile>
}

/** Reads and checks the whole file. Nothing is stored yet. */
export async function openBackup(file: Blob, onProgress: (text: string) => void): Promise<Opened> {
  const files = await openZip(file)
  const text = async (name: string) => {
    const f = files.get(name)
    if (!f) throw new Error('This is not a wardrobe backup.')
    return JSON.parse(new TextDecoder().decode(await f.read()))
  }
  const manifest = await text('manifest.json')
  if (manifest?.app !== APP) throw new Error('This is not a wardrobe backup.')
  if (!(manifest.format <= FORMAT)) throw new Error('This backup was made by a newer version of the app. Update the app first.')
  const data = await text('data.json')
  if (!Array.isArray(data?.garments)) throw new Error('This backup is damaged or incomplete.')
  const garments: Garment[] = data.garments.map((x: unknown) => settle(checked(x)))
  const worn: Worn[] = data.worn === undefined ? [] : Array.isArray(data.worn) ? data.worn.map(checkedWorn) : damaged()
  const ids = [...garments.flatMap(imageIds), ...worn.flatMap(dayImages)]
  for (const [i, id] of ids.entries()) {
    onProgress(`Checking ${i + 1} of ${ids.length}`)
    const bytes = await files.get(imageName(id))?.read()
    if (!bytes || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('This backup is damaged or incomplete.')
  }
  // Backups from before there were tags have none.
  const tags = names(data.tags?.map?.((t: any) => t?.name)).map((name) => ({ key: tagKey(name), name }))
  const outfits = data.outfits === undefined ? [] : Array.isArray(data.outfits) ? data.outfits.map(checkedOutfit) : damaged()
  const apart = data.apart === undefined ? [] : Array.isArray(data.apart) ? data.apart.map(checkedPair) : damaged()
  const trips = data.trips === undefined ? [] : Array.isArray(data.trips) ? data.trips.map(checkedTrip) : damaged()
  return { made: Number(manifest.made), items: garments.filter((g) => !g.deleted && !g.wish).length, garments, tags, outfits, apart, worn, trips, profile: data.profile === undefined ? undefined : readProfile(data.profile), files }
}

/** Tags, each once and as the app would have written them */
function names(found: unknown): string[] {
  if (!Array.isArray(found)) return []
  const all = found.filter((t) => typeof t === 'string').map(cleanTag).filter(Boolean)
  return [...new Map(all.map((t) => [tagKey(t), t])).values()]
}

const damaged = (): never => {
  throw new Error('This backup is damaged or incomplete.')
}
/** An outfit can have any number of items. Far more than this is no outfit, but a damaged file. */
const MANY = 1000
function checkedWorn(x: any): Worn {
  const ids = Array.isArray(x?.items) ? x.items : damaged()
  if (typeof x.id !== 'string' || ![x.id, ...ids].every((v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v)) || ids.length > MANY) damaged()
  if (!isDay(x.day) || ![x.created, x.updated].every(Number.isFinite)) damaged()
  const made: Worn = { id: x.id, day: x.day, items: ids, name: String(x.name ?? '').slice(0, 40), created: x.created, updated: x.updated, deleted: x.deleted == null ? null : Number(x.deleted) || x.updated }
  if (made.deleted || !x.photo) return made
  if (![x.photo.full, x.photo.thumb].every((v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v))) damaged()
  made.photo = { full: x.photo.full, thumb: x.photo.thumb }
  if (x.seen) made.seen = checkedSeen(x.seen)
  return made
}
/** What was found in the photo of a day, as far as it makes sense. If it was not finished, it is done again here. */
function checkedSeen(x: any): Seen {
  const items = readFound(JSON.stringify({ items: Array.isArray(x?.items) ? x.items.map((i: any) => ({ ...i, on: Number.isInteger(i?.on) ? i.on + 1 : null })) : [] }))?.items ?? []
  const whole = x?.state === 'ready' && Array.isArray(x.items) && items.length === x.items.length
  const at = (l: unknown): number[] => (Array.isArray(l) ? [...new Set(l)].filter((n) => Number.isInteger(n) && !!items[n]) : [])
  if (!whole) return { state: 'finding', items: [], rows: [], ask: [], news: [], left: [] }
  const ask = (Array.isArray(x.ask) ? x.ask : []).flatMap((a: any) => {
    const same = (Array.isArray(a?.ids) ? a.ids : []).filter((v: unknown) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v)).slice(0, 3)
    return at([a?.n]).length && same.length ? [{ n: a.n as number, ids: same as string[] }] : []
  })
  return { state: 'ready', items, rows: [], ask, news: at(x.news), left: at(x.left) }
}
function checkedTrip(x: any): Trip {
  const list = (v: unknown, most: number): any[] => (Array.isArray(v) && v.length <= most ? v : damaged())
  const ids = (v: unknown, most: number): string[] => (list(v, most).every((i) => typeof i === 'string' && /^[\w-]{1,64}$/.test(i)) ? (v as string[]) : damaged())
  const key = (v: unknown) => (typeof v === 'string' && /^\w{1,20}$/.test(v) ? v : null)
  if (!x || typeof x !== 'object' || !isDay(x.from) || !isDay(x.to) || x.to < x.from || ![x.created, x.updated].every(Number.isFinite)) damaged()
  return {
    id: ids([x.id], 1)[0],
    name: String(x.name ?? '').slice(0, 40),
    from: x.from,
    to: x.to,
    sky: key(x.sky) ?? 'warm',
    rain: x.rain === true,
    acts: list(x.acts, 40).flatMap((a) => key(a) ?? []),
    looks: list(x.looks, 2000).map((l) => ({ id: ids([l?.id], 1)[0], day: isDay(l.day) ? l.day : damaged(), items: ids(l.items, MANY), act: key(l.act) })).filter((l) => l.day >= x.from && l.day <= x.to),
    packed: ids(x.packed, 2000),
    others: list(x.others, 500).flatMap((o) => (typeof o?.name === 'string' && o.name.trim() ? [{ name: o.name.trim().slice(0, 60), packed: o.packed === true }] : [])),
    created: x.created,
    updated: x.updated,
    deleted: x.deleted == null ? null : Number(x.deleted) || x.updated,
  }
}
function checkedPair(x: any): Apart {
  if (typeof x?.id !== 'string' || !/^[\w-]{1,64} [\w-]{1,64}$/.test(x.id) || !Number.isFinite(x.updated)) damaged()
  return { id: x.id, apart: x.apart === true, updated: x.updated }
}
function checkedOutfit(x: any): Outfit {
  const id = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : damaged())
  const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : damaged())
  if (!Array.isArray(x?.items) || x.items.length > MANY) damaged()
  return {
    id: id(x.id),
    name: String(x.name ?? '').slice(0, 40),
    items: x.items.map(id),
    occasions: readLabels(x.occasions),
    favourite: x.favourite === true,
    created: time(x.created),
    updated: time(x.updated),
    deleted: x.deleted == null ? null : time(x.deleted),
    ...(x.deleted != null && x.bin === true && { bin: true as const }),
  }
}

/** Accepts a stored garment, and nothing the app would not understand. */
function checked(x: any): Garment {
  const id = (v: unknown) => {
    if (typeof v !== 'string' || !/^[\w-]{1,64}$/.test(v)) throw new Error('This backup is damaged or incomplete.')
    return v
  }
  const time = (v: unknown) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('This backup is damaged or incomplete.')
    return v
  }
  const picture = (p: any): Picture => ({ full: id(p?.full), thumb: id(p?.thumb) })
  const one = <K extends string>(v: unknown, known: Record<K, unknown>) => (typeof v === 'string' && Object.hasOwn(known, v) ? (v as K) : null)
  const many = <K extends string>(v: unknown, known: Record<K, unknown>) =>
    Array.isArray(v) ? [...new Set(v)].filter((k): k is K => one(k, known) !== null) : []
  const list = (v: unknown): any[] => {
    if (!Array.isArray(v) || v.length > 60) throw new Error('This backup is damaged or incomplete.')
    return v
  }
  // Older formats had one photo, or one flat-lay for all photos
  const bin = x?.deleted != null && x.bin === true
  const shown = x?.deleted != null && !bin ? { pictures: [], pending: [], arranged: false } : x?.pictures ? x : fromOlder(x)
  const from = (v: unknown) => (typeof v === 'string' ? id(v) : null)
  return {
    id: id(x?.id),
    // Backups from before names had capitals. What the owner typed stays as typed.
    name: (Array.isArray(x.edited) && x.edited.includes('name') ? String : nameCase)(String(x.name ?? '').slice(0, 80)),
    brand: String(x.brand ?? '').slice(0, 60),
    category: one<Category>(x.category, CATEGORIES),
    type: typeIn(one<Category>(x.category, CATEGORIES), x.type),
    colours: many<Colour>(x.colours, COLOURS),
    pattern: one<Pattern>(x.pattern, PATTERNS),
    material: one<Material>(x.material, MATERIALS),
    warmth: [1, 2, 3].includes(x.warmth) ? (x.warmth as Warmth) : null,
    occasions: many<Occasion>(x.occasions, OCCASIONS),
    rain: x.rain === true,
    condition: one<Condition>(x.condition, CONDITIONS),
    tags: names(x.tags).slice(0, 50),
    pictures: list(shown.pictures).map((p) => ({
      ...picture(p),
      flat: p.flat === true,
      view: one<View>(p.view, VIEWS),
      of: from(p.of),
      mine: p.mine === true,
      job: null,
      ...(typeof p.only === 'string' && p.only.trim() && { only: p.only.trim().slice(0, 80) }),
      ...(p.one === true && { one: true as const }),
    })),
    pending: list(shown.pending).map((p) => ({ ...picture(p), of: from(p.of), view: one<View>(p.view, VIEWS) })),
    arranged: shown.arranged === true,
    asked: x.asked === true,
    ...(one<Category>(x.rightly, CATEGORIES) && { rightly: x.rightly as Category }),
    edited: Array.isArray(x.edited) ? DETAILS.filter((d: Detail) => x.edited.includes(d)) : [],
    favourite: x.favourite === true,
    ...(x.wish === 'kept' && { wish: 'kept' as const }),
    created: time(x.created),
    updated: time(x.updated),
    deleted: x.deleted == null ? null : time(x.deleted),
    ...(bin && { bin: true as const }),
    ...(x.deleted != null && !bin && x.trace && { trace: { id: id(x.trace.id), flat: x.trace.flat === true } }),
  }
}

export interface Outcome {
  added: number
  changed: number
  removed: number
  kept: number
  /** Outfits that are new or different now */
  outfits: number
  /** Entries of the diary that are new or different now */
  diary: number
  trips: number
  profile: boolean
  /** Things on the wishlist that are new or different now */
  wishes: number
}

/**
 * merge: the most recently changed copy of each garment wins, and deletions count as changes.
 * replace: this device ends up exactly like the backup.
 */
export async function restore(b: Opened, how: 'merge' | 'replace', onProgress: (text: string) => void): Promise<Outcome> {
  const here = new Map((await db.garments.toArray()).map((g) => [g.id, g]))
  const take = b.garments.filter((g) => how === 'replace' || !here.has(g.id) || g.updated > here.get(g.id)!.updated)

  // Pictures go in first, a few at a time. Until the garments below point to them they are not seen,
  // so if anything goes wrong here the wardrobe is still as it was.
  const have = new Set(await db.images.toCollection().primaryKeys())
  const dayHere = new Map((await db.worn.toArray()).map((w) => [w.id, w.updated]))
  const takeDays = b.worn.filter((w) => how === 'replace' || w.updated > (dayHere.get(w.id) ?? 0))
  const need = [...take.flatMap(imageIds), ...takeDays.flatMap(dayImages)].filter((id) => !have.has(id))
  const bytes = need.reduce((n, id) => n + b.files.get(imageName(id))!.size, 0)
  const space = await navigator.storage?.estimate?.().catch(() => undefined)
  if (space?.quota != null && space.usage != null && space.quota - space.usage < bytes * 1.1)
    throw new Error('There is not enough space on this device for the pictures in this backup.')
  try {
    for (let i = 0; i < need.length; i += 8) {
      onProgress(`Copying ${Math.min(i + 8, need.length)} of ${need.length}`)
      const rows = await Promise.all(
        need.slice(i, i + 8).map(async (id) => ({
          id,
          blob: new Blob([await b.files.get(imageName(id))!.read()], { type: 'image/jpeg' }),
        })),
      )
      await db.images.bulkPut(rows)
    }
    return await db.transaction('rw', [db.garments, db.images, db.tags, db.outfits, db.apart, db.worn, db.trips, db.batches, db.profile], async () => {
      const out: Outcome = { added: 0, changed: 0, removed: 0, kept: 0, outfits: 0, diary: 0, trips: 0, profile: false, wishes: 0 }
      const alive = (g?: Garment) => !!g && !g.deleted && !g.wish
      const wished = (g?: Garment) => !!g && !g.deleted && !!g.wish
      const now = new Map((await db.garments.toArray()).map((g) => [g.id, g]))
      const next = how === 'replace' ? new Map<string, Garment>() : new Map(now)
      for (const g of b.garments) {
        const old = now.get(g.id)
        // Checked again: something may have changed here while the pictures were being copied.
        if (how === 'replace' || !old || g.updated > old.updated) next.set(g.id, g)
      }
      for (const [id, g] of next) {
        const old = now.get(id)
        if (wished(g) || wished(old)) out.wishes += g.updated !== old?.updated ? 1 : 0
        if (!alive(g)) out.removed += alive(old) ? 1 : 0
        else if (!alive(old)) out.added++
        else if (g !== old && g.updated !== old!.updated) out.changed++
        else out.kept++
      }
      for (const [id, g] of now)
        if (!next.has(id)) {
          if (alive(g)) out.removed++
          if (wished(g)) out.wishes++
        }
      if (how === 'replace') await Promise.all([db.garments.clear(), db.tags.clear()])
      const mine = new Map((await db.outfits.toArray()).map((o) => [o.id, o]))
      if (how === 'replace') await db.outfits.clear()
      const theirs = b.outfits.filter((o) => how === 'replace' || !mine.has(o.id) || o.updated > mine.get(o.id)!.updated)
      await db.outfits.bulkPut(theirs)
      out.outfits = theirs.filter((o) => mine.get(o.id)?.updated !== o.updated && !(o.deleted && mine.get(o.id)?.deleted !== null)).length
      if (how === 'replace') out.outfits += [...mine.values()].filter((o) => !o.deleted && !theirs.some((t) => t.id === o.id)).length
      const diary = new Map((await db.worn.toArray()).map((w) => [w.id, w]))
      if (how === 'replace') await db.worn.clear()
      const days = b.worn.filter((w) => how === 'replace' || !diary.has(w.id) || w.updated > diary.get(w.id)!.updated)
      await db.worn.bulkPut(days)
      out.diary = days.filter((w) => diary.get(w.id)?.updated !== w.updated && !(w.deleted && diary.get(w.id)?.deleted !== null)).length
      if (how === 'replace') out.diary += [...diary.values()].filter((w) => !w.deleted && !days.some((d) => d.id === w.id)).length
      const planned = new Map((await db.trips.toArray()).map((t) => [t.id, t]))
      if (how === 'replace') await db.trips.clear()
      const trips = b.trips.filter((t) => how === 'replace' || !planned.has(t.id) || t.updated > planned.get(t.id)!.updated)
      await db.trips.bulkPut(trips)
      out.trips = trips.filter((t) => planned.get(t.id)?.updated !== t.updated && !(t.deleted && planned.get(t.id)?.deleted !== null)).length
      if (how === 'replace') out.trips += [...planned.values()].filter((t) => !t.deleted && !trips.some((x) => x.id === t.id)).length
      if (how === 'replace') await db.apart.clear()
      const pairs = new Map((await db.apart.toArray()).map((p) => [p.id, p.updated]))
      await db.apart.bulkPut(b.apart.filter((p) => p.updated > (pairs.get(p.id) ?? 0)))
      const me = await db.profile.get('me')
      if (b.profile !== undefined && (how === 'replace' || (b.profile?.updated ?? 0) > (me?.updated ?? 0)) && b.profile?.updated !== me?.updated) {
        await (b.profile ? db.profile.put(b.profile) : db.profile.delete('me'))
        out.profile = true
      }
      const known = new Set(await db.tags.toCollection().primaryKeys())
      await db.tags.bulkPut(b.tags.filter((t) => !known.has(t.key)))
      await db.garments.bulkPut([...next.values()])
      await sweep()
      return out
    })
  } catch (e) {
    await db.transaction('rw', db.garments, db.images, db.batches, db.worn, sweep).catch(() => {})
    throw e
  }
}

/** Removes pictures that no garment and no day uses, and no photo that still waits to become a garment. */
async function sweep() {
  const waiting = (await db.batches.toArray()).flatMap(picturesOf)
  const used = new Set([...(await db.garments.toArray()).flatMap(imageIds), ...(await db.worn.toArray()).flatMap(dayImages), ...waiting])
  const unused = (await db.images.toCollection().primaryKeys()).filter((id) => !used.has(id))
  await db.images.bulkDelete(unused)
}

// --- Handing the file over ------------------------------------------------------------------------

type SavePicker = (o: object) => Promise<{
  createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }>
  getFile: () => Promise<File>
}>

/**
 * Lets the owner choose where the file goes, where the browser allows it. Otherwise answers with the
 * file, to be shared or downloaded. The place is asked for first, as that must follow a tap at once.
 */
export async function exportBackup(onProgress: (text: string) => void): Promise<File | null> {
  const name = backupName()
  const pick = (window as { showSaveFilePicker?: SavePicker }).showSaveFilePicker
  if (pick) {
    const handle = await pick.call(window, { suggestedName: name, types: [{ description: 'Wardrobe backup', accept: { 'application/zip': ['.zip'] } }] })
    const zip = await makeBackup(onProgress)
    onProgress('Saving')
    const out = await handle.createWritable()
    await out.write(zip)
    await out.close()
    if ((await handle.getFile()).size !== zip.size) throw new Error('The backup was not saved completely. Try another place.')
    await noteBackup()
    return null
  }
  return new File([await makeBackup(onProgress)], name, { type: 'application/zip' })
}

export async function handOver(file: File): Promise<void> {
  if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] })
  else {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
  }
  await noteBackup()
}

const DAY = 86_400_000
/** Why it is time for a backup, or null. */
export async function backupDue(): Promise<string | null> {
  const { last, items, added } = await countForBackup()
  if (!items) return null
  if (!last) return items >= 10 ? 'Your wardrobe has no backup yet.' : null
  if (added >= 10) return `${added} items are not in your last backup.`
  const days = Math.floor((Date.now() - last) / DAY)
  return days >= 30 ? `Your last backup is ${days} days old.` : null
}
