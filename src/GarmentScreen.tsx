import { useEffect, useRef, useState } from 'react'
import { ask } from './ask'
import { askDelete } from './bin'
import { Cutout, grounded } from './Board'
import { db, decideFlatlay, editGarment, keepCategory, liveOutfits, notMine, setJob, whereUsed } from './db'
import { DetailRows } from './DetailRows'
import { hasAi, useDevice } from './device'
import { PhotosScreen } from './EditScreen'
import { ItemWork } from './ItemWork'
import { misfiled, misfiledText } from './misfiled'
import { isSample } from './samples'
import { CATEGORIES, MATERIALS, OCCASIONS, WARMTH, flatFor, lookingAt, title, type Fresh, type Garment } from './model'
import { back, go, goInstead, leaveItem } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Heart, Photo, Turn } from './ui'
import { Viewer, type Shot } from './Viewer'
import { Wear } from './Wear'
import { NewPhoto } from './NewPhoto'
import { WearToday, useHistory } from './Wearing'
import { dateOf } from './worn'

/** One item. `view` is empty for its page, "edit" for its photos, or the id of an enlarged picture. */
export function GarmentScreen({ id, view, picture }: { id: string; view?: string; /** Among the photos: the enlarged one */ picture?: string }) {
  const g = useStored(async () => (await db.garments.get(id)) ?? null, [id])
  const editing = view === 'edit'
  useEffect(() => {
    scrollTo(0, 0) // braces matter: newer browsers return a promise here, which React would try to call
  }, [editing])
  // What is not the owner's yet has a page of its own. Only its photos are changed here.
  const wished = !!g?.wish && !g.deleted && !editing
  const several = !!g?.found && !g.deleted
  useEffect(() => {
    if (several) goInstead(`found/${id}`)
    else if (wished) goInstead(`check/${id}`)
  }, [several, wished])
  if (g === undefined || several || wished) return <Waiting title="" onBack={() => leaveItem()} />
  if (!g || g.deleted)
    return (
      <>
        <Bar title="Not found" onBack={() => leaveItem()} />
        <main className="done">
          <p>This item is no longer in your wardrobe.</p>
        </main>
      </>
    )
  if (editing) return <PhotosScreen g={g} picture={picture} />
  if (lookingAt(g)) return <NewPhoto g={g} />

  const fresh = g.pending[0]
  const shots = fresh ? comparison(g, fresh) : shotsOf(g)
  return (
    <>
      {view && (
        <Viewer
          shots={shots}
          start={Math.max(0, shots.findIndex((s) => s.id === view))}
          onClose={() => back(`garment/${id}`)}
        />
      )}
      <Item g={g} shots={shots} />
    </>
  )
}

/** The pictures in the owner's order. No labels: they speak for themselves. */
const shotsOf = (g: Garment): Shot[] => g.pictures.map((p) => ({ id: p.full, thumb: p.thumb, flat: p.flat }))

/** A new flat-lay beside the photo it was made from, and the one it would replace. Here it matters which is which. */
function comparison(g: Garment, fresh: Fresh): Shot[] {
  const photo = g.pictures.find((p) => p.full === fresh.of)
  const now = flatFor(g, fresh)
  return [
    ...(photo ? [{ label: 'Your photo', id: photo.full, thumb: photo.thumb }] : []),
    { label: 'New flat-lay', id: fresh.full, thumb: fresh.thumb, flat: true },
    ...(now ? [{ label: 'Current flat-lay', id: now.full, thumb: now.thumb, flat: true }] : []),
  ]
}

/** A wrong category spoils the suggestions, so the app asks. Nothing moves by itself. */
function Misfiled({ g }: { g: Garment }) {
  const to = misfiled(g)
  if (!to) return null
  return (
    <div className="working" role="status">
      <p>
        <b>{title(g)}</b> {misfiledText(g)}
      </p>
      <div className="row">
        <button className="btn main" onClick={() => editGarment(g.id, { category: to.category, ...(to.type && { type: to.type }) })}>
          Move to {CATEGORIES[to.category]}
        </button>
        <button className="btn" onClick={() => keepCategory(g.id)}>
          It’s right
        </button>
      </div>
    </div>
  )
}

function Item({ g, shots }: { g: Garment; shots: Shot[] }) {
  const enlarge = (s: Shot) => go(`garment/${g.id}/${s.id}`)
  return (
    <main className="item">
      <div className="item-top">
        <button className="round" onClick={() => leaveItem()} aria-label="Back">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m14.5 5-7 7 7 7" />
          </svg>
        </button>
        <button
          className={g.favourite ? 'round loved' : 'round'}
          aria-pressed={g.favourite}
          aria-label="Favourite"
          onClick={() => editGarment(g.id, { favourite: !g.favourite })}
        >
          <Heart full={g.favourite} />
        </button>
      </div>
      {g.pending[0] ? <Compare g={g} fresh={g.pending[0]} onOpen={enlarge} shots={shots} /> : <Gallery g={g} shots={shots} onOpen={enlarge} />}
      <div className="about">
        <header>
          {g.brand.trim() && <p className="brand-name">{g.brand}</p>}
          <h1>{title(g)}</h1>
          {inWords(g) && <p>{inWords(g)}</p>}
        </header>
        <Misfiled g={g} />
        <ItemWork g={g} />
        <Numbers g={g} />
        <div className="two">
          <WearToday g={g} />
          <button className="btn" onClick={() => go(`garment/${g.id}/edit`)}>
            <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
              <rect x="4" y="5" width="16" height="14" rx="3" />
              <path d="m5 17 5-5 4 4 2.500-2.500L20 17" />
              <circle cx="15.500" cy="9" r="1.300" />
            </svg>
            Photos
          </button>
        </div>
        <Wear g={g} />
        <DetailRows g={g} />
        <Leave g={g} />
      </div>
    </main>
  )
}

/** "Cotton, light. Good for casual and work." */
function inWords(g: Garment): string {
  const made = [g.material && MATERIALS[g.material], g.warmth && WARMTH[g.warmth]].filter(Boolean).join(', ')
  const all = g.occasions.slice(0, 3).map((o) => OCCASIONS[o].toLowerCase())
  const good = all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]
  return [made && `${made[0]}${made.slice(1).toLowerCase()}.`, good && `Good for ${good}.`].filter(Boolean).join(' ')
}

/** How often and when it was worn, and how many saved outfits it is in */
function Numbers({ g }: { g: Garment }) {
  const h = useHistory()
  const outfits = useStored(liveOutfits)
  if (!h || !outfits) return null
  const { count, last } = h.item(g.id)
  const sets = outfits.filter((o) => o.items.includes(g.id)).length
  return (
    <div className="numbers">
      <p>
        <b>{count}</b> {count === 1 ? 'time worn' : 'times worn'}
      </p>
      <p>
        <b>{!last ? 'Never' : last === h.today ? 'Today' : dateOf(last).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(last.slice(0, 4) !== h.today.slice(0, 4) && { year: '2-digit' }) })}</b> {last ? 'last worn' : 'worn'}
      </p>
      <p>
        <b>{sets}</b> {sets === 1 ? 'outfit' : 'outfits'}
      </p>
    </div>
  )
}

/** The ways out of the wardrobe */
function Leave({ g }: { g: Garment }) {
  async function wish() {
    const where = await whereUsed(g.id)
    if (where && !(await ask({ title: 'Move it to your wishlist?', text: `It is in ${where}. It is not shown there until you say that you bought it.`, yes: 'Move' }))) return
    await notMine(g.id)
    goInstead(`check/${g.id}`)
  }
  return (
    <div className="ways-out">
      {!isSample(g.id) && (
        <button className="link" onClick={wish}>
          Move to Wishlist
        </button>
      )}
      <button className="link bad" onClick={async () => (await askDelete('items', [g.id], title(g))) && leaveItem()}>
        Delete
      </button>
    </div>
  )
}

/** The pictures in a row that is swiped. Flat-lays lie on the colour of the item. */
function Gallery({ g, shots, onOpen }: { g: Garment; shots: Shot[]; onOpen: (s: Shot) => void }) {
  const [at, setAt] = useState(0)
  const strip = useRef<HTMLDivElement>(null)
  const now = Math.min(at, shots.length - 1)
  const show = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: 'smooth' })
  // Browsers keep showing the same picture when one is put before it. A new flat-lay is what the owner waits for.
  const first = shots[0]?.id
  useEffect(() => {
    const frame = requestAnimationFrame(() => strip.current?.scrollTo({ left: 0, behavior: 'instant' }))
    return () => cancelAnimationFrame(frame)
  }, [first])
  return (
    <section className="gallery" aria-label="Pictures" style={grounded(g)}>
      <div
        ref={strip}
        className="gallery-strip"
        onScroll={(e) => {
          const s = e.currentTarget
          setAt(Math.round(s.scrollLeft / s.clientWidth))
        }}
      >
        {shots.map((s, i) => {
          const alt = `${title(g)}, picture ${i + 1}`
          const picture = g.pictures.find((p) => p.full === s.id)
          return (
            <button key={s.id} className={s.flat ? 'gallery-shot flat' : 'gallery-shot'} aria-label={`Enlarge picture ${i + 1}`} onClick={() => onOpen(s)}>
              {s.flat && picture ? <Cutout large g={g} picture={picture} alt={alt} /> : <Photo id={s.id} alt={alt} />}
            </button>
          )
        })}
      </div>
      <Turn at={now} count={shots.length} show={show} />
      {shots.length > 1 && (
        <span className="gallery-count" aria-live="polite">
          {now + 1}/{shots.length}
        </span>
      )}
    </section>
  )
}

/** Only for a flat-lay that would replace another. The first one is put in place by itself. */
function Compare({ g, fresh, shots, onOpen }: { g: Garment; fresh: Fresh; shots: Shot[]; onOpen: (s: Shot) => void }) {
  const device = useDevice()
  const source = g.pictures.find((p) => p.full === fresh.of)
  const more = g.pending.length - 1
  return (
    <section className="pictures review">
      <div className="compare">
        {shots.slice(0, 2).map((s) => (
          <figure key={s.id}>
            <button className="open" aria-label={`Enlarge: ${s.label}`} onClick={() => onOpen(s)}>
              <span className={s.flat ? 'big flat' : 'big'}>
                <Photo id={s.id} alt={s.label!} />
              </span>
            </button>
            <figcaption>{s.label}</figcaption>
          </figure>
        ))}
      </div>
      <h2>Is it the same item?</h2>
      <p>
        Tap a picture to enlarge it, then swipe to compare. AI pictures can change small details such as logos and text.
        {more > 0 && ` There ${more === 1 ? 'is 1 more flat-lay' : `are ${more} more flat-lays`} to check after this.`}
      </p>
      <div className="row">
        <button className="btn main" onClick={() => decideFlatlay(g.id, fresh.full, true)}>
          Replace the current one
        </button>
        {hasAi(device) && source && (
          <button
            className="btn"
            onClick={async () => {
              await decideFlatlay(g.id, fresh.full, false)
              await setJob(g.id, source.full, { kind: 'flatlay', fill: false, state: 'queued' })
            }}
          >
            Try again
          </button>
        )}
        <button className="btn" onClick={() => decideFlatlay(g.id, fresh.full, false)}>
          Keep the current one
        </button>
      </div>
    </section>
  )
}
