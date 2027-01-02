import { useState } from 'react'
import { Also } from './Also'
import { db, proposeFlatlay } from './db'
import { hasAi, useDevice } from './device'
import { mainPhoto, severalIn, type Garment } from './model'
import { PhotoEditor } from './PhotoEditor'
import { FLATLAY_PROMPT } from './prompt'
import { back, go } from './router'
import { useStored } from './store'
import { Bar, PickPhotos, explain } from './ui'

/** The photos and flat-lays of an item. What is changed here is saved at once. */
export function PhotosScreen({ g, picture }: { g: Garment; picture?: string }) {
  const several = severalIn(g)
  const leave = () => back(`${g.wish ? 'check' : 'garment'}/${g.id}`)
  return (
    <>
      <Bar title="Photos" onBack={leave}>
        <button className="link" onClick={leave}>
          Done
        </button>
      </Bar>
      <main className="edit">
        <PhotoEditor g={g} picture={picture} />
        <Also g={g} />
        {!g.wish && <FlatlayTools g={g} />}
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
