// A new photo that shows several things: the owner chooses which of them to add, and may save what is worn as an outfit.
import { useEffect, useMemo, useState } from 'react'
import { ask } from './ask'
import { Board } from './Board'
import { alike } from './buying'
import { addFound, db, deleteGarment, liveGarments, liveOutfits, notSeveral, whereUsed } from './db'
import { told } from './found'
import { cutOut } from './images'
import { MOST, inOrder, newName } from './match'
import { type Found, type FoundItem, type Garment, severalIn, title } from './model'
import { back, behind } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Photo, Tick, explain, lend, toggle } from './ui'

const TITLE = 'Items in This Photo'

export function InPhotoScreen({ id }: { id: string }) {
  const g = useStored(async () => (await db.garments.get(id)) ?? null, [id])
  const all = useStored(liveGarments)
  const wish = !!g?.wish
  const home = () => back(wish ? 'wishlist' : '')
  const several = g && !g.deleted ? severalIn(g) : null
  // It was saved as one item, and the owner has thought again. Until something is added, it stays as it is.
  const again = !!several && !g?.found
  const leave = again ? () => back(behind() ?? '') : home
  useEffect(() => {
    scrollTo(0, 0)
  }, [id])
  const [photo, setPhoto] = useState<{ url: string; cuts: Blob[] } | null>(null)
  const [trouble, setTrouble] = useState<string | null>(null)
  const full = several?.photo.full
  useEffect(() => {
    if (!several || !full) return
    const made: string[] = []
    let gone = false
    const prepare = async () => {
      const row = await db.images.get(full)
      if (!row) throw new Error('The photo is missing.')
      const cuts = await cutOut(row.blob, several.found.items.map((i) => i.box))
      if (gone) return
      cuts.forEach((c, n) => made.push(lend(cutId(id, n), c)))
      made.push(URL.createObjectURL(row.blob))
      setPhoto({ url: made.at(-1)!, cuts })
    }
    prepare().catch((e) => gone || setTrouble(explain(e)))
    return () => {
      gone = true
      made.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [id, full])
  if (g && !several)
    return (
      <>
        <Bar title={TITLE} onBack={leave} />
        <main className="done">
          <p>{g.deleted ? 'These items have been added already, or the photo was deleted.' : 'This photo is an item of its own.'}</p>
        </main>
      </>
    )
  if (trouble)
    return (
      <>
        <Bar title={TITLE} onBack={leave} />
        <main className="done">
          <p>{trouble}</p>
        </main>
      </>
    )
  if (!several || !all || !photo) return <Waiting title={TITLE} onBack={leave} />
  return <Choose key={id} id={id} found={several.found} again={again} wish={wish} all={all} photo={photo} leave={leave} home={home} />
}

const cutId = (id: string, n: number) => `cut-${id}-${n}`

/** What was found, as if it were an item already, to compare it and to show it beside others */
const asItem = (id: string, n: number, i: FoundItem): Garment => {
  const picture = cutId(id, n)
  return {
    id: picture, name: i.name, brand: '', category: i.category, type: i.type, colours: i.colour ? [i.colour] : [], pattern: i.pattern, material: null, warmth: null, occasions: [], rain: false,
    condition: null, tags: [], pictures: [{ full: picture, thumb: picture, flat: false, view: null, of: null, mine: false, job: null }], pending: [], arranged: false, edited: [], favourite: false, created: 0, updated: 0, deleted: null,
  }
}

function Choose({ id, found, again, wish, all, photo, leave, home }: { id: string; found: Found; again: boolean; wish: boolean; all: Garment[]; photo: { url: string; cuts: Blob[] }; leave: () => void; home: () => void }) {
  const outfits = useStored(liveOutfits)
  const things = useMemo(() => found.items.map((i, n) => asItem(id, n, i)), [id, found])
  /** What the owner seems to have already, each only once */
  const owned = useMemo(() => {
    const taken = new Set<string>()
    return things.map((t) => {
      const like = all.find((g) => g.id !== id && !g.found && !taken.has(g.id) && alike(t, g) === 2)
      if (like) taken.add(like.id)
      return like
    })
  }, [things, all.length])
  const [chosen, setChosen] = useState(() => things.flatMap((_, n) => (owned[n] ? [] : [n])))
  const [together, setTogether] = useState(true)
  const [name, setName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const suggested = useMemo(() => outfits && newName(found.occasions, outfits.map((o) => o.name)), [!!outfits])

  // In an outfit, something the owner has already stands in for what was found.
  const pieces = things.flatMap((t, n): { g: Garment; use: number | string }[] => (chosen.includes(n) ? [{ g: t, use: n }] : owned[n] ? [{ g: owned[n], use: owned[n].id }] : []))
  const offered = found.worn && !wish && pieces.length > 1
  const board = inOrder(pieces.map((p) => p.g)).slice(0, MOST)
  const withOwn = things.flatMap((_, n) => (!chosen.includes(n) && owned[n] ? title(owned[n]) : []))
  const count = chosen.length
  const pick = (n: number) => setChosen(toggle(chosen, n))

  async function add() {
    const where = again && (await whereUsed(id))
    if (where && !(await ask({ title: 'Replace the one item?', text: `It is in ${where}, and would leave a gap there.`, yes: 'Replace' }))) return
    setBusy(true)
    try {
      const order = [...chosen].sort((a, b) => a - b)
      const outfit = offered && together
        ? {
            name: name?.trim() || suggested || 'New Outfit',
            occasions: found.occasions,
            items: pieces.filter((p) => board.includes(p.g)).map((p) => (typeof p.use === 'number' ? order.indexOf(p.use) : p.use)),
          }
        : undefined
      const ids = await addFound(id, order.map((n) => ({ item: found.items[n], cut: photo.cuts[n] })), outfit)
      if (!wish) told({ ids, outfit: !!outfit })
      home()
    } catch (e) {
      setBusy(false)
      ask({ title: 'The items could not be added', text: explain(e), yes: 'OK', only: true })
    }
  }

  async function asOne() {
    const sure = await ask({
      title: 'Save as one item?',
      text: `The app found ${found.items.length} items in this photo. They would become one item with one flat-lay, and the others would be missing from your ${wish ? 'Wishlist' : 'wardrobe'}.`,
      yes: 'Save as one',
      no: 'Choose items',
    })
    if (!sure) return
    setBusy(true)
    await notSeveral(id)
    leave()
  }
  async function remove() {
    if (!(await ask({ title: 'Delete this photo?', text: 'Nothing from it has been added yet. Your gallery stays as it is.', yes: 'Delete', danger: true }))) return
    leave()
    await deleteGarment(id)
  }

  const items = `${count} ${count === 1 ? 'item' : 'items'}`
  return (
    <>
      <Bar title={TITLE} onBack={leave} />
      <main className="inphoto">
        <div className="marked">
          <img src={photo.url} alt="Your photo" />
          {found.items.map(({ name, box: [l, t, r, b] }, n) => (
            // Smaller things lie on top, so that each can be tapped.
            <button key={n} aria-pressed={chosen.includes(n)} aria-label={`${n + 1} ${name}`} disabled={busy} onClick={() => pick(n)} style={{ left: `${l}%`, top: `${t}%`, width: `${r - l}%`, height: `${b - t}%`, zIndex: 1000 - Math.round(((r - l) * (b - t)) / 12) }} />
          ))}
          {/* Above all frames, and beside what is too small to hold it */}
          {found.items.map(({ box: [l, t, r, b] }, n) => (
            <i key={n} className={`${chosen.includes(n) ? 'on' : ''}${Math.min(r - l, b - t) < 12 ? ' beside' : ''}`} style={{ left: `${l}%`, top: `${t}%` }} aria-hidden="true">
              {n + 1}
            </i>
          ))}
        </div>
        <div>
          <div className="found-head">
            <p>Tap what you want to add.</p>
            {!again && (
              <button disabled={busy} onClick={remove}>
                Delete photo
              </button>
            )}
          </div>
          <ul className="founds">
            {found.items.map((i, n) => (
              <li key={n}>
                <button aria-pressed={chosen.includes(n)} disabled={busy} onClick={() => pick(n)}>
                  <em>{n + 1}</em>
                  <Photo thumb id={cutId(id, n)} alt="" />
                  <span>
                    <b>{i.name}</b>
                    {owned[n] && <small>You may already own this: {title(owned[n])}</small>}
                  </span>
                  <i className="chosen-mark">
                    <Tick />
                  </i>
                </button>
              </li>
            ))}
          </ul>
          {offered && (
            <section className="asfit">
              <button aria-pressed={together} disabled={busy} onClick={() => setTogether(!together)}>
                <span>
                  <b>Save as an outfit too</b>
                  {withOwn.length > 0 && <small>Together with what you already own: {withOwn.length < 2 ? withOwn : `${withOwn.slice(0, -1).join(', ')} and ${withOwn.at(-1)}`}</small>}
                </span>
                <i className="chosen-mark">
                  <Tick />
                </i>
              </button>
              {together && (
                <div>
                  <Board items={board} />
                  <label className="field">
                    Name
                    <input value={name ?? suggested ?? ''} maxLength={40} autoComplete="off" enterKeyHint="done" disabled={busy} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                  </label>
                </div>
              )}
            </section>
          )}
          {!again && (
            <section className="not-several">
              <h2>Not several items?</h2>
              <button className="btn" disabled={busy} onClick={asOne}>
                It is one item
              </button>
              <p>Saves the whole photo as a single item, whatever is ticked.</p>
            </section>
          )}
        </div>
      </main>
      <div className="match-foot">
        <button className="btn main" disabled={!count || busy} onClick={add}>
          {busy ? 'Adding' : !count ? (wish ? 'Add to Wishlist' : 'Add items') : wish ? `Add ${count} to Wishlist` : offered && together ? `Add ${items} and outfit` : `Add ${items}`}
        </button>
      </div>
    </>
  )
}
