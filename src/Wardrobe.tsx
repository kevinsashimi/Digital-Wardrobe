import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { backupDue } from './backup'
import { addPhotos, useAdding } from './adding'
import { Laid, best } from './Board'
import { liveGarments, liveWishes } from './db'
import {
  CATEGORIES, COLOURS, CONDITIONS, MATERIALS, OCCASIONS, TYPES, cover, nameSoFar, needsDetails, needsSorting, brandKey, brandsOf, tagKey,
  type Category, type Colour, type Condition, type Garment, type Material, type Occasion,
} from './model'
import { useAdded } from './found'
import { go } from './router'
import { hasAi, useDevice } from './device'
import { usePcProblem } from './queue'
import { AddPhotos } from './AddButton'
import { canTakePhotos, Chips, Find, Heart, Photo, PickPhotos, progressOf, toggle, useOnline } from './ui'
import { Waiting } from './Trouble'
import { isApple, isInstalled, useInstall } from './install'
import { removeUpload } from './Match'
import { countOf, facesOf, liveBatches, type Batch } from './matching'
import { misfiled } from './misfiled'
import { dismiss, forgetSettled, isDue, useDismissed } from './notices'
import { finds, wordsOf } from './search'
import { DeleteFoot, DeletedNote, Mark, SelectBar, SelectLink, useSelection, type Selection } from './Select'
import { useStored } from './store'
import { mostUsed, useTags } from './Tags'
import { useHistory } from './Wearing'
import { ListsBar } from './Lists'
import { Sheet } from './Sheet'
import { addedAt, notWornLately, type History, whileFor } from './worn'

interface View {
  category: Category | null
  /** Types within that category */
  types: string[]
  colours: Colour[]
  occasions: Occasion[]
  /** Brand keys. An empty one means no brand. */
  brands: string[]
  conditions: Condition[]
  materials: Material[]
  /** Tag keys */
  tags: string[]
  only: 'all' | 'favourites' | 'details' | 'review' | 'misfiled' | 'unworn'
  /** What was typed in the search field */
  find: string
}
const everything: View = { category: null, types: [], colours: [], occasions: [], brands: [], conditions: [], materials: [], tags: [], only: 'all', find: '' }

// Kept outside the screen, so coming back from a garment returns to the same place.
let lastView = everything
let lastScroll = 0

/** The next time the wardrobe is shown, it shows only the items with this tag. */
export function showTag(key: string) {
  lastView = { ...everything, tags: [key] }
  lastScroll = 0
}

function matches(g: Garment, v: View, h: History | null, days: number) {
  if (v.only === 'unworn' && !(h && notWornLately(g, h, days))) return false
  if (v.only === 'favourites' && !g.favourite) return false
  if (v.only === 'details' && !needsDetails(g)) return false
  if (v.only === 'review' && !g.pending.length) return false
  if (v.only === 'misfiled' && !misfiled(g)) return false
  if (v.category && g.category !== v.category) return false
  if (v.types.length && !(g.type && v.types.includes(g.type))) return false
  if (v.colours.length && !v.colours.some((c) => g.colours.includes(c))) return false
  if (v.brands.length && !v.brands.includes(brandKey(g.brand))) return false
  if (v.conditions.length && !(g.condition && v.conditions.includes(g.condition))) return false
  if (v.materials.length && !(g.material && v.materials.includes(g.material))) return false
  if (v.tags.length && !g.tags.some((t) => v.tags.includes(tagKey(t)))) return false
  if (v.occasions.length && !v.occasions.some((o) => g.occasions.includes(o))) return false
  return !v.find || finds(v.find, wordsOf(g))
}

export function WardrobeScreen({ selecting }: { selecting: boolean }) {
  const all = useStored(liveGarments)
  const device = useDevice()
  const online = useOnline()
  const pcProblem = usePcProblem()
  const due = useStored(backupDue)
  const batches = useStored(liveBatches)
  const wishes = useStored(liveWishes)
  const history = useHistory()
  const tags = useTags()?.filter((t) => t.count > 0)
  const [picked, setView] = useState(lastView)
  const types = picked.category
    ? Object.entries(TYPES[picked.category]).filter(([k]) => all?.some((g) => g.category === picked.category && g.type === k))
    : []
  const conditions = (Object.keys(CONDITIONS) as Condition[]).filter((c) => all?.some((g) => g.condition === c))
  const materials = (Object.keys(MATERIALS) as Material[]).filter((m) => all?.some((g) => g.material === m))
  // A tag, type, material or condition that no item has any more no longer filters.
  const view = !all || !tags ? picked : {
    ...picked,
    tags: picked.tags.filter((k) => tags.some((t) => t.key === k)),
    conditions: picked.conditions.filter((c) => conditions.includes(c)),
    materials: picked.materials.filter((m) => materials.includes(m)),
    types: picked.types.filter((k) => types.some(([t]) => t === k)),
  }
  const [open, setOpen] = useState(false)
  const [allTags, setAllTags] = useState(false)
  const [finding, setFinding] = useState(!!lastView.find)
  const { progress, problem } = useAdding()
  const added = useAdded()

  const change = (part: Partial<View>) => setView((lastView = { ...view, ...part }))
  const days = whileFor(all ?? [])
  const shown = useMemo(
    () => (all ?? []).filter((g) => matches(g, view, history, days)).sort((a, b) => b.created - a.created),
    [all, history, JSON.stringify(view)],
  )

  const s = useSelection('items', selecting, all?.map((g) => g.id))
  const loaded = !!all
  useLayoutEffect(() => {
    if (!loaded) return
    scrollTo(0, lastScroll)
    const keep = () => (lastScroll = scrollY)
    addEventListener('scroll', keep, { passive: true })
    return () => removeEventListener('scroll', keep)
  }, [loaded])

  const paused = hasAi(device) && device ? (device.paused.details ?? device.paused.flatlay) : null
  const unsorted = all?.filter(needsSorting) ?? []
  const review = all?.filter((g) => g.pending.length) ?? []
  const several = all?.filter((g) => g.found) ?? []
  const odd = all?.filter(misfiled) ?? []
  /** What each notice is about. One that was dismissed comes back when something is added to this. */
  const about = {
    hold: paused ? [paused] : [],
    break: ids(all?.filter((g) => g.pictures.some((p) => p.job && p.job.state !== 'failed')) ?? []),
    made: [...(added?.ids ?? []), ...(added?.had ?? [])],
    several: ids(several),
    review: ids(review),
    category: ids(odd),
    backup: due ? ['due'] : [],
    finish: ids(unsorted),
  }
  const ready = !!all && !!device && due !== undefined
  useEffect(() => {
    if (ready) forgetSettled(about)
  }, [ready, JSON.stringify(about)])

  if (!all) return <Waiting title="Wardrobe" />

  const incomplete = all.filter(needsDetails).length
  // Added from one photo a moment ago, and still being worked on
  const fresh = added ? all.filter((g) => added.ids.includes(g.id) || added.had?.includes(g.id)) : []
  const making = fresh.flatMap((g) => g.pictures.flatMap((p) => (p.job && p.job.state !== 'failed' ? p.job.kind : [])))
  const unworn = history ? all.filter((g) => notWornLately(g, history, whileFor(all ?? []))).length : 0
  const favourites = all.filter((g) => g.favourite).length
  const colours = (Object.keys(COLOURS) as Colour[]).filter((c) => all.some((g) => g.colours.includes(c)))
  const brands = brandsOf(all)
  const filters = view.types.length + view.materials.length + view.conditions.length + view.tags.length + view.brands.length + view.colours.length + view.occasions.length + (view.only === 'all' ? 0 : 1)

  // The category or the filters are why nothing was found.
  const elsewhere = !shown.length && !!view.find.trim() && all.some((g) => finds(view.find, wordsOf(g)))

  const seeking = { open: finding, toggle: () => (change({ find: '' }), setFinding(!finding)) }
  const few = mostUsed(tags ?? [])
  // Each category with a picture of something in it, best one the owner loves
  const face = (some: Garment[]) => some.find((g) => g.favourite && best(g).flat) ?? some.find((g) => best(g).flat) ?? some[0]
  const each = (Object.entries(CATEGORIES) as [Category, string][]).flatMap(([k, text]): [Category | null, string, Garment][] => {
    const g = face(all.filter((g) => g.category === k))
    return g ? [[k, text, g]] : []
  })
  const other = all.filter((g) => !each.some(([, , x]) => x === g))
  const kinds: typeof each = all.length ? [[null, 'All', face(other.length ? other : all)], ...each] : []

  // New photos that are not items yet
  const waiting = batches?.map((b) => <Upload key={b.id} b={b} />)

  const addButtons = (
    <div className="add">
      {canTakePhotos() && (
        <PickPhotos camera onPick={addPhotos} disabled={!!progress}>
          Take photo
        </PickPhotos>
      )}
      <PickPhotos many onPick={addPhotos} disabled={!!progress} className="btn main">
        {progress ?? 'Add photos'}
      </PickPhotos>
    </div>
  )

  return (
    <>
      {selecting ? (
        <SelectBar s={s} shown={shown.map((g) => g.id)} find={seeking} />
      ) : (
        <ListsBar on="items" counts={{ items: all.length, wishlist: wishes?.length }} find={all.length ? seeking : undefined} />
      )}
      {!all.length ? (
        <main className="empty">
          <Rail />
          <DeletedNote from="items" />
          {waiting}
          <h2>Start with a few clothes</h2>
          <p>Lay each one flat or hang it up, then take a photo. You can choose several from your gallery at once.</p>
          <InstallHint />
          {problem && <p className="problem">{problem}</p>}
          {addButtons}
        </main>
      ) : (
        <main className="wardrobe">
          {!selecting && <AddPhotos label="Add items" busy={progress} onPick={addPhotos} />}
          {(finding || view.find) && <Find focus label="Search items" value={view.find} onChange={(find) => change({ find })} />}
          <nav className="cats" aria-label="Category">
            {kinds.map(([k, text, g]) => (
              <button key={text} aria-pressed={view.category === k} onClick={() => change({ category: k, types: [] })}>
                <Laid g={g} />
                {text}
              </button>
            ))}
          </nav>
          <div className="tools">
            <span>{shown.length === 1 ? '1 item' : `${shown.length} items`}</span>
            {filters > 0 && (
              <button className="link clear" onClick={() => change({ ...everything, category: view.category, find: view.find })}>
                Clear filters
              </button>
            )}
            {!selecting && <SelectLink s={s} />}
            <button className="link" aria-haspopup="dialog" onClick={() => setOpen(true)}>
              {filters ? `Filter (${filters})` : 'Filter'}
            </button>
          </div>
          {!selecting && (
            <>
          <DeletedNote from="items" />
          {paused && (
            <Notice name="hold" about={about.hold} act="Settings" onAct={() => go('settings/ai')}>
              Your new items are saved. Details and flat-lays are on hold until something is put right.
            </Notice>
          )}
          {pcProblem && !paused && (
            <Notice name="break" about={about.break}>
              <b>Your new items are saved.</b> Details and flat-lays are taking a break, and will continue automatically.
            </Notice>
          )}
          {waiting}
          {added && making.length > 0 && !paused && !pcProblem && (
            <Notice name="made" about={about.made}>
              {added.ids.length > 0 && (added.ids.length === 1 ? '1 new item' : `${added.ids.length} new items`)}
              {added.outfit && ' and 1 outfit'}
              {added.had?.length ? (added.ids.length ? `, and a new photo of ${added.had.length} you have` : `The photo was added to ${added.had.length === 1 ? 'your item' : 'your items'}`) : ''}. {!added.ids.length ? 'Flat-lays' : making.every((k) => k === 'details') ? 'Details' : making.includes('details') || making.includes('photo') ? 'Details and flat-lays' : 'Flat-lays'} are being made.
            </Notice>
          )}
          {several.length > 0 && (
            <Notice name="several" about={about.several} act="Look" onAct={() => go(`found/${several[0].id}`)}>
              {several.length === 1 ? '1 photo shows several items' : `${several.length} photos show several items`}
            </Notice>
          )}
          {review.length > 0 && view.only !== 'review' && (
            <Notice name="review" about={about.review} act="Show" onAct={() => change({ ...everything, only: 'review' })}>
              {review.length === 1 ? '1 flat-lay to check' : `${review.length} flat-lays to check`}
            </Notice>
          )}
          {odd.length > 0 && view.only !== 'misfiled' && (
            <Notice name="category" about={about.category} act="Show" onAct={() => (odd.length === 1 ? go(`garment/${odd[0].id}`) : change({ ...everything, only: 'misfiled' }))}>
              {odd.length === 1 ? '1 item may be in the wrong category' : `${odd.length} items may be in the wrong category`}
            </Notice>
          )}
          {due && (
            <Notice name="backup" about={about.backup} days={7} act="Back up" onAct={() => go('settings/backup')}>
              {due}
            </Notice>
          )}
          {unsorted.length > 0 && !progress && (
            <Notice name="finish" about={about.finish} act="Continue" onAct={() => go('sort')}>
              {unsorted.length === 1 ? '1 new item to finish' : `${unsorted.length} new items to finish`}
            </Notice>
          )}
          {progress && (
            <p className="notice" role="status">
              <span>{progress}</span>
            </p>
          )}
            </>
          )}
          {problem && <p className="problem">{problem}</p>}
          {shown.length ? (
            <ul className="grid">
              {shown.map((g) => (
                <Tile key={g.id} g={g} progress={progressOf(g, online, device, !!pcProblem)} s={s} />
              ))}
            </ul>
          ) : view.find.trim() ? (
            <div className="none">
              <p>
                {elsewhere
                  ? `Nothing ${filters ? 'with these filters' : `in ${CATEGORIES[view.category!]}`} matches “${view.find.trim()}”.`
                  : `Nothing matches “${view.find.trim()}”.`}
              </p>
              {elsewhere && (
                <button className="btn" onClick={() => change({ ...everything, find: view.find })}>
                  Search all items
                </button>
              )}
              <button className="btn" onClick={() => change({ find: '' })}>
                Clear search
              </button>
            </div>
          ) : (
            <div className="none">
              <p>{filters ? 'Nothing matches these filters.' : 'Nothing here yet.'}</p>
              <button className="btn" onClick={() => change(everything)}>
                Show everything
              </button>
            </div>
          )}
        </main>
      )}
      {open && (
        <Sheet label="Filter" className="filter-sheet" onClose={() => setOpen(false)}>
          <h2>Filter</h2>
          {types.length > 0 && (
            <Chips
              label="Type"
              options={types}
              chosen={view.types}
              onToggle={(t) => change({ types: toggle(view.types, t) })}
            />
          )}
          {colours.length > 0 && (
            <Chips
              swatches
              label="Colour"
              options={colours.map((c) => [c, COLOURS[c][0]])}
              chosen={view.colours}
              onToggle={(c) => change({ colours: toggle(view.colours, c) })}
            />
          )}
          {materials.length > 0 && (
            <Chips
              label="Material"
              options={materials.map((m) => [m, MATERIALS[m]])}
              chosen={view.materials}
              onToggle={(m) => change({ materials: toggle(view.materials, m) })}
            />
          )}
          <Chips
            label="Occasion"
            options={Object.entries(OCCASIONS) as [Occasion, string][]}
            chosen={view.occasions}
            onToggle={(o) => change({ occasions: toggle(view.occasions, o) })}
          />
          {brands.length > 0 && (
            <Chips
              label="Brand"
              options={[...brands.map((b): [string, string] => [b.key, b.name]), ['', 'No brand']]}
              chosen={view.brands}
              onToggle={(b) => change({ brands: toggle(view.brands, b) })}
            />
          )}
          {conditions.length > 0 && (
            <Chips
              label="Condition"
              options={conditions.map((c) => [c, CONDITIONS[c]])}
              chosen={view.conditions}
              onToggle={(c) => change({ conditions: toggle(view.conditions, c) })}
            />
          )}
          {!!tags?.length && (
            <Chips
              label="Tags"
              options={tags.filter((t) => allTags || few.includes(t) || view.tags.includes(t.key)).map((t) => [t.key, t.name])}
              chosen={view.tags}
              onToggle={(t) => change({ tags: toggle(view.tags, t) })}
              more={
                tags.length > few.length && (
                  <button type="button" className="tag-all" aria-expanded={allTags} onClick={() => setAllTags(!allTags)}>
                    {allTags ? 'Show fewer' : `Show all (${tags.length})`}
                  </button>
                )
              }
            />
          )}
          <Chips
            label="Show only"
            options={[
              ['favourites', `Favourites (${favourites})`],
              ['details', `Missing details (${incomplete})`],
              ['review', `Flat-lay to check (${review.length})`],
              ...(odd.length || view.only === 'misfiled' ? [['misfiled', `Category to check (${odd.length})`] as ['misfiled', string]] : []),
              ...(unworn || view.only === 'unworn' ? [['unworn', `Not worn lately (${unworn})`] as ['unworn', string]] : []),
            ]}
            chosen={[view.only as Exclude<View['only'], 'all'>]}
            onToggle={(o) => change({ only: view.only === o ? 'all' : o })}
          />
            
          <div className="filter-foot">
            {filters > 0 && (
              <button className="btn" onClick={() => change({ ...everything, category: view.category, find: view.find })}>
                Clear
              </button>
            )}
            <button className="btn main" onClick={() => setOpen(false)}>
              {`Show ${shown.length} ${shown.length === 1 ? 'item' : 'items'}`}
            </button>
          </div>
        </Sheet>
      )}
      {selecting && <DeleteFoot s={s} from="items" nameOf={(id) => all.filter((g) => g.id === id && !g.found).map(nameSoFar)[0]} />}
    </>
  )
}

const ids = (items: Garment[]) => items.map((g) => g.id)

/** Photos that were added together and are not finished: which ones, since when, and how far it is */
function Upload({ b }: { b: Batch }) {
  const n = countOf(b)
  const photos = `${n} ${n === 1 ? 'photo' : 'photos'}`
  const adding = b.state === 'adding'
  return (
    <div className="notice-row upload">
      <button className="notice" onClick={() => go(`match/${b.id}`)}>
        {!adding && (
          <span className="faces" aria-hidden="true">
            {facesOf(b).map((id) => (
              <Photo key={id} thumb id={id} alt="" />
            ))}
            {n > 2 && <i>+{n - 2}</i>}
          </span>
        )}
        <span>
          {adding ? `Adding ${b.expected} ${b.expected === 1 ? 'photo' : 'photos'}` : b.state === 'ready' ? `${photos} to match` : b.note ? `${photos} could not be compared` : `Looking at ${photos}`}
          <small>{addedAt(b.created)}</small>
        </span>
        <b>{b.state === 'ready' ? 'Check' : 'Show'}</b>
      </button>
      {!adding && (
        <button className="notice-x" aria-label={n === 1 ? 'Delete this photo' : `Delete these ${photos}`} onClick={() => removeUpload(b)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 7l10 10M17 7 7 17" />
          </svg>
        </button>
      )}
    </div>
  )
}

/** Something the owner may want to know or do. Dismissing it changes nothing else. */
function Notice({ name, about, days, act, onAct, children }: { name: string; about: string[]; /** Comes back after so many days, even if nothing is new */ days?: number; act?: string; onAct?: () => void; children: ReactNode }) {
  const dismissed = useDismissed()
  if (!isDue(dismissed, name, about, days)) return null
  return (
    <div className="notice-row" role={onAct ? undefined : 'status'}>
      {onAct ? (
        <button className="notice" onClick={onAct}>
          <span>{children}</span>
          <b>{act}</b>
        </button>
      ) : (
        <p className="notice">
          <span>{children}</span>
        </p>
      )}
      <button className="notice-x" aria-label="Dismiss" onClick={() => dismiss(name, about)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 7l10 10M17 7 7 17" />
        </svg>
      </button>
    </div>
  )
}

function Tile({ g, progress, s }: { g: Garment; progress: string | null; s: Selection }) {
  const name = nameSoFar(g)
  const page = `${g.found ? 'found' : 'garment'}/${g.id}`
  const look = g.pictures[0]?.flat ? 'tile flat' : 'tile'
  const about = (
    <>
        <Laid g={g} picture={cover(g)} flat={g.pictures[0]?.flat} className="pic">
          {s.on && <Mark on={s.has(g.id)} />}
          {progress && <em className={g.pending.length || progress === 'Needs a look' ? 'act' : ''}>{progress}</em>}
          {g.favourite && (
            <i className="love" role="img" aria-label="Favourite">
              <Heart full />
            </i>
          )}
        </Laid>
        <span className="name">{name}</span>
    </>
  )
  return (
    <li {...s.hold(g.id)}>
      {s.on ? (
        <button className={look} aria-pressed={s.has(g.id)} onClick={() => s.tap(g.id)}>
          {about}
        </button>
      ) : (
        <a href={`#/${page}`} draggable={false} onClick={(e) => (e.preventDefault(), go(page))} className={look}>
          {about}
        </a>
      )}
    </li>
  )
}

export function InstallHint() {
  const install = useInstall()
  if (isInstalled()) return null
  return (
    <div className="hint">
      {install ? (
        <>
          <span>Install it first, so it opens like an app and works offline.</span>
          <button className="btn" onClick={install}>
            Install
          </button>
        </>
      ) : isApple() ? (
        // On iPad and iPhone the installed app has its own storage, apart from Safari's.
        <span>
          <b>Install it before adding items.</b> Tap Share, then Add to Home Screen, and open it from there. Items
          added in Safari do not carry over.
        </span>
      ) : (
        <span>To install it, open your browser’s menu and choose Install app or Add to Home screen.</span>
      )}
    </div>
  )
}

const Rail = () => (
  <svg className="rail" viewBox="0 0 320 150" aria-hidden="true">
    <path className="bar-line" d="M0 22h320" />
    {[58, 126, 194, 262].map((x, i) => (
      <g key={x} transform={`translate(${x} 22)`}>
        <path className="hook" d="M0 0c7-9 13 3 4 8-3 2-4 4-4 8" />
        <path className={`cloth c${i}`} d="M-9 17-32 30l8 20 8-4v66h32V46l8 4 8-20L9 17c-4 7-14 7-18 0Z" />
      </g>
    ))}
  </svg>
)
