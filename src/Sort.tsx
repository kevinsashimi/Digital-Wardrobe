import { useEffect, useState } from 'react'
import { ask } from './ask'
import { changeTags, deleteGarment, editGarment, liveGarments } from './db'
import { Details } from './Details'
import { CATEGORIES, cover, needsSorting, type Category } from './model'
import { goInstead } from './router'
import { Waiting } from './Trouble'
import { Bar, Photo } from './ui'
import { useStored } from './store'

/**
 * Goes through new photos one at a time: first the category, then the details. Only the category is
 * needed to move on. Every choice is saved at once, so leaving half-way loses nothing.
 */
export function SortScreen() {
  const all = useStored(liveGarments)
  const [seen, setSeen] = useState<string[]>([]) // finished or skipped on this visit
  const [current, setCurrent] = useState<string>()

  const waiting = (all ?? [])
    .filter((g) => needsSorting(g) && !seen.includes(g.id) && g.id !== current)
    .sort((a, b) => a.created - b.created)
  // The garment stays on screen after it gets its category, so its details can be added.
  const g = all?.find((x) => x.id === current)
  const next = waiting[0]?.id

  useEffect(() => {
    if (!all || g) return
    if (next) setCurrent(next)
    else goInstead('')
  }, [all, g, next])
  useEffect(() => {
    scrollTo(0, 0)
  }, [current])

  const home = () => goInstead('')
  if (!all || !g) return <Waiting title="New item" onBack={home} />

  const move = () => {
    setSeen([...seen, g.id])
    setCurrent(undefined)
  }

  return (
    <>
      <Bar title="New item" onBack={home}>
        {waiting.length > 0 && <span className="count">{waiting.length} more</span>}
      </Bar>
      <main className={g.category ? 'sort described' : 'sort'}>
        <div className="big">
          <Photo key={g.id} id={cover(g).full} alt="The new item" />
        </div>
        {g.category ? (
          <div className="details" key={g.id}>
            <Details g={g} save={(change) => editGarment(g.id, change)} saveTags={(work) => changeTags(g.id, work)} />
            <p className="saved">You can leave any of these for later. Changes are saved as you make them.</p>
            <div className="add">
              <button className="btn main" onClick={move}>
                {waiting.length ? 'Next item' : 'Done'}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <h2>What is this?</h2>
            <div className="choices">
              {(Object.entries(CATEGORIES) as [Category, string][]).map(([k, text]) => (
                <button key={k} onClick={() => editGarment(g.id, { category: k })}>
                  {text}
                </button>
              ))}
            </div>
            <div className="row">
              <button className="link" onClick={move}>
                Skip for now
              </button>
              <button
                className="link danger"
                onClick={async () =>
                  (await ask({ title: 'Delete this photo?', text: 'It is removed from your wardrobe.', yes: 'Delete', danger: true })) &&
                  deleteGarment(g.id)
                }
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </main>
    </>
  )
}
