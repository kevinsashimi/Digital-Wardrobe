import { useState } from 'react'
import { ask } from './ask'
import { db, deleteGarment, editGarment, proposeFlatlay, setJob, type Editable } from './db'
import { Details } from './Details'
import { hasAi, useDevice } from './device'
import { FillIn, FlatlayWork } from './ItemWork'
import { front, title, type Garment } from './model'
import { PhotoEditor } from './PhotoEditor'
import { FLATLAY_PROMPT } from './prompt'
import { back } from './router'
import { useStored } from './store'
import { Bar, PickPhotos, explain } from './ui'

export function EditScreen({ g }: { g: Garment }) {
  const save = (change: Editable) => editGarment(g.id, change)
  const done = () => back(`garment/${g.id}`)
  return (
    <>
      <Bar title="Edit" onBack={done}>
        <button className="link" onClick={done}>
          Done
        </button>
      </Bar>
      <main className="edit">
        <section className="edit-side">
          <PhotoEditor g={g} />
          <FlatlayTools g={g} />
        </section>
        <section className="details">
          <label className="field" key={g.jobs.details ? 'waiting' : 'filled'}>
            Name
            <input
              defaultValue={g.name}
              placeholder={title({ ...g, name: '' })}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => save({ name: e.target.value })}
            />
          </label>
          <FillIn g={g} />
          <Details g={g} save={save} />
          <p className="saved">Changes are saved as you make them.</p>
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
              await deleteGarment(g.id)
              back('')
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
  const mine = front(g)
  const photo = useStored(() => db.images.get(mine?.full ?? ''), [mine?.full])

  async function bring([file]: File[]) {
    setBusy(true)
    setMessage(null)
    try {
      await proposeFlatlay(g.id, file)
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
      <FlatlayWork g={g} />
      {hasAi(device) && mine && !g.jobs.flatlay && !g.pending && (
        <button
          className="btn"
          onClick={async () => {
            if (
              g.flatlay &&
              !(await ask({
                title: 'Make a new flat-lay?',
                text: 'It will replace the current one. You can compare them first, and still keep the one you have.',
                yes: 'Make new',
              }))
            )
              return
            await setJob(g.id, 'flatlay', { state: 'queued' })
          }}
        >
          {g.flatlay ? 'Make a new flat-lay' : 'Make flat-lay'}
        </button>
      )}
      {!mine && <p className="saved">Add a front view to make a flat-lay from it.</p>}
      <details open={!g.flatlay && !!device && !hasAi(device)}>
        <summary>{hasAi(device) ? 'Use ChatGPT or your own picture' : g.flatlay ? 'Change the flat-lay' : 'Make a flat-lay'}</summary>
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
