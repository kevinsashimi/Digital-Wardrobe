import { useEffect, useState } from 'react'
import { ask } from './ask'
import { db, decideFlatlay, deleteGarment, editGarment, proposeFlatlay, removeFlatlay, setJob, type Editable } from './db'
import { Details } from './Details'
import { needsDetails, title, type Garment, type Job } from './model'
import { Viewer, type Shot } from './Viewer'
import { hasAi, useDevice } from './device'
import { usePcProblem } from './queue'
import { FLATLAY_PROMPT } from './prompt'
import { go, goInstead } from './router'
import { Waiting } from './Trouble'
import { Bar, Photo, PickPhotos, explain, useOnline } from './ui'
import { useStored } from './store'

export function GarmentScreen({ id, view }: { id: string; view?: string }) {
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
  const shots = shotsOf(g)
  return (
    <>
      {view && (
        <Viewer
          shots={shots}
          start={Math.max(0, shots.findIndex((s) => s.id === view))}
          // The phone's Back button closes it too, since opening it was a step forward.
          onClose={() => (openedHere ? history.back() : goInstead(`garment/${id}`))}
        />
      )}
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
                const sure = await ask({
                  title: `Delete “${title(g)}”?`,
                  text: 'Its pictures and details are deleted too. This cannot be undone. To only hide it, use Archive.',
                  yes: 'Delete',
                  danger: true,
                })
                if (!sure) return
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

const shotsOf = (g: Garment): Shot[] => [
  { label: 'Your photo', id: g.original.full },
  ...(g.flatlay ? [{ label: g.pending ? 'Current flat-lay' : 'Flat-lay', id: g.flatlay.full }] : []),
  ...(g.pending ? [{ label: 'New flat-lay', id: g.pending.full }] : []),
]

/** Whether the viewer was opened by a tap, and not by reloading the page while it was open. */
let openedHere = false

/** A picture that opens full screen when tapped. */
function Openable({ g, picture, alt, flat }: { g: Garment; picture: string; alt: string; flat?: boolean }) {
  return (
    <button
      className="open"
      aria-label={`Enlarge: ${alt}`}
      onClick={() => {
        openedHere = true
        go(`garment/${g.id}/${picture}`)
      }}
    >
      <span className={flat ? 'big flat' : 'big'}>
        <Photo id={picture} alt={alt} />
      </span>
    </button>
  )
}

function FillIn({ g }: { g: Garment }) {
  const device = useDevice()
  const online = useOnline()
  const pcProblem = usePcProblem()
  const job = g.jobs.details
  const fill = () => setJob(g.id, 'details', { state: 'queued' })
  if (job && job.state !== 'failed')
    return (
      <div className="working" role="status">
        <p>
          {device?.paused.details
            ? 'The details are on hold until something is put right in Settings.'
            : job.remote && pcProblem
              ? 'The details will be filled in later, automatically.'
              : job.state === 'working'
                ? 'Filling in the details.'
                : online
                  ? 'Waiting to fill in the details.'
                  : 'The details fill in when there is internet.'}{' '}
          Anything you set yourself is kept.
        </p>
      </div>
    )
  // A name can be missing on its own, on an item that was filled in by hand.
  const missing = needsDetails(g)
  if (!hasAi(device) || (!job && !missing && g.name.trim())) return null
  return (
    <div className="working">
      {job && <Why job={job} what="The details could not be filled in." />}
      <button className="btn" onClick={fill}>
        {job ? 'Try again' : missing ? 'Fill in the missing details' : 'Suggest a name'}
      </button>
    </div>
  )
}

/** Says what happened in plain words. The technical reason is there for whoever wants it. */
const Why = ({ job, what }: { job: Job; what: string }) =>
  !job.technical ? (
    <p>{job.note ?? what}</p>
  ) : (
    <>
      <p>{what}</p>
      <details>
        <summary>Why</summary>
        <p>{job.note}</p>
      </details>
    </>
  )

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
            <Openable g={g} picture={g.original.full} alt="Your photo" />
            <figcaption>Your photo</figcaption>
          </figure>
          <figure>
            <Openable g={g} picture={g.pending.full} alt="New flat-lay" flat />
            <figcaption>New flat-lay</figcaption>
          </figure>
        </div>
        <h2>Is it the same garment?</h2>
        <p>Tap a picture to enlarge it, then swipe to compare. AI pictures can change small details such as logos and text.</p>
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
          <Openable g={g} picture={g.flatlay.full} alt={title(g)} flat />
          <details>
            <summary>See your photo</summary>
            <Openable g={g} picture={g.original.full} alt="Your photo" />
          </details>
        </>
      ) : (
        <Openable g={g} picture={g.original.full} alt={title(g)} />
      )}
      {hasAi(device) && !g.flatlay && !job && (
        <button className="btn main" onClick={() => setJob(g.id, 'flatlay', { state: 'queued' })}>
          Make flat-lay
        </button>
      )}
      {job && job.state !== 'failed' && (
        <div className="working" role="status">
          <p>
            {device?.paused.flatlay
              ? 'Your flat-lay is on hold until something is put right in Settings.'
              : job.remote && pcProblem
                ? 'Your flat-lay will be made later, automatically.'
                : job.state === 'working'
                  ? job.remote
                    ? 'Making your flat-lay. This can take a few minutes. You can close the app.'
                    : 'Making your flat-lay. This can take a minute or two. Keep the app open.'
                  : online
                    ? 'Your flat-lay is waiting for its turn.'
                    : 'Your flat-lay will be made when there is internet.'}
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
          <Why job={job} what="This flat-lay could not be made." />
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
            onClick={async () =>
              (await ask({ title: 'Remove this flat-lay?', text: 'Your own photo stays.', yes: 'Remove', danger: true })) &&
              removeFlatlay(g.id)
            }
          >
            Remove flat-lay
          </button>
        )}
      </details>
      {message && <p className="problem">{message}</p>}
    </section>
  )
}
