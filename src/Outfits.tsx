import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ask } from './ask'
import { Board, Dots, Piece, tint } from './Board'
import { DressFor } from './Dress'
import { addOutfit, db, deleteOutfit, editOutfit, liveGarments, liveOutfits } from './db'
import { Keep, ids, missingText, swap } from './Idea'
import { MOST, ORDER, SLOTS, freshIdeas, inOrder, judge, key, newName, others, sharedOccasions, slotOf, suggest, type Idea, type Slot } from './match'
import { OCCASIONS, title, type Garment, type Occasion, type Outfit } from './model'
import { back, behind, go, goInstead } from './router'
import { findsOutfit } from './search'
import { useStored } from './store'
import { noteShown, useVisit, type Visit } from './today'
import { keep, kept, useUnsaved } from './unsaved'
import { Waiting } from './Trouble'
import { Bar, Chance, Chips, Find, Heart, toggle } from './ui'

const said = (o: Occasion[]) => o.map((x) => OCCASIONS[x]).join(', ')
/** The items of an outfit that are still in the wardrobe */
const present = (o: Outfit, wardrobe: Garment[]) => inOrder(o.items.flatMap((id) => wardrobe.find((g) => g.id === id && slotOf(g)) ?? []))

export function OutfitCard({ o, wardrobe }: { o: Outfit; wardrobe: Garment[] }) {
  const items = present(o, wardrobe)
  return (
    <div className="outfit-card">
      <button onClick={() => go(`outfit/${o.id}`)}>
        <span className="ground" style={tint(items)}>
          <Board items={items} />
        </span>
        <b>{o.name}</b>
        <small>{said(o.occasions)}</small>
      </button>
      <button className={o.favourite ? 'card-love on' : 'card-love'} aria-pressed={o.favourite} aria-label={`Favourite: ${o.name}`} onClick={() => editOutfit(o.id, { favourite: !o.favourite })}>
        <Heart full={o.favourite} />
      </button>
    </div>
  )
}

// Kept outside the screen, so coming back from an outfit returns to the same idea and filter.
let last = { occasion: null as Occasion | null, turn: 0, seen: [] as string[], at: 0, visit: null as Visit | null, filter: 'all' as 'all' | 'favourites' | Occasion, find: '' }
let lastScroll = 0

export function OutfitsScreen() {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const visit = useVisit()
  const [picked, setView] = useState(last)
  // A new visit starts with a new idea. The filter and search stay.
  const view = picked.visit === visit ? picked : { ...picked, visit, turn: 0, seen: [], at: 0 }
  const change = (part: Partial<typeof last>) => setView((last = { ...view, ...part }))
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [fresh, setFresh] = useState<string>()

  const ready = !!all && !!outfits
  const loaded = !!ideas
  useLayoutEffect(() => {
    if (!loaded) return
    scrollTo(0, lastScroll)
    const keep = () => (lastScroll = scrollY)
    addEventListener('scroll', keep, { passive: true })
    return () => removeEventListener('scroll', keep)
  }, [loaded])
  useEffect(() => {
    if (!all || !outfits) return
    setIdeas(freshIdeas(all, { occasion: view.occasion, seed: visit.seed + view.turn, shown: [...visit.before, ...view.seen], skip: outfits.map((o) => key(o.items)) }))
    setFresh(undefined)
  }, [ready, all?.length, view.occasion, visit, view.turn])
  const showing = ideas?.[Math.min(view.at, ideas.length - 1)]
  const shownKey = showing && key(ids(showing.items))
  useEffect(() => {
    if (shownKey) noteShown(shownKey)
  }, [shownKey])
  if (!all || !outfits || !ideas) return <Waiting title="Outfits" />

  const at = Math.min(view.at, Math.max(0, ideas.length - 1))
  const idea = ideas[at] as Idea | undefined
  const known = (Object.keys(OCCASIONS) as Occasion[]).filter((o) => all.some((g) => g.occasions.includes(o)))
  const used = (Object.keys(OCCASIONS) as Occasion[]).filter((o) => outfits.some((x) => x.occasions.includes(o)))
  const filter = view.filter !== 'all' && view.filter !== 'favourites' && !used.includes(view.filter) ? 'all' : view.filter
  const shown = outfits.filter((o) => filter === 'all' || (filter === 'favourites' ? o.favourite : o.occasions.includes(filter)))

  const typed = view.find.trim()
  const byId = new Map(all.map((g) => [g.id, g]))
  const found = typed ? outfits.filter((o) => findsOutfit(typed, o, byId)) : []

  function change1(out: Garment) {
    const next = idea && swap(idea, out, all!)
    if (!next) return
    setIdeas(ideas!.map((x, i) => (i === at ? next : x)))
    setFresh(next.items.find((x) => !idea.items.includes(x))?.id)
  }

  return (
    <>
      <Bar title="Outfits">
        <SettingsButton />
      </Bar>
      <main className="outfits">
        {(outfits.length > 0 || typed) && <Find label="Search your outfits" value={view.find} onChange={(find) => change({ find })} />}
        {typed ? (
          found.length ? (
            <>
              <p className="saved found" role="status">
                {found.length === 1 ? '1 outfit' : `${found.length} outfits`}
              </p>
              <div className="outfit-grid">
                {found.map((o) => (
                  <OutfitCard key={o.id} o={o} wardrobe={all} />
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
        {all.some(slotOf) && <DressFor />}
        {idea || view.occasion ? (
          <section className="idea" style={idea ? tint(idea.items) : undefined} aria-label="An idea for today">
            <h2>An idea for today</h2>
            <p className="why">
              {idea ? (
                <>
                  <Dots items={idea.items} />
                  <span>
                    {idea.why}
                    {idea.missing.length > 0 && <small>{missingText(idea)}</small>}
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
                <div className="duo">
                  <button className="btn" onClick={() => (setFresh(undefined), change(at + 1 < ideas.length ? { at: at + 1 } : { at: 0, turn: view.turn + 1, seen: [...view.seen, ...ideas.map((o) => key(ids(o.items)))] }))}>
                    <Chance />
                    Another
                  </button>
                  <Keep idea={idea} outfits={outfits} />
                </div>
              </>
            )}
          </section>
        ) : (
          <section className="idea plain">
            <h2>Outfits from your own wardrobe</h2>
            <p>Add at least a top, a bottom and a pair of shoes. Ideas for what to wear then appear here.</p>
          </section>
        )}
        {outfits.length > 0 && (
          <div className="pills" role="group" aria-label="Show">
            {(['all', 'favourites', ...used] as const).map((f) => (
              <button key={f} aria-pressed={filter === f} onClick={() => change({ filter: f })}>
                {f === 'all' ? 'All' : f === 'favourites' ? 'Favourites' : OCCASIONS[f]}
              </button>
            ))}
          </div>
        )}
        <div className="outfit-grid">
          <button className="make" onClick={() => go('create')}>
            <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Create your own outfit
          </button>
          {shown.map((o) => (
            <OutfitCard key={o.id} o={o} wardrobe={all} />
          ))}
        </div>
        {filter === 'favourites' && !shown.length && <p className="saved">Tap the heart on an outfit to keep it here.</p>}
          </>
        )}
      </main>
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
  useEffect(() => {
    scrollTo(0, 0)
  }, [id])
  const leave = () => back(behind() === 'dress/show' ? 'dress/show' : 'outfits')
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
          </p>
          {gone > 0 && <p className="saved">{gone === 1 ? '1 item is' : `${gone} items are`} no longer in your wardrobe.</p>}
          <div className="duo">
            <button className="btn" onClick={() => go(`create/${id}`)}>
              Edit
            </button>
            {varied && (
              <button className="btn main" onClick={() => go(`create/${id}/vary`)}>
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
              if (!(await ask({ title: `Delete “${o.name}”?`, text: 'The items themselves will stay.', yes: 'Delete', danger: true }))) return
              await deleteOutfit(id)
              leave()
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

export function CreateScreen({ id, vary = false }: { id?: string; vary?: boolean }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const [picks, setPicks] = useState<Pick[] | null>(null)
  const [locked, setLocked] = useState<number[]>([])
  const [saving, setSaving] = useState(false)
  // What it started with. Anything else is a change of the owner's.
  const [start, setStart] = useState<string | null>(null)
  const [returned, setReturned] = useState(false)
  const from = outfits?.find((o) => o.id === id)
  const editing = !!from && !vary
  const store = `outfit/${id ?? 'new'}${vary ? '/vary' : ''}`
  const leave = () => back(id ? `outfit/${id}` : 'outfits')
  const loaded = !!picks
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [loaded])
  const ready = !!all && !!outfits

  useEffect(() => {
    if (!all || !outfits) return
    const begin = (made: Pick[]) => {
      setPicks(made)
      setStart(key(made.map((p) => p.id)))
    }
    const last = kept<{ start: string; items: string[] }>(store)
    const before = last?.items.flatMap((id) => all.find((g) => g.id === id && slotOf(g)) ?? []) ?? []
    if (last && (before.length || !last.items.length) && key(ids(before)) !== last.start) {
      setPicks(inOrder(before).map(asPick))
      setStart(last.start)
      return setReturned(true)
    }
    // Something to start from. Any part of it can go.
    let items = from ? present(from, all) : (suggest(all, { seed: Date.now() })[0]?.items ?? all.filter(slotOf).slice(0, 1))
    if (vary) {
      // One piece makes way for one of the best others. The rest is locked, so that shuffling goes on with that place.
      const open = items.filter((g) => others(all, items, g).length)
      const main = open.filter((g) => ['top', 'bottom', 'shoes', 'outer'].includes(slotOf(g)!))
      const out = pick(main.length ? main : open)
      if (out) {
        const next = pick(others(all, items, out).slice(0, 3))
        const made = items.map((g) => asPick(g === out ? next : g))
        begin(made)
        return setLocked(made.filter((p) => p.id !== next.id).map((p) => p.key))
      }
    }
    begin(items.map(asPick))
  }, [ready, id, vary])

  const chosen = picks?.map((p) => p.id)
  const changed = !!chosen && start !== null && key(chosen) !== start
  const release = useUnsaved({
    changed,
    // Saving asks for a name first, and leaves the page by itself.
    save: () => {
      if (chosen?.length) setSaving(true)
      else ask({ title: 'There is nothing to save', text: 'Add at least one item to the outfit first.', yes: 'OK', only: true })
      return false
    },
    drop: () => keep(store, null),
  })
  const left = useRef(false)
  useEffect(() => {
    if (chosen && !left.current) keep(store, changed ? { start, items: chosen } : null)
  }, [store, changed && chosen?.join()])

  const heading = editing ? 'Edit outfit' : 'New outfit'
  if (!all || !outfits || !picks) return <Waiting title={heading} onBack={leave} />
  const of = (s: Slot) => all.filter((g) => slotOf(g) === s).sort((a, b) => b.created - a.created)
  const garment = (id: string) => all.find((g) => g.id === id)
  const rows = ORDER.flatMap((s) => picks.filter((p) => p.slot === s && garment(p.id)))
  const items = rows.map((p) => garment(p.id)!)
  const used = (s: Slot) => rows.filter((p) => p.slot === s).length
  const more = ORDER.filter((s) => of(s).length > used(s))
  const verdict = items.length > 1 ? judge(items) : null
  const free = (s: Slot, chosen: string[]) => of(s).filter((g) => !chosen.includes(g.id))
  const add = (s: Slot) => {
    const best = free(s, ids(items)).map((g) => ({ g, score: judge([...items, g]).score })).sort((a, b) => b.score - a.score)[0]
    if (best) setPicks([...rows, asPick(best.g)])
  }
  function surprise() {
    let best: { picks: Pick[]; rank: number } | null = null
    for (let i = 0; i < 150; i++) {
      const chosen = rows.filter((p) => locked.includes(p.key)).map((p) => p.id)
      const next = rows.map((p) => {
        if (locked.includes(p.key)) return p
        const g = pick(free(p.slot, chosen))
        if (!g) return p
        chosen.push(g.id)
        return { ...p, id: g.id }
      })
      const set = next.map((p) => garment(p.id)!)
      const rank = judge(set).score + Math.random() * 24 - (key(ids(set)) === key(ids(items)) ? 99 : 0)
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
              onLock={() => setLocked(toggle(locked, p.key))}
              onRemove={() => setPicks(rows.filter((x) => x !== p))}
            />
          )
        })}
        {!rows.length && <p className="create-empty">Add a category to start.</p>}
        <div className="create-more">
          {rows.length < MOST ? (
            more.map((s) => (
              <button key={s} onClick={() => add(s)}>
                {ADD[s][used(s) ? 1 : 0]}
              </button>
            ))
          ) : (
            <p className="saved">An outfit can have {MOST} items. Remove one to add another.</p>
          )}
        </div>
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
              'Add something to go with it, or save it as it is.'
            ) : (
              'Nothing chosen yet.'
            )}
          </p>
          <div className="duo">
            <button className="btn" disabled={!rows.length} onClick={surprise}>
              <Chance />
              Surprise me
            </button>
            <button className="btn main" disabled={!items.length} onClick={() => setSaving(true)}>
              Save outfit
            </button>
          </div>
        </div>
      </div>
      {saving && (
        <SaveWindow
          heading={editing ? 'Save changes' : 'Save outfit'}
          name={editing ? from.name : newName(sharedOccasions(items), outfits.map((o) => o.name))}
          occasions={editing ? from.occasions : sharedOccasions(items)}
          note={!editing || from.items.join() !== ids(items).join() ? outfits.find((o) => o.id !== (editing ? id : '') && key(o.items) === key(ids(items)))?.name : undefined}
          onClose={() => setSaving(false)}
          onSave={async (name, occasions) => {
            const made = editing ? null : await addOutfit({ name, occasions, items: ids(items) })
            if (editing) await editOutfit(from.id, { name, occasions, items: ids(items) })
            left.current = true
            release()
            keep(store, null)
            if (made) goInstead(`outfit/${made.id}`)
            else leave()
          }}
        />
      )}
    </>
  )
}
const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)]

const WIDE = 148
/** All items for one place, side by side. The one in the middle is chosen. */
function Row({ label, low, items, picked, onPick, locked, onLock, onRemove }: { label: string; low: boolean; items: Garment[]; picked?: string; onPick: (id: string) => void; locked: boolean; onLock: () => void; onRemove: () => void }) {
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
    const still = first.current || count.current !== items.length
    if (Math.round(t.scrollLeft / WIDE) !== at || still) t.scrollTo({ left: at * WIDE, behavior: still ? 'instant' : 'smooth' })
    first.current = false
    count.current = items.length
  }, [at, items.length])
  useEffect(() => () => clearTimeout(settle.current), [])
  return (
    <section className={low ? 'mix small' : 'mix'} aria-label={label}>
      <span className="mix-label">{label}</span>
      <div
        ref={track}
        className="mix-track"
        onScroll={(e) => {
          const i = Math.max(0, Math.min(items.length - 1, Math.round(e.currentTarget.scrollLeft / WIDE)))
          setNear(i)
          clearTimeout(settle.current)
          settle.current = setTimeout(() => items[i].id !== picked && onPick(items[i].id), 110)
        }}
      >
        {items.map((g, i) => (
          <button key={g.id} className={i === near ? 'on' : ''} aria-label={title(g)} aria-pressed={g.id === picked} onClick={() => onPick(g.id)}>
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

function SaveWindow({ heading, onSave, onClose, note, ...start }: { heading: string; name: string; occasions: Occasion[]; note?: string; onSave: (name: string, occasions: Occasion[]) => Promise<void>; onClose: () => void }): ReactNode {
  const box = useRef<HTMLDialogElement>(null)
  const [name] = useState(start.name)
  const [occasions, setOccasions] = useState(start.occasions)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  return (
    <dialog ref={box} className="ask" aria-label={heading} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const typed = String(new FormData(e.currentTarget).get('name')).trim().replace(/\s+/g, ' ')
          setBusy(true)
          await onSave(typed || name || 'New Outfit', occasions)
        }}
      >
        <h2>{heading}</h2>
        {note && <p>You already have these items together in “{note}”.</p>}
        <label className="field">
          Name
          <input name="name" defaultValue={name} maxLength={40} autoComplete="off" />
        </label>
        <Chips label="Occasions" options={Object.entries(OCCASIONS) as [Occasion, string][]} chosen={occasions} onToggle={(o) => setOccasions(toggle(occasions, o))} />
        <div className="ask-buttons">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn main" disabled={busy}>
            Save
          </button>
        </div>
      </form>
    </dialog>
  )
}
