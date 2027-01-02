import { useEffect, useState } from 'react'
import { db } from './db'
import { isOver, slotOf, type Slot } from './match'
import { COLOURS, cover, title, type Colour, type Garment, type Picture } from './model'
import { Photo } from './ui'

// --- Pictures without the empty space around them -----------------------------------------------

const cuts = new Map<string, Promise<string | null>>()

/** Makes the white around an item see-through, from the edges inwards. White inside the item stays. */
function clearGround(c: CanvasRenderingContext2D, w: number, h: number) {
  const picture = c.getImageData(0, 0, w, h)
  const { data } = picture
  const next: number[] = []
  const look = (p: number) => {
    const i = p * 4
    if (data[i + 3] && data[i] > 244 && data[i + 1] > 244 && data[i + 2] > 244) {
      data[i + 3] = 0
      next.push(p)
    }
  }
  for (let x = 0; x < w; x++) (look(x), look((h - 1) * w + x))
  for (let y = 0; y < h; y++) (look(y * w), look(y * w + w - 1))
  while (next.length) {
    const p = next.pop()!
    const x = p % w
    if (x > 0) look(p - 1)
    if (x < w - 1) look(p + 1)
    if (p >= w) look(p - w)
    if (p < w * (h - 1)) look(p + w)
  }
  c.putImageData(picture, 0, 0)
}

/**
 * A flat-lay cut to the item itself, so that pieces can lie close together. The white that is left does no harm on
 * white. Only what lies on top of another item needs it gone.
 */
function cut(id: string, clear: boolean): Promise<string | null> {
  const name = clear ? `${id}*` : id
  const known = cuts.get(name)
  if (known) return known
  const made = (async () => {
    const row = await db.images.get(id)
    if (!row) return null
    const picture = await createImageBitmap(row.blob)
    const { width: w, height: h } = picture
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const c = canvas.getContext('2d', { willReadFrequently: true })!
    c.drawImage(picture, 0, 0)
    const { data } = c.getImageData(0, 0, w, h)
    const rows = new Uint16Array(h)
    const cols = new Uint16Array(w)
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i += 4)
        if (data[i] < 248 || data[i + 1] < 248 || data[i + 2] < 248) {
          rows[y]++
          cols[x]++
        }
    // A few stray dots are not the item.
    const from = (n: Uint16Array) => n.findIndex((v) => v > 2)
    const to = (n: Uint16Array) => n.findLastIndex((v) => v > 2)
    const [left, right, top, bottom] = [from(cols), to(cols), from(rows), to(rows)]
    const [cw, ch] = [right - left + 1, bottom - top + 1]
    if (left < 0 || top < 0 || cw * ch < w * h * 0.03) return URL.createObjectURL(row.blob)
    const small = Object.assign(document.createElement('canvas'), { width: cw, height: ch })
    const s = small.getContext('2d')!
    s.drawImage(picture, left, top, cw, ch, 0, 0, cw, ch)
    picture.close()
    if (clear) clearGround(s, cw, ch)
    const blob = await new Promise<Blob | null>((r) => small.toBlob(r, clear ? 'image/png' : 'image/jpeg', 0.92))
    return URL.createObjectURL(blob ?? row.blob)
  })().catch(() => null)
  cuts.set(name, made)
  return made
}

/** The picture that shows an item best beside others: a flat-lay of its front, or else its cover */
export const best = (g: Garment): { picture: Picture; flat: boolean } => {
  const flats = g.pictures.filter((p) => p.flat)
  const flat = flats.find((p) => p.view === 'front') ?? flats[0]
  return flat ? { picture: flat, flat: true } : { picture: cover(g), flat: false }
}

/** One item, as large as its place allows */
export function Piece({ g, over = false }: { g: Garment; over?: boolean }) {
  const { picture, flat } = best(g)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!flat) return
    let gone = false
    cut(picture.thumb, over).then((u) => gone || setUrl(u))
    return () => {
      gone = true
    }
  }, [picture.thumb, flat, over])
  if (!flat) return <span className="piece photo-piece">{picture && <Photo thumb id={picture.thumb} alt="" />}</span>
  return <span className="piece">{url && <img src={url} alt="" draggable={false} />}</span>
}

// --- A board: items laid out together -----------------------------------------------------------

/** left, top, width and height in percent. Large pieces first, small ones over them. */
type Spot = [number, number, number, number]
function regions(all: Slot[]): Partial<Record<Slot, Spot>> {
  const slots = [...new Set(all)]
  const many = (s: Slot) => all.filter((x) => x === s).length
  const has = (s: Slot) => slots.includes(s)
  const big = (['outer', 'top', 'piece', 'bottom'] as Slot[]).filter(has)
  // Outfits made by hand can be anything: one item, only small ones, or a dress over trousers.
  if (slots.length === 1) return { [slots[0]]: all.length === 1 ? [12, 10, 76, 80] : [4, 6, 92, 88] }
  if (!big.length) {
    const cells: Spot[] = slots.length === 2 ? [[4, 20, 45, 60], [51, 20, 45, 60]] : [[4, 5, 45, 44], [51, 5, 45, 44], [27, 52, 46, 44]]
    return Object.fromEntries(slots.map((s, i) => [s, cells[i]]))
  }
  // More than the usual: large pieces next to each other, and all small ones in rows below
  if (['piece', 'bottom', 'shoes', 'bag'].some((s) => many(s as Slot) > 1) || many('top') > 2 || many('outer') > 2 || many('extra') > 2) {
    const width = 94 / big.length
    const low = (['shoes', 'bag', 'extra'] as Slot[]).filter(has)
    const share = 94 / Math.max(1, low.reduce((n, s) => n + Math.min(2, many(s)), 0))
    let left = 3
    return {
      ...Object.fromEntries(big.map((s, i) => [s, [3 + i * width, 3, width - 2, low.length ? 60 : 92]])),
      ...Object.fromEntries(low.map((s) => { const w = share * Math.min(2, many(s)); left += w; return [s, [left - w, 66, w - 2, 31]] })),
    }
  }
  if (big.length === 1 && has('outer')) return { outer: [16, 4, 68, 60], shoes: [5, 70, 34, 26], bag: [41, 68, 24, 29], extra: [70, 70, 24, 24] }
  if (has('piece') && (has('top') || has('bottom'))) {
    const width = 94 / big.length
    return { ...Object.fromEntries(big.map((s, i) => [s, [3 + i * width, 4, width - 2, 62]])), shoes: [5, 70, 34, 26], bag: [41, 68, 24, 29], extra: [70, 70, 24, 24] }
  }
  const low: Partial<Record<Slot, Spot>> = has('bag')
    ? { bag: [4, 56, 25, 38], shoes: [30, 77, has('outer') ? 20 : 24, 19] }
    : { shoes: [6, 71, has('outer') ? 34 : 38, 25] }
  if (has('piece'))
    return has('outer')
      ? { outer: [3, 3, 48, 46], piece: [52, 4, 45, 72], ...low, extra: [58, 79, 24, 17] }
      : { piece: has('bag') || has('extra') ? [44, 4, 52, 92] : [34, 4, 60, 92], bag: [5, 8, 34, 36], extra: has('bag') ? [9, 50, 26, 18] : [8, 14, 30, 26], shoes: [5, 72, 36, 24] }
  if (!has('bottom')) return { outer: [3, 3, 48, 46], top: has('outer') ? [51, 4, 46, 46] : [16, 5, 68, 58], ...low, extra: [68, 68, 24, 24] }
  if (!has('top')) return { outer: [3, 3, 48, 46], bottom: [48, has('outer') ? 24 : 6, 44, has('outer') ? 72 : 90], ...low, extra: [8, 10, 26, 24] }
  return has('outer')
    ? { outer: [3, 3, 48, 46], top: [51, 3, 46, 43], bottom: [51, 47, 30, 50], ...low, extra: many('extra') > 1 ? [81, 47, 17, 50] : [82, 54, 16, 26] }
    : { top: [4, 4, 55, 49], bottom: [59, 24, 38, 73], ...low, extra: has('bag') ? [31, 54, 26, 21] : many('extra') > 1 ? [8, 54, 46, 16] : [14, 54, 26, 16] } // not top right, where a card has its heart
}
/** Shares a region between several items of one kind. Two layers overlap, with the one that is worn over the other in front. */
function share([l, t, w, h]: Spot, n: number, layered: boolean): Spot[] {
  if (n === 1) return [[l, t, w, h]]
  if (layered && n === 2) return [[l, t, w * 0.7, h * 0.74], [l + w * 0.3, t + h * 0.26, w * 0.7, h * 0.74]]
  const across = n > 2 ? Math.ceil(Math.sqrt(n * (w / (h * 1.12)))) : w > h * 1.12 ? 2 : 1
  const cols = Math.max(1, Math.min(n, across))
  const rows = Math.ceil(n / cols)
  return Array.from({ length: n }, (_, i) => [l + ((i % cols) * w) / cols, t + (Math.floor(i / cols) * h) / rows, w / cols - 1, h / rows - 1])
}
const LAYERS: Slot[] = ['bottom', 'piece', 'outer', 'top', 'bag', 'shoes', 'extra']

export function Board({ items, fixed, onSwap, onSee, fresh }: { items: Garment[]; fixed?: string | string[]; onSwap?: (g: Garment) => void; onSee?: (g: Garment) => void; fresh?: string }) {
  const tap = onSwap ?? onSee
  const at = regions(items.map((g) => slotOf(g)!))
  return (
    <span className="board">
      {LAYERS.flatMap((s) => {
        const region = at[s]
        if (!region) return []
        const layered = s === 'top' || s === 'outer'
        const kind = items.filter((x) => slotOf(x) === s).sort((a, b) => (layered ? Number(isOver(a)) - Number(isOver(b)) : 0))
        const places = share(region, kind.length, layered)
        return kind.map((g, i) => {
          const [left, top, width, height] = places[i]
          const style = { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }
          const over = layered && kind.length === 2 && i === 1
          const look = `spot${over ? ' over' : ''}${g.id === fresh ? ' pop' : ''}`
          return tap && !(Array.isArray(fixed) ? fixed.includes(g.id) : g.id === fixed) ? (
            <button key={g.id} type="button" className={look} data-slot={s} style={style} aria-label={`${onSwap ? 'Swap' : 'See'} ${title(g)}`} onClick={() => tap(g)}>
              <Piece g={g} over={over} />
              {onSwap && (
                <i>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 9h14l-4-4M20 15H6l4 4" />
                  </svg>
                </i>
              )}
            </button>
          ) : (
            <span key={g.id} className={look} style={style}>
              <Piece g={g} over={over} />
            </span>
          )
        })
      })}
    </span>
  )
}

const plainHex = (c: Colour) => (COLOURS[c][1].startsWith('#') ? COLOURS[c][1] : '#c3c8ce')
const CALM: Colour[] = ['black', 'white', 'cream', 'grey', 'beige', 'brown', 'navy', 'metallic']

/** A soft ground in the colour that stands out */
export function tint(items: Garment[]) {
  const colours = items.flatMap((g) => g.colours[0] ?? [])
  const c = colours.find((x) => !CALM.includes(x)) ?? colours.find((x) => x !== 'white' && x !== 'black') ?? 'grey'
  const hex = plainHex(c)
  return { background: `light-dark(color-mix(in srgb, ${hex} 27%, #fff), color-mix(in srgb, ${hex} 27%, #11151c))` }
}

export const Dots = ({ items }: { items: Garment[] }) => (
  <span className="palette" aria-hidden="true">
    {items.flatMap((g) => (g.colours[0] ? [<i key={g.id} style={{ background: COLOURS[g.colours[0]][1] }} />] : []))}
  </span>
)
