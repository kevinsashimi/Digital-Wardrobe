import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AddButton } from './AddButton'
import { ask } from './ask'
import { Board, Laid, ground, tint } from './Board'
import { askDelete } from './bin'
import { addOutfit, db, editOutfit, liveGarments, liveOutfits, liveWishes } from './db'
import { FindAnyWindow } from './Finding'
import { ids } from './Idea'
import { LABELS, LABEL_LENGTH, labelName, said, toLabel, usedLabels } from './labels'
import { MOST, inOrder, isOver, judge, key, newName, others, sharedOccasions, slotOf, suggest, type Slot } from './match'
import { leaning, useProfile } from './mine'
import { tasteOf } from './taste'
import { CATEGORIES, title, type Category, type Garment, type Outfit } from './model'
import { back, go, goInstead } from './router'
import { findsOutfit } from './search'
import { ListsBar } from './Lists'
import { Sheet } from './Sheet'
import { useStored } from './store'
import { keep, kept, useUnsaved } from './unsaved'
import { DeleteFoot, DeletedNote, Mark, SelectBar, SelectLink, useSelection, type Selection } from './Select'
import { Waiting } from './Trouble'
import { Bar, Chance, Find, Heart, explain, toggle } from './ui'
import { WearButton, useHistory } from './Wearing'
import { tale } from './worn'

/** One item alone is no outfit. Those that were saved so before, or have lost the rest, stay. */
const FEWEST = 2

/** The items of an outfit that are still in the wardrobe */
export const present = (o: Outfit, wardrobe: Garment[]) => inOrder(o.items.flatMap((id) => wardrobe.find((g) => g.id === id && slotOf(g)) ?? []))

export function OutfitCard({ o, wardrobe, s }: { o: Outfit; wardrobe: Garment[]; s?: Selection }) {
  const items = present(o, wardrobe)
  return (
    <div className="outfit-card" {...s?.hold(o.id)}>
      <button aria-pressed={s?.on ? s.has(o.id) : undefined} onClick={() => (s?.on ? s.tap(o.id) : go(`outfit/${o.id}`))}>
        <span className="ground" style={tint(items)}>
          <Board items={items} />
          {s?.on && <Mark on={s.has(o.id)} />}
        </span>
        <b>{o.name}</b>
        <small>{said(o.occasions)}</small>
      </button>
      {!s?.on && (
        <button className={o.favourite ? 'card-love on' : 'card-love'} aria-pressed={o.favourite} aria-label={`Favourite: ${o.name}`} onClick={() => editOutfit(o.id, { favourite: !o.favourite })}>
          <Heart full={o.favourite} />
        </button>
      )}
    </div>
  )
}

// Kept outside the screen, so coming back from an outfit returns to the same filter.
let last = { filter: 'all' /* or favourites, or an occasion */, find: '' }
let lastScroll = 0
export function OutfitsScreen({ selecting }: { selecting: boolean }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const wishes = useStored(liveWishes)
  const [view, setView] = useState(last)
  const [finding, setFinding] = useState(!!last.find)
  const [open, setOpen] = useState(false)
  const change = (part: Partial<typeof last>) => setView((last = { ...view, ...part }))
  const s = useSelection('outfits', selecting, outfits?.map((o) => o.id))
  const loaded = !!all && !!outfits
  useLayoutEffect(() => {
    if (!loaded) return
    scrollTo(0, lastScroll)
    const keep = () => (lastScroll = scrollY)
    addEventListener('scroll', keep, { passive: true })
    return () => removeEventListener('scroll', keep)
  }, [loaded])
  if (!all || !outfits) return <Waiting title="Outfits" />

  const used = usedLabels(outfits)
  const filter = view.filter !== 'all' && view.filter !== 'favourites' && !used.some(([l]) => l === view.filter) ? 'all' : view.filter
  const shown = outfits.filter((o) => filter === 'all' || (filter === 'favourites' ? o.favourite : o.occasions.includes(filter)))

  const seeking = { open: finding, toggle: () => (change({ find: '' }), setFinding(!finding)) }
  const typed = view.find.trim()
  const byId = new Map(all.map((g) => [g.id, g]))
  const found = typed ? outfits.filter((o) => findsOutfit(typed, o, byId)) : []

  return (
    <>
      {selecting ? (
        <SelectBar s={s} shown={(typed ? found : shown).map((o) => o.id)} find={seeking} />
      ) : (
        <ListsBar on="outfits" counts={{ items: all.length, outfits: outfits.length, wishlist: wishes?.length }} find={outfits.length ? seeking : undefined} />
      )}
      <main className="outfits">
        {!selecting && <AddButton label="New outfit" onClick={() => go('create')} />}
        {(finding || typed) && <Find focus label="Search your outfits" value={view.find} onChange={(find) => change({ find })} />}
        {typed ? (
          found.length ? (
            <>
              <div className="tools">
                <span role="status">{found.length === 1 ? '1 outfit' : `${found.length} outfits`}</span>
                {!selecting && <SelectLink s={s} />}
              </div>
              <div className="outfit-grid">
                {found.map((o) => (
                  <OutfitCard key={o.id} o={o} wardrobe={all} s={s} />
                ))}
              </div>
            </>
          ) : (
            <div className="none">
              <p>No outfit matches “{typed}”.</p>
              <button className="btn" onClick={() => change({ find: '' })}>
                Clear search
              </button>
            </div>
          )
        ) : (
          <>
        {!selecting && <DeletedNote from="outfits" />}
        {outfits.length > 0 && (
          <div className="tools">
            <span>{shown.length === 1 ? '1 outfit' : `${shown.length} outfits`}</span>
            {filter !== 'all' && (
              <button className="link clear" onClick={() => change({ filter: 'all' })}>
                Clear filter
              </button>
            )}
            {!selecting && <SelectLink s={s} />}
            <button className="link" aria-haspopup="dialog" onClick={() => setOpen(true)}>
              Filter
            </button>
          </div>
        )}
        {filter !== 'all' && <p className="only">{filter === 'favourites' ? 'Favourites' : `For: ${labelName(filter)}`}</p>}
        <div className="outfit-grid">
          {shown.map((o) => (
            <OutfitCard key={o.id} o={o} wardrobe={all} s={s} />
          ))}
        </div>
        {!outfits.length && <p>{all.some(slotOf) ? 'Nothing here yet. Save an outfit you like on the Today page, or create your own.' : 'Nothing here yet. Add at least a top, a bottom and a pair of shoes to your items first.'}</p>}
        {filter === 'favourites' && !shown.length && <p className="saved">Tap the heart on an outfit to keep it here.</p>}
          </>
        )}
      </main>
      {selecting && <DeleteFoot s={s} from="outfits" nameOf={(id) => outfits.find((o) => o.id === id)?.name} />}
      {open && (
        <Sheet label="Filter" className="filter-sheet" onClose={() => setOpen(false)}>
          <h2>Filter</h2>
          {used.length > 0 && (
            <fieldset className="chips">
              <legend>What it is for</legend>
              <div>
                {used.map(([l, n]) => (
                  <button key={l} aria-pressed={filter === l} onClick={() => change({ filter: filter === l ? 'all' : l })}>
                    {labelName(l)} <small>{n}</small>
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset className="chips">
            <legend>Show only</legend>
            <div>
              <button aria-pressed={filter === 'favourites'} onClick={() => change({ filter: filter === 'favourites' ? 'all' : 'favourites' })}>
                Favourites
              </button>
            </div>
          </fieldset>
          <button className="btn main" onClick={() => setOpen(false)}>
            {`Show ${shown.length} ${shown.length === 1 ? 'outfit' : 'outfits'}`}
          </button>
        </Sheet>
      )}
    </>
  )
}

export const SettingsButton = () => (
  <button className="icon" onClick={() => go('settings')} aria-label="Settings">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h9m5 0h2M4 17h2m5 0h9" />
      <circle cx="15.5" cy="7" r="2.5" />
      <circle cx="8.5" cy="17" r="2.5" />
    </svg>
  </button>
)

/** One outfit, over the page it was opened from */
export function OutfitSheet({ id, under }: { id: string; /** That page */ under: string }) {
  const o = useStored(async () => (await db.outfits.get(id)) ?? null, [id])
  const all = useStored(liveGarments)
  const history = useHistory()
  const leave = () => back(under)
  if (o === undefined || !all) return null
  if (!o || o.deleted)
    return (
      <Sheet label="Not found" className="peek" onClose={leave}>
        <h2>Not found</h2>
        <p>This outfit was deleted.</p>
        <button className="btn main" onClick={leave}>
          OK
        </button>
      </Sheet>
    )
  const items = present(o, all)
  const gone = o.items.length - items.length
  const worn = history && items.length > 0 && tale(items.length === 1 ? history.item(items[0].id) : history.outfit(ids(items)), history.today)
  const varied = items.some((g) => others(all, items, g).length)
  return (
    <Sheet label={o.name} className="peek" onClose={leave}>
      <div className="peek-look" style={tint(items)}>
        <Board items={items} onSee={(g) => go(`garment/${g.id}`)} />
        <button className={o.favourite ? 'icon loved' : 'icon'} aria-pressed={o.favourite} aria-label="Favourite" onClick={() => editOutfit(id, { favourite: !o.favourite })}>
          <Heart full={o.favourite} />
        </button>
      </div>
      <h2>{o.name}</h2>
      {items.length > 1 && <p>{judge(items).why}</p>}
      <p className="saved">
        {[said(o.occasions), worn].filter(Boolean).join('. ')}
        {gone > 0 && <small>{gone === 1 ? '1 item is' : `${gone} items are`} no longer in your wardrobe.</small>}
      </p>
      <div className="two">
        <button className="btn" onClick={() => go(`create/${id}`)}>
          Edit
        </button>
        <WearButton items={items} name={o.name} />
      </div>
      <div className="ways-out">
        {varied && (
          <button className="link" onClick={() => go(`create/${id}/vary`)}>
            Try a variation
          </button>
        )}
        <button className="link bad" onClick={async () => (await askDelete('outfits', [id], o.name)) && leave()}>
          Delete
        </button>
      </div>
    </Sheet>
  )
}

// --- Making an outfit ------------------------------------------------------------------------------

/** All that can be changed about an outfit */
interface Made {
  items: string[]
  name: string
  occasions: string[]
}
const written = (m: Made) => JSON.stringify([key(m.items), tidy(m.name), [...m.occasions].sort()])
const tidy = (name: string) => name.trim().replace(/\s+/g, ' ')
const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)]
/** The row of clothes to begin with */
const FIRST: Category[] = ['tops', 'bottoms', 'outerwear', 'onepieces', 'shoes', 'bags', 'accessories']

/**
 * Makes or changes an outfit: tap clothes to lay them down, and tap them again to take them off. The address says what
 * it starts from: nothing, an outfit (and "vary" for a new one like it), or "with" and one or more items.
 */
export function CreateScreen({ id: from1, view }: { id?: string; view?: string }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const history = useHistory()
  const profile = useProfile()
  const around = from1 === 'with' ? view?.split(',') : undefined
  const id = from1 === 'with' ? undefined : from1
  const vary = !!id && view === 'vary'
  const [picks, setPicks] = useState<string[] | null>(null)
  /** What the owner laid down. "Another" leaves that alone, and changes the rest. */
  const [own, setOwn] = useState<string[]>([])
  /** Null until the owner types one. A name that suits it is suggested when it is saved. */
  const [name, setName] = useState<string | null>(null)
  const [idea, setIdea] = useState('')
  /** Null follows the items, until the owner decides */
  const [chosen, setChosen] = useState<string[] | null>(null)
  // What it started with. Anything else is a change of the owner's.
  const [start, setStart] = useState<string | null>(null)
  const [returned, setReturned] = useState(false)
  const [kind, setKind] = useState<Category | null>(null)
  const [finding, setFinding] = useState(false)
  const [naming, setNaming] = useState(false)
  const from = outfits?.find((o) => o.id === id)
  const editing = !!from && !vary
  const store = `outfit/${from1 ?? 'new'}${view ? `/${view}` : ''}`
  const leave = () => back(around ? `garment/${around[0]}` : id ? `outfit/${id}` : 'outfits')
  const ready = !!all && !!outfits && !!history && !!profile
  const taste = useMemo(() => tasteOf(profile), [profile])
  const tray = useRef<HTMLDivElement>(null)
  const pills = useRef<HTMLDivElement>(null)
  /** What was found lies in the outfit, and is shown in its place among the others. */
  const [shown, setShown] = useState<{ id: string } | null>(null)
  useLayoutEffect(() => {
    if (!shown) return
    for (const row of [tray.current, pills.current]) {
      const on = [...(row?.children ?? [])].find((b) => (row === pills.current ? b.getAttribute('aria-pressed') === 'true' : (b as HTMLElement).dataset.id === shown.id))
      if (!row || !on) continue
      const [r, b] = [row.getBoundingClientRect(), on.getBoundingClientRect()]
      row.scrollTo({ left: row.scrollLeft + b.left - r.left - (r.width - b.width) / 2, top: row.scrollTop + b.top - r.top - (r.height - b.height) / 2, behavior: 'smooth' })
    }
  }, [shown])
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [!!picks])

  useEffect(() => {
    if (!all || !outfits || !history || !profile) return
    const there = (ids: string[]) => ids.flatMap((id) => all.find((g) => g.id === id && slotOf(g)) ?? [])
    const last = kept<Partial<Made> & { start: string; own: boolean; laid?: string[] }>(store)
    if (last && typeof last.name === 'string' && Array.isArray(last.items) && Array.isArray(last.occasions)) {
      const before = there(last.items)
      if ((before.length || !last.items.length) && written({ items: ids(before), name: last.name, occasions: last.occasions }) !== last.start) {
        setPicks(ids(before))
        setOwn((last.laid ?? []).filter((id) => before.some((g) => g.id === id)))
        setName(last.name || null)
        setChosen(last.own ? last.occasions : null)
        setStart(last.start)
        return setReturned(true)
      }
    }
    const begin = (items: Garment[]) => {
      const auto = sharedOccasions(items)
      const given = from?.occasions.length || editing ? from!.occasions : null
      const named = editing ? from.name : null
      setPicks(ids(items))
      setName(named)
      setChosen(given)
      setStart(written({ items: ids(items), name: named ?? '', occasions: given ?? auto }))
    }
    const items = from ? present(from, all) : there(around ?? [])
    if (around?.length === 1) setOwn(ids(items))
    if (vary) {
      // One piece makes way for one of the best others. "Another" goes on with that place.
      const open = items.filter((g) => others(all, items, g).length)
      const main = open.filter((g) => ['top', 'bottom', 'shoes', 'outer'].includes(slotOf(g)!))
      const out = pick(main.length ? main : open)
      if (out) {
        // What the profile leaves out comes last, and only when there is nothing else.
        const list = others(all, items, out, undefined, taste)
        const suits = list.filter(taste.allow)
        const next = pick((suits.length ? suits : list).slice(0, 3))
        setOwn(ids(items.filter((g) => g !== out)))
        return begin(items.map((g) => (g === out ? next : g)))
      }
    }
    begin(items)
  }, [ready, from1, view])

  const garment = (id: string) => all?.find((g) => g.id === id)
  const items = inOrder((picks ?? []).flatMap((id) => garment(id) ?? []))
  const now: Made | null = !picks || !all ? null : { items: ids(items), name: name ?? '', occasions: chosen ?? sharedOccasions(items) }
  const changed = !!now && start !== null && written(now) !== start
  const left = useRef(false)
  const busy = useRef(false)
  const suggestName = () => newName(now?.occasions ?? [], (outfits ?? []).map((o) => o.name))
  /** Answers with the outfit, if it was saved. */
  async function save(): Promise<string | null> {
    if (!now || items.length < FEWEST || busy.current) return null
    busy.current = true
    try {
      const made = { name: tidy(name ?? (idea || suggestName())) || 'New Outfit', occasions: now.occasions, items: ids(items) }
      if (editing) await editOutfit(from.id, made)
      const saved = editing ? from.id : (await addOutfit(made)).id
      left.current = true
      keep(store, null)
      return saved
    } catch (e) {
      await ask({ title: 'The outfit could not be saved', text: explain(e), yes: 'OK', only: true })
      return null
    } finally {
      busy.current = false
    }
  }
  const release = useUnsaved({
    changed,
    save: async () => {
      if (items.length >= FEWEST) return !!(await save())
      ask(items.length ? { title: 'This is not an outfit yet', text: 'Add at least one more item.', yes: 'OK', only: true } : { title: 'There is nothing to save', text: 'Add at least two items first.', yes: 'OK', only: true })
      return false
    },
    drop: () => ((left.current = true), keep(store, null)),
  })
  const state = now && JSON.stringify([now, own])
  useEffect(() => {
    if (now && !left.current) keep(store, changed ? { ...now, start, own: !!chosen, laid: own } : null)
  }, [store, changed, state])

  const heading = editing ? 'Edit outfit' : 'New outfit'
  if (!all || !outfits || !history || !picks || !now) return <Waiting title={heading} onBack={leave} />
  const kinds = FIRST.filter((c) => all.some((g) => g.category === c))
  if (!kinds.length)
    return (
      <>
        <Bar title={heading} onBack={leave} />
        <main className="done">
          <p>To make an outfit, add a few items to your wardrobe first, and give each a category.</p>
        </main>
      </>
    )
  const on = kind && kinds.includes(kind) ? kind : kinds[0]
  const shelf = all.filter((g) => g.category === on).sort((a, b) => b.created - a.created)
  const twin = outfits.find((o) => o.id !== (editing ? id : '') && items.length > 0 && key(o.items) === key(ids(items)))

  /** Lays an item down, in the place of one like it, or takes it off. */
  function put(g: Garment) {
    if (picks!.includes(g.id)) return take(g)
    const slot = slotOf(g)!
    const same = items.filter((x) => slotOf(x) === slot)
    // A sweater goes over a shirt, and accessories add up. Anything else takes the place of what was there.
    const layer = (slot === 'top' || slot === 'outer') && same.length === 1 && isOver(same[0]) !== isOver(g)
    // A dress instead of the top and bottom that the app had chosen, and the other way round. The owner's own stay.
    const clash: Slot[] = slot === 'piece' ? ['top', 'bottom'] : slot === 'top' || slot === 'bottom' ? ['piece'] : []
    const out = [...(slot === 'extra' || layer ? [] : same), ...items.filter((x) => clash.includes(slotOf(x)!) && !own.includes(x.id))]
    const rest = items.filter((x) => !out.includes(x))
    if (rest.length >= MOST) return void ask({ title: `An outfit can have ${MOST} items`, text: 'Tap one of them to take it off first.', yes: 'OK', only: true })
    setPicks([...ids(rest), g.id])
    setOwn([...own.filter((id) => rest.some((x) => x.id === id)), g.id])
  }
  function take(g: Garment) {
    setPicks(ids(items.filter((x) => x !== g)))
    setOwn(own.filter((id) => id !== g.id))
  }
  /** Leaves what the owner laid down, and finds something else to go with it. */
  function another() {
    const mine = items.filter((g) => own.includes(g.id))
    if (!mine.length || mine.length === items.length) {
      const list = suggest(all!, { around: mine[0], seed: Math.floor(Math.random() * 1e6), count: 6, ...leaning(history!, taste) })
      const next = list.find((o) => key(ids(o.items)) !== key(ids(items))) ?? list[0]
      if (!next) return void ask({ title: 'Nothing to put together yet', text: 'Add at least a top, a bottom and a pair of shoes to your items first.', yes: 'OK', only: true })
      const places = mine.map(slotOf)
      const more = next.items.filter((g) => !places.includes(slotOf(g)))
      if (mine.length < 2) return setPicks(ids([...mine, ...more].slice(0, MOST)))
      // More than one is given, so the best of each place is looked for.
      return setPicks(ids(more.reduce((set, g) => (set.length < MOST && !clashes(set, g) ? [...set, best(set, g)] : set), mine)))
    }
    let top: { items: Garment[]; rank: number } | null = null
    for (let i = 0; i < 150; i++) {
      const used = ids(mine)
      const next = items.map((g) => {
        if (mine.includes(g)) return g
        // Something else wherever there is anything else
        const list = all!.filter((x) => slotOf(x) === slotOf(g) && !used.includes(x.id) && taste.allow(x))
        const x = pick(list.length > 1 ? list.filter((y) => y !== g) : list) ?? g
        used.push(x.id)
        return x
      })
      const rank = judge(next).score + taste.rate(next) + Math.random() * 24
      if (!top || rank > top.rank) top = { items: next, rank }
    }
    if (top) setPicks(ids(top.items))
  }
  const clashes = (set: Garment[], g: Garment) => set.some((x) => (slotOf(x) === 'piece' && ['top', 'bottom'].includes(slotOf(g)!)) || (slotOf(g) === 'piece' && ['top', 'bottom'].includes(slotOf(x)!)))
  const best = (set: Garment[], g: Garment) => {
    const list = others(all!, [...set, g], g, undefined, taste).filter(taste.allow)
    return pick([g, ...list.slice(0, 3)])
  }

  return (
    <>
      <main className="make">
        <h1 className="unseen">{heading}</h1>
        <section className="make-look" style={items.length ? tint(items) : ground('stone')} aria-label="Your outfit">
          {items.length ? (
            <Board items={items} onDrop={take} />
          ) : (
            <div className="make-hint">
              <h2>Tap clothes to lay them here</h2>
              <p>Or let the app surprise you.</p>
            </div>
          )}
          <div className="make-top">
            <button className="round" onClick={leave} aria-label="Back">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m14.5 5-7 7 7 7" />
              </svg>
            </button>
            <button className="btn glass" disabled={items.length >= MOST && items.every((g) => own.includes(g.id))} onClick={another}>
              <Chance />
              Another
            </button>
          </div>
        </section>
        <section className="closet" aria-label="Your clothes">
          {returned && changed && (
            <p className="notice" role="status">
              Your unsaved changes from last time are back.
            </p>
          )}
          <div className="kind-row">
            <button className="seek" aria-label="Search all items" onClick={() => setFinding(true)}>
              <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
                <circle cx="11" cy="11" r="6.500" />
                <path d="m16 16 4.500 4.500" />
              </svg>
            </button>
            <div ref={pills} className="pills" role="group" aria-label="Category">
              {kinds.map((c) => (
                <button key={c} aria-pressed={c === on} onClick={() => (setKind(c), tray.current?.scrollTo(0, 0))}>
                  {CATEGORIES[c]}
                </button>
              ))}
            </div>
          </div>
          <div ref={tray} className="closet-row" role="group" aria-label={CATEGORIES[on]}>
            {shelf.map((g) => (
              <button key={g.id} data-id={g.id} aria-pressed={picks.includes(g.id)} aria-label={title(g)} onClick={() => put(g)}>
                <Laid g={g} />
              </button>
            ))}
          </div>
          <div className="closet-acts">
            <button className="btn" disabled={!items.length} onClick={() => (setPicks([]), setOwn([]))}>
              Clear
            </button>
            <button className="btn main" disabled={items.length < FEWEST} onClick={() => (setIdea(suggestName()), setNaming(true))}>
              Save outfit
            </button>
          </div>
        </section>
      </main>
      {naming && (
        <Sheet label="Save outfit" className="naming" onClose={() => setNaming(false)}>
          <h2>{editing ? 'Save changes' : 'Save outfit'}</h2>
          <p>{judge(items).why}</p>
          <label className="field">
            Name
            <input value={name ?? idea} maxLength={40} autoComplete="off" enterKeyHint="done" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          </label>
          {twin && <p className="saved">You already have these items together in “{twin.name}”.</p>}
          <ForWhat chosen={now.occasions} used={usedLabels(outfits).map(([l]) => l)} onChange={setChosen} />
          <button
            className="btn main"
            onClick={async () => {
              const saved = await save()
              if (!saved) return
              release()
              if (editing) leave()
              else goInstead(`outfit/${saved}`)
            }}
          >
            Save
          </button>
        </Sheet>
      )}
      {finding && (
        <FindAnyWindow
          items={all.filter(slotOf)}
          outfit={items}
          kind={on}
          taste={taste}
          onClose={() => setFinding(false)}
          onPick={(g) => {
            if (!picks.includes(g.id)) put(g)
            setKind(g.category)
            setShown({ id: g.id })
            setFinding(false)
          }}
        />
      )}
    </>
  )
}

/** The occasions of an outfit. A few at first, then all, and the owner's own. */
function ForWhat({ chosen, used, onChange }: { chosen: string[]; used: string[]; onChange: (labels: string[]) => void }) {
  const [wide, setWide] = useState(false)
  // Those offered stay in their place while they are tapped.
  const [first] = useState(() => [...new Set([...used, ...Object.keys(LABELS)])].slice(0, 7))
  const own = useRef<HTMLInputElement>(null)
  const shown = [...new Set([...first, ...(wide ? [...Object.keys(LABELS), ...used] : []), ...chosen])]
  function add() {
    const label = toLabel(own.current?.value ?? '', [...used, ...chosen])
    if (own.current) own.current.value = ''
    if (label && !chosen.includes(label)) onChange([...chosen, label])
  }
  return (
    <section className="for-what" aria-label="What is it for?">
      <h3>What is it for?</h3>
      <div className="chips">
        <div>
          {shown.map((l) => (
            <button key={l} type="button" aria-pressed={chosen.includes(l)} onClick={() => onChange(toggle(chosen, l))}>
              {labelName(l)}
            </button>
          ))}
          {!wide && (
            <button type="button" className="tag-plus" aria-label="More occasions, or your own" onClick={() => setWide(true)}>
              <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          )}
        </div>
      </div>
      {wide && (
        <div className="own-label">
          {/* What was typed counts, also without a tap on Add. */}
          <input ref={own} maxLength={LABEL_LENGTH} autoComplete="off" enterKeyHint="done" placeholder="Your own, such as Church" aria-label="Your own occasion" onBlur={add} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button type="button" className="btn" onClick={add}>
            Add
          </button>
        </div>
      )}
    </section>
  )
}
