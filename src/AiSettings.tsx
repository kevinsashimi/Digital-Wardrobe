import { useState } from 'react'
import { ask } from './ask'
import { resume, saveKey, savePc, setAutoFlatlay, useDevice, type Device } from './device'
import { hello, readConnection, type Pc } from './pc'
import { usePcProblem } from './queue'
import { testKey } from './openai'
import { explain } from './ui'

const Auto = ({ device }: { device: Device }) => (
  <label className="check">
    <input type="checkbox" defaultChecked={device.autoFlatlay} onChange={(e) => setAutoFlatlay(e.target.checked)} />
    Make flat-lays of new front and back views
  </label>
)

export function AiSettings() {
  const pcProblem = usePcProblem()
  const [code, setCode] = useState('')
  const [reach, setReach] = useState<string>()
  const look = (pc: Pc) => {
    setReach('Checking')
    hello(pc).then(
      (p) => setReach(p ?? 'Connected'),
      (e) => setReach(explain(e)),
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
          <p>
            Photos of new items are sent to the Host PC, which uses AI to fill in the details and make the flat-lay. The
            Host PC deletes its copy afterwards. If you describe an event under Outfits, your words and the details of
            your items are sent as well, without photos.
          </p>
        </>
      ) : (
        <>
          <p>
            Connect the Host PC, and new items fill themselves in and get a flat-lay. Until the Host PC is on, they wait.
          </p>
          <form
            className="keyform"
            onSubmit={(e) => {
              e.preventDefault()
              const pc = readConnection(code)
              if (!pc) return setProblem('That is not a connection code. Copy all of it from the setup window on the Host PC.')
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
              Connect Host PC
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
          <button
            className="btn danger"
            onClick={async () =>
              (await ask({ title: 'Remove the key?', text: 'Items that are waiting stay in your wardrobe.', yes: 'Remove', danger: true })) &&
              saveKey(null)
            }
          >
            Remove key
          </button>
          <p>
            Photos of new items are sent to OpenAI. The cost is this app’s own estimate; your OpenAI account shows the
            real one. If you describe an event under Outfits, your words and the details of your items are sent as well,
            without photos.
          </p>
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
