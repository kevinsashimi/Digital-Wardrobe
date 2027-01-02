import { useState } from 'react'
import { savePc } from './device'
import { isApple, isInstalled } from './install'
import { hello, readConnection } from './pc'
import { goInstead } from './router'
import { Bar, explain } from './ui'

/** Opened by the link or square code that the setup on the PC shows. */
export function PairScreen({ code }: { code: string }) {
  const pc = readConnection(code)
  const [message, setMessage] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  // On iPad and iPhone the installed app cannot see what Safari stores.
  const elsewhere = isApple() && !isInstalled()

  async function connect() {
    if (!pc) return
    setMessage('Connecting')
    setFailed(false)
    try {
      const problem = await hello(pc)
      await savePc(pc)
      setMessage(null)
      if (problem) setMessage(`Connected, but: ${problem}`)
      else goInstead('settings/ai')
    } catch (e) {
      setMessage(explain(e))
      setFailed(true)
    }
  }

  return (
    <>
      <Bar title="Connect Host PC" onBack={() => goInstead('')} />
      <main className="done">
        {!pc ? (
          <p>This link is not complete. Copy all of it, or scan the square code again.</p>
        ) : elsewhere ? (
          <>
            <p>
              Copy this code, open the app from your Home Screen, and paste it in Settings under Automatic details and
              flat-lays.
            </p>
            <button
              className="btn main"
              onClick={() => navigator.clipboard.writeText(code).then(() => setMessage('Copied'), () => setMessage('Could not copy'))}
            >
              Copy code
            </button>
          </>
        ) : (
          <>
            <p>
              <b>{new URL(pc.url).hostname.split('.')[0]}</b> will fill in new items and make their flat-lays. If your
              browser asks to reach devices on your network, allow it.
            </p>
            <button className="btn main" onClick={connect} disabled={message === 'Connecting'}>
              Connect
            </button>
          </>
        )}
        {message && <p role="status">{message}</p>}
        {pc && failed && (
          <div className="working">
            <p>To see where it stops, open the Host PC’s address on its own:</p>
            <a className="btn" href={`${pc.url}/hello`} target="_blank" rel="noreferrer">
              Test the address
            </a>
            <ul className="bullets">
              <li>
                <b>“wrong code”</b> appears: the way to the Host PC works, and the browser is blocking this app.
              </li>
              <li>
                <b>The page does not load</b>: Tailscale is off on this device, or the Host PC cannot be reached.
              </li>
            </ul>
          </div>
        )}
      </main>
    </>
  )
}
