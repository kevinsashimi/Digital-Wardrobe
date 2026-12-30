import { useState } from 'react'
import { ask } from './ask'
import { db } from './db'
import { SAMPLES, addSamples, isSample, removeSamples, sampleOutfits } from './samples'
import { useStored } from './store'
import { explain } from './ui'

/** Settings of the test app: invented clothes to try things out with */
export function SampleSettings() {
  const all = useStored(() => db.garments.filter((g) => isSample(g.id)).toArray())
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  if (!all) return null
  const count = all.filter((g) => !g.deleted).length
  // A sample that the owner has deleted is not missing.
  const missing = Math.max(0, SAMPLES - all.length)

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
  async function remove() {
    const outfits = await sampleOutfits()
    const also = outfits ? ` ${outfits === 1 ? '1 outfit' : `${outfits} outfits`} made only of samples will go too.` : ''
    if (await ask({ title: 'Remove all sample items?', text: `Your own items stay.${also}`, yes: 'Remove', danger: true })) await run('Removing', removeSamples)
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
        <button className="btn danger" disabled={!!busy} onClick={remove}>
          {missing ? `Remove sample items (${count})` : (busy ?? `Remove sample items (${count})`)}
        </button>
      ) : (
        <button className="btn" disabled={!!busy} onClick={() => run('Downloading', () => addSamples(setBusy))}>
          {busy ?? 'Add sample items'}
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
          : `Adds ${SAMPLES} invented items, so you can try the app with a full wardrobe. You can remove them again at any time.`}
      </p>
    </section>
  )
}
