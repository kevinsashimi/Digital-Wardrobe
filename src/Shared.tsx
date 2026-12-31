import { useEffect, useState } from 'react'
import { addGarment, liveGarments, proposeFlatlay } from './db'
import { addPhotos } from './adding'
import { newPhotoJob } from './device'
import { readInbox, removeFromInbox } from './inbox'
import { cover, mainPhoto, title } from './model'
import { goInstead } from './router'
import { Waiting } from './Trouble'
import { Bar, Photo, explain } from './ui'
import { useStored } from './store'

/** Where a picture lands when it is shared into the app from ChatGPT or the gallery. */
export function SharedScreen() {
  const [items, setItems] = useState<{ key: string; blob: Blob; url: string }[]>()
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const all = useStored(liveGarments)

  useEffect(() => {
    let urls: string[] = []
    let gone = false
    readInbox().then((found) => {
      if (gone) return
      const shown = found.map((f) => ({ ...f, url: URL.createObjectURL(f.blob) }))
      urls = shown.map((s) => s.url)
      setItems(shown)
    })
    return () => {
      gone = true
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])

  const clear = () => removeFromInbox((items ?? []).map((i) => i.key))
  const cancel = async () => {
    await clear()
    goInstead('')
  }

  async function run(work: () => Promise<string>) {
    setBusy(true)
    setProblem(null)
    try {
      const next = await work()
      await clear()
      goInstead(next)
    } catch (e) {
      setProblem(explain(e))
      setBusy(false)
    }
  }

  if (!items || !all) return <Waiting title="Shared picture" onBack={cancel} />
  if (!items.length)
    return (
      <>
        <Bar title="Shared picture" onBack={cancel} />
        <main className="done">
          <p>No picture arrived. Try sharing it again.</p>
        </main>
      </>
    )

  const single = items.length === 1
  // The garment being worked on is most likely one that has no flat-lay yet.
  const choices = [...all].sort((a, b) => Number(a.pictures[0].flat) - Number(b.pictures[0].flat) || b.updated - a.updated)

  return (
    <>
      <Bar title={single ? 'Shared picture' : `${items.length} shared pictures`} onBack={cancel} />
      <main className="shared">
        <div className="incoming">
          {items.map((i) => (
            <img key={i.key} src={i.url} alt="Shared" />
          ))}
        </div>
        {problem && <p className="problem">{problem}</p>}
        <button
          className="btn main"
          disabled={busy}
          onClick={async () => {
            if (!single) {
              // Several may show the same item, so they go the same way as photos from the gallery.
              const blobs = items.map((i) => i.blob)
              await clear()
              goInstead('')
              return addPhotos(blobs)
            }
            run(async () => {
              navigator.storage?.persist?.().catch(() => {})
              const job = await newPhotoJob()
              for (const i of items) {
                await addGarment(i.blob, job)
                await removeFromInbox([i.key])
              }
              return job ? '' : 'sort'
            })
          }}
        >
          {single ? 'Add as a new item' : 'Add all as new items'}
        </button>
        {single && choices.length > 0 && (
          <>
            <h2>Or use it as the flat-lay for</h2>
            <ul className="grid small">
              {choices.map((g) => (
                <li key={g.id}>
                  <button
                    className={g.pictures[0].flat ? 'tile flat' : 'tile'}
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await proposeFlatlay(g.id, items[0].blob, mainPhoto(g)?.full ?? null)
                        return `garment/${g.id}`
                      })
                    }
                  >
                    <span className="pic">
                      <Photo thumb id={cover(g).thumb} alt="" />
                    </span>
                    <span className="name">{title(g)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </>
  )
}
