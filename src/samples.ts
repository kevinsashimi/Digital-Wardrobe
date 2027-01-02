// A wardrobe of invented clothes for the test app, to try things out. The real app does not have it.
import { db, myProfile } from './db'
import { inTime } from './time'
import { tagKey, type Garment } from './model'
import { isOnline } from './pretend'
import type { Profile } from './taste'
import { openZip } from './zip'

const START = 'sample-'
/** Samples can be told by their id, so they never mix with the owner's own items. */
export const isSample = (id: string) => id.startsWith(START)
const SAMPLE_TAG = 'Sample'
/** How many there are in samples/sample-wardrobe.zip */
export const SAMPLES = 204
/** Those that are left out for a gender in the profile */
const NOT_FOR: Record<NonNullable<Profile['gender']>, string[]> = {
  male: '04-01 04-02 04-03 04-04 04-05 04-06 05-08 07-07 07-08 07-09 07-10 07-11 07-12 08-01 08-02 08-03 08-04 08-05 08-06 10-12 11-01 11-02 11-03 11-04 11-05 11-06 11-07 11-08 11-09 11-10 11-11 14-03 14-04 16-08 16-09'.split(' '),
  female: '06-04 08-11 15-05 15-06 15-07 15-08'.split(' '),
}
export const samplesFor = (gender: Profile['gender']) => SAMPLES - (gender ? NOT_FOR[gender].length : 0)
/** For an id in the wardrobe */
export const sampleSuits = (id: string, gender: Profile['gender']) => !gender || !NOT_FOR[gender].includes(id.slice(START.length))

type Sample = Pick<Garment, 'id' | 'name' | 'category' | 'type' | 'colours' | 'pattern' | 'material' | 'warmth' | 'occasions' | 'rain' | 'condition' | 'tags'>

/** Adds those that were never here. With none left in the wardrobe, it adds all of them. */
export async function addSamples(onProgress: (text: string) => void): Promise<void> {
  onProgress('Downloading')
  let file: Blob
  try {
    if (!isOnline()) throw new Error()
    const res = await fetch(`${import.meta.env.BASE_URL}sample-wardrobe.zip`, { cache: 'no-cache' })
    if (!res.ok) throw new Error()
    file = await res.blob()
  } catch {
    throw new Error('The sample items could not be downloaded. Check your connection and try again.')
  }
  const zip = await openZip(file)
  const { gender } = await myProfile()
  const list = (JSON.parse(new TextDecoder().decode(await zip.get('items.json')!.read())) as Sample[]).filter((s) => sampleSuits(START + s.id, gender))
  const known = await db.garments.filter((g) => isSample(g.id)).toArray()
  const had = new Set(known.some((g) => !g.deleted) ? known.map((g) => g.id) : [])
  const images: { id: string; blob: Blob }[] = []
  for (const [i, s] of list.entries()) {
    if (had.has(START + s.id)) continue
    if (i % 12 === 0) onProgress(`Adding ${i + 1} of ${list.length}`)
    images.push({ id: START + s.id, blob: new Blob([await zip.get(`${s.id}.jpg`)!.read()], { type: 'image/jpeg' }) })
  }
  const now = Date.now()
  const garments = list.map((s, i): Garment => {
    const id = START + s.id
    return {
      ...s,
      id,
      brand: '',
      tags: [...s.tags, SAMPLE_TAG],
      // A flat-lay without a photo: the AI has nothing to look at, so samples never use the allowance.
      pictures: [{ full: id, thumb: id, flat: true, view: 'front', of: null, mine: false, job: null }],
      pending: [],
      arranged: false,
      asked: true,
      edited: [],
      favourite: false,
      // Older than anything else, so that the owner's own items stay on top
      created: 1_000_000 - i,
      updated: now,
      deleted: null,
    }
  })
  await inTime(
    Promise.resolve(
      db.transaction('rw', db.garments, db.images, async () => {
        await db.images.bulkPut(images)
        await db.garments.bulkPut(garments.filter((g) => !had.has(g.id)))
      }),
    ),
    60_000,
    'saving',
  )
}

/** Takes them out as if they had never been there, or only some of them. Outfits made only of those go too. */
export const removeSamples = (gone: (id: string) => boolean = isSample) =>
  inTime(
    Promise.resolve(
      db.transaction('rw', [db.garments, db.images, db.outfits, db.tags, db.apart, db.worn, db.trips], async () => {
        const samples = await db.garments.filter((g) => isSample(g.id) && gone(g.id)).toArray()
        await db.images.bulkDelete(samples.flatMap((g) => [...[...g.pictures, ...g.pending].flatMap((p) => [p.full, p.thumb]), ...(g.trace ? [g.trace.id] : [])]))
        const all = gone === isSample
        if (all) await db.images.where('id').startsWith(START).delete()
        await db.garments.bulkDelete(samples.map((g) => g.id))
        if (all) await db.tags.delete(tagKey(SAMPLE_TAG))
        await db.apart.filter((p) => p.id.split(' ').some(gone)).delete()
        for (const w of await db.worn.toArray()) {
          const items = w.items.filter((id) => !gone(id))
          if (items.length === w.items.length) continue
          if (items.length || w.photo) await db.worn.update(w.id, { items, updated: Date.now() })
          else await db.worn.delete(w.id)
        }
        for (const t of await db.trips.toArray()) {
          if (!t.looks.some((l) => l.items.some(gone))) continue
          const looks = t.looks.map((l) => ({ ...l, items: l.items.filter((id) => !gone(id)) })).filter((l) => l.items.length)
          await db.trips.update(t.id, { looks, packed: t.packed.filter((id) => !gone(id)), updated: Date.now() })
        }
        for (const o of await db.outfits.toArray()) {
          const items = o.items.filter((id) => !gone(id))
          if (items.length === o.items.length) continue
          if (items.length) await db.outfits.update(o.id, { items, updated: Date.now() })
          else await db.outfits.delete(o.id)
        }
      }),
    ),
    60_000,
    'saving',
  )

/** How many outfits would go with them */
export const sampleOutfits = async (gone: (id: string) => boolean = isSample) => (await db.outfits.toArray()).filter((o) => !o.deleted && o.items.length > 0 && o.items.every(gone)).length
