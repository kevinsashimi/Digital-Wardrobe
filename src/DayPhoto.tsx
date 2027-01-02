// A day in the diary that began with a photo: taking it, waiting for the AI, and what the owner is asked about it.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ask, choose } from './ask'
import { best, ground } from './Board'
import { addFromDay, addWornPhoto, db, leaveOut, settleWorn } from './db'
import { hasAi, newPhotoJob, useDevice } from './device'
import { Bin } from './Entry'
import { FindWindow, Shot as Small } from './Finding'
import { cutOut } from './images'
import { title, type Garment, type Worn } from './model'
import { piecesOf } from './pieces'
import { similar } from './recognise'
import { go } from './router'
import { useAtWork } from './ItemWork'
import { Photo, Tick, canTakePhotos, explain, lend, toggle } from './ui'
import type { Shot } from './Viewer'
import { removeWorn } from './Wearing'
import { forgetPhoto, forgetWorn, lookOnceMore, retake, useWornHoldup } from './wornphoto'

/** Asks for the camera or the gallery first, where there is a camera. */
function usePick(label: string, onFile: (file: File) => Promise<unknown>) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  async function pick() {
    const chosen = canTakePhotos()
      ? await choose<'camera' | 'gallery'>(label, [
          { value: 'camera', label: 'Take photo' },
          { value: 'gallery', label: 'Choose from gallery' },
        ])
      : 'gallery'
    if (!chosen || !input.current) return
    if (chosen === 'camera') input.current.setAttribute('capture', 'environment')
    else input.current.removeAttribute('capture')
    input.current.click()
  }
  const field = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      hidden
      onChange={async (e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return
        setBusy(true)
        try {
          await onFile(file)
        } catch (x) {
          ask({ title: 'This photo could not be added', text: explain(x), yes: 'OK', only: true })
        }
        setBusy(false)
      }}
    />
  )
  return { pick, busy, field }
}

export function PhotoButton({ day, today }: { day: string; today: boolean }) {
  const label = today && canTakePhotos() ? 'Take a photo' : 'Add a photo'
  const { pick, busy, field } = usePick(label, (file) => addWornPhoto(day, file))
  return (
    <>
      <button className="add-way" style={ground('sky')} disabled={busy} onClick={pick}>
        <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
          <path d="M4 8h3.500l1.500-2.500h6L16.500 8H20v11H4Z" />
          <circle cx="12" cy="13" r="3.500" />
        </svg>
        <b>{busy ? 'Adding' : label}</b>
        <small>The app finds what you {today ? 'are wearing' : 'wore'}</small>
      </button>
      {field}
    </>
  )
}

/** The photo of the day first, then what was worn */
export const shotsOf = (w: Pick<Worn, 'photo'>, items: Garment[]): Shot[] => [
  ...(w.photo ? [{ id: w.photo.full, thumb: w.photo.thumb, name: 'Your photo' }] : []),
  ...items.map((g) => {
    const { picture, flat } = best(g)
    return { id: picture.full, thumb: picture.thumb, flat, name: title(g) }
  }),
]

/** In Edit: the photo, and what can be done with it. `onDelete` comes before it is gone. */
export function PhotoOfDay({ w, onSee, onDelete }: { w: Worn; onSee: () => void; onDelete: () => Promise<boolean> }) {
  const ai = hasAi(useDevice())
  const held = useWornHoldup()
  const label = canTakePhotos() ? 'Retake photo' : 'Replace photo'
  const { pick, busy, field } = usePick(label, (file) => retake(w, file))
  const looking = w.seen && w.seen.state !== 'ready' && !w.seen.note
  return (
    <div className="day-photo">
      <button aria-label="Enlarge your photo" onClick={onSee}>
        <Photo id={w.photo!.full} alt="" />
      </button>
      {looking ? (
        <div role="status">
          <b>
            {!held && <span className="spin" aria-hidden="true" />}
            {held ? 'Your photo is saved.' : 'Finding what you are wearing'}
          </b>
          <p>{held ?? (w.items.length ? 'The items below stay as they are.' : '')}</p>
        </div>
      ) : (
        <div>
          {w.seen?.note && <p>{w.seen.note}</p>}
          {ai && (
            <button className="link" disabled={busy} onClick={pick}>
              {busy ? 'Adding' : label}
            </button>
          )}
          <button
            className="link bad"
            disabled={busy}
            onClick={async () => {
              const sure = await ask({ title: 'Delete this photo?', text: w.items.length ? 'Your items stay in this day.' : 'There are no items in this day, so nothing of it stays in your diary.', yes: 'Delete', danger: true })
              if (sure && (await onDelete())) await forgetPhoto(w)
            }}
          >
            Delete photo
          </button>
          <p>Only removes the photo. Your items stay in this day.</p>
        </div>
      )}
      {field}
    </div>
  )
}

/** While another photo of a day is compared, or when that did not work */
export function LookingAgain({ w }: { w: Worn }) {
  const held = useWornHoldup()
  const { state, note } = w.seen!
  if (state === 'ready') return null
  return (
    <div className="day-again" role="status">
      {!held && !note && <span className="spin" aria-hidden="true" />}
      <p>{note ?? held ?? 'Comparing your new photo with your wardrobe'}</p>
      {note && (
        <button className="link" onClick={() => lookOnceMore(w.id)}>
          Try again
        </button>
      )}
    </div>
  )
}

/** Until it is known what is worn */
export function Looking({ w }: { w: Worn }) {
  const held = useWornHoldup()
  const pc = useDevice()?.pc
  const { note } = w.seen!
  return (
    <div className="worn day-look">
      <Photo thumb id={w.photo!.thumb} alt="Your photo" />
      <div role="status">
        {note ? (
          <b>{note}</b>
        ) : (
          <b>
            {!held && <span className="spin" aria-hidden="true" />}
            {held ? 'Your photo is saved.' : 'Finding what you are wearing'}
          </b>
        )}
        <p>{note ? 'You can also choose the items yourself, with Change.' : (held ?? `It compares your photo with your wardrobe. ${pc ? 'You can close the app.' : 'Keep the app open.'}`)}</p>
        <div>
          {note ? (
            <>
              <button className="btn main" onClick={() => lookOnceMore(w.id)}>
                Try again
              </button>
              <button className="btn" onClick={() => go(`worn/${w.id}`)}>
                Change
              </button>
            </>
          ) : (
            <button className="btn" onClick={() => forgetWorn(w)}>
              Cancel
            </button>
          )}
        </div>
      </div>
      {note && <Bin onClick={() => removeWorn(w)} />}
    </div>
  )
}
/** The parts of the photo that show these things, ready for <Photo>. Empty until they are cut out. */
function useCuts(w: Worn, ns: number[]): (n: number) => string | null {
  const [there, setThere] = useState<number[]>([])
  const name = (n: number) => `day-${w.id}-${n}`
  const all = ns.join()
  useEffect(() => {
    if (!w.photo || !w.seen || !ns.length) return
    const made: string[] = []
    let gone = false
    const { items } = w.seen
    db.images
      .get(w.photo.full)
      .then(async (row) => {
        if (!row) return
        const cuts = await cutOut(row.blob, ns.map((n) => items[n].box))
        if (gone) return
        cuts.forEach((c, i) => made.push(lend(name(ns[i]), c)))
        setThere(ns)
      })
      .catch(() => {})
    return () => {
      gone = true
      made.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [w.photo?.full, all])
  return (n) => (there.includes(n) ? name(n) : null)
}
const Cut = ({ id }: { id: string | null }) => (id ? <Photo thumb id={id} alt="" /> : <span className="blank" />)

/** Which of them were just added here, for as long as the app is open */
const added = new Map<string, string[]>()

/** What the AI was not sure of, and what it did not know. In Edit, what was left out. */
export function Questions({ w, all, editing = false }: { w: Worn; all: Garment[]; editing?: boolean }) {
  const seen = w.seen
  const ready = seen?.state === 'ready'
  const news = !ready ? [] : editing ? [...seen.news, ...seen.left].sort((a, b) => a - b) : seen.news
  const asks = ready && !editing ? seen.ask : []
  const cut = useCuts(w, useMemo(() => [...asks.map((a) => a.n), ...news], [asks.map((a) => a.n).join(), news.join()]))
  // Rings and earrings are found too, but hardly anybody files each of them.
  const [on, setOn] = useState<number[] | null>(null)
  const [finding, setFinding] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const atWork = useAtWork()
  const byId = new Map(all.map((g) => [g.id, g]))
  if (!seen || !w.photo) return null
  const ticked = (on ?? (editing ? [] : news.filter((n) => seen.items[n].type !== 'jewellery'))).filter((n) => news.includes(n))
  const fresh = (added.get(w.id) ?? []).filter((id) => w.items.includes(id) && byId.get(id)?.pictures.some((p) => p.job && p.job.state !== 'failed'))

  async function add() {
    setBusy(true)
    try {
      const photo = await db.images.get(w.photo!.full)
      if (!photo) throw new Error('The photo is missing.')
      const withIt = (n: number) => seen!.items.flatMap((i, x) => (i.on === n ? [x] : []))
      const ns = [...ticked].sort((a, b) => a - b)
      const pieces = await piecesOf(photo.blob, seen!.items, ns, withIt)
      const ids = await addFromDay(w.id, pieces.map((p, i) => ({ ...p, n: ns[i] })), await newPhotoJob())
      added.set(w.id, [...(added.get(w.id) ?? []), ...ids])
    } catch (e) {
      ask({ title: 'The items could not be added', text: explain(e), yes: 'OK', only: true })
    }
    setBusy(false)
  }

  return (
    <>
      {asks.map(({ n, ids }) => {
        const could = ids.flatMap((id) => byId.get(id) ?? [])
        return (
          <section className="which" key={n} aria-label={`Which one is the ${seen.items[n].name}?`}>
            <h3>
              <Cut id={cut(n)} />
              {could.length > 1 ? 'Which one is it?' : could.length ? 'Is it this one?' : 'This is no longer in your wardrobe.'}
            </h3>
            <div>
              {could.map((g) => (
                <button key={g.id} onClick={() => settleWorn(w.id, n, g.id)}>
                  <Small g={g} />
                  {title(g)}
                </button>
              ))}
              <button onClick={() => settleWorn(w.id, n)}>{could.length > 2 ? 'None of them' : could.length > 1 ? 'Neither' : could.length ? 'No' : 'OK'}</button>
            </div>
          </section>
        )
      })}
      {news.length > 0 && (
        <section className="newly" aria-label={editing ? 'Also in this photo' : 'Not in your wardrobe yet'}>
          <h3>{editing ? 'Also in this photo' : 'Not in your wardrobe yet'}</h3>
          {!editing && <p>Add them, and they count for this day too.</p>}
          <ul>
            {news.map((n) => (
              <li key={n}>
                <button aria-pressed={ticked.includes(n)} disabled={busy} onClick={() => setOn(toggle(ticked, n))}>
                  <Cut id={cut(n)} />
                  <b>{seen.items[n].name}</b>
                  <i className="chosen-mark">
                    <Tick />
                  </i>
                </button>
                {all.length > 0 && (
                  <button className="link" disabled={busy} onClick={() => setFinding(n)} aria-label={`I have this already: ${seen.items[n].name}`}>
                    I have this already
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="newly-acts">
            {!editing && (
              <button className="btn" disabled={busy} onClick={() => leaveOut(w.id)}>
                Leave out
              </button>
            )}
            <button className="btn main" disabled={busy || !ticked.length} onClick={add}>
              {busy ? 'Adding' : ticked.length ? `Add ${ticked.length} ${ticked.length === 1 ? 'item' : 'items'}` : 'Add items'}
            </button>
          </div>
        </section>
      )}
      {!editing && fresh.length > 0 && (
        <p className="day-fresh" role="status">
          {fresh.length === 1 ? '1 new item' : `${fresh.length} new items`} in your wardrobe. {atWork ? 'Details and flat-lays are being made.' : ''}
        </p>
      )}
      {finding !== null && (
        <FindWindow
          heading="Which one is it?"
          sorting="The most similar first"
          items={similar(seen.items[finding], all)}
          onPick={(g) => {
            settleWorn(w.id, finding, g.id)
            setFinding(null)
          }}
          onClose={() => setFinding(null)}
        />
      )}
    </>
  )
}
