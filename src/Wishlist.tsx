// The other half of the wardrobe: things the owner is thinking of buying. They never mix with what they have.
import { useEffect, useMemo } from 'react'
import { BADGE, isKnown } from './Check'
import { advise, basicName, helpful, makes, MANY, type Advice } from './buying'
import { useAddWish } from './checking'
import { liveGarments, liveWishes } from './db'
import { useAtWork } from './ItemWork'
import { useProfile } from './mine'
import { cover, isFilling, title, type Garment } from './model'
import { SettingsButton } from './Outfits'
import { back, go } from './router'
import { Drawing } from './shapes'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Photo } from './ui'
import { useHistory } from './Wearing'

/** Switches between the two halves of the wardrobe */
export function Halves({ on, items, all }: { on: 'items' | 'wishes'; items: number; all?: Garment[] }) {
  const wishes = all?.length
  return (
    <div className="halves" role="group" aria-label="What to show">
      <button aria-pressed={on === 'items'} onClick={() => back('')}>
        My items <small>{items}</small>
      </button>
      <button aria-pressed={on === 'wishes'} onClick={() => go('wishlist')}>
        Wishlist {!!wishes && <small>{wishes}</small>}
      </button>
    </div>
  )
}

const RANK = { yes: 0, maybe: 1, early: 2, no: 3 }

export function WishlistScreen() {
  const all = useStored(liveGarments)
  const wishes = useStored(liveWishes)
  const profile = useProfile()
  const history = useHistory()
  const add = useAddWish()
  const ready = !!all && !!wishes && !!profile && !!history
  useEffect(() => {
    scrollTo(0, 0)
  }, [ready])
  const rows = useMemo(() => {
    if (!all || !wishes || !profile || !history) return []
    return wishes
      .map((g) => ({ g, a: isKnown(g) ? advise(g, all, history, profile) : null }))
      .sort((x, y) => (x.a ? RANK[x.a.level] : 9) - (y.a ? RANK[y.a.level] : 9) || (y.a?.goes?.outfits ?? 0) - (x.a?.goes?.outfits ?? 0))
  }, [all, wishes, profile, history])
  const basics = useMemo(() => (all && wishes && profile ? helpful(all, wishes, profile) : []), [all, wishes, profile])
  if (!all || !wishes || !profile || !history) return <Waiting title="Wardrobe" />
  return (
    <>
      <Bar title="Wardrobe">
        <SettingsButton />
      </Bar>
      <main className="wishlist">
        <Halves on="wishes" items={all.length} all={wishes} />
        <button className="btn main" disabled={add.busy} onClick={add.start}>
          <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          {add.busy ? 'Adding photo' : 'Add to Wishlist'}
        </button>
        {add.field}
        {rows.length > 0 ? <Rows rows={rows} /> : <p>Nothing here yet. Things you are thinking of buying are kept here, apart from your own items.</p>}
        {basics.length > 0 && (
          <section aria-label="What would help most">
            <h2>What would help most</h2>
            <p>Worked out from the items you have{profile.updated ? ' and your profile' : ''}.</p>
            <ul className="basics">
              {basics.map(({ basic, goes }) => (
                <li key={basicName(basic)}>
                  <Drawing basic={basic} />
                  <b>{basicName(basic)}</b>
                  <small>{goes.outfits > MANY ? `More than ${MANY} new outfits` : makes(goes.outfits)}</small>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  )
}

function Rows({ rows }: { rows: { g: Garment; a: Advice | null }[] }) {
  const works = useAtWork()
  return (
    <ul className="wishes">
      {rows.map(({ g, a }) => (
        <li key={g.id}>
          <button onClick={() => go(`check/${g.id}`)}>
            <span className="wish-photo">
              <Photo thumb id={cover(g).thumb} alt="" />
            </span>
            <span>
              {(a || !isFilling(g)) && <b>{title(g)}</b>}
              <small>{a ? inShort(a) : !isFilling(g) ? 'Details are missing' : works ? 'Looking at the photo' : 'The AI will look at it later'}</small>
            </span>
            {a ? <em className={a.level}>{BADGE[a.level]}</em> : isFilling(g) && works && <i className="spin" aria-hidden="true" />}
          </button>
        </li>
      ))}
    </ul>
  )
}

function inShort(a: Advice): string {
  if (a.like.length) return `${a.like.length} similar in your wardrobe`
  const against = a.mine.find((m) => !m.good)
  if (against) return against.text
  return a.goes?.with ? `Makes ${makes(a.goes.outfits)}, goes with ${a.goes.with === 1 ? '1 item' : `${a.goes.with} items`}` : a.why
}
