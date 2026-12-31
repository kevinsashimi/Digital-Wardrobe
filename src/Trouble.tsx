import { Component, useEffect, useState, type ReactNode } from 'react'
import { isInstalled } from './install'
import { isOnline } from './pretend'
import { Bar } from './ui'

/** What went wrong, in a form that can be sent to whoever is fixing it. Holds nothing about the clothes. */
async function describe(error: unknown): Promise<string> {
  const causes: string[] = []
  for (let e = error as { name?: string; message?: string; inner?: unknown } | undefined; e && causes.length < 4; e = e.inner as typeof e)
    causes.push(`${e.name ?? 'Error'}: ${(e.message ?? String(e)).split('\n')[0]}`)
  const space = await navigator.storage?.estimate?.().catch(() => undefined)
  const kept = await navigator.storage?.persisted?.().catch(() => undefined)
  const mb = (n?: number) => (n == null ? '?' : `${Math.round(n / 1e6)} MB`)
  return [
    ...causes,
    `Version: ${__VERSION__} (${__CHANNEL__})`,
    `Screen: ${location.hash || '#/'}`,
    `Storage: ${mb(space?.usage)} used of ${mb(space?.quota)}, protected: ${kept ?? '?'}`,
    `Installed: ${isInstalled()}, online: ${isOnline()}`,
    `Browser: ${navigator.userAgent}`,
  ].join('\n')
}

export function Trouble({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const [details, setDetails] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    describe(error).then(setDetails)
  }, [error])
  return (
    <>
      <Bar title="Wardrobe" />
      <main className="done">
        <h2>The app could not read your wardrobe</h2>
        <p>The app has not deleted anything. Try again first. If it keeps happening:</p>
        <ul className="bullets">
          <li>close other tabs or windows of this app</li>
          <li>check that the phone has free space</li>
          <li>close your browser completely, then open the app again</li>
        </ul>
        <button className="btn main" onClick={onRetry}>
          Try again
        </button>
        <div className="prompt">
          <p>{details}</p>
        </div>
        <button
          className="btn"
          onClick={() =>
            navigator.clipboard.writeText(details).then(
              () => setCopied(true),
              () => {},
            )
          }
        >
          {copied ? 'Copied' : 'Copy details'}
        </button>
      </main>
    </>
  )
}

/** Shown while a screen waits for its clothes. Never leaves the owner with an empty page. */
export function Waiting({ title, onBack, patient }: { title: string; onBack?: () => void; patient?: boolean }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [])
  // While storage is still opening, that has its own time limits and reports its own error.
  if (seconds >= 8 && !patient) return <Trouble error={LATE} onRetry={() => location.reload()} />
  return (
    <>
      <Bar title={title} onBack={onBack} />
      {seconds > 0 && (
        <main className="done">
          <p role="status">Opening your wardrobe</p>
        </main>
      )}
    </>
  )
}
const LATE = new Error('No answer after 8 seconds while loading clothes.')

/** Catches a fault in a screen, which would otherwise leave the page blank. */
export class Catch extends Component<{ children: ReactNode }, { error?: unknown }> {
  state: { error?: unknown } = {}
  static getDerivedStateFromError = (error: unknown) => ({ error })
  render() {
    return 'error' in this.state ? (
      <Trouble error={this.state.error} onRetry={() => location.reload()} />
    ) : (
      this.props.children
    )
  }
}
