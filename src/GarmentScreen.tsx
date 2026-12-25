import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db, decideFlatlay, deleteGarment, editGarment, proposeFlatlay, removeFlatlay, type Editable } from './db'
import {
  CATEGORIES, COLOURS, OCCASIONS, PATTERNS, WARMTH, title,
  type Category, type Colour, type Garment, type Occasion, type Pattern, type Warmth,
} from './model'
import { FLATLAY_PROMPT } from './prompt'
import { go, goInstead } from './router'
import { Waiting } from './Trouble'
import { Bar, Chips, Photo, PickPhotos, explain, toggle } from './ui'

export function GarmentScreen({ id }: { id: string }) {
  const g = useLiveQuery(async () => (await db.garments.get(id)) ?? null, [id])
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
          <label className="field">
            Name
            <input
              defaultValue={g.name}
              placeholder={title({ ...g, name: '' })}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => save({ name: e.target.value })}
            />
          </label>
          <Chips
            label="Category"
            options={Object.entries(CATEGORIES) as [Category, string][]}
            chosen={g.category ? [g.category] : []}
            onToggle={(category) => save({ category })}
          />
          <Chips
            swatches
            label="Colours"
            options={(Object.keys(COLOURS) as Colour[]).map((c) => [c, COLOURS[c][0]])}
            chosen={g.colours}
            onToggle={(c) => save({ colours: toggle(g.colours, c) })}
          />
          <Chips
            label="Pattern"
            options={Object.entries(PATTERNS) as [Pattern, string][]}
            chosen={g.pattern ? [g.pattern] : []}
            onToggle={(p) => save({ pattern: p === g.pattern ? null : p })}
          />
          <Chips
            label="Occasions"
            options={Object.entries(OCCASIONS) as [Occasion, string][]}
            chosen={g.occasions}
            onToggle={(o) => save({ occasions: toggle(g.occasions, o) })}
          />
          <Chips
            label="Warmth"
            options={Object.entries(WARMTH) as [`${Warmth}`, string][]}
            chosen={g.warmth ? [`${g.warmth}`] : []}
            onToggle={(w) => save({ warmth: +w === g.warmth ? null : (+w as Warmth) })}
          />
          <label className="check">
            <input type="checkbox" defaultChecked={g.rain} onChange={(e) => save({ rain: e.target.checked })} />
            Good in the rain
          </label>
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

function Pictures({ g }: { g: Garment }) {
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Loaded ahead of time: a phone only opens its share screen straight after a tap.
  const original = useLiveQuery(() => db.images.get(g.original.full), [g.original.full])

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
      <details open={!g.flatlay}>
        <summary>{g.flatlay ? 'Change the flat-lay' : 'Make a flat-lay'}</summary>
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
