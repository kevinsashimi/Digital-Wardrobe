import { useState, type ReactNode } from 'react'
import { ask } from './ask'
import { liveGarments, lookAgain, pairsApart, separate, setApart } from './db'
import { hasAi, useDevice, type Device } from './device'
import { findDuplicates, type Group } from './duplicates'
import { MATERIALS, cover, title, toRenew, type Garment } from './model'
import { hello } from './pc'
import { back, go } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Photo, explain, toggle } from './ui'

/** Settings: things to do with all items at once */
export function ItemsSettings() {
  const device = useDevice()
  return (
    <section>
      <h2>Items</h2>
      {device && hasAi(device) && <LookAgain device={device} />}
      <button className="btn" onClick={() => go('duplicates')}>
        Find duplicates
      </button>
      <p>Shows items that look the same, so you can compare them. Nothing is deleted.</p>
    </section>
  )
}

/** For when the lists have grown: items that were filled in earlier only know the old choices. */
function LookAgain({ device }: { device: Device }) {
  const all = useStored(liveGarments)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const count = (all ?? []).filter(toRenew).length
  const under = (all ?? []).filter((g) => g.pictures.some((p) => p.job?.renew && p.job.state !== 'failed')).length

  async function start() {
    setBusy(true)
    setProblem(null)
    // An older helper would answer with the old choices.
    const wrong = device.pc ? await hello(device.pc).catch(explain) : null
    setBusy(false)
    if (wrong) return setProblem(wrong)
    const sure = await ask({
      title: count === 1 ? 'Update details of 1 item?' : `Update details of ${count} items?`,
      text: `The category, type, colours, pattern, material and occasions may change. Names, pictures and anything you set yourself stay as they are. ${device.pc ? 'It uses some of your AI allowance.' : 'OpenAI charges a little for each item.'}`,
      yes: 'Update',
    })
    if (sure) await lookAgain()
  }
  if (under > 0)
    return (
      <p role="status">
        {under === 1 ? '1 item is' : `${under} items are`} being updated. {device.pc ? 'You can close the app.' : 'Keep the app open.'}
      </p>
    )
  return (
    <>
      <button className="btn" disabled={busy || !count} onClick={start}>
        {busy ? 'Checking' : 'Update details with AI'}
      </button>
      {problem && (
        <p className="problem" role="status">
          {problem}
        </p>
      )}
      <p>
        Updates the category, type, colours, pattern, material and occasions of the items you already have. Anything you set
        yourself is kept. No items are added or removed.
      </p>
    </>
  )
}

export function DuplicatesScreen() {
  const all = useStored(async () => findDuplicates(await liveGarments(), await pairsApart()))
  const [showHidden, setShowHidden] = useState(false)
  const leave = () => back('settings')
  if (!all) return <Waiting title="Duplicates" onBack={leave} />
  const { found, hidden } = all
  return (
    <>
      <Bar title="Duplicates" onBack={leave} />
      <main className="shared">
        {found.length ? (
          <p>Tap an item to look at it. If it is a duplicate, you can delete it in Edit.</p>
        ) : (
          <p>{hidden.length ? 'No other duplicates found.' : 'No duplicates found.'}</p>
        )}
        {found.map((g) => (
          <Alike key={g.same + g.items.map((i) => i.id).join()} group={g} open />
        ))}
        {hidden.length > 0 && (
          <>
            <button className="link apart" aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)}>
              {showHidden ? 'Hide again' : hidden.length === 1 ? 'Show 1 hidden group' : `Show ${hidden.length} hidden groups`}
            </button>
            {showHidden && (
              <>
                <p>In these groups you marked items as different from each other.</p>
                {hidden.map((g) => (
                  <Alike key={g.same + g.items.map((i) => i.id).join()} group={g}>
                    <button className="btn" onClick={() => setApart(g.items, false).then(() => hidden.length === 1 && setShowHidden(false))}>
                      Move back to duplicates
                    </button>
                  </Alike>
                ))}
              </>
            )}
          </>
        )}
      </main>
    </>
  )
}

/** What may tell two items apart that look the same */
const told = (g: Garment) => [g.brand.trim(), g.material && g.material !== 'other' && MATERIALS[g.material]].filter(Boolean).join(', ')

/** An `open` group can still be settled. In one of three or more the owner can say which items are different. */
function Alike({ group: { same, items }, open = false, children }: { group: Group; open?: boolean; children?: ReactNode }) {
  const [chosen, setChosen] = useState<string[] | null>(null)
  const some = items.filter((i) => chosen?.includes(i.id))
  const rest = items.filter((i) => !some.includes(i))
  return (
    <section className="alike">
      <h2>{same === 'photo' ? 'Same photo' : 'Same type, colours and pattern'}</h2>
      {chosen && <p role="status">Tap the ones that are different from the rest.</p>}
      <ul className="grid small">
        {items.map((i) => (
          <li key={i.id}>
            <button
              className={i.pictures[0]?.flat ? 'tile flat' : 'tile'}
              aria-pressed={chosen ? some.includes(i) : undefined}
              onClick={() => (chosen ? setChosen(toggle(chosen, i.id)) : go(`garment/${i.id}`))}
            >
              <span className="pic">
                <Photo thumb id={cover(i).thumb} alt="" />
                {chosen && (
                  <i className="tick" aria-hidden="true">
                    <svg viewBox="0 0 24 24" className="line">
                      <path d="m6 12.500 4 4 8-9" />
                    </svg>
                  </i>
                )}
              </span>
              <span className="name">{title(i)}</span>
              {told(i) && <small>{told(i)}</small>}
            </button>
          </li>
        ))}
      </ul>
      {open && items.length === 2 && (
        <button className="btn" onClick={() => setApart(items, true)}>
          Not duplicates
        </button>
      )}
      {open && items.length > 2 && !chosen && (
        <button className="btn" onClick={() => setChosen([])}>
          Choose which are different
        </button>
      )}
      {chosen && (
        <div className="row">
          {/* With every item chosen there is no rest: then all of them are different. */}
          <button className="btn main" disabled={!some.length} onClick={() => (rest.length ? separate(some, rest) : setApart(items, true))}>
            {some.length > 1 ? `Separate ${some.length} items` : some.length ? 'Separate 1 item' : 'Separate'}
          </button>
          <button className="btn" onClick={() => setApart(items, true)}>
            All are different
          </button>
          <button className="link" onClick={() => setChosen(null)}>
            Cancel
          </button>
        </div>
      )}
      {children}
    </section>
  )
}
