// Finds items that may be in the wardrobe twice. Works offline and changes nothing.
import { db } from './db'
import { tell, type Told } from './alike'
import { brandKey, pairId, photosOf, type Garment } from './model'

export interface Group extends Told {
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
    (!x || !y || x === y) &&
    // Not knowing one of them settles nothing.
    (!a.material || !b.material || a.material === b.material)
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

/**
 * Items that look alike. Pairs the owner has said are different no longer join each other, but a new item that is
 * like them brings them back, as it could be a duplicate of any. `hidden` are the groups that stay away.
 */
export async function findDuplicates(garments: Garment[], apart: Set<string>): Promise<{ found: Group[]; hidden: Group[] }> {
  const items = [...garments].sort((a, b) => a.created - b.created)
  await Promise.all(items.flatMap(photosOf).map((p) => shrink(p.thumb)))
  const pictures = (g: Garment) => photosOf(g).map((p) => tiny.get(p.thumb))
  const samePhoto = (a: Garment, b: Garment) => pictures(a).some((x) => pictures(b).some((y) => samePicture(x, y)))
  const look = (told: boolean, shown: Group[]) => {
    const pair = (alike: typeof sameDetails) => (a: Garment, b: Garment) => apart.has(pairId(a.id, b.id)) === told && alike(a, b)
    const groups: Group[] = []
    // Not shown a second time if they are together already
    const fresh = (g: Garment[]) => ![...shown, ...groups].some((x) => g.every((i) => x.items.includes(i)))
    for (const [same, alike] of [['photo', samePhoto], ['details', sameDetails]] as const)
      for (const alikes of group(items, pair(alike))) if (fresh(alikes)) groups.push({ same, items: alikes, ...tell(same, alikes, (a, b) => !told && apart.has(pairId(a.id, b.id))) })
    return groups
  }
  const found = look(false, [])
  // The likeliest first
  const LEVELS = ['photo', 'match', 'differ']
  found.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level))
  return { found, hidden: look(true, found) }
}
