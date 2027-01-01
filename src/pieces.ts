// Things in a photo, each cut out of it with what belongs to it, ready to become items
import type { Chosen } from './db'
import { cutOut } from './images'
import { together, type FoundItem } from './model'

/** `cuts` are the parts of the photo that are there already, in the order of the items. */
export async function piecesOf(whole: Blob, items: FoundItem[], order: number[], withIt: (n: number) => number[], cuts: Blob[] = []): Promise<Chosen[]> {
  const around = (ns: number[]) => {
    const side = (k: number, pick: (...of: number[]) => number) => pick(...ns.map((n) => items[n].box[k]))
    return [side(0, Math.min), side(1, Math.min), side(2, Math.max), side(3, Math.max)] as FoundItem['box']
  }
  const missing = order.filter((n) => withIt(n).length || !cuts[n])
  const made = missing.length ? await cutOut(whole, missing.map((n) => around([n, ...withIt(n)]))) : []
  return order.map((n) => ({
    item: items[n],
    only: together([n, ...withIt(n)].map((i) => items[i].name)),
    cut: made[missing.indexOf(n)] ?? cuts[n],
  }))
}
