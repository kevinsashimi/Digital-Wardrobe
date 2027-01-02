// Settings: what was deleted in the last days, and can still be restored
import { useState } from 'react'
import { ask } from './ask'
import { counted } from './bin'
import { Board, best, tint } from './Board'
import { KEPT_DAYS, daysLeft, deleteForGood, ifDeleted, liveBin, pastGarments, takeFromBin } from './db'
import { title } from './model'
import { present } from './Outfits'
import { back } from './router'
import { Mark, SelectBar, SelectFoot, SelectLink, useSelection } from './Select'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Photo, explain } from './ui'

const TITLE = 'Recently Deleted'
const left = (deleted: number) => {
  const n = daysLeft(deleted)
  return n === 1 ? '1 day left' : `${n} days left`
}

export function RecentlyDeletedScreen({ selecting }: { selecting: boolean }) {
  const bin = useStored(liveBin)
  const all = useStored(pastGarments)
  const ids = bin && [...bin.garments, ...bin.outfits].map((x) => x.id)
  const s = useSelection('bin', selecting, ids)
  const [busy, setBusy] = useState(false)
  const leave = () => back('settings')
  if (!bin || !all || !ids) return <Waiting title={TITLE} onBack={leave} />
  const { garments, outfits } = bin
  const say = (chosen: string[]) => {
    const [g, o] = [garments, outfits].map((l) => l.filter((x) => chosen.includes(x.id)).length)
    return [g && counted(g, 'item'), o && counted(o, 'outfit')].filter(Boolean).join(' and ')
  }
  async function work(what: () => Promise<void>, failed: string) {
    setBusy(true)
    try {
      await what()
      s.stop()
    } catch (e) {
      ask({ title: failed, text: explain(e), yes: 'OK', only: true })
    }
    setBusy(false)
  }
  async function forGood() {
    const items = garments.filter((g) => s.has(g.id)).map((g) => g.id)
    const diary = items.length ? (await ifDeleted(items)).split('. ').find((t) => t.startsWith('Your diary')) : undefined
    if (await ask({ title: `Delete ${say(s.ids)} for good?`, text: ['This cannot be undone.', diary?.replace(/\.?$/, '.')].filter(Boolean).join(' '), yes: 'Delete', danger: true })) await work(() => deleteForGood(s.ids), 'Nothing was deleted')
  }
  const press = (id: string) => (selecting ? s.tap(id) : s.start(id))
  return (
    <>
      {selecting ? <SelectBar s={s} shown={ids} /> : <Bar title={TITLE} onBack={leave} />}
      <main className="bin-page">
        {ids.length ? (
          <>
            <div className="tools">
              <span>{say(ids)}</span>
              {!selecting && <SelectLink s={s} />}
            </div>
            <p className="saved">They are deleted for good after {KEPT_DAYS} days.</p>
          </>
        ) : (
          <p>Nothing here. Items and outfits that you delete can be restored here for {KEPT_DAYS} days.</p>
        )}
        {garments.length > 0 && (
          <ul className="grid" aria-label="Items">
            {garments.map((g) => (
              <li key={g.id} {...s.hold(g.id)}>
                <button className={best(g).flat ? 'tile flat' : 'tile'} aria-pressed={selecting ? s.has(g.id) : undefined} onClick={() => press(g.id)}>
                  <span className="pic">
                    <Photo thumb id={best(g).picture.thumb} alt="" />
                    {selecting && <Mark on={s.has(g.id)} />}
                  </span>
                  <span className="name">{g.found ? 'New Photo' : title(g)}</span>
                  <small>{left(g.deleted!)}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {outfits.length > 0 && (
          <>
            {garments.length > 0 && <h2>Outfits</h2>}
            <div className="outfit-grid">
              {outfits.map((o) => {
                const items = present(o, all)
                return (
                  <div key={o.id} className="outfit-card" {...s.hold(o.id)}>
                    <button aria-pressed={selecting ? s.has(o.id) : undefined} onClick={() => press(o.id)}>
                      <span className="ground" style={tint(items)}>
                        <Board items={items} />
                        {selecting && <Mark on={s.has(o.id)} />}
                      </span>
                      <b>{o.name}</b>
                      <small>{left(o.deleted!)}</small>
                    </button>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </main>
      {selecting && (
        <SelectFoot>
          <div className="duo even">
            <button className="btn danger" disabled={!s.ids.length || busy} onClick={forGood}>
              Delete now
            </button>
            <button className="btn main" disabled={!s.ids.length || busy} onClick={() => work(() => takeFromBin(s.ids), 'Nothing was restored')}>
              {s.ids.length ? `Restore ${say(s.ids)}` : 'Restore'}
            </button>
          </div>
        </SelectFoot>
      )}
    </>
  )
}
