import { useState } from 'react'
import { ask } from './ask'
import { liveGarments, lookAgain } from './db'
import { hasAi, useDevice, type Device } from './device'
import { findDuplicates } from './duplicates'
import { cover, title, toRenew } from './model'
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
      title: count === 1 ? 'Look at 1 item again?' : `Look at ${count} items again?`,
      text: `The category, type, colours, pattern and occasions may change. Names, pictures and anything you set yourself stay as they are. ${device.pc ? 'It uses some of your AI allowance.' : 'OpenAI charges a little for each item.'}`,
      yes: 'Look again',
    })
    if (sure) await lookAgain()
  }
  if (under > 0)
    return (
      <p role="status">
        {under === 1 ? '1 item is' : `${under} items are`} being looked at again. {device.pc ? 'You can close the app.' : 'Keep the app open.'}
      </p>
    )
  return (
    <>
      <button className="btn" disabled={busy || !count} onClick={start}>
        {busy ? 'Checking' : 'Look at my items again'}
      </button>
      {problem && (
        <p className="problem" role="status">
          {problem}
        </p>
      )}
      <p>
        Updates the category, type, colours, pattern and occasions of the items you already have. Anything you set
        yourself is kept. No items are added or removed.
      </p>
    </>
  )
}

export function DuplicatesScreen() {
  const groups = useStored(async () => findDuplicates(await liveGarments()))
  const leave = () => back('settings')
  if (!groups) return <Waiting title="Duplicates" onBack={leave} />
  return (
    <>
      <Bar title="Duplicates" onBack={leave} />
      <main className="shared">
        {groups.length ? (
          <p>Tap an item to look at it. If it is a duplicate, you can delete it in Edit.</p>
        ) : (
          <p>No duplicates found.</p>
        )}
        {groups.map((g) => (
          <section key={g.same + g.items[0].id} className="alike">
            <h2>{g.same === 'photo' ? 'Same photo' : 'Same type, colours and pattern'}</h2>
            <ul className="grid small">
              {g.items.map((i) => (
                <li key={i.id}>
                  <button className={i.pictures[0]?.flat ? 'tile flat' : 'tile'} onClick={() => go(`garment/${i.id}`)}>
                    <span className="pic">
                      <Photo thumb id={cover(i).thumb} alt="" />
                    </span>
                    <span className="name">{title(i)}</span>
                    {i.brand.trim() && <small>{i.brand}</small>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  )
}
