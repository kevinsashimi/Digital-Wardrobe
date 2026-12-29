import { useState } from 'react'
import { ask } from './ask'
import { addPhoto, removeFlatlay, removePhoto } from './db'
import { MAX_PHOTOS, PHOTO_KINDS, front, pictureCount, type Garment, type OwnPhoto, type PhotoKind } from './model'
import { Photo, PickPhotos, explain } from './ui'

const onlyOne = () =>
  ask({
    title: 'This is the only picture',
    text: 'An item needs at least one. Add another picture first, or delete the whole item at the bottom of this page.',
    yes: 'OK',
    only: true,
  })

export async function askRemoveFlatlay(g: Garment) {
  if (pictureCount(g) === 1) return onlyOne()
  if (await ask({ title: 'Delete the flat-lay?', text: 'Your own photos stay.', yes: 'Delete', danger: true })) await removeFlatlay(g.id)
}

/** The owner's own photos of an item: what there is, and what could be added. */
export function PhotoEditor({ g }: { g: Garment }) {
  const [adding, setAdding] = useState<PhotoKind | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const has = (k: PhotoKind) => g.photos.some((p) => p.kind === k)
  const room = MAX_PHOTOS - g.photos.length
  // What is missing is offered by name. There can be any number of other photos.
  const offers = (Object.keys(PHOTO_KINDS) as PhotoKind[]).filter((k) => k === 'other' || !has(k))

  async function remove(p: OwnPhoto) {
    if (pictureCount(g) === 1) return onlyOne()
    const isFront = p === front(g)
    const sure = await ask({
      title: 'Delete this photo?',
      text: isFront
        ? 'New flat-lays and automatic details are made from this photo. To make them again later, you would have to add a new front view.'
        : 'It is removed from this item. This cannot be undone.',
      yes: 'Delete',
      danger: true,
    })
    if (sure) await removePhoto(g.id, p.full)
  }

  async function add(kind: PhotoKind, files: File[]) {
    setBusy(true)
    setProblem(null)
    try {
      for (const f of files.slice(0, kind === 'other' ? room : 1)) await addPhoto(g.id, f, kind)
      if (kind === 'other' && files.length > room) setProblem(`An item can have ${MAX_PHOTOS} photos. The rest were not added.`)
      setAdding(null)
    } catch (e) {
      setProblem(explain(e))
    }
    setBusy(false)
  }

  return (
    <section className="photos" aria-label="Photos">
      <h2>Photos</h2>
      <ul>
        {g.flatlay && (
          <li>
            <span className="photo flat">
              <Photo thumb id={g.flatlay.thumb} alt="Flat-lay" />
              <Remove what="flat-lay" onClick={() => askRemoveFlatlay(g)} />
            </span>
            Flat-lay
          </li>
        )}
        {g.photos.map((p) => (
          <li key={p.full}>
            <span className="photo">
              <Photo thumb id={p.thumb} alt={PHOTO_KINDS[p.kind].label} />
              <Remove what={PHOTO_KINDS[p.kind].label.toLowerCase()} onClick={() => remove(p)} />
            </span>
            {PHOTO_KINDS[p.kind].label}
          </li>
        ))}
        {room > 0 &&
          offers.map((k) => (
            <li key={k}>
              <button className="photo more" aria-pressed={adding === k} aria-label={`Add: ${PHOTO_KINDS[k].add}`} onClick={() => setAdding(adding === k ? null : k)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
              {PHOTO_KINDS[k].add}
            </li>
          ))}
      </ul>
      {adding ? (
        <div className="working">
          <p>{PHOTO_KINDS[adding].hint}</p>
          <div className="row">
            <PickPhotos camera disabled={busy} onPick={(f) => add(adding, f)}>
              Take photo
            </PickPhotos>
            <PickPhotos many={adding === 'other'} disabled={busy} className="btn main" onPick={(f) => add(adding, f)}>
              {busy ? 'Adding' : 'Choose photo'}
            </PickPhotos>
            <button className="link" disabled={busy} onClick={() => setAdding(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        room > 0 && (!has('back') || !has('worn')) && (
          <p className="saved">
            {!has('back') && !has('worn')
              ? 'Try adding the back, or a photo of you wearing it, to see how it really looks.'
              : has('back')
                ? 'Try adding a photo of you wearing it, to see how it really looks.'
                : 'Try adding the back too.'}
          </p>
        )
      )}
      {problem && <p className="problem">{problem}</p>}
    </section>
  )
}

const Remove = ({ what, onClick }: { what: string; onClick: () => void }) => (
  <button className="photo-x" aria-label={`Delete ${what}`} onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m7 7 10 10M17 7 7 17" />
    </svg>
  </button>
)
