// Items without the white around them, to lie on a colour. Each is cut out once, and then kept on this device.
import { db } from './db'
import { cutOf, type Kind } from './cutout'
import type { Garment } from './model'

/** Raise this when the cutting gets better. */
const STORE = `wardrobe-cuts-4-${__CHANNEL__}`
const addressOf = (id: string, kind: Kind) => `/cut/${id}/${kind}`

export const kindOf = (g: Pick<Garment, 'category' | 'type'>): Kind =>
  g.category === 'bottoms' || g.category === 'onepieces' ? 'legs' : g.category === 'shoes' ? (g.type && g.type !== 'trainers' ? 'shoes' : 'trainers') : g.category === 'bags' ? 'bags' : g.category === 'accessories' ? 'things' : 'clothes'

/** A few work side by side, so that a page full of outfits is soon there. null if this browser cannot do that. */
let workers: Worker[] | null | undefined
let count = 0
const waiting = new Map<number, (cut: Blob | null | undefined) => void>()
function helpers(): Worker[] | null {
  if (workers !== undefined) return workers
  try {
    if (typeof OffscreenCanvas === 'undefined') throw new Error('not here')
    workers = Array.from({ length: Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) }, () => {
      const w = new Worker(new URL('./cutter.worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = (e: MessageEvent<{ n: number; cut?: Blob | null }>) => {
        waiting.get(e.data.n)?.(e.data.cut)
        waiting.delete(e.data.n)
      }
      w.onerror = () => {
        workers = null
        for (const done of waiting.values()) done(undefined)
        waiting.clear()
      }
      return w
    })
  } catch {
    workers = null
  }
  return workers
}
/** undefined if it could not be done there */
const beside = (blob: Blob, kind: Kind, most?: number) =>
  new Promise<Blob | null | undefined>((done) => {
    const all = helpers()
    if (!all) return done(undefined)
    const n = ++count
    waiting.set(n, done)
    all[n % all.length].postMessage({ n, blob, kind, most })
  })
const here = (blob: Blob, kind: Kind, most?: number) => cutOf(blob, kind, (width, height) => Object.assign(document.createElement('canvas'), { width, height }), most)

const cuts = new Map<string, Promise<string | null>>()
/** An address for the cut-out picture of an item, from its small flat-lay */
export function cut(id: string, kind: Kind): Promise<string | null> {
  const name = addressOf(id, kind)
  const known = cuts.get(name)
  if (known) return known
  const made = (async () => {
    const store = await globalThis.caches?.open(STORE).catch(() => undefined)
    const kept = await store?.match(name).catch(() => undefined)
    if (kept) return URL.createObjectURL(await kept.blob())
    const row = await db.images.get(id)
    if (!row) return null
    let found = await beside(row.blob, kind)
    if (found === undefined) found = await here(row.blob, kind)
    if (found) await store?.put(name, new Response(found)).catch(() => {})
    return URL.createObjectURL(found ?? row.blob)
  })().catch(() => null)
  cuts.set(name, made)
  return made
}

/** For the page of an item. These are not kept on the device, and only the last few in memory. */
const large = new Map<string, Promise<string | null>>()
export function cutLarge(id: string, kind: Kind): Promise<string | null> {
  const known = large.get(id)
  if (known) return known
  const made = (async () => {
    const row = await db.images.get(id)
    if (!row) return null
    let found = await beside(row.blob, kind, 1000)
    if (found === undefined) found = await here(row.blob, kind, 1000)
    return found ? URL.createObjectURL(found) : null
  })().catch(() => null)
  large.set(id, made)
  for (const [old, url] of large) {
    if (large.size <= 8) break
    large.delete(old)
    setTimeout(async () => URL.revokeObjectURL((await url) ?? ''), 5000)
  }
  return made
}

/** Gets all of them ready while the app is open, one after the other, so that nothing has to be waited for later. */
export async function prepareCuts(garments: Garment[], faceOf: (g: Garment) => { picture: { thumb: string }; flat: boolean }) {
  const store = await globalThis.caches?.open(STORE).catch(() => undefined)
  if (!store || !helpers()) return
  const kept = new Set((await store.keys()).map((r) => new URL(r.url).pathname))
  for (const g of garments) {
    if (g.deleted || !g.pictures.length) continue
    const { picture, flat } = faceOf(g)
    const name = addressOf(picture.thumb, kindOf(g))
    if (!flat || kept.has(name) || cuts.has(name)) continue
    while (document.visibilityState === 'hidden' || waiting.size) await new Promise((r) => setTimeout(r, 400))
    const row = await db.images.get(picture.thumb)
    const made = row && (await beside(row.blob, kindOf(g)))
    if (made) await store.put(name, new Response(made)).catch(() => {})
  }
}

/** Those of pictures that are gone */
export async function tidyCuts() {
  const store = await globalThis.caches?.open(STORE)
  const ids = new Set(await db.images.toCollection().primaryKeys())
  for (const r of (await store?.keys()) ?? []) if (!ids.has(new URL(r.url).pathname.split('/')[2])) await store.delete(r)
  for (const name of (await globalThis.caches?.keys()) ?? []) if (/^wardrobe-cuts-/.test(name) && name.endsWith(`-${__CHANNEL__}`) && name !== STORE) await caches.delete(name)
}
