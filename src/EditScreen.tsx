import { useEffect, useRef, useState } from 'react'
import { Also } from './Also'
import { ask } from './ask'
import { db, deleteGarment, notMine, proposeFlatlay, saveEdits, whereUsed, type Editable, type Edits } from './db'
import { Details } from './Details'
import { hasAi, useDevice } from './device'
import { ItemWork } from './ItemWork'
import { DETAILS, isFilling, mainPhoto, severalIn, tagKey, title, type Garment } from './model'
import { PhotoEditor } from './PhotoEditor'
import { FLATLAY_PROMPT } from './prompt'
import { back, go, goInstead, leaveItem } from './router'
import { isSample } from './samples'
import { useStored } from './store'
import { keep, kept, useUnsaved } from './unsaved'
import { Bar, PickPhotos, explain } from './ui'

/** Whether two values of a detail mean the same. The order of colours, occasions and tags does not count as a change. */
const same = (a: unknown, b: unknown): boolean =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.map((x) => tagKey(String(x))).sort().join('\n') === b.map((x) => tagKey(String(x))).sort().join('\n')
    : typeof a === 'string' && typeof b === 'string'
      ? a.trim() === b.trim()
      : a === b
/** What really differs from the item as it is stored */
const realEdits = (g: Garment, edits: Edits): Edits => Object.fromEntries(Object.entries(edits).filter(([k, v]) => k in g && !same(v, g[k as keyof Garment])))

/** Details are kept here until the owner is done. Pictures are saved at once, as they are made and removed one by one. */
export function EditScreen({ g, picture }: { g: Garment; picture?: string }) {
  const key = `item/${g.id}`
  const [edits, setEdits] = useState<Edits>(() => kept<Edits>(key) ?? {})
  const [returned] = useState(() => Object.keys(realEdits(g, edits)).length > 0)
  const real = realEdits(g, edits)
  const changed = Object.keys(real).length > 0
  const now: Garment = { ...g, ...real }
  const written = changed ? JSON.stringify(real) : null

  const save = (change: Editable) =>
    setEdits((before) => {
      const next = { ...before, ...change }
      // A type belongs to its category. Back in the first one, the item has the type it had.
      if ('category' in change && !('type' in change) && change.category !== { ...g, ...before }.category) {
        if (change.category === g.category) delete next.type
        else next.type = null
      }
      return next
    })
  const saveTags = (work: (names: string[]) => string[]) => setEdits((before) => ({ ...before, tags: work(before.tags ?? g.tags) }))

  const several = severalIn(g)
  const left = useRef(false)
  const page = `${g.wish ? 'check' : 'garment'}/${g.id}`
  const leave = () => back(page)
  async function store(): Promise<boolean> {
    const { type, ...rest } = real
    try {
      // A type that went with its category was not taken off by the owner, so the AI may still fill it in.
      if (changed) await saveEdits(g.id, type === undefined || (type === null && 'category' in real) ? rest : real)
      left.current = true
      keep(key, null)
      return true
    } catch (e) {
      await ask({ title: 'The changes could not be saved', text: explain(e), yes: 'OK', only: true })
      return false
    }
  }
  const release = useUnsaved({ changed, save: store, drop: () => keep(key, null) })
  const settle = () => {
    left.current = true
    release()
    keep(key, null)
  }
  // Kept in case the phone closes the app, for example while the camera is open
  useEffect(() => {
    if (!left.current) keep(key, written && JSON.parse(written))
  }, [key, written])

  async function done() {
    if (!(await store())) return
    settle()
    leave()
  }
  async function wish() {
    const where = await whereUsed(g.id)
    if (where && !(await ask({ title: 'Move it to your wishlist?', text: `It is in ${where}. It is not shown there until you say that you bought it.`, yes: 'Move' }))) return
    if (!(await store())) return
    settle()
    await notMine(g.id)
    goInstead(`check/${g.id}`)
  }
  return (
    <>
      <Bar title="Edit" onBack={leave}>
        <button className="link" onClick={done}>
          Done
        </button>
      </Bar>
      <main className="edit">
        <section className="edit-side">
          <PhotoEditor g={g} picture={picture} />
          <Also g={g} />
          {!g.wish && <FlatlayTools g={g} />}
        </section>
        <section className="details">
          {returned && changed && (
            <p className="notice" role="status">
              Your unsaved changes from last time are back.
            </p>
          )}
          <ItemWork
            g={{ ...g, edited: [...new Set([...g.edited, ...DETAILS.filter((d) => d in real)])] }}
            editing
            // What the AI is asked to replace would otherwise hide its answers.
            onReplace={() => setEdits(({ name, brand, tags, condition }) => JSON.parse(JSON.stringify({ name, brand, tags, condition })))}
          />
          <label className="field" key={isFilling(g) ? 'waiting' : 'filled'}>
            Name
            <input
              defaultValue={now.name}
              placeholder={title({ ...now, name: '' })}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => save({ name: e.target.value })}
            />
          </label>
          <Details g={now} save={save} saveTags={saveTags} />
          <p className="saved">Tap Done to save these details. Pictures are saved straight away.</p>
          {!g.wish && !isSample(g.id) && (
            <div className="stack">
              <button className="btn" onClick={wish}>
                Move to Wishlist
              </button>
              <p className="saved">For something you have not bought yet.</p>
            </div>
          )}
          {several && (
            <div className="again-find">
              <p>
                The app found {several.found.items.length} {several.found.auto ? 'things' : 'items'} in {g.pictures.length > 1 ? 'one of these photos' : 'this photo'}
                {several.found.auto ? ' that belong together, and saved them as one item.' : ', and you saved it as one.'}
              </p>
              <button className="btn" onClick={() => go(`found/${g.id}`)}>
                Choose the items after all
              </button>
            </div>
          )}
          <button
            className="btn danger"
            onClick={async () => {
              const sure = await ask({
                title: `Delete “${title(g)}”?`,
                text: 'Its pictures and details are deleted too. This cannot be undone.',
                yes: 'Delete',
                danger: true,
              })
              if (!sure) return
              settle()
              await deleteGarment(g.id)
              leaveItem()
            }}
          >
            Delete
          </button>
        </section>
      </main>
    </>
  )
}

/** Making, importing and removing the flat-lay */
function FlatlayTools({ g }: { g: Garment }) {
  const device = useDevice()
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Loaded ahead of time: a phone only opens its share screen straight after a tap.
  const source = mainPhoto(g)
  const photo = useStored(() => db.images.get(source?.full ?? ''), [source?.full])

  async function bring([file]: File[]) {
    setBusy(true)
    setMessage(null)
    try {
      await proposeFlatlay(g.id, file, source?.full ?? null)
      back(`garment/${g.id}`) // where it is compared with the photo
    } catch (e) {
      setMessage(explain(e))
    }
    setBusy(false)
  }

  async function send() {
    if (!photo) return
    const file = new File([photo.blob], 'garment.jpg', { type: 'image/jpeg' })
    const copied = navigator.clipboard?.writeText(FLATLAY_PROMPT).then(
      () => true,
      () => false,
    )
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] })
      else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(file)
        a.download = file.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setMessage(explain(e))
    }
    if (!(await copied)) setMessage('The prompt could not be copied. Open “See the prompt” and copy it by hand.')
  }

  return (
    <div className="pictures">
      <details open={!!device && !hasAi(device) && !g.pictures.some((p) => p.flat)}>
        <summary>{hasAi(device) ? 'Use ChatGPT or your own picture as flat-lay' : 'Make a flat-lay'}</summary>
        <ol>
          <li>
            Send the photo to ChatGPT. The prompt is copied for you, so paste it into the message.
            <button className="btn" onClick={send} disabled={!photo}>
              Copy prompt and send photo
            </button>
          </li>
          <li>
            Save the finished picture, then bring it here. On Android you can also share it straight to this app.
            <PickPhotos onPick={bring} disabled={busy}>
              {busy ? 'Importing' : 'Import flat-lay'}
            </PickPhotos>
          </li>
        </ol>
        <details className="prompt">
          <summary>See the prompt</summary>
          <p>{FLATLAY_PROMPT}</p>
        </details>
      </details>
      {message && <p className="problem">{message}</p>}
    </div>
  )
}
