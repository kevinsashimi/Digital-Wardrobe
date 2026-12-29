import { useEffect, useRef, useState } from 'react'
import { db, decideFlatlay, editGarment, setJob } from './db'
import { hasAi, useDevice } from './device'
import { EditScreen } from './EditScreen'
import { FillIn, FlatlayWork } from './ItemWork'
import { CATEGORIES, COLOURS, MAX_PHOTOS, OCCASIONS, PATTERNS, PHOTO_KINDS, WARMTH, front, title, type Garment } from './model'
import { back, go } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Heart, Photo, Swatch } from './ui'
import { Viewer, type Shot } from './Viewer'

/** One item. `view` is empty for its page, "edit" while editing it, or the id of an enlarged picture. */
export function GarmentScreen({ id, view }: { id: string; view?: string }) {
  const g = useStored(async () => (await db.garments.get(id)) ?? null, [id])
  const editing = view === 'edit'
  useEffect(() => {
    scrollTo(0, 0) // braces matter: newer browsers return a promise here, which React would try to call
  }, [editing])
  if (g === undefined) return <Waiting title="" onBack={() => back('')} />
  if (!g || g.deleted)
    return (
      <>
        <Bar title="Not found" onBack={() => back('')} />
        <main className="done">
          <p>This garment is no longer in your wardrobe.</p>
        </main>
      </>
    )
  if (editing) return <EditScreen g={g} />

  const shots = shotsOf(g)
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

/** The flat-lay comes first. While a new one is being checked, the photo does, to compare with. */
function shotsOf(g: Garment): Shot[] {
  const own: Shot[] = g.photos.map((p, _, all) => {
    // Several of the same kind are numbered
    const same = all.filter((x) => x.kind === p.kind)
    const label = PHOTO_KINDS[p.kind].label
    return { label: same.length > 1 ? `${label} ${same.indexOf(p) + 1}` : label, id: p.full, thumb: p.thumb }
  })
  const flat = g.flatlay && { label: g.pending ? 'Current flat-lay' : 'Flat-lay', id: g.flatlay.full, thumb: g.flatlay.thumb, flat: true }
  const fresh = g.pending && { label: 'New flat-lay', id: g.pending.full, thumb: g.pending.thumb, flat: true }
  // For a comparison: the front view, the flat-lay in use, the new one, and then any others
  const [first, ...rest] = front(g) ? own : [null, ...own]
  return (fresh ? [first, flat, fresh, ...rest] : [flat, ...own]).filter((s): s is Shot => !!s)
}

function Item({ g, shots }: { g: Garment; shots: Shot[] }) {
  const device = useDevice()
  const enlarge = (s: Shot) => go(`garment/${g.id}/${s.id}`)
  return (
    <main className="item">
      <div className="item-top">
        <button className="round" onClick={() => back('')} aria-label="Back">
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
      {g.pending ? <Compare g={g} onOpen={enlarge} shots={shots} /> : <Gallery g={g} shots={shots} onOpen={enlarge} />}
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
        <FlatlayWork g={g} />
        <FillIn g={g} />
        {hasAi(device) && front(g) && !g.flatlay && !g.pending && !g.jobs.flatlay && (
          <button className="btn main" onClick={() => setJob(g.id, 'flatlay', { state: 'queued' })}>
            Make flat-lay
          </button>
        )}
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
          {shots.map((s) => (
            <button key={s.id} className={s.flat ? 'gallery-shot flat' : 'gallery-shot'} aria-label={`Enlarge: ${s.label}`} onClick={() => onOpen(s)}>
              <Photo id={s.id} alt={`${title(g)}, ${s.label.toLowerCase()}`} />
            </button>
          ))}
        </div>
        {shots.length > 1 && (
          <span className="gallery-count" aria-live="polite">
            {now + 1}/{shots.length}
          </span>
        )}
      </div>
      <div className="gallery-thumbs">
        {shots.map((s, i) => (
          <button key={s.id} className={s.flat ? 'flat' : ''} aria-pressed={i === now} onClick={() => show(i)}>
            <Photo thumb id={s.thumb} alt="" />
            <span>{s.label}</span>
          </button>
        ))}
        {g.photos.length < MAX_PHOTOS && (
          <button className="gallery-add" onClick={() => go(`garment/${g.id}/edit`)}>
            <i>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </i>
            <span>Add photo</span>
          </button>
        )}
      </div>
    </section>
  )
}

function Compare({ g, shots, onOpen }: { g: Garment; shots: Shot[]; onOpen: (s: Shot) => void }) {
  const device = useDevice()
  const fresh = shots.find((s) => s.id === g.pending?.full)!
  const mine = front(g)
  // Without a front view it is compared with the flat-lay in use, if there is one.
  const other = shots.find((s) => s.id === (mine ?? g.flatlay)?.full)
  const pair = other ? [other, fresh] : [fresh]
  return (
    <section className="pictures review">
      <div className="compare">
        {pair.map((s) => (
          <figure key={s.id}>
            <button className="open" aria-label={`Enlarge: ${s.label}`} onClick={() => onOpen(s)}>
              <span className={s.flat ? 'big flat' : 'big'}>
                <Photo id={s.id} alt={s.label} />
              </span>
            </button>
            <figcaption>{s.label}</figcaption>
          </figure>
        ))}
      </div>
      <h2>Is it the same garment?</h2>
      <p>Tap a picture to enlarge it, then swipe to compare. AI pictures can change small details such as logos and text.</p>
      <div className="row">
        <button className="btn main" onClick={() => decideFlatlay(g.id, true)}>
          {g.flatlay ? 'Replace the current one' : 'Use flat-lay'}
        </button>
        {hasAi(device) && mine && (
          <button
            className="btn"
            onClick={async () => {
              await decideFlatlay(g.id, false)
              await setJob(g.id, 'flatlay', { state: 'queued' })
            }}
          >
            Try again
          </button>
        )}
        <button className="btn" onClick={() => decideFlatlay(g.id, false)}>
          {g.flatlay ? 'Keep the current one' : 'Reject'}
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
      <dt>{g.occasions.length > 1 ? 'Occasions' : 'Occasion'}</dt>
      <dd>{g.occasions.length ? g.occasions.map((o) => OCCASIONS[o]).join(', ') : none}</dd>
      <dt>Warmth</dt>
      <dd>{g.warmth ? WARMTH[g.warmth] : none}</dd>
      <dt>Good in the rain</dt>
      <dd>{g.rain ? 'Yes' : 'No'}</dd>
      <dt>Brand</dt>
      <dd>{g.brand.trim() || none}</dd>
      <dt>Added</dt>
      <dd>{new Date(g.created).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</dd>
    </dl>
  )
}
