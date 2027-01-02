// While editing: a further photo of an item shows something else that the owner has. It can be added there too.
import { useState } from 'react'
import { ask } from './ask'
import { db } from './db'
import { alsoIn, answerAlso } from './matching'
import { title, type Garment } from './model'
import { useStored } from './store'
import { Photo, Tick, explain } from './ui'

export function Also({ g }: { g: Garment }) {
  const found = useStored(async () => {
    const list = (await alsoIn(g.id)).flatMap((b) => b.matches.map((m) => ({ b, m, photo: b.photos[m.photos[0]] })))
    const owners = await db.garments.bulkGet(list.map((x) => x.m.own!.id))
    return list.flatMap((x, i) => (owners[i] && !owners[i]!.deleted && g.pictures.some((p) => p.full === x.b.also!.full) ? [{ ...x, name: title(owners[i]!) }] : []))
  }, [g.id, g.pictures.length])
  const [done, setDone] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  async function answer(batch: string, match: number, name: string, add: boolean) {
    setBusy(true)
    try {
      await answerAlso(batch, match, add)
      if (add) setDone([...done, name])
    } catch (e) {
      ask({ title: 'The photo could not be added', text: explain(e), yes: 'OK', only: true })
    }
    setBusy(false)
  }
  return (
    <>
      {done.map((name, i) => (
        <p key={i} className="shows-too done-too" role="status">
          <Tick />
          Added to {name} too.
        </p>
      ))}
      {found?.map(({ b, m, photo, name }) => (
        <section key={`${b.id}-${m.id}`} className="shows-too" aria-label={`This photo also shows your ${name}`}>
          <div>
            <Photo thumb id={photo.thumb} alt="" />
            <p>
              <b>This photo also shows your {name}.</b>
              Add it there too?
            </p>
          </div>
          <div className="duo even">
            <button className="btn" disabled={busy} onClick={() => answer(b.id, m.id, name, false)}>
              No
            </button>
            <button className="btn main" disabled={busy} onClick={() => answer(b.id, m.id, name, true)}>
              Add there too
            </button>
          </div>
        </section>
      ))}
    </>
  )
}
