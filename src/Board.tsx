import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cut, cutLarge, kindOf } from './cuts'
import { isOver, slotOf, type Slot } from './match'
import { COLOURS, cover, title, type Colour, type Garment, type Picture } from './model'
import { Photo } from './ui'

/** The picture that shows an item best beside others: a flat-lay of its front, or else its cover */
export const best = (g: Garment): { picture: Picture; flat: boolean } => {
  const flats = g.pictures.filter((p) => p.flat)
  const flat = flats.find((p) => p.view === 'front') ?? flats[0]
  return flat ? { picture: flat, flat: true } : { picture: cover(g), flat: false }
}

/** A flat-lay without its ground */
export function Cutout({ g, picture, alt = '', large = false }: { g: Garment; picture: Picture; alt?: string; /** For the page of an item. The small one is there until then. */ large?: boolean }) {
  const kind = kindOf(g)
  const [url, setUrl] = useState<string | null>(null)
  /** It is cut out for the first time, which takes a moment. */
  const [late, setLate] = useState(false)
  useEffect(() => {
    let gone = false
    let big = false
    const wait = setTimeout(() => setLate(true), 300)
    cut(picture.thumb, kind).then((u) => gone || big || setUrl(u))
    if (large) cutLarge(picture.full, kind).then((u) => !gone && u && ((big = true), setUrl(u)))
    return () => {
      gone = true
      clearTimeout(wait)
    }
  }, [picture.thumb, picture.full, kind, large])
  return <span className={!url && late ? 'piece uncut' : 'piece'}>{url ? <img src={url} alt={alt} draggable={false} /> : late && <Photo thumb id={picture.thumb} alt={alt} />}</span>
}
/** One item, as large as its place allows */
export function Piece({ g }: { g: Garment }) {
  const { picture, flat } = best(g)
  if (!flat) return <span className="piece photo-piece">{picture && <Photo thumb id={picture.thumb} alt="" />}</span>
  return <Cutout g={g} picture={picture} />
}

/** Only what is in sight or close to it is drawn, so that a big wardrobe stays quick. */
function useNear() {
  const ref = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (near || !ref.current) return
    const look = new IntersectionObserver((all) => all.some((e) => e.isIntersecting) && setNear(true), { rootMargin: '900px', scrollMargin: '900px' } as IntersectionObserverInit)
    look.observe(ref.current)
    return () => look.disconnect()
  }, [near])
  return [ref, near] as const
}
/** One item in a list, on its colour. A photo fills its place. */
export function Laid({ g, picture, flat, className = 'laid', children }: { g: Garment; /** Another than its best */ picture?: Picture; flat?: boolean; className?: string; children?: ReactNode }) {
  const [ref, near] = useNear()
  const shown = picture ? { picture, flat: !!flat } : best(g)
  return (
    <span ref={ref} className={shown.flat ? `${className} on-ground` : className} style={grounded(g)}>
      {near && shown.picture && (shown.flat ? <Cutout g={g} picture={shown.picture} /> : <Photo thumb id={shown.picture.thumb} alt="" />)}
      {children}
    </span>
  )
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

export function Board({ items, fixed, onSwap, onSee, onDrop, fresh, on }: { items: Garment[]; /** Instead of its own colour */ on?: Ground; fixed?: string | string[]; onSwap?: (g: Garment) => void; onSee?: (g: Garment) => void; /** Takes it off */ onDrop?: (g: Garment) => void; fresh?: string }) {
  const tap = onSwap ?? onSee ?? onDrop
  const at = regions(items.map((g) => slotOf(g)!))
  return (
    <span className="board" style={on ? ground(on) : tint(items)}>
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
            <button key={g.id} type="button" className={look} data-slot={s} style={style} aria-label={`${onSwap ? 'Swap' : onSee ? 'See' : 'Remove'} ${title(g)}`} onClick={() => tap(g)}>
              <Piece g={g} />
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
              <Piece g={g} />
            </span>
          )
        })
      })}
    </span>
  )
}

/** The grounds that clothes lie on, by day and by night */
export const GROUNDS = {
  clay: ['#e3a684', '#703d29'], sky: ['#aecae4', '#294764'], rose: ['#ebbcc4', '#713648'], butter: ['#f0d98c', '#63501c'], lilac: ['#c9bede', '#4b3b6c'], sage: ['#bcc8a0', '#414f30'], stone: ['#dcd3cc', '#4e423f'],
} as const
export type Ground = keyof typeof GROUNDS
/** Grounds that a colour would sink into */
const LOST_ON: Partial<Record<Colour, Ground[]>> = {
  cream: ['butter'], beige: ['clay', 'stone'], brown: ['clay'], orange: ['clay', 'butter'], yellow: ['butter'], lightblue: ['sky', 'lilac'], blue: ['lilac'], pink: ['rose', 'clay'], red: ['clay', 'rose'], burgundy: ['clay'], purple: ['lilac', 'rose'], green: ['sage'], olive: ['sage', 'butter'], grey: ['stone', 'sage'],
}
const ALL = (Object.keys(GROUNDS) as Ground[]).filter((g) => g !== 'stone')
/** Always the same for the same things, so that an outfit is known by its colour. */
export function groundOf(items: Garment[], /** What lies beside it */ beside?: Ground): Ground {
  const lost = items.filter((g) => !['bag', 'extra'].includes(slotOf(g) ?? '')).flatMap((g) => LOST_ON[g.colours[0]] ?? [])
  const good = ALL.filter((g) => !lost.includes(g) && g !== beside)
  let n = 7
  for (const ch of items.map((g) => g.id).sort().join()) n = (Math.imul(n, 31) + ch.charCodeAt(0)) >>> 0
  return good.length ? good[((n ^ (n >>> 11)) >>> 0) % good.length] : 'stone'
}
/** For outfits in a row: no two next to each other on the same colour */
export const groundsOf = (row: Garment[][]) => row.reduce<Ground[]>((done, items) => [...done, groundOf(items, done.at(-1))], [])
/** Each trip has a colour of its own, in the order in which they were made. */
const ROUTE: Ground[] = ['butter', 'lilac', 'sky', 'clay', 'sage', 'rose']
export const groundOfTrip = (made: number) => ROUTE[made % ROUTE.length]
/** What a single item lies on: what flatters its colour, so that the same colours meet again */
const FLATTERS: Partial<Record<Colour, Ground>> = {
  white: 'sky', cream: 'clay', beige: 'sky', navy: 'butter', blue: 'clay', lightblue: 'clay', black: 'rose', grey: 'lilac', brown: 'sky', green: 'rose', olive: 'lilac', burgundy: 'stone', red: 'stone', yellow: 'lilac', metallic: 'sage', orange: 'sky', pink: 'sage', purple: 'butter',
}
const colourOf = (g: Garment) => GROUNDS[FLATTERS[g.colours[0]] ?? 'stone']
/** As a custom property, for a lighter shade of it in lists */
export const grounded = (g: Garment) => ({ '--s': `light-dark(${colourOf(g)[0]}, ${colourOf(g)[1]})` }) as CSSProperties
export const ground = (g: Ground) => ({ background: `light-dark(${GROUNDS[g][0]}, ${GROUNDS[g][1]})` })
export const tint = (items: Garment[]) => ground(groundOf(items))

export const Dots = ({ items }: { items: Garment[] }) => (
  <span className="palette" aria-hidden="true">
    {items.flatMap((g) => (g.colours[0] ? [<i key={g.id} style={{ background: COLOURS[g.colours[0]][1] }} />] : []))}
  </span>
)
