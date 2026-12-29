import { useState } from 'react'
import { ask } from './ask'
import { resume, saveKey, savePc, setAutoFlatlay, useDevice, type Device } from './device'
import { liveGarments, lookAgain } from './db'
import { toRenew } from './model'
import { hello, readConnection, type Pc } from './pc'
import { useStored } from './store'
import { usePcProblem } from './queue'
import { testKey } from './openai'
import { explain } from './ui'

const Auto = ({ device }: { device: Device }) => (
  <label className="check">
    <input type="checkbox" defaultChecked={device.autoFlatlay} onChange={(e) => setAutoFlatlay(e.target.checked)} />
    Make flat-lays of new front and back views
  </label>
)

/** For when the lists have grown: clothes that were filled in earlier only know the old choices. */
function LookAgain({ device, look }: { device: Device; look: (pc: Pc) => Promise<boolean> }) {
  const all = useStored(liveGarments)
  const [busy, setBusy] = useState(false)
  const count = (all ?? []).filter(toRenew).length
  const under = (all ?? []).filter((g) => g.pictures.some((p) => p.job?.renew && p.job.state !== 'failed')).length

  async function start() {
    setBusy(true)
    const ready = !device.pc || (await look(device.pc))
    setBusy(false)
    if (!ready) return
    const sure = await ask({
      title: count === 1 ? 'Look at 1 item again?' : `Look at ${count} items again?`,
      text: `The category, type, colours, pattern and occasions may change. Names, pictures and anything you set yourself stay as they are. ${device.pc ? 'It uses some of your Hermes allowance.' : 'OpenAI charges a little for each item.'}`,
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
      <p>
        Updates the category, type, colours, pattern and occasions of the items you already have. Anything you set
        yourself is kept. No items are added or removed.
      </p>
      <button className="btn" disabled={busy || !count} onClick={start}>
        {busy ? 'Checking' : 'Look at my items again'}
      </button>
    </>
  )
}

export function AiSettings() {
  const pcProblem = usePcProblem()
  const [code, setCode] = useState('')
  const [reach, setReach] = useState<string>()
  const look = (pc: Pc) => {
    setReach('Checking')
    return hello(pc).then(
      (p) => (setReach(p ?? 'Connected'), !p),
      (e) => (setReach(explain(e)), false),
    )
  }
  const device = useDevice()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  if (!device) return null
  const said = reach ?? pcProblem
  const short = !said || said === 'Checking' || said === 'Connected'
  const why = [...new Set([device.paused.details, device.paused.flatlay].filter(Boolean))]

  async function save() {
    const key = typed.trim()
    if (!key) return
    setBusy(true)
    setProblem(null)
    try {
      await testKey(key)
      await saveKey(key)
      setTyped('')
    } catch (e) {
      setProblem(explain(e))
    }
    setBusy(false)
  }

  return (
    <section>
      <h2>Automatic details and flat-lays</h2>
      {why.map((w) => (
        <p key={w} className="problem">
          {w}
        </p>
      ))}
      {why.length > 0 && (
        <button className="btn main" onClick={() => resume()}>
          Try again
        </button>
      )}
      {device.pc ? (
        <>
          <dl>
            <dt>Done by</dt>
            <dd>{new URL(device.pc.url).hostname.split('.')[0]}</dd>
            <dt>Status</dt>
            <dd>{short ? (said ?? 'Not checked') : 'Needs attention'}</dd>
            <dt>Items described this month</dt>
            <dd>{device.spend.details}</dd>
            <dt>Flat-lays made this month</dt>
            <dd>{device.spend.flatlays}</dd>
          </dl>
          {!short && (
            <p className="problem" role="status">
              {said}
            </p>
          )}
          <Auto device={device} />
          <p>
            Photos of new items go to your PC, and its Hermes agent sends them on to make the picture. The PC deletes its
            copy once the result is back here.
          </p>
          <div className="row">
            <button className="btn" onClick={() => look(device.pc!)}>
              Check connection
            </button>
            <button
              className="btn danger"
              onClick={async () =>
                (await ask({ title: 'Disconnect this device?', text: 'Items that are waiting stay in your wardrobe.', yes: 'Disconnect', danger: true })) &&
                savePc(null)
              }
            >
              Disconnect
            </button>
          </div>
          <LookAgain device={device} look={look} />
        </>
      ) : (
        <>
          <p>
            Connect the PC that runs your Hermes image agent, and new items fill themselves in and get a flat-lay. Until
            the PC is on, they wait.
          </p>
          <form
            className="keyform"
            onSubmit={(e) => {
              e.preventDefault()
              const pc = readConnection(code)
              if (!pc) return setProblem('That is not a connection code. Copy all of it from the setup window on your PC.')
              setProblem(null)
              setCode('')
              savePc(pc).then(() => look(pc))
            }}
          >
            <label className="field">
              Connection code
              <input
                type="password"
                value={code}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button className="btn main" disabled={!code.trim()}>
              Connect PC
            </button>
          </form>
          <details open={!!device.key}>
            <summary>Use an OpenAI key instead</summary>
            <div className="stack">
      {device.key ? (
        <>
          <dl>
            <dt>OpenAI key</dt>
            <dd>ends in {device.key.slice(-4)}</dd>
            <dt>Items described this month</dt>
            <dd>{device.spend.details}</dd>
            <dt>Flat-lays made this month</dt>
            <dd>{device.spend.flatlays}</dd>
            <dt>Estimated cost this month</dt>
            <dd>US${device.spend.dollars.toFixed(2)}</dd>
          </dl>
          <Auto device={device} />
          <p>
            Photos of new items are sent to OpenAI. The cost is this app’s own estimate; your OpenAI account shows the
            real one.
          </p>
          <LookAgain device={device} look={look} />
          <button
            className="btn danger"
            onClick={async () =>
              (await ask({ title: 'Remove the key?', text: 'Items that are waiting stay in your wardrobe.', yes: 'Remove', danger: true })) &&
              saveKey(null)
            }
          >
            Remove key
          </button>
        </>
      ) : (
        <>
          <p>
            Add an OpenAI key and new items fill themselves in and get a flat-lay. Their photos are then sent to OpenAI.
            The key stays on this device and is never part of a backup.
          </p>
          <form
            className="keyform"
            onSubmit={(e) => {
              e.preventDefault()
              save()
            }}
          >
            <label className="field">
              OpenAI key
              <input
                type="password"
                value={typed}
                placeholder="sk-…"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>
            <button className="btn main" disabled={busy || !typed.trim()}>
              {busy ? 'Checking' : 'Check and save key'}
            </button>
          </form>
        </>
      )}
            </div>
          </details>
        </>
      )}
      {problem && <p className="problem">{problem}</p>}
    </section>
  )
}
