// Choosing items from a grid with a search: everything worn on a day, or one item for a row of an outfit.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ask } from './ask'
import { Board, Laid, best } from './Board'
import { addLooks, addWorn, db, liveGarments, liveOutfits } from './db'
import { openTripOn, showDay } from './chosenday'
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
import { useHistory } from './Wearing'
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
          <Laid g={g} />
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
function Chosen({ items, say, onDrop }: { items: Garment[]; /** As long as there is nothing */ say: string; onDrop: (id: string) => void }) {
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
        <p>{say}</p>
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

/**
 * What was worn on a day, or will be on a trip. Two pages that do one thing each: all items that are ticked make one
 * outfit, and every outfit that is ticked stays one of its own.
 */
export function ChooseScreen({ what, day: asked, trip: id }: { what: 'items' | 'outfits'; day?: string; trip?: string }) {
  const all = useStored(liveGarments)
  const outfits = useStored(liveOutfits)
  const trip = useStored(async () => (id ? ((await db.trips.get(id)) ?? null) : null), [id])
  const h = useHistory()
  const [day] = useState(asked)
  const store = `${id ? `trip/${id}` : 'worn'}/${day}${what === 'outfits' ? '/outfits' : ''}`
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

  const gone = !!id && trip !== undefined && (!trip || !!trip.deleted)
  const date = h && (trip ? (isDay(day) && day >= trip.from && day <= trip.to ? day : trip.from) : isDay(day) && day <= h.today ? day : h.today)
  const chosen = inOrder((all ?? []).filter((g) => slotOf(g) && on.includes(g.id)))
  const ids = chosen.map((g) => g.id)
  const same = ids.length ? outfits?.find((o) => key(present(o, all!).map((g) => g.id)) === key(ids)) : undefined
  // In the order they were tapped
  const sets = on.flatMap((x) => outfits?.find((o) => o.id === x && present(o, all ?? []).length) ?? [])
  const count = what === 'items' ? Math.min(1, ids.length) : sets.length
  // With its own entry in the history, a day that was found by searching returns to that search.
  const leave = () => back(id ? (gone ? 'trips' : `trip/${id}`) : behind() === 'diary/day' ? 'diary/day' : 'diary')
  async function save(): Promise<boolean> {
    if (!date || !count || busy.current) return false
    busy.current = true
    try {
      const made = what === 'items' ? [{ items: ids, name: same?.name ?? '' }] : sets.map((o) => ({ items: present(o, all!).map((g) => g.id), name: o.name }))
      if (id) {
        await addLooks(id, made.map(({ items }) => ({ items, day: date, act: null })))
        openTripOn(id, date)
      } else {
        await addWorn(...made.map((m) => ({ ...m, day: date })))
        showDay(date)
      }
      keep(store, null)
      return true
    } catch (e) {
      await ask({ title: 'This could not be saved', text: explain(e), yes: 'OK', only: true })
      return false
    } finally {
      busy.current = false
    }
  }
  const done = useRef(false)
  const release = useUnsaved({ changed: count > 0 && !gone, save, drop: () => ((done.current = true), keep(store, null)) })
  useEffect(() => {
    if (all && !done.current && !busy.current) keep(store, on.length ? on : null)
  }, [store, !!all, on])

  const heading = what === 'items' ? 'Choose Items' : 'Choose Outfits'
  if (!all || !outfits || !h || !date || trip === undefined) return <Waiting title={heading} onBack={leave} />
  const usable = all.filter(slotOf)
  const kinds = KINDS.filter((k) => usable.some((g) => g.category === k))
  const byId = new Map(all.map((g) => [g.id, g]))
  const find = typed.trim()
  const often = usable.some((g) => h.item(g.id).count)
  const items = usable
    .filter((g) => (kind === 'all' || g.category === kind) && (!find || finds(find, wordsOf(g))))
    .sort((a, b) => h.item(b.id).count - h.item(a.id).count || b.created - a.created)
  const offered = outfits.filter((o) => present(o, all).length && (!find || findsOutfit(find, o, byId)))
  const to = id ? 'Trip' : 'Diary'

  if (gone || !(what === 'items' ? usable : outfits).length)
    return (
      <>
        <Bar title={heading} onBack={leave} />
        <main className="done">
          <p>{gone ? 'This trip was deleted.' : what === 'items' ? 'Add a few items to your wardrobe first, and give each a category.' : 'You have not saved any outfits yet.'}</p>
        </main>
      </>
    )
  return (
    <>
      <Bar title={heading} onBack={leave} />
      <main className="choosing">
        <p className="saved">{dayName(date, h.today)}</p>
        <Find again label={`Search ${what}`} value={typed} onChange={setTyped} />
        {what === 'items' && <Kinds kinds={kinds} on={kind} onPick={setKind} />}
        {what === 'items' && items.length > 0 ? (
          <section aria-label="Items">
            <h2>
              {kind === 'all' ? 'Items' : CATEGORIES[kind]}
              <small>{find ? `${items.length} found` : often ? 'Worn most first' : 'Newest first'}</small>
            </h2>
            <Grid items={items} on={on} onTake={(id) => setOn(toggle(on, id))} />
          </section>
        ) : what === 'outfits' && offered.length > 0 ? (
          <section className="take sets" aria-label="Your outfits">
            {offered.map((o) => (
              <button key={o.id} aria-pressed={on.includes(o.id)} onClick={() => setOn(toggle(on, o.id))}>
                <Board items={present(o, all)} />
                <i>
                  <Tick />
                </i>
                <b>{o.name}</b>
              </button>
            ))}
          </section>
        ) : (
          <div className="none">
            <p>Nothing matches “{find}”{kind === 'all' ? '' : ` in ${CATEGORIES[kind]}`}.</p>
            <button className="btn" onClick={() => (setTyped(''), setKind('all'))}>
              Clear search
            </button>
          </div>
        )}
      </main>
      <div className="create-foot tray">
        <div>
          {what === 'items' ? (
            <Chosen items={chosen} say={id ? 'Tap everything you want to wear together.' : 'Tap everything you wore together.'} onDrop={(id) => setOn(on.filter((x) => x !== id))} />
          ) : (
            <div className="chosen" role="group" aria-label="Chosen">
              {sets.length ? (
                sets.map((o) => (
                  <button key={o.id} className="set" aria-label={`Remove ${o.name}`} onClick={() => setOn(on.filter((x) => x !== o.id))}>
                    <Board items={present(o, all)} />
                    <i>
                      <Cross />
                    </i>
                  </button>
                ))
              ) : (
                <p>Tap one or more outfits.</p>
              )}
            </div>
          )}
          <button
            className="btn main"
            disabled={!count}
            onClick={async () => {
              if (!(await save())) return
              done.current = true
              release()
              leave()
            }}
          >
            {count > 1 ? `Add ${count} outfits to ${to}` : what === 'items' && same ? `Add to ${to} as “${same.name}”` : `Add to ${to}`}
          </button>
        </div>
      </div>
    </>
  )
}

const ONE: Record<Slot, string> = { outer: 'outerwear', piece: 'a one-piece', top: 'a top', bottom: 'a bottom', shoes: 'shoes', bag: 'a bag', extra: 'an accessory' }

/** One item for a place in an outfit, or for what was worn. Closes with the first tap. */
export function FindWindow({ slot, heading = `Choose ${ONE[slot!]}`, sorting = 'Newest first', items, rest = [], taste, picked, onPick, onClose }: { slot?: Slot; heading?: string; /** How the items are sorted already */ sorting?: string; items: Garment[]; rest?: Garment[]; taste?: Taste; picked?: string; onPick: (g: Garment) => void; onClose: () => void }) {
  const [typed, setTyped] = useState('')
  const [sorted] = useState(() =>
    rest.length && taste ? items.map((g) => ({ g, score: judge([...rest, g]).score + taste.rate([...rest, g]) - (taste.allow(g) ? 0 : 1000) })).sort((a, b) => b.score - a.score || b.g.created - a.g.created).map(({ g }) => g) : items,
  )
  const find = typed.trim()
  const found = find ? sorted.filter((g) => finds(find, wordsOf(g))) : sorted
  return (
    <OneWindow
      heading={heading}
      search={`Search ${slot && items[0]?.category ? CATEGORIES[items[0].category].toLowerCase() : 'items'}`}
      typed={typed} onType={setTyped} say={rest.length ? 'What goes best with the rest comes first' : sorting}
      found={found} picked={picked} onPick={onPick} onClose={onClose}
    />
  )
}

/** For an outfit that is being made. Shows one category at first, and finds items in all of them. */
export function FindAnyWindow({ items, outfit, kind, taste, onPick, onClose }: { items: Garment[]; outfit: Garment[]; kind: Category; taste: Taste; onPick: (g: Garment) => void; onClose: () => void }) {
  const [typed, setTyped] = useState('')
  const rest = outfit.filter((g) => g.category !== kind)
  const [sorted] = useState(() => {
    const score = (g: Garment) => {
      const set = [...outfit.filter((x) => slotOf(x) !== slotOf(g)), g]
      return set.length < 2 ? 0 : judge(set).score + taste.rate(set) - (taste.allow(g) ? 0 : 1000)
    }
    return items.map((g) => ({ g, score: score(g) })).sort((a, b) => b.score - a.score || b.g.created - a.g.created).map(({ g }) => g)
  })
  const find = typed.trim()
  const found = sorted.filter((g) => (find ? finds(find, wordsOf(g)) : g.category === kind))
  return <OneWindow heading="Find an item" search="Search all items" typed={typed} onType={setTyped} say={`${CATEGORIES[kind]}, ${rest.length ? 'with what goes best first' : 'newest first'}`} found={found} onPick={onPick} onClose={onClose} />
}

function OneWindow({ heading, search, typed, onType, say, found, picked, onPick, onClose }: { heading: string; search: string; typed: string; onType: (typed: string) => void; /** As long as nothing is typed */ say: string; found: Garment[]; picked?: string; onPick: (g: Garment) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  const find = typed.trim()
  // In braces: a new browser answers scrollTo with a promise, which must not be taken for a clean-up.
  useEffect(() => {
    list.current?.scrollTo(0, 0)
  }, [find])
  return (
    <dialog ref={box} className="ask finder" aria-label={heading} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <div className="finder-head">
          <h2>{heading}</h2>
          <button className="icon" aria-label="Close" onClick={onClose}>
            <Cross />
          </button>
        </div>
        <Find label={search} value={typed} onChange={onType} />
        <div ref={list} className="finder-list">
          {found.length ? (
            <>
              <p>{find ? `${found.length} found` : say}</p>
              <Grid items={found} on={picked ? [picked] : []} onTake={(id) => onPick(found.find((g) => g.id === id)!)} />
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
export function AddWindow({ items, say, onAdd, onClose }: { items: Garment[]; say: string; onAdd: (ids: string[]) => void; onClose: () => void }) {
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
          <Chosen items={inOrder(items.filter((g) => on.includes(g.id)))} say={say} onDrop={(id) => setOn(on.filter((x) => x !== id))} />
          <button className="btn main" disabled={!on.length} onClick={() => onAdd(on)}>
            {on.length ? `Add ${on.length} ${on.length === 1 ? 'item' : 'items'}` : 'Add items'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
