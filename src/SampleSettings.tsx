import { useState } from 'react'
import { ask } from './ask'
import { db } from './db'
import { useProfile } from './mine'
import { addSamples, isSample, removeSamples, sampleOutfits, sampleSuits, samplesFor } from './samples'
import { useStored } from './store'
import { explain } from './ui'

/** Settings of the test app: invented clothes to try things out with */
export function SampleSettings() {
  const all = useStored(() => db.garments.filter((g) => isSample(g.id)).toArray())
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const profile = useProfile()
  if (!all || !profile) return null
  const { gender } = profile
  const count = all.filter((g) => !g.deleted).length
  // A sample that the owner has deleted is not missing.
  const missing = Math.max(0, samplesFor(gender) - all.filter((g) => sampleSuits(g.id, gender)).length)
  const odd = all.filter((g) => !g.deleted && !sampleSuits(g.id, gender)).length

  async function run(start: string, work: () => Promise<unknown>) {
    setBusy(start)
    setProblem(null)
    try {
      await work()
    } catch (e) {
      setProblem(explain(e))
    }
    setBusy(null)
  }
  async function remove(gone?: (id: string) => boolean) {
    const outfits = await sampleOutfits(gone)
    const also = outfits ? ` ${outfits === 1 ? '1 outfit' : `${outfits} outfits`} made only of samples will go too.` : ''
    if (await ask({ title: gone ? `Remove ${odd === 1 ? '1 sample item' : `${odd} sample items`}?` : 'Remove all sample items?', text: `Your own items stay.${also}`, yes: 'Remove', danger: true })) await run('Removing', () => removeSamples(gone))
  }
  return (
    <section>
      <h2>Sample items</h2>
      {count > 0 && missing > 0 && (
        <button className="btn" disabled={!!busy} onClick={() => run('Downloading', () => addSamples(setBusy))}>
          {busy ?? (missing === 1 ? 'Add 1 new sample' : `Add ${missing} new samples`)}
        </button>
      )}
      {count ? (
        <button className="btn danger" disabled={!!busy} onClick={() => remove()}>
          {missing ? `Remove sample items (${count})` : (busy ?? `Remove sample items (${count})`)}
        </button>
      ) : (
        <button className="btn" disabled={!!busy} onClick={() => run('Downloading', () => addSamples(setBusy))}>
          {busy ?? 'Add sample items'}
        </button>
      )}
      {odd > 0 && (
        <button className="btn danger" disabled={!!busy} onClick={() => remove((id) => isSample(id) && !sampleSuits(id, gender))}>
          Remove {odd} that {odd === 1 ? 'does' : 'do'} not suit your profile
        </button>
      )}
      {problem && (
        <p className="problem" role="status">
          {problem}
        </p>
      )}
      <p>
        {count
          ? 'They have the tag Sample and are not part of backups. Your own items stay when you remove them.'
          : `Adds ${samplesFor(gender)} invented items, so you can try the app with a full wardrobe. You can remove them again at any time.`}
      </p>
    </section>
  )
}
