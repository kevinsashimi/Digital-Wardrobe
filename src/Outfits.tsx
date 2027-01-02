import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AddButton } from './AddButton'
import { ask } from './ask'
import { Board, Dots, Piece, tint } from './Board'
import { DressFor } from './Dress'
import { askDelete } from './bin'
import { addOutfit, db, editOutfit, liveGarments, liveOutfits } from './db'
import { FindWindow } from './Finding'
import { Act, Reminder, ids, missingText, swap } from './Idea'
import { LABELS, LABEL_LENGTH, labelName, said, toLabel, usedLabels } from './labels'
import { MOST, ORDER, SLOTS, freshIdeas, inOrder, judge, key, newName, others, sharedOccasions, slotOf, suggest, type Idea, type Slot } from './match'
import { leaning, useProfile } from './mine'
import { TooStrict } from './Profile'
import { tasteOf, tooStrict } from './taste'
import { OCCASIONS, title, type Garment, type Occasion, type Outfit } from './model'
import { back, cameFrom, go, goInstead } from './router'
import { findsOutfit } from './search'
import { useStored } from './store'
import { useSuggestions } from './suggestions'
import { noteShown, useVisit, type Visit } from './today'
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

// Kept outside the screen, so coming back from an outfit returns to the same idea and filter.
let last = { occasion: null as Occasion | null, turn: 0, seen: [] as string[], at: 0, visit: null as Visit | null, filter: 'all' /* or favourites, or an occasion */, more: false, find: '' }
let lastScroll = 0
/** So many occasions are offered at first, the most used ones */
const FEW = 5

export function OutfitsScreen({ selecting }: { selecting: boolean }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const history = useHistory()
  const profile = useProfile()
  const on = useSuggestions()
  const visit = useVisit()
  const [picked, setView] = useState(last)
  // A new visit starts with a new idea. The filter and search stay.
  const view = picked.visit === visit ? picked : { ...picked, visit, turn: 0, seen: [], at: 0 }
  const change = (part: Partial<typeof last>) => setView((last = { ...view, ...part }))
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [fresh, setFresh] = useState<string>()
  const s = useSelection('outfits', selecting, outfits?.map((o) => o.id))

  const ready = !!all && !!outfits && !!history && !!profile
  const loaded = !!ideas
  useLayoutEffect(() => {
    if (!loaded) return
    scrollTo(0, lastScroll)
    const keep = () => (lastScroll = scrollY)
    addEventListener('scroll', keep, { passive: true })
    return () => removeEventListener('scroll', keep)
  }, [loaded])
  useEffect(() => {
    if (!all || !outfits || !history || !profile) return
    // What is recorded while looking at it does not change the idea.
    setIdeas(!on ? [] : freshIdeas(all, { ...leaning(history, tasteOf(profile, view)), occasion: view.occasion, seed: visit.seed + view.turn, shown: [...visit.before, ...view.seen], skip: outfits.map((o) => key(o.items)) }))
    setFresh(undefined)
  }, [ready, on, all?.length, view.occasion, visit, view.turn])
  const showing = ideas?.[Math.min(view.at, ideas.length - 1)]
  const shownKey = showing && key(ids(showing.items))
  useEffect(() => {
    if (shownKey) noteShown(shownKey)
  }, [shownKey])
  if (!all || !outfits || !ideas || !profile) return <Waiting title="Outfits" />

  const at = Math.min(view.at, Math.max(0, ideas.length - 1))
  const idea = ideas[at] as Idea | undefined
  const known = (Object.keys(OCCASIONS) as Occasion[]).filter((o) => all.some((g) => g.occasions.includes(o)))
  const used = usedLabels(outfits)
  const filter = view.filter !== 'all' && view.filter !== 'favourites' && !used.some(([l]) => l === view.filter) ? 'all' : view.filter
  const shown = outfits.filter((o) => filter === 'all' || (filter === 'favourites' ? o.favourite : o.occasions.includes(filter)))
  const offered = used.filter(([l], i) => view.more || i < FEW || l === filter)

  const typed = view.find.trim()
  const byId = new Map(all.map((g) => [g.id, g]))
  const found = typed ? outfits.filter((o) => findsOutfit(typed, o, byId)) : []

  function change1(out: Garment) {
    const next = idea && swap(idea, out, all!, undefined, tasteOf(profile, view))
    if (!next) return
    setIdeas(ideas!.map((x, i) => (i === at ? next : x)))
    setFresh(next.items.find((x) => !idea.items.includes(x))?.id)
  }

  return (
    <>
      {selecting ? (
        <SelectBar s={s} shown={(typed ? found : shown).map((o) => o.id)} />
      ) : (
        <Bar title="Outfits">
          <SettingsButton />
        </Bar>
      )}
      <main className="outfits">
        {!selecting && <AddButton label="Create outfit" onClick={() => go('create')} />}
        {(outfits.length > 0 || typed) && <Find label="Search your outfits" value={view.find} onChange={(find) => change({ find })} />}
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
        {!selecting && all.some(slotOf) && <DressFor />}
        {selecting || !on ? null : idea || view.occasion ? (
          <section className="idea" style={idea ? tint(idea.items) : undefined} aria-label="An idea for today">
            <h2>An idea for today</h2>
            <p className="why">
              {idea ? (
                <>
                  <Dots items={idea.items} />
                  <span>
                    {idea.why}
                    {missingText(idea) && <small>{missingText(idea)}</small>}
                  </span>
                </>
              ) : (
                <span>Nothing new for {OCCASIONS[view.occasion!]} in your wardrobe yet.</span>
              )}
            </p>
            {known.length > 1 && (
              <div className="pills" role="group" aria-label="Occasion">
                {[null, ...known].map((o) => (
                  <button key={o ?? 'any'} aria-pressed={view.occasion === o} onClick={() => change({ occasion: o, at: 0 })}>
                    {o ? OCCASIONS[o] : 'Any'}
                  </button>
                ))}
              </div>
            )}
            {idea && (
              <>
                <Board items={idea.items} fresh={fresh} onSwap={change1} />
                <Reminder items={idea.items} />
                <Act idea={idea} outfits={outfits}>
                  <button className="btn" onClick={() => (setFresh(undefined), change(at + 1 < ideas.length ? { at: at + 1 } : { at: 0, turn: view.turn + 1, seen: [...view.seen, ...ideas.map((o) => key(ids(o.items)))] }))}>
                    <Chance />
                    Another
                  </button>
                </Act>
              </>
            )}
          </section>
        ) : (
          <section className="idea plain">
            <h2>Outfits from your own wardrobe</h2>
            {tooStrict(all, tasteOf(profile)) ? <TooStrict /> : <p>Add at least a top, a bottom and a pair of shoes. Ideas for what to wear then appear here.</p>}
          </section>
        )}
        {!selecting && <DeletedNote from="outfits" />}
        {outfits.length > 0 && (
          <div className="tools">
            <span>{shown.length === 1 ? '1 outfit' : `${shown.length} outfits`}</span>
            {!selecting && <SelectLink s={s} />}
          </div>
        )}
        {outfits.length > 0 && (
          <div className={view.more ? 'pills all' : 'pills'} role="group" aria-label="Show">
            {[['all', 0] as const, ['favourites', 0] as const, ...offered].map(([f, n]) => (
              <button key={f} aria-pressed={filter === f} onClick={() => change({ filter: f })}>
                {f === 'all' ? 'All' : f === 'favourites' ? 'Favourites' : labelName(f)}
                {view.more && n > 0 && <small> {n}</small>}
              </button>
            ))}
            {used.length > FEW && (
              <button className="more" aria-expanded={view.more} onClick={() => change({ more: !view.more })}>
                {view.more ? 'Fewer' : 'More'}
              </button>
            )}
          </div>
        )}
        <div className="outfit-grid">
          {shown.map((o) => (
            <OutfitCard key={o.id} o={o} wardrobe={all} s={s} />
          ))}
        </div>
        {filter === 'favourites' && !shown.length && <p className="saved">Tap the heart on an outfit to keep it here.</p>}
          </>
        )}
      </main>
      {selecting && <DeleteFoot s={s} from="outfits" nameOf={(id) => outfits.find((o) => o.id === id)?.name} />}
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

export function OutfitScreen({ id }: { id: string }) {
  const o = useStored(async () => (await db.outfits.get(id)) ?? null, [id])
  const all = useStored(liveGarments)
  const history = useHistory()
  useEffect(() => {
    scrollTo(0, 0)
  }, [id])
  const leave = () => back(cameFrom(/^(outfit\/|create)/) ?? 'outfits')
  if (o === undefined || !all) return <Waiting title="" onBack={leave} />
  if (!o || o.deleted)
    return (
      <>
        <Bar title="Not found" onBack={leave} />
        <main className="done">
          <p>This outfit was deleted.</p>
        </main>
      </>
    )
  const items = present(o, all)
  const gone = o.items.length - items.length
  const worn = history && items.length > 0 && tale(items.length === 1 ? history.item(items[0].id) : history.outfit(ids(items)), history.today)
  const varied = items.some((g) => others(all, items, g).length)
  return (
    <>
      <Bar title={o.name} onBack={leave}>
        <button className={o.favourite ? 'icon loved' : 'icon'} aria-pressed={o.favourite} aria-label="Favourite" onClick={() => editOutfit(id, { favourite: !o.favourite })}>
          <Heart full={o.favourite} />
        </button>
      </Bar>
      <main className="outfit">
        <section className="idea" style={tint(items)}>
          <Board items={items} />
          {items.length > 1 && (
            <p className="why">
              <Dots items={items} />
              <span>{judge(items).why}</span>
            </p>
          )}
        </section>
        <section className="outfit-side">
          <p className="saved">
            {[said(o.occasions), items.length === 1 ? '1 item' : `${items.length} items`].filter(Boolean).join(' · ')}
            {worn && <small>{worn}</small>}
          </p>
          {gone > 0 && <p className="saved">{gone === 1 ? '1 item is' : `${gone} items are`} no longer in your wardrobe.</p>}
          <WearButton items={items} name={o.name} />
          <div className="duo">
            <button className="btn" onClick={() => go(`create/${id}`)}>
              Edit
            </button>
            {varied && (
              <button className="btn" onClick={() => go(`create/${id}/vary`)}>
                <Chance />
                Try a variation
              </button>
            )}
          </div>
          <ul className="parts">
            {items.map((g) => (
              <li key={g.id}>
                <button onClick={() => go(`garment/${g.id}`)}>
                  <span className="part">
                    <Piece g={g} />
                  </span>
                  <span>
                    {title(g)}
                    <small>{SLOTS[slotOf(g)!]}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button
            className="btn danger"
            onClick={async () => {
              if (await askDelete('outfits', [id], o.name)) leave()
            }}
          >
            Delete
          </button>
        </section>
      </main>
    </>
  )
}

// --- Mix and match -------------------------------------------------------------------------------

/** One row of the maker. A category can have several. */
interface Pick {
  key: number
  slot: Slot
  id: string
}
let lastKey = 0
const asPick = (g: Garment): Pick => ({ key: ++lastKey, slot: slotOf(g)!, id: g.id })
const ADD: Record<Slot, [first: string, more: string]> = {
  outer: ['Add outerwear', 'Add more outerwear'],
  piece: ['Add one-piece', 'Add another one-piece'],
  top: ['Add top', 'Add another top'],
  bottom: ['Add bottom', 'Add another bottom'],
  shoes: ['Add shoes', 'Add another pair of shoes'],
  bag: ['Add bag', 'Add another bag'],
  extra: ['Add accessory', 'Add another accessory'],
}
const small = (s: Slot) => s === 'shoes' || s === 'bag' || s === 'extra'

/** All that can be changed about an outfit */
interface Made {
  items: string[]
  name: string
  occasions: string[]
}
const written = (m: Made) => JSON.stringify([key(m.items), tidy(m.name), [...m.occasions].sort()])
const tidy = (name: string) => name.trim().replace(/\s+/g, ' ')

/**
 * Makes or changes an outfit. The address says what it starts from: nothing, an outfit (and "vary" for a new one like
 * it), or "with" and an item.
 */
export function CreateScreen({ id: from1, view }: { id?: string; view?: string }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const history = useHistory()
  const profile = useProfile()
  const on = useSuggestions()
  const around = from1 === 'with' ? view : undefined
  const id = from1 === 'with' ? undefined : from1
  const vary = !!id && view === 'vary'
  const [picks, setPicks] = useState<Pick[] | null>(null)
  const [locked, setLocked] = useState<number[]>([])
  const [name, setName] = useState('')
  /** Looking for an item, for a row that is there or a new one */
  const [finding, setFinding] = useState<{ slot: Slot; row?: number } | null>(null)
  /** Null follows the items, until the owner decides */
  const [chosen, setChosen] = useState<string[] | null>(null)
  // What it started with. Anything else is a change of the owner's.
  const [start, setStart] = useState<string | null>(null)
  const [returned, setReturned] = useState(false)
  const from = outfits?.find((o) => o.id === id)
  const editing = !!from && !vary
  const store = `outfit/${from1 ?? 'new'}${view ? `/${view}` : ''}`
  const leave = () => back(around ? `garment/${around}` : id ? `outfit/${id}` : 'outfits')
  const loaded = !!picks
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [loaded])
  const ready = !!all && !!outfits && !!history && !!profile
  const taste = useMemo(() => tasteOf(profile), [profile])

  useEffect(() => {
    if (!all || !outfits || !history || !profile) return
    const last = kept<Partial<Made> & { start: string; own: boolean }>(store)
    if (last && typeof last.name === 'string' && Array.isArray(last.items) && Array.isArray(last.occasions)) {
      const before = last.items.flatMap((id) => all.find((g) => g.id === id && slotOf(g)) ?? [])
      if ((before.length || !last.items.length) && written({ items: ids(before), name: last.name, occasions: last.occasions }) !== last.start) {
        setPicks(inOrder(before).map(asPick))
        setName(last.name)
        setChosen(last.own ? last.occasions : null)
        setStart(last.start)
        return setReturned(true)
      }
    }
    const begin = (made: Pick[]) => {
      const auto = sharedOccasions(made.flatMap((p) => all.find((g) => g.id === p.id) ?? []))
      const own = from?.occasions.length || editing ? from!.occasions : null
      const named = editing ? from.name : newName(own ?? auto, outfits.map((o) => o.name))
      setPicks(made)
      setName(named)
      setChosen(own)
      setStart(written({ items: made.map((p) => p.id), name: named, occasions: own ?? auto }))
    }
    // Something to start from, if that is wanted. Any part of it can go.
    const item = around && all.find((g) => g.id === around && slotOf(g))
    let items = from ? present(from, all) : item ? [item] : !on ? [] : (suggest(all, { seed: Date.now(), ...leaning(history, taste) })[0]?.items ?? all.filter(slotOf).slice(0, 1))
    if (vary) {
      // One piece makes way for one of the best others. The rest is locked, so that shuffling goes on with that place.
      const open = items.filter((g) => others(all, items, g).length)
      const main = open.filter((g) => ['top', 'bottom', 'shoes', 'outer'].includes(slotOf(g)!))
      const out = pick(main.length ? main : open)
      if (out) {
        // What the profile leaves out comes last, and only when there is nothing else.
        const list = others(all, items, out, undefined, taste)
        const suits = list.filter(taste.allow)
        const next = pick((suits.length ? suits : list).slice(0, 3))
        const made = items.map((g) => asPick(g === out ? next : g))
        begin(made)
        return setLocked(made.filter((p) => p.id !== next.id).map((p) => p.key))
      }
    }
    begin(items.map(asPick))
  }, [ready, from1, view])

  const now: Made | null = !picks || !all ? null : {
    items: picks.map((p) => p.id),
    name,
    occasions: chosen ?? sharedOccasions(picks.flatMap((p) => all.find((g) => g.id === p.id) ?? [])),
  }
  const changed = !!now && start !== null && written(now) !== start
  const left = useRef(false)
  const busy = useRef(false)
  /** Answers with the outfit, if it was saved. */
  async function save(): Promise<string | null> {
    if (!now || items.length < FEWEST || busy.current) return null
    busy.current = true
    try {
      const made = { name: tidy(name) || 'New Outfit', occasions: now.occasions, items: ids(items) }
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
  const state = now && JSON.stringify(now)
  useEffect(() => {
    if (now && !left.current) keep(store, changed ? { ...now, start, own: !!chosen } : null)
  }, [store, changed, state])

  const rows = ORDER.flatMap((s) => (picks ?? []).filter((p) => p.slot === s && all?.some((g) => g.id === p.id)))
  const items = rows.map((p) => all!.find((g) => g.id === p.id)!)

  const heading = editing ? 'Edit outfit' : 'New outfit'
  if (!all || !outfits || !picks || !now) return <Waiting title={heading} onBack={leave} />
  const twin = outfits.find((o) => o.id !== (editing ? id : '') && items.length > 0 && key(o.items) === key(ids(items)))
  const of = (s: Slot) => all.filter((g) => slotOf(g) === s).sort((a, b) => b.created - a.created)
  const garment = (id: string) => all.find((g) => g.id === id)
  const used = (s: Slot) => rows.filter((p) => p.slot === s).length
  const more = ORDER.filter((s) => of(s).length > used(s))
  const verdict = items.length > 1 ? judge(items) : null
  const free = (s: Slot, chosen: string[]) => of(s).filter((g) => !chosen.includes(g.id))
  function surprise() {
    let best: { picks: Pick[]; rank: number } | null = null
    for (let i = 0; i < 150; i++) {
      const chosen = rows.filter((p) => locked.includes(p.key)).map((p) => p.id)
      const next = rows.map((p) => {
        if (locked.includes(p.key)) return p
        // Something else wherever there is anything else, so that it is plain what a lock does
        const list = free(p.slot, chosen).filter(taste.allow)
        const g = pick(list.length > 1 ? list.filter((g) => g.id !== p.id) : list)
        if (!g) return p
        chosen.push(g.id)
        return { ...p, id: g.id }
      })
      const set = next.map((p) => garment(p.id)!)
      const rank = judge(set).score + taste.rate(set) + Math.random() * 24 - (key(ids(set)) === key(ids(items)) ? 99 : 0)
      if (!best || rank > best.rank) best = { picks: next, rank }
    }
    if (best) setPicks(best.picks)
  }

  if (!rows.length && !more.length)
    return (
      <>
        <Bar title={heading} onBack={leave} />
        <main className="done">
          <p>To make an outfit, add a few items to your wardrobe first, and give each a category.</p>
        </main>
      </>
    )
  return (
    <>
      <Bar title={heading} onBack={leave} />
      <main className="create">
        {returned && changed && (
          <p className="notice" role="status">
            Your unsaved changes from last time are back.
          </p>
        )}
          <div className="create-name">
            <label className="field">
              Name
              <input value={name} maxLength={40} autoComplete="off" enterKeyHint="done" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
            </label>
            {twin && <p className="saved">You already have these items together in “{twin.name}”.</p>}
          </div>
        <div className="create-rows">
        {rows.map((p) => {
          const n = rows.filter((x) => x.slot === p.slot).indexOf(p)
          return (
            <Row
              key={p.key}
              label={n ? `${SLOTS[p.slot]} ${n + 1}` : SLOTS[p.slot]}
              low={small(p.slot)}
              // What another row has cannot be chosen twice.
              items={of(p.slot).filter((g) => g.id === p.id || !rows.some((x) => x.id === g.id))}
              picked={p.id}
              onPick={(g) => setPicks((all) => all!.map((x) => (x.key === p.key ? { ...x, id: g } : x)))}
              locked={locked.includes(p.key)}
              onFind={() => setFinding({ slot: p.slot, row: p.key })}
              onLock={() => setLocked(toggle(locked, p.key))}
              onRemove={() => setPicks(rows.filter((x) => x !== p))}
            />
          )
        })}
        {!rows.length && <p className="create-empty">Add a category to start.</p>}
        <div className="create-more">
          {rows.length < MOST ? (
            more.map((s) => (
              <button key={s} onClick={() => setFinding({ slot: s })}>
                {ADD[s][used(s) ? 1 : 0]}
              </button>
            ))
          ) : (
            <p className="saved">An outfit can have {MOST} items. Remove one to add another.</p>
          )}
        </div>
        </div>
        <ForWhat chosen={now.occasions} used={usedLabels(outfits).map(([l]) => l)} onChange={setChosen} />
      </main>
      <div className="create-foot">
        <div>
          <p role="status">
            {verdict ? (
              <>
                <span className="meter" aria-hidden="true">
                  <i style={{ width: `${verdict.score}%` }} />
                </span>
                <span>{verdict.why}</span>
              </>
            ) : items.length ? (
              'Add at least one more item to make an outfit.'
            ) : (
              'Nothing chosen yet.'
            )}
          </p>
          <div className="duo">
            {/* With something locked, it says what it will do. */}
            <button className="btn" disabled={rows.every((p) => locked.includes(p.key))} onClick={surprise}>
              <Chance />
              {rows.some((p) => locked.includes(p.key)) ? 'Change the rest' : 'Surprise me'}
            </button>
            <button
              className="btn main"
              disabled={items.length < FEWEST}
              onClick={async () => {
                const saved = await save()
                if (!saved) return
                release()
                if (editing) leave()
                else goInstead(`outfit/${saved}`)
              }}
            >
              Save outfit
            </button>
          </div>
        </div>
      </div>
      {finding && (
        <FindWindow
          slot={finding.slot}
          picked={rows.find((p) => p.key === finding.row)?.id}
          // What another row has cannot be chosen twice.
          items={of(finding.slot).filter((g) => !rows.some((p) => p.id === g.id && p.key !== finding.row))}
          taste={taste}
          rest={rows.filter((p) => p.key !== finding.row).map((p) => garment(p.id)!)}
          onClose={() => setFinding(null)}
          onPick={(g) => {
            setPicks(finding.row === undefined ? [...rows, asPick(g)] : rows.map((p) => (p.key === finding.row ? { ...p, id: g.id } : p)))
            setFinding(null)
          }}
        />
      )}
    </>
  )
}
const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)]

const WIDE = 148
/** All items for one place, side by side. The one in the middle is chosen. */
function Row({ label, low, items, picked, onPick, onFind, locked, onLock, onRemove }: { label: string; low: boolean; items: Garment[]; picked?: string; onPick: (id: string) => void; onFind: () => void; locked: boolean; onLock: () => void; onRemove: () => void }) {
  const track = useRef<HTMLDivElement>(null)
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)
  const first = useRef(true)
  const count = useRef(items.length)
  const at = Math.max(0, items.findIndex((g) => g.id === picked))
  const [near, setNear] = useState(at)
  useEffect(() => {
    const t = track.current
    if (!t) return
    // When another row takes or returns an item, this one shifts without a show.
    const still = first.current || count.current !== items.length || Math.abs(t.scrollLeft / WIDE - at) > 8
    if (Math.round(t.scrollLeft / WIDE) !== at || still) t.scrollTo({ left: at * WIDE, behavior: still ? 'instant' : 'smooth' })
    first.current = false
    count.current = items.length
  }, [at, items.length])
  useEffect(() => () => clearTimeout(settle.current), [])
  // Locked in the middle of a swipe, it stays with the item that was chosen.
  useEffect(() => {
    if (!locked) return
    clearTimeout(settle.current)
    setNear(at)
    track.current?.scrollTo({ left: at * WIDE, behavior: 'instant' })
  }, [locked])
  return (
    <section className={`mix${low ? ' small' : ''}${locked ? ' held' : ''}`} aria-label={label}>
      <span className="mix-label">
        {label}
      </span>
      <button className="mix-find" aria-label={`Find ${label.toLowerCase()}`} onClick={onFind}>
        <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
          <circle cx="11" cy="11" r="6.500" />
          <path d="m16 16 4.500 4.500" />
        </svg>
        Find
      </button>
      <div
        ref={track}
        className="mix-track"
        onScroll={(e) => {
          const i = Math.max(0, Math.min(items.length - 1, Math.round(e.currentTarget.scrollLeft / WIDE)))
          setNear(i)
          clearTimeout(settle.current)
          if (locked) return
          settle.current = setTimeout(() => items[i].id !== picked && onPick(items[i].id), 110)
        }}
      >
        {items.map((g, i) => (
          <button key={g.id} className={i === near ? 'on' : ''} aria-label={title(g)} aria-pressed={g.id === picked} disabled={locked} onClick={() => onPick(g.id)}>
            {/* Only what is close by is drawn, so that a big wardrobe stays quick. */}
            {Math.abs(i - near) < 6 || Math.abs(i - at) < 6 ? <Piece g={g} /> : null}
          </button>
        ))}
      </div>
      <div className="mix-tools">
        <button aria-label={`Remove ${label.toLowerCase()}`} onClick={onRemove}>
          <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
            <path d="m7 7 10 10M17 7 7 17" />
          </svg>
        </button>
        <button className="mix-lock" aria-pressed={locked} aria-label={`Lock ${label.toLowerCase()}`} onClick={onLock}>
          <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d={locked ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V8a4 4 0 0 1 7.500-2'} />
          </svg>
        </button>
      </div>
    </section>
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
      <h2>What is it for?</h2>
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
