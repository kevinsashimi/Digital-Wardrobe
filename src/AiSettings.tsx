import { useState } from 'react'
import { resume, saveKey, setAutoFlatlay, useDevice } from './device'
import { testKey } from './openai'
import { explain } from './ui'

export function AiSettings() {
  const device = useDevice()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  if (!device) return null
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
          <label className="check">
            <input
              type="checkbox"
              defaultChecked={device.autoFlatlay}
              onChange={(e) => setAutoFlatlay(e.target.checked)}
            />
            Make a flat-lay for every new item
          </label>
          <p>
            Photos of new items are sent to OpenAI. The cost is this app’s own estimate; your OpenAI account shows the
            real one.
          </p>
          <button
            className="btn danger"
            onClick={() => confirm('Remove the key from this device? Waiting items stay as they are.') && saveKey(null)}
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
      {problem && <p className="problem">{problem}</p>}
    </section>
  )
}
