// The other half of the wardrobe: things the owner is thinking of buying. They never mix with what they have.
import { useEffect, useMemo } from 'react'
import { BADGE, isKnown } from './Check'
import { advise, basicName, helpful, outfitsText, type Advice } from './buying'
import { useCheck } from './checking'
import { liveGarments, liveWishes } from './db'
import { Shot } from './Finding'
import { useProfile } from './mine'
import { cover, isFilling, title, type Garment } from './model'
import { SettingsButton } from './Outfits'
import { back, go } from './router'
import { Drawing } from './shapes'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Photo } from './ui'
import { useHistory } from './Wearing'
import { longAgo, onDay } from './worn'

/** Switches between the two halves of the wardrobe */
export function Halves({ on, items, all }: { on: 'items' | 'wishes'; items: number; all?: Garment[] }) {
  const wishes = all?.filter((g) => g.wish === 'kept').length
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
  const check = useCheck()
  const ready = !!all && !!wishes && !!profile && !!history
  useEffect(() => {
    scrollTo(0, 0)
  }, [ready])
  const list = useMemo(() => {
    if (!all || !wishes || !profile || !history) return []
    return wishes
      .filter((g) => g.wish === 'kept')
      .map((g) => ({ g, a: isKnown(g) ? advise(g, all, history, profile) : null }))
      .sort((x, y) => (x.a ? RANK[x.a.level] : -1) - (y.a ? RANK[y.a.level] : -1) || (y.a?.goes?.outfits ?? 0) - (x.a?.goes?.outfits ?? 0))
  }, [all, wishes, profile, history])
  const basics = useMemo(() => (all && wishes && profile ? helpful(all, wishes, profile) : []), [all, wishes, profile])
  if (!all || !wishes || !profile || !history) return <Waiting title="Wardrobe" />
  const open = wishes.filter((g) => g.wish === 'checking')
  const rested = longAgo(all, history, 3)
  return (
    <>
      <Bar title="Wardrobe">
        <SettingsButton />
      </Bar>
      <main className="wishlist">
        <Halves on="wishes" items={all.length} all={wishes} />
        <button className="btn main" disabled={check.busy} onClick={check.start}>
          <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
            <path d="M4 8.500h3.500L9 6h6l1.500 2.500H20V19H4Z" />
            <circle cx="12" cy="13.300" r="3.300" />
          </svg>
          {check.busy ? 'Adding photo' : 'Check before you buy'}
        </button>
        {check.field}
        {open.map((g) => (
          <button key={g.id} className="notice" onClick={() => go(`check/${g.id}`)}>
            <span>{isKnown(g) ? `You were checking ${title(g)}` : isFilling(g) ? 'Looking at your photo' : 'You were checking a photo'}</span>
            <b>Show</b>
          </button>
        ))}
        {list.length > 0 ? (
          <ul className="wishes">
            {list.map(({ g, a }) => (
              <li key={g.id}>
                <button onClick={() => go(`check/${g.id}`)}>
                  <span className="wish-photo">
                    <Photo thumb id={cover(g).thumb} alt="" />
                  </span>
                  <span>
                    <b>{title(g)}</b>
                    <small>{a ? inShort(a) : isFilling(g) ? 'Looking at the photo' : 'Details are missing'}</small>
                  </span>
                  {a && <em className={a.level}>{BADGE[a.level]}</em>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          !open.length && <p>Nothing here yet. Things you are thinking of buying are kept here, apart from your own items.</p>
        )}
        {basics.length > 0 && (
          <section aria-label="What would help most">
            <h2>What would help most</h2>
            <p>Worked out from the items you have{profile.updated ? ' and your profile' : ''}.</p>
            <ul className="basics">
              {basics.map(({ basic, goes }) => (
                <li key={basicName(basic)}>
                  <Drawing basic={basic} />
                  <b>{basicName(basic)}</b>
                  <small>{outfitsText(goes.outfits)}</small>
                </li>
              ))}
            </ul>
          </section>
        )}
        {rested.length > 0 && (
          <section className="shelf" aria-label="Wear these again first">
            <h2>Wear these again first</h2>
            <p>Your own items that you have not worn for a while.</p>
            <div className="side-row">
              {rested.map((g) => {
                const { last } = history.item(g.id)
                return (
                  <button key={g.id} onClick={() => go(`garment/${g.id}`)}>
                    <Shot g={g} />
                    <b>{title(g)}</b>
                    <small>{last ? `Last worn ${onDay(last, history.today)}` : 'Not worn yet'}</small>
                  </button>
                )
              })}
            </div>
          </section>
        )}
      </main>
    </>
  )
}

const inShort = (a: Advice) =>
  a.like.length ? `${a.like.length} similar in your wardrobe` : a.mine.find((m) => !m.good)?.text ?? (a.goes ? `Goes with ${a.goes.with} of ${a.goes.of} ${a.goes.kind}` : a.why)
