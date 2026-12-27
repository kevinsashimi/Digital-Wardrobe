import { useEffect, useState } from 'react'
import { db, decideFlatlay, deleteGarment, editGarment, proposeFlatlay, removeFlatlay, setJob, type Editable } from './db'
import { Details } from './Details'
import { needsDetails, title, type Garment } from './model'
import { hasAi, useDevice } from './device'
import { usePcProblem } from './queue'
import { FLATLAY_PROMPT } from './prompt'
import { go, goInstead } from './router'
import { Waiting } from './Trouble'
import { Bar, Photo, PickPhotos, explain, useOnline } from './ui'
import { useStored } from './store'

export function GarmentScreen({ id }: { id: string }) {
  const g = useStored(async () => (await db.garments.get(id)) ?? null, [id])
  const back = () => go('')
  useEffect(() => {
    scrollTo(0, 0) // braces matter: newer browsers return a promise here, which React would try to call
  }, [])
  if (g === undefined) return <Waiting title="" onBack={back} />
  if (!g || g.deleted)
    return (
      <>
        <Bar title="Not found" onBack={back} />
        <main className="done">
          <p>This garment is no longer in your wardrobe.</p>
        </main>
      </>
    )

  const save = (change: Editable) => editGarment(id, change)
  return (
    <>
      <Bar title={title(g)} onBack={back} />
      <main className="garment">
        <Pictures g={g} />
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
          <div className="row">
            <button className="btn" onClick={() => save({ archived: !g.archived })}>
              {g.archived ? 'Return to wardrobe' : 'Archive'}
            </button>
            <button
              className="btn danger"
              onClick={async () => {
                if (!confirm(`Delete “${title(g)}” and its pictures? This cannot be undone.`)) return
                goInstead('')
                await deleteGarment(id)
              }}
            >
              Delete
            </button>
          </div>
        </section>
      </main>
    </>
  )
}

function FillIn({ g }: { g: Garment }) {
  const device = useDevice()
  const online = useOnline()
  const job = g.jobs.details
  const ask = () => setJob(g.id, 'details', { state: 'queued' })
  if (job && job.state !== 'failed')
    return (
      <div className="working" role="status">
        <p>
          {job.state === 'working'
            ? 'Filling in the details.'
            : device?.paused.details
              ? `On hold. ${device.paused.details}`
              : online
                ? 'Waiting to fill in the details.'
                : 'The details fill in when there is internet.'}{' '}
          Anything you set yourself is kept.
        </p>
      </div>
    )
  if (!hasAi(device) || (!job && !needsDetails(g))) return null
  return (
    <div className="working">
      {job?.note && <p>{job.note}</p>}
      <button className="btn" onClick={ask}>
        {job ? 'Try again' : 'Fill in the missing details'}
      </button>
    </div>
  )
}

function Pictures({ g }: { g: Garment }) {
  const device = useDevice()
  const online = useOnline()
  const pcProblem = usePcProblem()
  const job = g.jobs.flatlay
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Loaded ahead of time: a phone only opens its share screen straight after a tap.
  const original = useStored(() => db.images.get(g.original.full), [g.original.full])

  async function bring([file]: File[]) {
    setBusy(true)
    setMessage(null)
    try {
      await proposeFlatlay(g.id, file)
    } catch (e) {
      setMessage(explain(e))
    }
    setBusy(false)
  }

  async function send() {
    if (!original) return
    const file = new File([original.blob], 'garment.jpg', { type: 'image/jpeg' })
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

  async function again() {
    await decideFlatlay(g.id, false)
    await setJob(g.id, 'flatlay', { state: 'queued' })
  }

  if (g.pending)
    return (
      <section className="pictures">
        <div className="compare">
          <figure>
            <div className="big">
              <Photo id={g.original.full} alt="Your photo" />
            </div>
            <figcaption>Your photo</figcaption>
          </figure>
          <figure>
            <div className="big flat">
              <Photo id={g.pending.full} alt="New flat-lay" />
            </div>
            <figcaption>New flat-lay</figcaption>
          </figure>
        </div>
        <h2>Is it the same garment?</h2>
        <p>Compare the colour, pattern, logos, text and shape. AI pictures can change small details.</p>
        <div className="row">
          <button className="btn main" onClick={() => decideFlatlay(g.id, true)}>
            Use flat-lay
          </button>
          {hasAi(device) && (
            <button className="btn" onClick={() => again()}>
              Try again
            </button>
          )}
          <button className="btn" onClick={() => decideFlatlay(g.id, false)}>
            Reject
          </button>
        </div>
      </section>
    )

  return (
    <section className="pictures">
      {g.flatlay ? (
        <>
          <div className="big flat">
            <Photo id={g.flatlay.full} alt={title(g)} />
          </div>
          <details>
            <summary>See your photo</summary>
            <div className="big">
              <Photo id={g.original.full} alt="Your photo" />
            </div>
          </details>
        </>
      ) : (
        <div className="big">
          <Photo id={g.original.full} alt={title(g)} />
        </div>
      )}
      {hasAi(device) && !g.flatlay && !job && (
        <button className="btn main" onClick={() => setJob(g.id, 'flatlay', { state: 'queued' })}>
          Make flat-lay
        </button>
      )}
      {job && job.state !== 'failed' && (
        <div className="working" role="status">
          <p>
            {job.remote && pcProblem
              ? `Waiting. ${pcProblem}`
              : job.state === 'working' && job.remote
              ? 'Your PC is making the flat-lay. This can take a few minutes, and you can close the app.'
              : job.state === 'working'
              ? 'Making the flat-lay. This can take a minute or two. Keep the app open.'
              : device?.paused.flatlay
                ? `On hold. ${device.paused.flatlay}`
                : online
                  ? 'Waiting for its turn.'
                  : 'Waiting for internet.'}
          </p>
          {job.state === 'queued' && (
            <button className="link" onClick={() => setJob(g.id, 'flatlay', null)}>
              Cancel
            </button>
          )}
        </div>
      )}
      {job?.state === 'failed' && (
        <div className="working">
          <p>{job.note}</p>
          <div className="row">
            <button className="btn" onClick={() => setJob(g.id, 'flatlay', { state: 'queued' })}>
              Try again
            </button>
            <button className="link" onClick={() => setJob(g.id, 'flatlay', null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}
      <details open={!g.flatlay && !!device && !hasAi(device)}>
        <summary>{hasAi(device) ? 'Use ChatGPT or your own picture' : g.flatlay ? 'Change the flat-lay' : 'Make a flat-lay'}</summary>
        {hasAi(device) && g.flatlay && !job && (
          <button className="btn" onClick={() => setJob(g.id, 'flatlay', { state: 'queued' })}>
            Make a new flat-lay
          </button>
        )}
        <ol>
          <li>
            Send the photo to ChatGPT. The prompt is copied for you, so paste it into the message.
            <button className="btn" onClick={send} disabled={!original}>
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
        {g.flatlay && (
          <button
            className="link danger"
            onClick={() => confirm('Remove this flat-lay? Your photo stays.') && removeFlatlay(g.id)}
          >
            Remove flat-lay
          </button>
        )}
      </details>
      {message && <p className="problem">{message}</p>}
    </section>
  )
}
