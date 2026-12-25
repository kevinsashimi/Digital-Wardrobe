import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { deleteGarment, editGarment, liveGarments } from './db'
import { CATEGORIES, type Category } from './model'
import { go } from './router'
import { Waiting } from './Trouble'
import { Bar, Photo } from './ui'

/** One tap per garment: shows each new photo in turn and asks only for its category. */
export function SortScreen() {
  const all = useLiveQuery(liveGarments)
  const [skipped, setSkipped] = useState<string[]>([])
  const [last, setLast] = useState<string | null>(null)
  if (!all) return <Waiting title="Sort" onBack={() => go('')} />

  const waiting = all
    .filter((g) => !g.category && !g.archived && !skipped.includes(g.id))
    .sort((a, b) => a.created - b.created)
  const g = waiting[0]

  const undo = last && (
    <button
      className="link"
      onClick={() => {
        editGarment(last, { category: null })
        setLast(null)
      }}
    >
      Undo last
    </button>
  )

  if (!g)
    return (
      <>
        <Bar title="Sort" onBack={() => go('')} />
        <main className="done">
          <h2>All sorted</h2>
          <p>Add colours, occasions and warmth when you have time. The outfit picker will use them later.</p>
          <button className="btn main" onClick={() => go('')}>
            See wardrobe
          </button>
          {undo}
        </main>
      </>
    )

  return (
    <>
      <Bar title="Sort" onBack={() => go('')}>
        <span className="count">{waiting.length} left</span>
      </Bar>
      <main className="sort">
        <div className="big">
          <Photo key={g.id} id={g.original.full} alt="The garment to sort" />
        </div>
        <div>
          <h2>What is this?</h2>
          <div className="choices">
            {(Object.entries(CATEGORIES) as [Category, string][]).map(([k, text]) => (
              <button
                key={k}
                onClick={() => {
                  editGarment(g.id, { category: k })
                  setLast(g.id)
                }}
              >
                {text}
              </button>
            ))}
          </div>
          <div className="row">
            <button className="link" onClick={() => setSkipped([...skipped, g.id])}>
              Skip for now
            </button>
            {undo}
            <button
              className="link danger"
              onClick={() => confirm('Delete this photo from the wardrobe?') && deleteGarment(g.id)}
            >
              Delete
            </button>
          </div>
        </div>
      </main>
    </>
  )
}
