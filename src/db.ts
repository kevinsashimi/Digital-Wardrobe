import Dexie, { type Table } from 'dexie'
import { DETAILS, MAX_PHOTOS, pictureCount, type Detail, type Garment, type Job, type JobKind, type PhotoKind, type Picture, type StoredImage } from './model'
import { evenMargins, makePicture, type Rendered } from './images'
import { inTime } from './time'

// The test and real versions share one web address, so each needs its own database name.
class WardrobeDB extends Dexie {
  garments!: Table<Garment, string>
  images!: Table<StoredImage, string>
  /** Settings for this device only, the AI key included. Never part of a backup. */
  device!: Table<{ id: string; value: unknown }, string>

  constructor() {
    super(__CHANNEL__ === 'real' ? 'digital-wardrobe' : 'digital-wardrobe-test')
    // Never edit a published version. Add another, with an upgrade that converts existing records.
    this.version(1).stores({ garments: 'id, category, updated', images: 'id' })
    this.version(2)
      .stores({ device: 'id' })
      .upgrade((t) =>
        t.table('garments').toCollection().modify((g: Garment) => {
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
    // An item can have several photos. The one it had becomes its front view.
    this.version(5).upgrade((t) =>
      t.table('garments').toCollection().modify((g: Garment & { original?: Picture }) => {
        g.photos = g.original ? [{ ...g.original, kind: 'front' }] : []
        delete g.original
      }),
    )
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

const queued = (ask: JobKind[], kind: JobKind): Job | null => (ask.includes(kind) ? { state: 'queued' } : null)

/** Saves the photo first. Anything asked of the AI is done later, when there is a connection. */
export async function addGarment(photo: Blob, ask: JobKind[] = []): Promise<string> {
  const made = await inTime(makePicture(photo), 40_000, 'preparing the picture')
  const now = Date.now()
  const id = crypto.randomUUID()
  await inBoth(async () => {
    await db.garments.add({
      id,
      name: '',
      brand: '',
      category: null,
      colours: [],
      pattern: null,
      warmth: null,
      occasions: [],
      rain: false,
      photos: [{ ...(await save(made)), kind: 'front' }],
      flatlay: null,
      pending: null,
      jobs: { details: queued(ask, 'details'), flatlay: queued(ask, 'flatlay') },
      edited: [],
      favourite: false,
      created: now,
      updated: now,
      deleted: null,
    })
  })
  return id
}

export type Editable = Partial<Pick<Garment, Detail | 'brand' | 'favourite'>>
const change = (id: string, work: (g: Garment) => void) =>
  db.garments.where('id').equals(id).modify((g) => {
    if (g.deleted) return
    work(g)
    g.updated = Date.now()
  })

export const editGarment = (id: string, edit: Editable) =>
  change(id, (g) => {
    Object.assign(g, edit)
    g.edited = [...new Set([...g.edited, ...DETAILS.filter((d) => d in edit)])]
  })

/** Fills in what the AI saw, except anything the owner has set. */
export const fillIn = (id: string, seen: Partial<Pick<Garment, Detail>>) =>
  change(id, (g) => {
    for (const d of DETAILS) if (d in seen && !g.edited.includes(d)) Object.assign(g, { [d]: seen[d] })
    g.jobs.details = null
  })

export const setJob = (id: string, kind: JobKind, job: Job | null) =>
  change(id, (g) => {
    g.jobs[kind] = job
  })

/** Holds an imported flat-lay next to the photo until the owner decides. */
export async function proposeFlatlay(id: string, file: Blob) {
  const made = await inTime(evenMargins(file).then(makePicture), 40_000, 'preparing the picture')
  await inBoth(async () => {
    const g = await db.garments.get(id)
    if (!g || g.deleted) throw new Error('That garment no longer exists.')
    await drop(g.pending)
    await db.garments.update(id, { pending: await save(made), 'jobs.flatlay': null, updated: Date.now() })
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
    if (!g || pictureCount(g) === 1) return
    await drop(g.flatlay)
    await db.garments.update(id, { flatlay: null, updated: Date.now() })
  })

export async function addPhoto(id: string, file: Blob, kind: PhotoKind) {
  const made = await inTime(makePicture(file), 40_000, 'preparing the picture')
  await inBoth(async () => {
    const g = await db.garments.get(id)
    if (!g || g.deleted) throw new Error('That garment no longer exists.')
    if (g.photos.length >= MAX_PHOTOS) throw new Error(`An item can have ${MAX_PHOTOS} photos.`)
    const order: PhotoKind[] = ['front', 'back', 'worn', 'other']
    const photos = [...g.photos, { ...(await save(made)), kind }].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
    await db.garments.update(id, { photos, updated: Date.now() })
  })
}

/** Does nothing if it would leave the item without a picture. */
export const removePhoto = (id: string, full: string) =>
  inBoth(async () => {
    const g = await db.garments.get(id)
    const gone = g?.photos.find((p) => p.full === full)
    if (!g || !gone || pictureCount(g) === 1) return
    await drop(gone)
    const jobs = { ...g.jobs }
    // Work that has not started yet can no longer be done without the front view.
    if (gone.kind === 'front') for (const k of ['details', 'flatlay'] as const) if (jobs[k]?.state !== 'working') jobs[k] = null
    await db.garments.update(id, { photos: g.photos.filter((p) => p !== gone), jobs, updated: Date.now() })
  })

export const deleteGarment = (id: string) =>
  inBoth(async () => {
    const g = await db.garments.get(id)
    if (!g) return
    await Promise.all([...g.photos.map(drop), drop(g.flatlay), drop(g.pending)])
    const now = Date.now()
    const jobs = { details: null, flatlay: null }
    await db.garments.update(id, { photos: [], flatlay: null, pending: null, jobs, deleted: now, updated: now })
  })

export const liveGarments = () => db.garments.filter((g) => !g.deleted).toArray()
