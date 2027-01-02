// The settings: a row for each, with what it is now. A tap opens its window, which has an address of its own.
import { useEffect, useState, type ReactNode } from 'react'
import { APPEARANCES, setAppearance, useAppearance } from './appearance'
import { AiSettings } from './AiSettings'
import { BackupSettings } from './BackupSettings'
import { db, liveBin, liveGarments, pairsApart } from './db'
import { countForBackup, hasAi, useDevice } from './device'
import { findDuplicates } from './duplicates'
import { isInstalled } from './install'
import { LookAgain } from './Items'
import { PRETEND, isOnline, setPretend, usePretend, type Pretend } from './pretend'
import { ProfileCard } from './Profile'
import { usePcProblem } from './queue'
import { back, cameFrom, go } from './router'
import { isSample } from './samples'
import { SampleSettings } from './SampleSettings'
import { Sheet } from './Sheet'
import { useStored } from './store'
import { setSuggestions, useSuggestions } from './suggestions'
import { useTags } from './Tags'
import { useToday } from './today'
import { Chips, TestBadge } from './ui'
import { InstallHint } from './Wardrobe'
import { dayName, dayOf } from './worn'

const size = (n: number) => (n < 1e6 ? `${Math.round(n / 1e3)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e9).toFixed(1)} GB`)

function Row({ name, now, to }: { name: string; now?: ReactNode; to: string }) {
  return (
    <button onClick={() => go(to)}>
      <span>{name}</span>
      <em>{now}</em>
      <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
        <path d="m9.500 5 7 7-7 7" />
      </svg>
    </button>
  )
}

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

function Appearance() {
  const appearance = useAppearance()
  return (
    <section>
      <h2>Appearance</h2>
      <Chips label="Show the app in" options={(['light', 'dark', 'auto'] as const).map((a) => [a, APPEARANCES[a]])} chosen={[appearance]} onToggle={setAppearance} />
      <p>Automatic follows your device.</p>
    </section>
  )
}

function Storage({ space }: { space?: StorageEstimate }) {
  const all = useStored(liveGarments)
  const [kept, setKept] = useState<boolean>()
  useEffect(() => {
    navigator.storage?.persisted?.().then(setKept)
  }, [])
  return (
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
  )
}

function Version() {
  const [checking, setChecking] = useState<string>('Check for updates')
  async function check() {
    if (!isOnline()) return setChecking('You are offline')
    setChecking('Checking')
    const reg = await navigator.serviceWorker?.getRegistration()
    try {
      const next = await reg?.update()
      const found = !!next && !!(next.installing || next.waiting)
      setChecking(found ? 'Update found' : 'Up to date')
      // The bar with Update is below this window.
      if (found) back('settings')
    } catch {
      setChecking('Could not check. Try again')
    }
  }
  return (
    <section>
      <h2>Version</h2>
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
  )
}

const TEST = __CHANNEL__ === 'test'

export function SettingsScreen({ part }: { /** What is open */ part?: string }) {
  const appearance = useAppearance()
  const suggestions = useSuggestions()
  const device = useDevice()
  const pcProblem = usePcProblem()
  const pretend = usePretend()
  const today = useToday()
  const tags = useTags()
  const backup = useStored(countForBackup)
  const bin = useStored(liveBin)
  const twins = useStored(async () => (await findDuplicates(await liveGarments(), await pairsApart())).found.length)
  const samples = useStored(() => db.garments.filter((g) => isSample(g.id) && !g.deleted).count())
  const [space, setSpace] = useState<StorageEstimate>()
  useEffect(() => {
    navigator.storage?.estimate?.().then(setSpace)
  }, [])
  const held = !!device && !!(pcProblem || device.paused.details || device.paused.flatlay)
  const gone = bin ? bin.garments.length + bin.outfits.length : 0
  const parts: Record<string, [label: string, content: ReactNode]> = {
    appearance: ['Appearance', <Appearance />],
    ai: ['Automatic details and flat-lays', <AiSettings />],
    again: ['Update details with AI', device && hasAi(device) && <LookAgain device={device} />],
    backup: ['Back up', <BackupSettings part="backup" />],
    restore: ['Restore a backup', <BackupSettings part="restore" />],
    storage: ['Storage', <Storage space={space} />],
    version: ['Version', <Version />],
    ...(TEST && { samples: ['Sample items', <SampleSettings />], try: ['Try without a connection', <TryWithout />] }),
  }
  const open = part && Object.hasOwn(parts, part) ? parts[part] : undefined
  return (
    <>
      <header className="bar">
        <button className="icon" onClick={() => back(cameFrom(/^(settings|tags|profile|duplicates|deleted|pair)/) ?? 'today')} aria-label="Back">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m14.5 5-7 7 7 7" />
          </svg>
        </button>
        <h1 className="unseen">Settings</h1>
        <span className="space" />
        <TestBadge />
      </header>
      <main className="settings">
        {!isInstalled() && <InstallHint />}
        <ProfileCard />
        <section aria-label="The app">
          <h2>The app</h2>
          <div className="rows">
            <Row name="Appearance" now={APPEARANCES[appearance]} to="settings/appearance" />
            <button role="switch" aria-checked={suggestions} onClick={() => setSuggestions(!suggestions)}>
              <span>
                Ideas for today
                {!suggestions && <small>You can still ask for them on the Today page.</small>}
              </span>
              <i className="tg" />
            </button>
            <Row name="Make flat-lays and fill in details" now={!device ? '' : held ? 'Needs attention' : device.pc ? 'Connected' : device.key ? 'With OpenAI' : 'Not connected'} to="settings/ai" />
            {TEST && <Row name="Try without a connection" now={PRETEND[pretend]} to="settings/try" />}
            <Row name="Version" now={__VERSION__.replace(/,.*/, '')} to="settings/version" />
          </div>
        </section>
        <section aria-label="Your clothes">
          <h2>Your clothes</h2>
          <div className="rows">
            <Row name="Find duplicates" now={twins === undefined ? '' : twins ? `${twins} to look at` : 'None'} to="duplicates" />
            {!!tags?.length && <Row name="Tags" now={tags.length} to="tags" />}
            {device && hasAi(device) && <Row name="Update details with AI" to="settings/again" />}
            <Row name="Recently deleted" now={gone || 'None'} to="deleted" />
            {TEST && <Row name="Sample items" now={samples ? 'Added' : 'Not added'} to="settings/samples" />}
          </div>
        </section>
        <section aria-label="Safe keeping">
          <h2>Safe keeping</h2>
          <div className="rows">
            <Row name="Back up" now={!backup ? '' : backup.last ? dayName(dayOf(new Date(backup.last)), today) : 'Not yet'} to="settings/backup" />
            <Row name="Restore a backup" to="settings/restore" />
            <Row name="Storage" now={space?.usage != null ? size(space.usage) : ''} to="settings/storage" />
          </div>
        </section>
      </main>
      {open && (
        <Sheet key={part} label={open[0]} className="setting" onClose={() => back('settings')}>
          {open[1]}
          <button className="btn" onClick={(e) => !e.currentTarget.closest('dialog')?.querySelector('[data-busy]') && back('settings')}>
            Done
          </button>
        </Sheet>
      )}
    </>
  )
}
