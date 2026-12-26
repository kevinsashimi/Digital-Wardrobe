import { useEffect, useState } from 'react'
import { AiSettings } from './AiSettings'
import { liveGarments } from './db'
import { isInstalled } from './install'
import { go } from './router'
import { Bar } from './ui'
import { InstallHint } from './Wardrobe'
import { useStored } from './store'

const size = (n: number) => (n < 1e6 ? `${Math.round(n / 1e3)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e9).toFixed(1)} GB`)

export function SettingsScreen() {
  const all = useStored(liveGarments)
  const [space, setSpace] = useState<StorageEstimate>()
  const [kept, setKept] = useState<boolean>()
  const [checking, setChecking] = useState<string>('Check for updates')

  useEffect(() => {
    navigator.storage?.estimate?.().then(setSpace)
    navigator.storage?.persisted?.().then(setKept)
  }, [])

  async function check() {
    if (!navigator.onLine) return setChecking('You are offline')
    setChecking('Checking')
    const reg = await navigator.serviceWorker?.getRegistration()
    try {
      const next = await reg?.update()
      setChecking(next && (next.installing || next.waiting) ? 'Update found' : 'Up to date')
    } catch {
      setChecking('Could not check. Try again')
    }
  }

  return (
    <>
      <Bar title="Settings" onBack={() => go('')} />
      <main className="settings">
        {!isInstalled() && <InstallHint />}
        <AiSettings />
        <section>
          <h2>Backup</h2>
          <p>
            Not built yet: export and import come in the next step. Until then, only add clothes that are easy to add
            again.
          </p>
        </section>
        <section>
          <h2>Storage</h2>
          <dl>
            <dt>Clothes</dt>
            <dd>{all?.length ?? ''}</dd>
            <dt>Space used</dt>
            <dd>{space?.usage != null ? size(space.usage) : 'Unknown'}</dd>
            <dt>Protected from automatic clean-up</dt>
            <dd>{kept ? 'Yes' : 'Not yet'}</dd>
          </dl>
          {kept === false && (
            <button className="btn" onClick={() => navigator.storage.persist().then(setKept)}>
              Ask for protection
            </button>
          )}
          <p>Your wardrobe is stored only on this device. Clearing this site’s data deletes it, and uninstalling the app can too.</p>
        </section>
        <section>
          <h2>App</h2>
          <dl>
            <dt>Version</dt>
            <dd>{__VERSION__}</dd>
            <dt>Copy</dt>
            <dd>{__CHANNEL__ === 'test' ? 'Test, with its own wardrobe' : 'Real'}</dd>
          </dl>
          <button className="btn" onClick={check}>
            {checking}
          </button>
        </section>
      </main>
    </>
  )
}
