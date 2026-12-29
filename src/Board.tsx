import { useEffect, useState } from 'react'
import { db } from './db'
import { slotOf, type Slot } from './match'
import { COLOURS, cover, title, type Colour, type Garment, type Picture } from './model'
import { Photo } from './ui'

// --- Pictures without the empty space around them -----------------------------------------------

const cuts = new Map<string, Promise<string | null>>()

/** A flat-lay cut to the item itself, so that pieces can lie close together. The white that is left does no harm on white. */
function cut(id: string): Promise<string | null> {
  const known = cuts.get(id)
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
    small.getContext('2d')!.drawImage(picture, left, top, cw, ch, 0, 0, cw, ch)
    picture.close()
    const blob = await new Promise<Blob | null>((r) => small.toBlob(r, 'image/jpeg', 0.92))
    return URL.createObjectURL(blob ?? row.blob)
  })().catch(() => null)
  cuts.set(id, made)
  return made
}

/** The picture that shows an item best beside others: a flat-lay of its front, or else its cover */
const best = (g: Garment): { picture: Picture; flat: boolean } => {
  const flats = g.pictures.filter((p) => p.flat)
  const flat = flats.find((p) => p.view === 'front') ?? flats[0]
  return flat ? { picture: flat, flat: true } : { picture: cover(g), flat: false }
}

/** One item, as large as its place allows */
export function Piece({ g }: { g: Garment }) {
  const { picture, flat } = best(g)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!flat) return
    let gone = false
    cut(picture.thumb).then((u) => gone || setUrl(u))
    return () => {
      gone = true
    }
  }, [picture.thumb, flat])
  if (!flat) return <span className="piece photo-piece">{picture && <Photo thumb id={picture.thumb} alt="" />}</span>
  return <span className="piece">{url && <img src={url} alt="" draggable={false} />}</span>
}

// --- A board: items laid out together -----------------------------------------------------------

/** left, top, width and height in percent. Large pieces first, small ones over them. */
type Spot = [number, number, number, number]
function spots(slots: Slot[]): Partial<Record<Slot, Spot>> {
  const has = (s: Slot) => slots.includes(s)
  const big = (['outer', 'top', 'piece', 'bottom'] as Slot[]).filter(has)
  // Outfits made by hand can be anything: one item, only small ones, or a dress over trousers.
  if (slots.length === 1) return { [slots[0]]: [12, 10, 76, 80] }
  if (!big.length) {
    const cells: Spot[] = slots.length === 2 ? [[4, 20, 45, 60], [51, 20, 45, 60]] : [[4, 5, 45, 44], [51, 5, 45, 44], [27, 52, 46, 44]]
    return Object.fromEntries(slots.map((s, i) => [s, cells[i]]))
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
    ? { outer: [3, 3, 48, 46], top: [51, 3, 46, 43], bottom: [51, 47, 30, 50], ...low, extra: [82, 54, 16, 26] }
    : { top: [4, 4, 55, 49], bottom: [59, 24, 38, 73], ...low, extra: [71, 4, 24, 17] }
}
const LAYERS: Slot[] = ['bottom', 'piece', 'outer', 'top', 'bag', 'shoes', 'extra']

export function Board({ items, fixed, onSwap, fresh }: { items: Garment[]; fixed?: string; onSwap?: (g: Garment) => void; fresh?: string }) {
  const slots = items.map((g) => slotOf(g)!)
  const at = spots(slots)
  return (
    <span className="board">
      {LAYERS.flatMap((s) => {
        const g = items.find((x) => slotOf(x) === s)
        const spot = at[s]
        if (!g || !spot) return []
        const style = { left: `${spot[0]}%`, top: `${spot[1]}%`, width: `${spot[2]}%`, height: `${spot[3]}%` }
        return onSwap && g.id !== fixed ? (
          <button key={g.id} type="button" className={g.id === fresh ? 'spot pop' : 'spot'} data-slot={s} style={style} aria-label={`Swap ${title(g)}`} onClick={() => onSwap(g)}>
            <Piece g={g} />
            <i>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 9h14l-4-4M20 15H6l4 4" />
              </svg>
            </i>
          </button>
        ) : (
          <span key={g.id} className="spot" style={style}>
            <Piece g={g} />
          </span>
        )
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
