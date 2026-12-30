// A wardrobe of invented clothes for the test app, to try things out. The real app does not have it.
import { db } from './db'
import { inTime } from './time'
import { tagKey, type Garment } from './model'
import { openZip } from './zip'

const START = 'sample-'
/** Samples can be told by their id, so they never mix with the owner's own items. */
export const isSample = (id: string) => id.startsWith(START)
const SAMPLE_TAG = 'Sample'
/** How many there are in samples/sample-wardrobe.zip */
export const SAMPLES = 204

type Sample = Pick<Garment, 'id' | 'name' | 'category' | 'type' | 'colours' | 'pattern' | 'material' | 'warmth' | 'occasions' | 'rain' | 'condition' | 'tags'>

/** Adds those that were never here. With none left in the wardrobe, it adds all of them. */
export async function addSamples(onProgress: (text: string) => void): Promise<void> {
  onProgress('Downloading')
  let file: Blob
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}sample-wardrobe.zip`, { cache: 'no-cache' })
    if (!res.ok) throw new Error()
    file = await res.blob()
  } catch {
    throw new Error('The sample items could not be downloaded. Check your connection and try again.')
  }
  const zip = await openZip(file)
  const list: Sample[] = JSON.parse(new TextDecoder().decode(await zip.get('items.json')!.read()))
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

/** Takes them out as if they had never been there. Outfits made only of samples go too. */
export const removeSamples = () =>
  inTime(
    Promise.resolve(
      db.transaction('rw', [db.garments, db.images, db.outfits, db.tags, db.apart, db.worn], async () => {
        const samples = await db.garments.filter((g) => isSample(g.id)).toArray()
        await db.images.bulkDelete(samples.flatMap((g) => [...g.pictures, ...g.pending].flatMap((p) => [p.full, p.thumb])))
        await db.images.where('id').startsWith(START).delete()
        await db.garments.bulkDelete(samples.map((g) => g.id))
        await db.tags.delete(tagKey(SAMPLE_TAG))
        await db.apart.filter((p) => p.id.split(' ').some(isSample)).delete()
        for (const w of await db.worn.toArray()) {
          const items = w.items.filter((id) => !isSample(id))
          if (items.length === w.items.length) continue
          if (items.length) await db.worn.update(w.id, { items, updated: Date.now() })
          else await db.worn.delete(w.id)
        }
        for (const o of await db.outfits.toArray()) {
          const items = o.items.filter((id) => !isSample(id))
          if (items.length === o.items.length) continue
          if (items.length) await db.outfits.update(o.id, { items, updated: Date.now() })
          else await db.outfits.delete(o.id)
        }
      }),
    ),
    60_000,
    'saving',
  )

/** How many outfits would go with the samples */
export const sampleOutfits = async () => (await db.outfits.toArray()).filter((o) => !o.deleted && o.items.length > 0 && o.items.every(isSample)).length
