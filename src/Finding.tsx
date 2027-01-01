// Choosing items from a grid with a search: everything worn on a day, or one item for a row of an outfit.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ask } from './ask'
import { Board, best } from './Board'
import { showDay } from './chosenday'
import { liveGarments, liveOutfits } from './db'
import { inOrder, judge, key, slotOf, type Slot } from './match'
import { CATEGORIES, title, type Category, type Garment } from './model'
import { present } from './Outfits'
import { back, behind } from './router'
import { finds, findsOutfit, wordsOf } from './search'
import { useStored } from './store'
import type { Taste } from './taste'
import { Waiting } from './Trouble'
import { Bar, Find, Photo, Tick, explain, toggle } from './ui'
import { keep, kept, useUnsaved } from './unsaved'
import { record, useHistory } from './Wearing'
import { dayName, isDay } from './worn'

const Cross = () => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    <path d="m7 7 10 10M17 7 7 17" />
  </svg>
)

/** The small stored pictures, so that a large wardrobe stays quick */
export function Shot({ g }: { g: Garment }) {
  const { picture, flat } = best(g)
  return <span className={flat ? 'shot flat' : 'shot'}>{picture && <Photo thumb id={picture.thumb} alt="" />}</span>
}

function Grid({ items, on, onTake }: { items: Garment[]; on: string[]; onTake: (id: string) => void }) {
  return (
    <div className="take">
      {items.map((g) => (
        <button key={g.id} aria-pressed={on.includes(g.id)} onClick={() => onTake(g.id)}>
          <Shot g={g} />
          <i>
            <Tick />
          </i>
          <b>{title(g)}</b>
        </button>
      ))}
    </div>
  )
}

/** What has been ticked. Another tap here takes it back. */
function Chosen({ items, onDrop }: { items: Garment[]; onDrop: (id: string) => void }) {
  return (
    <div className="chosen" role="group" aria-label="Chosen">
      {items.length ? (
        items.map((g) => (
          <button key={g.id} aria-label={`Remove ${title(g)}`} onClick={() => onDrop(g.id)}>
            <Shot g={g} />
            <i>
              <Cross />
            </i>
          </button>
        ))
      ) : (
        <p>Tap everything you wore.</p>
      )}
    </div>
  )
}

function Kinds({ kinds, on, onPick }: { kinds: Category[]; on: Category | 'all'; onPick: (k: Category | 'all') => void }) {
  return (
    <div className="pills" role="group" aria-label="Category">
      {(['all', ...kinds] as const).map((k) => (
        <button key={k} aria-pressed={on === k} onClick={() => onPick(k)}>
          {k === 'all' ? 'All' : CATEGORIES[k]}
        </button>
      ))}
    </div>
  )
}

const KINDS: Category[] = ['tops', 'bottoms', 'onepieces', 'shoes', 'outerwear', 'bags', 'accessories']

/** What was worn on a day: tap everything, or start from an outfit. */
export function ChooseScreen({ day: asked }: { day?: string }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const h = useHistory()
  const [day] = useState(asked)
  const store = `worn/${day}`
  const [on, setOn] = useState<string[]>(() => {
    const last = kept<string[]>(store)
    return Array.isArray(last) ? last : []
  })
  const [kind, setKind] = useState<Category | 'all'>('all')
  const [typed, setTyped] = useState('')
  const busy = useRef(false)
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [])

  const date = h && (isDay(day) && day <= h.today ? day : h.today)
  const chosen = inOrder((all ?? []).filter((g) => slotOf(g) && on.includes(g.id)))
  const ids = chosen.map((g) => g.id)
  const same = ids.length ? outfits?.find((o) => key(present(o, all!).map((g) => g.id)) === key(ids)) : undefined
  // With its own entry in the history, a day that was found by searching returns to that search.
  const leave = () => back(behind() === 'diary/day' ? 'diary/day' : 'diary')
  async function save(): Promise<boolean> {
    if (!date || !ids.length || busy.current) return false
    busy.current = true
    try {
      await record(ids, same?.name ?? '', date)
      keep(store, null)
      showDay(date)
      return true
    } catch (e) {
      await ask({ title: 'This could not be saved', text: explain(e), yes: 'OK', only: true })
      return false
    } finally {
      busy.current = false
    }
  }
  const done = useRef(false)
  const release = useUnsaved({ changed: ids.length > 0, save, drop: () => ((done.current = true), keep(store, null)) })
  useEffect(() => {
    if (all && !done.current && !busy.current) keep(store, on.length ? on : null)
  }, [store, !!all, on])

  if (!all || !outfits || !h || !date) return <Waiting title="What did you wear?" onBack={leave} />
  const usable = all.filter(slotOf)
  const kinds = KINDS.filter((k) => usable.some((g) => g.category === k))
  const byId = new Map(all.map((g) => [g.id, g]))
  const find = typed.trim()
  const often = usable.some((g) => h.item(g.id).count)
  const items = usable
    .filter((g) => (kind === 'all' || g.category === kind) && (!find || finds(find, wordsOf(g))))
    .sort((a, b) => h.item(b.id).count - h.item(a.id).count || b.created - a.created)
  const sets = kind === 'all' ? outfits.filter((o) => present(o, all).length && (!find || findsOutfit(find, o, byId))) : []
  const heading = date === h.today ? 'What are you wearing?' : 'What did you wear?'

  if (!usable.length)
    return (
      <>
        <Bar title={heading} onBack={leave} />
        <main className="done">
          <p>Add a few items to your wardrobe first, and give each a category.</p>
        </main>
      </>
    )
  return (
    <>
      <Bar title={heading} onBack={leave} />
      <main className="choosing">
        <p className="saved">{dayName(date, h.today)}</p>
        <Find again label="Search items and outfits" value={typed} onChange={setTyped} />
        <Kinds kinds={kinds} on={kind} onPick={setKind} />
        {sets.length > 0 && (
          <section aria-label="Your outfits">
            <h2>Your outfits</h2>
            <div className="picks small">
              {sets.map((o) => {
                const parts = present(o, all)
                const has = parts.every((g) => on.includes(g.id))
                return (
                  <button key={o.id} aria-pressed={has} onClick={() => setOn(has ? on.filter((id) => !parts.some((g) => g.id === id)) : [...new Set([...on, ...parts.map((g) => g.id)])])}>
                    <Board items={parts} />
                    <b>{o.name}</b>
                  </button>
                )
              })}
            </div>
          </section>
        )}
        {items.length > 0 ? (
          <section aria-label="Items">
            <h2>
              {kind === 'all' ? 'Items' : CATEGORIES[kind]}
              <small>{find ? `${items.length} found` : often ? 'Worn most first' : 'Newest first'}</small>
            </h2>
            <Grid items={items} on={on} onTake={(id) => setOn(toggle(on, id))} />
          </section>
        ) : (
          !sets.length && (
            <div className="none">
              <p>Nothing matches “{find}”{kind === 'all' ? '' : ` in ${CATEGORIES[kind]}`}.</p>
              <button className="btn" onClick={() => (setTyped(''), setKind('all'))}>
                Clear search
              </button>
            </div>
          )
        )}
      </main>
      <div className="create-foot tray">
        <div>
          <Chosen items={chosen} onDrop={(id) => setOn(on.filter((x) => x !== id))} />
          <button
            className="btn main"
            disabled={!ids.length}
            onClick={async () => {
              if (!(await save())) return
              done.current = true
              release()
              leave()
            }}
          >
            {same ? `Add to Diary as “${same.name}”` : 'Add to Diary'}
          </button>
        </div>
      </div>
    </>
  )
}

const ONE: Record<Slot, string> = { outer: 'outerwear', piece: 'a one-piece', top: 'a top', bottom: 'a bottom', shoes: 'shoes', bag: 'a bag', extra: 'an accessory' }

/** One item for a place in an outfit, or for what was worn. Closes with the first tap. */
export function FindWindow({ slot, heading = `Choose ${ONE[slot!]}`, sorting = 'Newest first', items, rest = [], taste, picked, onPick, onClose }: { slot?: Slot; heading?: string; /** How the items are sorted already */ sorting?: string; items: Garment[]; rest?: Garment[]; taste?: Taste; picked?: string; onPick: (g: Garment) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [typed, setTyped] = useState('')
  const [sorted] = useState(() =>
    rest.length && taste ? items.map((g) => ({ g, score: judge([...rest, g]).score + taste.rate([...rest, g]) - (taste.allow(g) ? 0 : 1000) })).sort((a, b) => b.score - a.score || b.g.created - a.g.created).map(({ g }) => g) : items,
  )
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  const find = typed.trim()
  const found = find ? sorted.filter((g) => finds(find, wordsOf(g))) : sorted
  return (
    <dialog ref={box} className="ask finder" aria-label={heading} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <div className="finder-head">
          <h2>{heading}</h2>
          <button className="icon" aria-label="Close" onClick={onClose}>
            <Cross />
          </button>
        </div>
        <Find label={`Search ${slot && items[0]?.category ? CATEGORIES[items[0].category].toLowerCase() : 'items'}`} value={typed} onChange={setTyped} />
        <div className="finder-list">
          {found.length ? (
            <>
              <p>{find ? `${found.length} found` : rest.length ? 'What goes best with the rest comes first' : sorting}</p>
              <Grid items={found} on={picked ? [picked] : []} onTake={(id) => onPick(items.find((g) => g.id === id)!)} />
            </>
          ) : (
            <p>Nothing matches “{find}”.</p>
          )}
        </div>
      </div>
    </dialog>
  )
}

/** More of what was worn on a day: tick any number, and add them together. */
export function AddWindow({ items, onAdd, onClose }: { items: Garment[]; onAdd: (ids: string[]) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const h = useHistory()
  const [typed, setTyped] = useState('')
  const [kind, setKind] = useState<Category | 'all'>('all')
  const [on, setOn] = useState<string[]>([])
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  const find = typed.trim()
  const times = (g: Garment) => h?.item(g.id).count ?? 0
  const found = items
    .filter((g) => (kind === 'all' || g.category === kind) && (!find || finds(find, wordsOf(g))))
    .sort((a, b) => times(b) - times(a) || b.created - a.created)
  return (
    <dialog ref={box} className="ask finder several" aria-label="Add Items" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <div className="finder-head">
          <h2>Add Items</h2>
          <button className="icon" aria-label="Close" onClick={onClose}>
            <Cross />
          </button>
        </div>
        <Find label="Search items" value={typed} onChange={setTyped} />
        <Kinds kinds={KINDS.filter((k) => items.some((g) => g.category === k))} on={kind} onPick={setKind} />
        <div className="finder-list">
          {found.length ? <Grid items={found} on={on} onTake={(id) => setOn(toggle(on, id))} /> : <p>{find ? `Nothing matches “${find}”${kind === 'all' ? '' : ` in ${CATEGORIES[kind]}`}.` : 'All your items are there already.'}</p>}
        </div>
        <div className="finder-foot">
          <Chosen items={inOrder(items.filter((g) => on.includes(g.id)))} onDrop={(id) => setOn(on.filter((x) => x !== id))} />
          <button className="btn main" disabled={!on.length} onClick={() => onAdd(on)}>
            {on.length ? `Add ${on.length} ${on.length === 1 ? 'item' : 'items'}` : 'Add items'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
