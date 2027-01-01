import { useEffect, useState } from 'react'
import { APPEARANCES, setAppearance, useAppearance } from './appearance'
import { AiSettings } from './AiSettings'
import { BackupSettings } from './BackupSettings'
import { liveGarments } from './db'
import { isInstalled } from './install'
import { ItemsSettings } from './Items'
import { PRETEND, isOnline, setPretend, usePretend, type Pretend } from './pretend'
import { ProfileCard } from './Profile'
import { back, cameFrom } from './router'
import { Bar, Chips } from './ui'
import { SampleSettings } from './SampleSettings'
import { setSuggestions, useSuggestions } from './suggestions'
import { TagSettings } from './Tags'
import { InstallHint } from './Wardrobe'
import { useStored } from './store'

const size = (n: number) => (n < 1e6 ? `${Math.round(n / 1e3)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e9).toFixed(1)} GB`)

/** For the owner to see how the app behaves then. To be taken out again. */
function TryWithout() {
  const pretend = usePretend()
  return (
    <section>
      <h2>Try without a connection</h2>
      <Chips label="Pretend that" options={Object.entries(PRETEND) as [Pretend, string][]} chosen={[pretend]} onToggle={setPretend} />
      <p>{pretend === 'none' ? 'Shows you how the app behaves then. Only the test app has this.' : 'The app now behaves as if this were true, until you choose All is well. Your items are safe.'}</p>
    </section>
  )
}

export function SettingsScreen() {
  const appearance = useAppearance()
  const suggestions = useSuggestions()
  const all = useStored(liveGarments)
  const [space, setSpace] = useState<StorageEstimate>()
  const [kept, setKept] = useState<boolean>()
  const [checking, setChecking] = useState<string>('Check for updates')

  useEffect(() => {
    navigator.storage?.estimate?.().then(setSpace)
    navigator.storage?.persisted?.().then(setKept)
  }, [])

  async function check() {
    if (!isOnline()) return setChecking('You are offline')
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
      <Bar title="Settings" onBack={() => back(cameFrom(/^(settings|tags|profile|duplicates|pair)/) ?? '')} />
      <main className="settings">
        {!isInstalled() && <InstallHint />}
        <ProfileCard />
        <section>
          <h2>Appearance</h2>
          <Chips
            label="Show the app in"
            options={(['light', 'dark', 'auto'] as const).map((a) => [a, APPEARANCES[a]])}
            chosen={[appearance]}
            onToggle={setAppearance}
          />
          <p>Automatic follows your device.</p>
        </section>
        <section>
          <h2>Outfit suggestions</h2>
          <Chips
            label="Show outfit ideas"
            options={[['on', 'On'], ['off', 'Off']]}
            chosen={[suggestions ? 'on' : 'off']}
            onToggle={(to) => setSuggestions(to === 'on')}
          />
          <p>{suggestions ? 'The app shows outfit ideas by itself. If you turn this off, you can still ask for outfits.' : 'The app no longer shows outfit ideas by itself. Dress me for… and Surprise me still work when you tap them.'}</p>
        </section>
        <AiSettings />
        <ItemsSettings />
        <TagSettings />
        <BackupSettings />
        {__CHANNEL__ === 'test' && <SampleSettings />}
        <section>
          <h2>Storage</h2>
          <dl>
            <dt>Items</dt>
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
        {__CHANNEL__ === 'test' && <TryWithout />}
      </main>
    </>
  )
}
