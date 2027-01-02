import { Fragment, useState, type ReactNode } from 'react'
import { ask } from './ask'
import { KEPT_DAYS, liveGarments, lookAgain, pairsApart, separate, setApart } from './db'
import { hasAi, useDevice, type Device } from './device'
import { findDuplicates, type Group } from './duplicates'
import { cover, title, toRenew } from './model'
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
      <button className="btn" onClick={() => go('deleted')}>
        Recently deleted
      </button>
      <p>Items and outfits that you deleted in the last {KEPT_DAYS} days. You can restore them there.</p>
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

const LEVELS = { photo: 'Same photo', match: 'Every detail matches', differ: 'Some details differ' }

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
          <p>Tap an item to look at it. If it is a duplicate, you can delete it on its page.</p>
        ) : (
          <p>{hidden.length ? 'No other duplicates found.' : 'No duplicates found.'}</p>
        )}
        {(['photo', 'match', 'differ'] as const).map((level) => {
          const groups = found.filter((g) => g.level === level)
          return (
            groups.length > 0 && (
              <Fragment key={level}>
                <h2 className="alike-part">{LEVELS[level]}</h2>
                {groups.map((g) => (
                  <Alike key={g.same + g.items.map((i) => i.id).join()} group={g} open />
                ))}
              </Fragment>
            )
          )
        })}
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

/** An `open` group can still be settled. In one of three or more the owner can say which items are different. */
function Alike({ group: { items, title: heading, text, marks, odd }, open = false, children }: { group: Group; open?: boolean; children?: ReactNode }) {
  const [chosen, setChosen] = useState<string[] | null>(null)
  const some = items.filter((i) => chosen?.includes(i.id))
  const rest = items.filter((i) => !some.includes(i))
  return (
    <section className="alike">
      <div>
        <h3>{heading}</h3>
        <p>{text}</p>
      </div>
      {chosen && <p role="status">{odd.length ? 'The odd ones out are ticked. Tap any item to change that.' : 'Tap the ones that are different from the rest.'}</p>}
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
              {marks.get(i.id)!.map((m) => (
                <small key={m}>{m}</small>
              ))}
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
        <button className="btn" onClick={() => setChosen(odd)}>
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
