import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ask } from './ask'
import { Board, Dots, Piece, tint } from './Board'
import { addOutfit, db, deleteOutfit, editOutfit, liveGarments, liveOutfits } from './db'
import { Keep, ids, missingText, swap } from './Idea'
import { ORDER, SLOTS, inOrder, judge, key, newName, others, slotOf, suggest, type Idea, type Slot } from './match'
import { OCCASIONS, title, type Garment, type Occasion, type Outfit } from './model'
import { back, go, goInstead } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Chance, Chips, Heart, toggle } from './ui'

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
const today = () => Math.floor(Date.now() / 86_400_000)
let last = { occasion: null as Occasion | null, seed: today(), at: 0, filter: 'all' as 'all' | 'favourites' | Occasion }

export function OutfitsScreen() {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const [view, setView] = useState(last)
  const change = (part: Partial<typeof last>) => setView((last = { ...view, ...part }))
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [fresh, setFresh] = useState<string>()

  const ready = !!all && !!outfits
  useEffect(() => {
    if (!all || !outfits) return
    setIdeas(suggest(all, { occasion: view.occasion, seed: view.seed, count: 6, skip: outfits.map((o) => key(o.items)) }))
    setFresh(undefined)
  }, [ready, all?.length, view.occasion, view.seed])
  if (!all || !outfits || !ideas) return <Waiting title="Outfits" />

  const at = Math.min(view.at, Math.max(0, ideas.length - 1))
  const idea = ideas[at] as Idea | undefined
  const known = (Object.keys(OCCASIONS) as Occasion[]).filter((o) => all.some((g) => g.occasions.includes(o)))
  const used = (Object.keys(OCCASIONS) as Occasion[]).filter((o) => outfits.some((x) => x.occasions.includes(o)))
  const filter = view.filter !== 'all' && view.filter !== 'favourites' && !used.includes(view.filter) ? 'all' : view.filter
  const shown = outfits.filter((o) => filter === 'all' || (filter === 'favourites' ? o.favourite : o.occasions.includes(filter)))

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
                  <button className="btn" onClick={() => (setFresh(undefined), change(at + 1 < ideas.length ? { at: at + 1 } : { at: 0, seed: view.seed + 1 }))}>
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
  const leave = () => back('outfits')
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

type Picks = Partial<Record<Slot, string>>
const FREE: Slot[] = ['outer', 'bag', 'extra'] // may be left out
const small = (s: Slot) => s === 'shoes' || s === 'bag' || s === 'extra'

export function CreateScreen({ id, vary = false }: { id?: string; vary?: boolean }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const [picks, setPicks] = useState<Picks | null>(null)
  const [locked, setLocked] = useState<Slot[]>([])
  const [saving, setSaving] = useState(false)
  const from = outfits?.find((o) => o.id === id)
  const editing = !!from && !vary
  const leave = () => back(id ? `outfit/${id}` : 'outfits')
  const ready = !!all && !!outfits

  useEffect(() => {
    if (!all || !outfits) return
    let items = from ? present(from, all) : (suggest(all, { seed: Date.now() })[0]?.items ?? [])
    if (vary) {
      // One piece makes way for one of the best others. The rest is locked, so that shuffling goes on with that place.
      const open = items.filter((g) => others(all, items, g).length)
      const main = open.filter((g) => ['top', 'bottom', 'shoes', 'outer'].includes(slotOf(g)!))
      const out = pick(main.length ? main : open)
      if (out) {
        const next = pick(others(all, items, out).slice(0, 3))
        items = items.map((g) => (g === out ? next : g))
        setLocked(items.filter((g) => g !== next).map((g) => slotOf(g)!))
      }
    }
    setPicks(Object.fromEntries(items.map((g) => [slotOf(g)!, g.id])))
  }, [ready, id, vary])

  const heading = editing ? 'Edit outfit' : 'New outfit'
  if (!all || !outfits || !picks) return <Waiting title={heading} onBack={leave} />
  const of = (s: Slot) => all.filter((g) => slotOf(g) === s).sort((a, b) => b.created - a.created)
  const items = ORDER.flatMap((s) => all.find((g) => g.id === picks[s]) ?? [])
  const whole = !!picks.piece || (!of('top').length && !of('bottom').length)
  const rows = ORDER.filter((s) => (FREE.includes(s) ? picks[s] : s === 'piece' ? whole : s === 'shoes' ? true : !whole) && of(s).length)
  const lacking = (whole ? [] : (['top', 'bottom'] as Slot[])).concat('shoes').filter((s) => !of(s).length)
  const verdict = items.length > 1 ? judge(items) : null
  const put = (s: Slot, g: string) => setPicks((p) => ({ ...p, [s]: g }))
  const bestFor = (s: Slot, rest: Garment[]) => of(s).map((g) => ({ g, score: judge([...rest, g]).score })).sort((a, b) => b.score - a.score)[0]?.g.id

  function add(s: Slot) {
    const { [s]: there, ...rest } = picks!
    if (there) {
      setLocked(locked.filter((x) => x !== s))
      return setPicks(rest)
    }
    put(s, bestFor(s, items)!)
  }
  function other() {
    const { top: _, bottom: __, piece: ___, ...rest } = picks!
    const left = items.filter((g) => !['top', 'bottom', 'piece'].includes(slotOf(g)!))
    setLocked(locked.filter((s) => !['top', 'bottom', 'piece'].includes(s)))
    setPicks(whole ? { ...rest, top: bestFor('top', left), bottom: bestFor('bottom', left) } : { ...rest, piece: bestFor('piece', left) })
  }
  function surprise() {
    const open = rows.filter((s) => !locked.includes(s))
    let best: { picks: Picks; rank: number } | null = null
    for (let i = 0; i < 150; i++) {
      const next = { ...picks }
      for (const s of open) next[s] = pick(of(s)).id
      const set = ORDER.flatMap((s) => all!.find((g) => g.id === next[s]) ?? [])
      const rank = judge(set).score + Math.random() * 24 - (key(ids(set)) === key(ids(items)) ? 99 : 0)
      if (!best || rank > best.rank) best = { picks: next, rank }
    }
    if (best) setPicks(best.picks)
  }

  if (!rows.length || items.length < 2)
    return (
      <>
        <Bar title={heading} onBack={leave} />
        <main className="done">
          <p>To make an outfit, your wardrobe needs at least two kinds of items, such as a top and a bottom.</p>
        </main>
      </>
    )
  return (
    <>
      <Bar title={heading} onBack={leave} />
      <main className="create">
        {rows.map((s) => (
          <Row
            key={s}
            slot={s}
            items={of(s)}
            picked={picks[s]}
            onPick={(g) => put(s, g)}
            locked={locked.includes(s)}
            onLock={() => setLocked(toggle(locked, s))}
          />
        ))}
        <div className="create-more">
          {of('piece').length > 0 && (of('top').length > 0 || of('bottom').length > 0) && (
            <button onClick={other}>{whole ? 'Use a top and bottom' : 'Use a one-piece'}</button>
          )}
          {FREE.filter((s) => of(s).length).map((s) => (
            <button key={s} aria-pressed={!!picks[s]} onClick={() => add(s)}>
              {picks[s] ? 'Remove' : 'Add'} {SLOTS[s].toLowerCase()}
            </button>
          ))}
          {lacking.length > 0 && <p className="saved">There {lacking.length === 1 && lacking[0] !== 'shoes' ? 'is' : 'are'} no {lacking.map((s) => (s === 'shoes' ? 'shoes' : SLOTS[s].toLowerCase())).join(' or ')} in your wardrobe yet.</p>}
        </div>
      </main>
      <div className="create-foot">
        <div>
          {verdict && (
            <p role="status">
              <span className="meter" aria-hidden="true">
                <i style={{ width: `${verdict.score}%` }} />
              </span>
              <span>{verdict.why}</span>
            </p>
          )}
          <div className="duo">
            <button className="btn" onClick={surprise}>
              <Chance />
              Surprise me
            </button>
            <button className="btn main" onClick={() => setSaving(true)}>
              Save outfit
            </button>
          </div>
        </div>
      </div>
      {saving && (
        <SaveWindow
          heading={editing ? 'Save changes' : 'Save outfit'}
          name={editing ? from.name : newName(verdict?.occasions ?? [], outfits.map((o) => o.name))}
          occasions={editing ? from.occasions : (verdict?.occasions ?? [])}
          note={!editing || from.items.join() !== ids(items).join() ? outfits.find((o) => o.id !== (editing ? id : '') && key(o.items) === key(ids(items)))?.name : undefined}
          onClose={() => setSaving(false)}
          onSave={async (name, occasions) => {
            if (editing) {
              await editOutfit(from.id, { name, occasions, items: ids(items) })
              leave()
            } else {
              const made = await addOutfit({ name, occasions, items: ids(items) })
              goInstead(`outfit/${made.id}`)
            }
          }}
        />
      )}
    </>
  )
}
const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)]

const WIDE = 148
/** All items for one place, side by side. The one in the middle is chosen. */
function Row({ slot, items, picked, onPick, locked, onLock }: { slot: Slot; items: Garment[]; picked?: string; onPick: (id: string) => void; locked: boolean; onLock: () => void }) {
  const track = useRef<HTMLDivElement>(null)
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)
  const first = useRef(true)
  const at = Math.max(0, items.findIndex((g) => g.id === picked))
  const [near, setNear] = useState(at)
  useEffect(() => {
    const t = track.current
    if (!t) return
    if (Math.round(t.scrollLeft / WIDE) !== at || first.current) t.scrollTo({ left: at * WIDE, behavior: first.current ? 'instant' : 'smooth' })
    first.current = false
  }, [at])
  useEffect(() => () => clearTimeout(settle.current), [])
  return (
    <section className={small(slot) ? 'mix small' : 'mix'} aria-label={SLOTS[slot]}>
      <span className="mix-label">{SLOTS[slot]}</span>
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
      <button className="mix-lock" aria-pressed={locked} aria-label={`Lock ${SLOTS[slot].toLowerCase()}`} onClick={onLock}>
        <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d={locked ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V8a4 4 0 0 1 7.500-2'} />
        </svg>
      </button>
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
