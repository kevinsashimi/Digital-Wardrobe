import { useRef, useState } from 'react'
import { ask } from './ask'
import { exportBackup, handOver, openBackup, restore, type Opened, type Outcome } from './backup'
import { countForBackup } from './device'
import { useStored } from './store'
import { explain } from './ui'

const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
const items = (n: number) => (n === 1 ? '1 item' : `${n} items`)

/** Making a backup, or putting one back. While it works, its window stays open. */
export function BackupSettings({ part }: { part: 'backup' | 'restore' }) {
  const now = useStored(countForBackup)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  const [ready, setReady] = useState<File | null>(null)
  const [opened, setOpened] = useState<Opened | null>(null)
  const input = useRef<HTMLInputElement>(null)

  async function run(work: () => Promise<void>) {
    setNote(null)
    try {
      await work()
    } catch (e) {
      // Closing the save or share screen is a choice, not a fault.
      if (!(e instanceof Error && e.name === 'AbortError')) setNote({ text: explain(e), bad: true })
    }
    setBusy(null)
  }

  const save = () =>
    run(async () => {
      setBusy('Packing')
      const file = await exportBackup(setBusy)
      if (file) setReady(file)
      else setNote({ text: 'Backup saved.' })
    })
  const give = () =>
    run(async () => {
      if (!ready) return
      await handOver(ready)
      setReady(null)
      setNote({ text: 'Backup handed over. Check that it is where you want it.' })
    })
  const open = (file: File) =>
    run(async () => {
      setBusy('Checking')
      setOpened(await openBackup(file, setBusy))
    })
  const put = (how: 'merge' | 'replace') =>
    run(async () => {
      if (!opened) return
      if (
        how === 'replace' &&
        now?.items &&
        !(await ask({
          title: 'Replace everything?',
          text: `The ${items(now.items)} on this device will be replaced by the ${items(opened.items)} in the backup. This cannot be undone.`,
          yes: 'Replace',
          danger: true,
        }))
      )
        return
      setBusy('Copying')
      const done = await restore(opened, how, setBusy)
      setOpened(null)
      setNote({ text: say(done) })
    })

  if (!now) return null
  return (
    <section data-busy={busy ? '' : undefined}>
      <h2>{part === 'backup' ? 'Back up' : 'Restore a backup'}</h2>
      {part === 'backup' ? (
      <p>
        {now.last ? `Last backup: ${day(now.last)}.` : 'No backup yet.'}{' '}
        {now.last && now.added > 0 ? `${items(now.added)} added since.` : ''}
      </p>
      ) : (
        !opened && <p>Choose the file of a backup. You see what is in it before anything changes.</p>
      )}
      {opened ? (
        <div className="working">
          <p>
            <b>{items(opened.items)}</b>, backed up on {day(opened.made)}. The file is complete.
          </p>
          <button className="btn main" disabled={!!busy} onClick={() => put('merge')}>
            {busy ?? 'Merge'}
          </button>
          <p>Adds what is missing here. If an item is in both, the one changed last is kept.</p>
          <button className="btn danger" disabled={!!busy} onClick={() => put('replace')}>
            Replace everything
          </button>
          <p>Makes this device exactly like the backup.{now.items > 0 && ' Back up this device first if you are not sure.'}</p>
          <button className="link" disabled={!!busy} onClick={() => setOpened(null)}>
            Cancel
          </button>
        </div>
      ) : ready ? (
        <div className="working">
          <p>
            <b>{ready.name}</b> is ready ({(ready.size / 1e6).toFixed(1)} MB).
          </p>
          <button className="btn main" onClick={give}>
            Save or share the file
          </button>
        </div>
      ) : (
        part === 'backup' ? (
          <button className="btn main" disabled={!!busy || !now.items} onClick={save}>
            {busy ?? 'Export backup'}
          </button>
        ) : (
          <button className="btn main" disabled={!!busy} onClick={() => input.current?.click()}>
            {busy ?? 'Import backup'}
          </button>
        )
      )}
      <input
        ref={input}
        type="file"
        // Phones often report a .zip under another type, so every file can be chosen and is then checked.
        accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) open(file)
        }}
      />
      {note && (
        <p role="status" className={note.bad ? 'problem' : ''}>
          {note.text}
        </p>
      )}
      {part === 'backup' && (
        <p>
          One file with every item and picture, your outfits, diary, trips, wishlist and profile. A backup kept only on this device is lost with it, so keep a copy somewhere
          else. The connection to the Host PC and any key are not included.
        </p>
      )}
    </section>
  )
}

function say(o: Outcome): string {
  const parts = [
    o.added && `${items(o.added)} added`,
    o.changed && `${items(o.changed)} updated`,
    o.removed && `${items(o.removed)} removed`,
    o.outfits && (o.outfits === 1 ? '1 outfit changed' : `${o.outfits} outfits changed`),
    o.diary && (o.diary === 1 ? '1 diary entry changed' : `${o.diary} diary entries changed`),
    o.trips && (o.trips === 1 ? '1 trip changed' : `${o.trips} trips changed`),
    o.wishes && (o.wishes === 1 ? '1 item on your wishlist changed' : `${o.wishes} items on your wishlist changed`),
    o.profile && 'your profile changed',
  ].filter(Boolean)
  return parts.length ? `Done: ${parts.join(', ')}.` : 'Everything in the backup was already here.'
}
