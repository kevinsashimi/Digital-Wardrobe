// A new photo that shows several things: the owner chooses which of them to add and which belong together, and may save
// what is worn as an outfit.
import { useEffect, useMemo, useState } from 'react'
import { ask } from './ask'
import { Board } from './Board'
import { alike } from './buying'
import { addFound, allAsOne, db, deleteGarment, insteadOf, liveGarments, liveOutfits, whereUsed } from './db'
import { told } from './found'
import { cutOut } from './images'
import { hasAi, useDevice } from './device'
import { MOST, inOrder, newName } from './match'
import { compareAgain, forgetNothing, nothingIn } from './matching'
import { piecesOf } from './pieces'
import { type Found, type FoundItem, type Garment, severalIn, title, together } from './model'
import { back, behind, go } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Photo, Tick, explain, lend, toggle } from './ui'

const TITLE = 'Items in This Photo'

export function InPhotoScreen({ id, combining }: { id: string; combining: boolean }) {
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
  const [photo, setPhoto] = useState<Ready | null>(null)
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
      setPhoto({ url: made.at(-1)!, cuts, whole: row.blob })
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
  return <Choose key={id} id={id} found={several.found} again={again} wish={wish} all={all} photo={photo} leave={leave} home={home} combining={combining} saved={several.photo.only} />
}

/** The photo, and the part of it that shows each thing */
interface Ready {
  url: string
  cuts: Blob[]
  whole: Blob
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

/** Clothes and bags come before what is attached to them, and then the larger before the smaller. */
const mainFirst = (items: FoundItem[]) => (a: number, b: number) => {
  const size = ({ box: [l, t, r, b] }: FoundItem) => (r - l) * (b - t)
  return Number(items[a].category === 'accessories') - Number(items[b].category === 'accessories') || size(items[b]) - size(items[a])
}

function Choose({ id, found, again, wish, all, photo, leave, home, combining, saved }: { id: string; /** What it was saved as, when all of it became one item */ saved?: string; found: Found; again: boolean; wish: boolean; all: Garment[]; photo: Ready; leave: () => void; home: () => void; combining: boolean }) {
  const outfits = useStored(liveOutfits)
  const ai = hasAi(useDevice())
  /** It was just compared once more, in vain */
  const [nothing] = useState(() => nothingIn(id))
  useEffect(() => forgetNothing, [])
  const things = useMemo(() => found.items.map((i, n) => asItem(id, n, i)), [id, found])
  /** For each thing what it belongs to, if anything. The others are items, alone or with what belongs to them. */
  const [on, setOn] = useState(() => found.items.map((i) => i.on ?? null))
  const heads = on.flatMap((to, n) => (to === null ? [n] : []))
  const withIt = (n: number) => on.flatMap((to, i) => (to === n ? [i] : []))
  const whole = (n: number) => [n, ...withIt(n)]
  /** What the owner seems to have already, each only once */
  const owned = useMemo(() => {
    const taken = new Set<string>()
    return things.map((t) => {
      const like = all.find((g) => g.id !== id && !g.found && !taken.has(g.id) && alike(t, g) === 2)
      if (like) taken.add(like.id)
      return like
    })
  }, [things, all.length])
  const [chosen, setChosen] = useState(() => heads.filter((n) => !owned[n]))
  /** While combining: what belongs together */
  const [same, setSame] = useState<number[]>([])
  const [withOutfit, setWithOutfit] = useState(true)
  const [name, setName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const suggested = useMemo(() => outfits && newName(found.occasions, outfits.map((o) => o.name)), [!!outfits])
  useEffect(() => setSame([]), [combining])

  // In an outfit, something the owner has already stands in for what was found.
  const pieces = heads.flatMap((n): { g: Garment; use: number | string }[] => (chosen.includes(n) ? [{ g: things[n], use: n }] : owned[n] ? [{ g: owned[n], use: owned[n].id }] : []))
  // With nothing ticked there is nothing to add, and one item is no outfit.
  const offered = found.worn && !wish && chosen.length > 0 && pieces.length > 1
  const board = inOrder(pieces.map((p) => p.g)).slice(0, MOST)
  const withOwn = heads.flatMap((n) => (!chosen.includes(n) && owned[n] ? title(owned[n]) : []))
  const count = chosen.length
  const ticked = combining ? same : chosen
  const pick = (n: number) => (combining ? setSame(toggle(same, n)) : setChosen(toggle(chosen, n)))

  const page = `found/${id}`
  function combine() {
    const [main, ...rest] = [...same].sort(mainFirst(found.items))
    // What belonged to one of them goes along.
    setOn(on.map((to, n) => (rest.includes(n) || (to !== null && rest.includes(to)) ? main : to)))
    setChosen([...chosen.filter((n) => !same.includes(n)), main])
    back(page)
  }
  function separate(n: number) {
    setChosen([...new Set([...chosen, ...withIt(n)])])
    setOn(on.map((to) => (to === n ? null : to)))
  }

  /** What was chosen, each with its part of the photo */
  const chosenOnes = (order: number[]) => piecesOf(photo.whole, found.items, order, withIt, photo.cuts)

  async function add() {
    const order = [...chosen].sort((a, b) => a - b)
    const outfit = offered && withOutfit
    const single = order.length === 1 && !outfit
    // It is that already.
    if (again && single && heads.length === 1 && saved === together(whole(order[0]).map((i) => found.items[i].name))) return leave()
    const where = again && !single && (await whereUsed(id))
    if (where && !(await ask({ title: 'Replace the one item?', text: `It is in ${where}, and would leave a gap there.`, yes: 'Replace' }))) return
    setBusy(true)
    try {
      const ready = await chosenOnes(order)
      let ids = [id]
      if (single && heads.length === 1) await allAsOne(id, ready[0], { ...found, auto: undefined, items: found.items.map(({ on: _, ...i }, n) => ({ ...i, ...(on[n] !== null && { on: on[n] }) })) })
      else if (single && again) await insteadOf(id, ready[0])
      else
        ids = await addFound(
          id,
          ready,
          outfit
            ? {
                name: name?.trim() || suggested || 'New Outfit',
                occasions: found.occasions,
                items: pieces.filter((p) => board.includes(p.g)).map((p) => (typeof p.use === 'number' ? order.indexOf(p.use) : p.use)),
              }
            : undefined,
        )
      if (!wish) told({ ids, outfit })
      home()
    } catch (e) {
      setBusy(false)
      ask({ title: 'The items could not be added', text: explain(e), yes: 'OK', only: true })
    }
  }

  async function remove() {
    if (!(await ask({ title: 'Delete this photo?', text: 'Nothing from it has been added yet. Your gallery stays as it is.', yes: 'Delete', danger: true }))) return
    leave()
    await deleteGarment(id)
  }

  // What is worn can become an outfit, together with what is owned, so that stays here.
  const comparable = ai && !again && !wish && !found.worn && !combining && all.some((g) => g.id !== id && !g.found)
  async function compare() {
    setBusy(true)
    try {
      const where = await compareAgain(id, true, on)
      if (where) return go(`match/${where}`)
    } catch (e) {
      ask({ title: 'The photo could not be compared', text: explain(e), yes: 'OK', only: true })
    }
    setBusy(false)
  }

  const items = `${count} ${count === 1 ? 'item' : 'items'}`
  return (
    <>
      <Bar title={combining ? 'Combine Items' : TITLE} onBack={combining ? () => back(page) : leave} />
      <main className="inphoto">
        <div className="marked">
          <img src={photo.url} alt="Your photo" />
          {found.items.map(({ name, box: [l, t, r, b] }, n) => {
            const head = on[n] ?? n
            return (
              // Smaller things lie on top, so that each can be tapped.
              <button key={n} aria-pressed={ticked.includes(head)} aria-label={`${heads.indexOf(head) + 1} ${name}`} disabled={busy} onClick={() => pick(head)} style={{ left: `${l}%`, top: `${t}%`, width: `${r - l}%`, height: `${b - t}%`, zIndex: 1000 - Math.round(((r - l) * (b - t)) / 12) }} />
            )
          })}
          {/* Above all frames, and beside what is too small to hold it. What belongs together has the same number. */}
          {found.items.map(({ box: [l, t, r, b] }, n) => (
            <i key={n} className={`${ticked.includes(on[n] ?? n) ? 'on' : ''}${Math.min(r - l, b - t) < 12 ? ' beside' : ''}`} style={{ left: `${l}%`, top: `${t}%` }} aria-hidden="true">
              {heads.indexOf(on[n] ?? n) + 1}
            </i>
          ))}
        </div>
        <div>
          {comparable && (
            <div className="compare-again">
              {nothing && (
                <p className="notice" role="status">
                  None of these are in your wardrobe yet.
                </p>
              )}
              <button className="btn" disabled={busy} onClick={compare}>
                Compare with wardrobe again
              </button>
              <p className="saved">For items you added after this photo.</p>
            </div>
          )}
          <div className="found-head">
            <p>{combining ? 'Tap what belongs together.' : 'Tap what you want to add.'}</p>
            {!again && !combining && (
              <button disabled={busy} onClick={remove}>
                Delete photo
              </button>
            )}
          </div>
          <ul className="founds">
            {heads.map((n, place) => (
              <li key={n}>
                <button aria-pressed={ticked.includes(n)} disabled={busy} onClick={() => pick(n)}>
                  <em>{place + 1}</em>
                  <span className="founds-pics">
                    <Photo thumb id={cutId(id, n)} alt="" />
                    {/* More would leave no room for the name, which says them all */}
                    {withIt(n).slice(0, 2).map((i) => (
                      <Photo key={i} thumb id={cutId(id, i)} alt="" />
                    ))}
                  </span>
                  <span>
                    <b>{found.items[n].name}</b>
                    {withIt(n).length > 0 && <small>{together(['', ...withIt(n).map((i) => found.items[i].name)], Infinity).trim()}</small>}
                    {owned[n] && <small>You may already own this: {title(owned[n])}</small>}
                  </span>
                  <i className="chosen-mark">
                    <Tick />
                  </i>
                </button>
                {withIt(n).length > 0 && !combining && (
                  <button className="founds-part" disabled={busy} onClick={() => separate(n)} aria-label={`Separate ${found.items[n].name}`}>
                    Separate
                  </button>
                )}
              </li>
            ))}
          </ul>
          {offered && !combining && (
            <section className="asfit">
              <button aria-pressed={withOutfit} disabled={busy} onClick={() => setWithOutfit(!withOutfit)}>
                <span>
                  <b>Save as an outfit too</b>
                  {withOwn.length > 0 && <small>Together with what you already own: {withOwn.length < 2 ? withOwn : `${withOwn.slice(0, -1).join(', ')} and ${withOwn.at(-1)}`}</small>}
                </span>
                <i className="chosen-mark">
                  <Tick />
                </i>
              </button>
              {withOutfit && (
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
        </div>
      </main>
      {combining ? (
        <div className="match-foot pair-foot">
          <button className="btn" onClick={() => back(page)}>
            Cancel
          </button>
          <button className="btn main" disabled={same.length < 2} onClick={combine}>
            {same.length < 2 ? 'Combine' : `Combine ${same.length}`}
          </button>
        </div>
      ) : (
        <div className={heads.length > 1 ? 'match-foot pair-foot' : 'match-foot'}>
          {heads.length > 1 && (
            <button className="btn" disabled={busy} onClick={() => go(`${page}/combine`)}>
              Combine items
            </button>
          )}
          <button className="btn main" disabled={!count || busy} onClick={add}>
            {busy ? 'Adding' : !count ? (wish ? 'Add to Wishlist' : 'Add items') : wish ? `Add ${count} to Wishlist` : offered && withOutfit ? `Add ${items} and outfit` : `Add ${items}`}
          </button>
        </div>
      )}
    </>
  )
}
