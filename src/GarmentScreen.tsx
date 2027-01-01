import { useEffect, useRef, useState } from 'react'
import { db, decideFlatlay, editGarment, keepCategory, setJob } from './db'
import { hasAi, useDevice } from './device'
import { EditScreen } from './EditScreen'
import { ItemWork } from './ItemWork'
import { misfiled, misfiledText } from './misfiled'
import { isSample } from './samples'
import { CATEGORIES, COLOURS, CONDITIONS, MATERIALS, OCCASIONS, PATTERNS, TYPES, WARMTH, flatFor, lookingAt, title, type Fresh, type Garment } from './model'
import { back, go, goInstead, leaveItem } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Heart, Photo, Swatch, Turn } from './ui'
import { Viewer, type Shot } from './Viewer'
import { Wear } from './Wear'
import { NewPhoto } from './NewPhoto'
import { ItemWorn } from './Wearing'

/** One item. `view` is empty for its page, "edit" while editing it, or the id of an enlarged picture. */
export function GarmentScreen({ id, view, picture }: { id: string; view?: string; /** While editing: the enlarged one */ picture?: string }) {
  const g = useStored(async () => (await db.garments.get(id)) ?? null, [id])
  const editing = view === 'edit'
  useEffect(() => {
    scrollTo(0, 0) // braces matter: newer browsers return a promise here, which React would try to call
  }, [editing])
  // What is not the owner's yet has a page of its own. Only its details are changed here.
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
  if (editing) return <EditScreen g={g} picture={picture} />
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
      <section className="about">
        <div className="about-head">
          <div>
            <h1>{title(g)}</h1>
            {g.brand.trim() && <p>{g.brand}</p>}
          </div>
          <button className="btn" onClick={() => go(`garment/${g.id}/edit`)}>
            Edit
          </button>
        </div>
        <ItemWorn g={g} />
        <Misfiled g={g} />
        <ItemWork g={g} />
      </section>
      <Wear g={g} />
      <section className="about more-facts">
        <Facts g={g} />
      </section>
    </main>
  )
}

/** Pictures side by side in a row that is swiped, with a small copy of each below. */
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
    <section className="gallery" aria-label="Pictures">
      <div className="gallery-frame">
        <div
          ref={strip}
          className="gallery-strip"
          onScroll={(e) => {
            const s = e.currentTarget
            setAt(Math.round(s.scrollLeft / s.clientWidth))
          }}
        >
          {shots.map((s, i) => (
            <button key={s.id} className={s.flat ? 'gallery-shot flat' : 'gallery-shot'} aria-label={`Enlarge picture ${i + 1}`} onClick={() => onOpen(s)}>
              <Photo id={s.id} alt={`${title(g)}, picture ${i + 1}`} />
            </button>
          ))}
        </div>
        <Turn at={now} count={shots.length} show={show} />
        {shots.length > 1 && (
          <span className="gallery-count" aria-live="polite">
            {now + 1}/{shots.length}
          </span>
        )}
      </div>
      {shots.length > 1 && (
        <div className="gallery-thumbs">
          {shots.map((s, i) => (
            <button key={s.id} className={s.flat ? 'flat' : ''} aria-label={`Picture ${i + 1}`} aria-pressed={i === now} onClick={() => show(i)}>
              <Photo thumb id={s.thumb} alt="" />
            </button>
          ))}
        </div>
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

function Facts({ g }: { g: Garment }) {
  const none = <span className="unset">Not set</span>
  return (
    <dl className="facts">
      <dt>Category</dt>
      <dd>{g.category ? CATEGORIES[g.category] : none}</dd>
      <dt>Type</dt>
      <dd>{(g.category && g.type && TYPES[g.category][g.type]) || none}</dd>
      <dt>{g.colours.length > 1 ? 'Colours' : 'Colour'}</dt>
      <dd>
        {g.colours.length
          ? g.colours.map((c) => (
              <span key={c} className="fact-colour">
                <Swatch colour={c} />
                {COLOURS[c][0]}
              </span>
            ))
          : none}
      </dd>
      <dt>Pattern</dt>
      <dd>{g.pattern ? PATTERNS[g.pattern] : none}</dd>
      <dt>Material</dt>
      <dd>{g.material ? MATERIALS[g.material] : none}</dd>
      <dt>{g.occasions.length > 1 ? 'Occasions' : 'Occasion'}</dt>
      <dd>{g.occasions.length ? g.occasions.map((o) => OCCASIONS[o]).join(', ') : none}</dd>
      <dt>Warmth</dt>
      <dd>{g.warmth ? WARMTH[g.warmth] : none}</dd>
      <dt>Condition</dt>
      <dd>{g.condition ? CONDITIONS[g.condition] : none}</dd>
      <dt>Good in the rain</dt>
      <dd>{g.rain ? 'Yes' : 'No'}</dd>
      {g.tags.length > 0 && (
        <>
          <dt>{g.tags.length > 1 ? 'Tags' : 'Tag'}</dt>
          <dd>{g.tags.join(', ')}</dd>
        </>
      )}
      <dt>Brand</dt>
      <dd>{g.brand.trim() || none}</dd>
      {!isSample(g.id) && (
        <>
          <dt>Added</dt>
          <dd>{new Date(g.created).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</dd>
        </>
      )}
    </dl>
  )
}
