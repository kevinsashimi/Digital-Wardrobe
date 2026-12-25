import Dexie, { type Table } from 'dexie'
import type { Garment, Picture, StoredImage } from './model'
import { makePicture, type Rendered } from './images'
import { inTime } from './time'

// The test and real versions share one web address, so each needs its own database name.
class WardrobeDB extends Dexie {
  garments!: Table<Garment, string>
  images!: Table<StoredImage, string>

  constructor() {
    super(__CHANNEL__ === 'real' ? 'digital-wardrobe' : 'digital-wardrobe-test')
    // Never edit a published version. Add version(2) with an upgrade that converts existing records.
    this.version(1).stores({ garments: 'id, category, updated', images: 'id' })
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

const drop = (p: Picture | null) => (p ? db.images.bulkDelete([p.full, p.thumb]) : Promise.resolve())

export async function addGarment(photo: Blob): Promise<string> {
  const made = await inTime(makePicture(photo), 40_000, 'preparing the picture')
  const now = Date.now()
  const id = crypto.randomUUID()
  await inBoth(async () => {
    await db.garments.add({
      id,
      name: '',
      category: null,
      colours: [],
      pattern: null,
      warmth: null,
      occasions: [],
      rain: false,
      original: await save(made),
      flatlay: null,
      pending: null,
      archived: false,
      created: now,
      updated: now,
      deleted: null,
    })
  })
  return id
}

export type Editable = Partial<
  Pick<Garment, 'name' | 'category' | 'colours' | 'pattern' | 'warmth' | 'occasions' | 'rain' | 'archived'>
>
export const editGarment = (id: string, change: Editable) =>
  db.garments.update(id, { ...change, updated: Date.now() })

/** Holds an imported flat-lay next to the original until the owner decides. */
export async function proposeFlatlay(id: string, file: Blob) {
  const made = await inTime(makePicture(file), 40_000, 'preparing the picture')
  await inBoth(async () => {
    const g = await db.garments.get(id)
    if (!g || g.deleted) throw new Error('That garment no longer exists.')
    await drop(g.pending)
    await db.garments.update(id, { pending: await save(made), updated: Date.now() })
  })
}

export const decideFlatlay = (id: string, accept: boolean) =>
  inBoth(async () => {
    const g = await db.garments.get(id)
    if (!g?.pending) return
    await drop(accept ? g.flatlay : g.pending)
    await db.garments.update(id, {
      flatlay: accept ? g.pending : g.flatlay,
      pending: null,
      updated: Date.now(),
    })
  })

export const removeFlatlay = (id: string) =>
  inBoth(async () => {
    const g = await db.garments.get(id)
    if (!g) return
    await drop(g.flatlay)
    await db.garments.update(id, { flatlay: null, updated: Date.now() })
  })

export const deleteGarment = (id: string) =>
  inBoth(async () => {
    const g = await db.garments.get(id)
    if (!g) return
    await Promise.all([drop(g.original), drop(g.flatlay), drop(g.pending)])
    const now = Date.now()
    await db.garments.update(id, { flatlay: null, pending: null, deleted: now, updated: now })
  })

export const liveGarments = () => db.garments.filter((g) => !g.deleted).toArray()
