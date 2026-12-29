// Finds items that may be in the wardrobe twice. Works offline and changes nothing.
import { db } from './db'
import { brandKey, photosOf, type Garment } from './model'

export interface Group {
  /** Why they are together */
  same: 'photo' | 'details'
  items: Garment[]
}

const SIZE = 16
/** A tiny version of each photo. The same photo stays nearly the same when it is compressed again; another shot does not. */
const tiny = new Map<string, Uint8ClampedArray | null>()

async function shrink(id: string) {
  if (tiny.has(id)) return
  try {
    const row = await db.images.get(id)
    if (!row) return
    const picture = await createImageBitmap(row.blob, { resizeWidth: SIZE, resizeHeight: SIZE, resizeQuality: 'high' })
    const canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE })
    const c = canvas.getContext('2d', { willReadFrequently: true })!
    c.drawImage(picture, 0, 0)
    picture.close()
    tiny.set(id, c.getImageData(0, 0, SIZE, SIZE).data)
  } catch {
    tiny.set(id, null) // a picture that cannot be read is not like any other
  }
}

function samePicture(a?: Uint8ClampedArray | null, b?: Uint8ClampedArray | null) {
  if (!a || !b) return false
  let sum = 0
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i])
    if (d > 28) return false
    sum += d
  }
  return sum / a.length < 2
}

function sameDetails(a: Garment, b: Garment) {
  if (!a.category || !a.type || a.type === 'other' || !a.pattern || !a.colours.length) return false
  const [x, y] = [brandKey(a.brand), brandKey(b.brand)]
  return (
    a.category === b.category &&
    a.type === b.type &&
    a.pattern === b.pattern &&
    [...a.colours].sort().join() === [...b.colours].sort().join() &&
    (!x || !y || x === y)
  )
}

/** Joins items that are alike, also through a third one. */
function group(items: Garment[], alike: (a: Garment, b: Garment) => boolean): Garment[][] {
  const left = [...items]
  const groups: Garment[][] = []
  while (left.length) {
    const found = [left.shift()!]
    for (const g of found)
      for (let i = left.length - 1; i >= 0; i--) if (alike(g, left[i])) found.push(...left.splice(i, 1))
    if (found.length > 1) groups.push(found.sort((a, b) => a.created - b.created))
  }
  return groups
}

export async function findDuplicates(garments: Garment[]): Promise<Group[]> {
  const items = [...garments].sort((a, b) => a.created - b.created)
  await Promise.all(items.flatMap(photosOf).map((p) => shrink(p.thumb)))
  const pictures = (g: Garment) => photosOf(g).map((p) => tiny.get(p.thumb))
  const photo = group(items, (a, b) => pictures(a).some((x) => pictures(b).some((y) => samePicture(x, y))))
  // Not shown a second time if the same photo already put them together
  const details = group(items, sameDetails).filter((d) => !photo.some((p) => d.every((g) => p.includes(g))))
  return [...photo.map((items): Group => ({ same: 'photo', items })), ...details.map((items): Group => ({ same: 'details', items }))]
}
