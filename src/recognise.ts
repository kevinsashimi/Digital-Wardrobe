// Which of the owner's things are worn in a photo: what each is compared with, and what the answer means.
import type { Colour, FoundItem, Garment, Seen } from './model.ts'

const LIKE: Colour[][] = [
  ['white', 'cream'], ['cream', 'beige'], ['beige', 'brown'], ['navy', 'black'], ['navy', 'blue'], ['blue', 'lightblue'], ['grey', 'black'], ['grey', 'metallic'], ['grey', 'white'], ['green', 'olive'],
  ['olive', 'brown'], ['red', 'burgundy'], ['red', 'orange'], ['pink', 'purple'], ['burgundy', 'purple'], ['yellow', 'orange'],
]
const near = (a: Colour, b: Colour) => LIKE.some((l) => l.includes(a) && l.includes(b))
/** A thick shirt or a cardigan may be filed either way. */
const over = (c: unknown) => c === 'tops' || c === 'outerwear'

/** Those that it could be, the most similar first. Light changes colours, so they only count, and decide nothing. */
export function similar(thing: FoundItem, wardrobe: Garment[], most = Infinity): Garment[] {
  const points = (g: Garment) =>
    (g.category === thing.category ? 4 : 0) +
    (g.type && g.type !== 'other' && g.type === thing.type ? 3 : 0) +
    (!thing.colour ? 0 : g.colours[0] === thing.colour ? 3 : g.colours.includes(thing.colour) ? 2 : g.colours.some((c) => near(c, thing.colour!)) ? 1 : 0) +
    (g.pattern && g.pattern === thing.pattern ? 1 : 0)
  return wardrobe
    .filter((g) => !g.deleted && !g.wish && !g.found && (g.category === thing.category || (over(g.category) && over(thing.category))))
    .map((g) => ({ g, p: points(g) }))
    .sort((a, b) => b.p - a.p || b.g.updated - a.g.updated)
    .slice(0, most)
    .map(({ g }) => g)
}

export const LETTERS = 'ABCDEF'
/** So many rows are still large enough to compare */
export const ROWS = 10

/** What is found in a photo, each with what it is compared with. What is attached to something goes along with it. */
export function toCompare(items: FoundItem[], wardrobe: Garment[]): Pick<Seen, 'rows' | 'news' | 'left'> {
  const mains = items.flatMap((i, n) => (i.on === undefined ? [n] : []))
  const all = mains.map((n) => ({ n, ids: similar(items[n], wardrobe, LETTERS.length).map((g) => g.id) }))
  const rows = all.filter((r) => r.ids.length)
  return { rows: rows.slice(0, ROWS), news: all.filter((r) => !r.ids.length).map((r) => r.n), left: rows.slice(ROWS).map((r) => r.n) }
}

/** Which of the owner's items each row is. Only what the AI is sure of. null if it is not an answer at all. */
export function readOwned<R extends { ids: string[] }>(answer: unknown, rows: R[]): (R & { id: string })[] | null {
  const said = (answer as { rows?: unknown })?.rows
  if (!Array.isArray(said)) return null
  return rows.flatMap((r, i) => {
    const a = said.find((x) => Number(x?.n) === i + 1)
    const id = typeof a?.is === 'string' && a.is.length === 1 && a.sure === true ? r.ids[LETTERS.indexOf(a.is.toUpperCase())] : undefined
    return id ? [{ ...r, id }] : []
  })
}

/** Nothing counts as worn unless the AI is sure. null if it is not an answer at all. */
export function readWorn(answer: unknown, rows: Seen['rows']): (Pick<Seen, 'ask' | 'news' | 'left'> & { worn: string[] }) | null {
  const said = (answer as { rows?: unknown })?.rows
  if (!Array.isArray(said)) return null
  const out = { worn: [] as string[], ask: [] as Seen['ask'], news: [] as number[], left: [] as number[] }
  const open: Seen['ask'] = []
  for (const [i, { n, ids }] of rows.entries()) {
    const a = said.find((x) => Number(x?.n) === i + 1)
    const which = (letter: unknown) => (typeof letter === 'string' && letter.length === 1 ? ids[LETTERS.indexOf(letter.toUpperCase())] : undefined)
    const is = which(a?.is)
    const also = (Array.isArray(a?.also) ? a.also : []).flatMap((x: unknown) => which(x) ?? [])
    const could = [...new Set([...(is ? [is] : []), ...also])] as string[]
    if (!could.length) out.news.push(n)
    else if (could.length > 1 || a.sure !== true || !is) open.push({ n, ids: could })
    // One thing is not worn twice.
    else if (out.worn.includes(is)) out.left.push(n)
    else out.worn.push(is)
  }
  for (const { n, ids } of open) {
    const free = ids.filter((id) => !out.worn.includes(id)).slice(0, 3)
    if (free.length) out.ask.push({ n, ids: free })
    else out.news.push(n)
  }
  return out
}
