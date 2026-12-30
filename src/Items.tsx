import { useState, type ReactNode } from 'react'
import { ask } from './ask'
import { liveGarments, lookAgain, pairsApart, setApart } from './db'
import { hasAi, useDevice, type Device } from './device'
import { findDuplicates, type Group } from './duplicates'
import { MATERIALS, cover, title, toRenew, type Garment } from './model'
import { hello } from './pc'
import { back, go } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Photo, explain } from './ui'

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
          <Alike key={g.same + g.items[0].id} group={g}>
            <button className="btn" onClick={() => setApart(g.items, true)}>
              Not duplicates
            </button>
          </Alike>
        ))}
        {hidden.length > 0 && (
          <>
            <button className="link apart" aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)}>
              {showHidden ? 'Hide again' : hidden.length === 1 ? 'Show 1 hidden group' : `Show ${hidden.length} hidden groups`}
            </button>
            {showHidden && (
              <>
                <p>You marked these as not duplicates.</p>
                {hidden.map((g) => (
                  <Alike key={g.same + g.items[0].id} group={g}>
                    <button className="btn" onClick={() => setApart(g.items, false)}>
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

function Alike({ group, children }: { group: Group; children: ReactNode }) {
  return (
    <section className="alike">
      <h2>{group.same === 'photo' ? 'Same photo' : 'Same type, colours and pattern'}</h2>
      <ul className="grid small">
        {group.items.map((i) => (
          <li key={i.id}>
            <button className={i.pictures[0]?.flat ? 'tile flat' : 'tile'} onClick={() => go(`garment/${i.id}`)}>
              <span className="pic">
                <Photo thumb id={cover(i).thumb} alt="" />
              </span>
              <span className="name">{title(i)}</span>
              {told(i) && <small>{told(i)}</small>}
            </button>
          </li>
        ))}
      </ul>
      {children}
    </section>
  )
}
