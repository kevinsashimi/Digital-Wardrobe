// The other half of the wardrobe: things the owner is thinking of buying. They never mix with what they have.
import { useEffect, useMemo } from 'react'
import { AddPhotos } from './AddButton'
import { BADGE, isKnown } from './Check'
import { advise, basicName, helpful, makes, MANY, type Advice } from './buying'
import { useAddWishes } from './checking'
import { liveGarments, liveWishes } from './db'
import { useAtWork } from './ItemWork'
import { useProfile } from './mine'
import { cover, isFilling, title, type Garment } from './model'
import { SettingsButton } from './Outfits'
import { back, go } from './router'
import { Drawing } from './shapes'
import { SORTINGS, setSorting, useSorting, type Sorting } from './sorting'
import { DeleteFoot, DeletedNote, Mark, SelectBar, SelectLink, useSelection, type Selection } from './Select'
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
const rank = ({ a }: { a: Advice | null }) => (a ? RANK[a.level] : 9)
const open = ({ g, a }: { g: Garment; a: Advice | null }) => !!g.found || (!a && isFilling(g))

export function WishlistScreen({ selecting }: { selecting: boolean }) {
  const all = useStored(liveGarments)
  const wishes = useStored(liveWishes)
  const profile = useProfile()
  const history = useHistory()
  const by = useSorting()
  const adding = useAddWishes()
  const s = useSelection('wishes', selecting, wishes?.map((g) => g.id))
  const ready = !!all && !!wishes && !!profile && !!history
  useEffect(() => {
    scrollTo(0, 0)
  }, [ready])
  const rows = useMemo(() => {
    if (!all || !wishes || !profile || !history) return []
    return wishes
      .map((g) => ({ g, a: isKnown(g) ? advise(g, all, history, profile) : null }))
      // What is still being looked at, or waits for the owner, is always on top. Within that, and otherwise, the newest first.
      .sort((x, y) => Number(open(y)) - Number(open(x)) || (by === 'advice' ? rank(x) - rank(y) || (y.a?.goes?.outfits ?? 0) - (x.a?.goes?.outfits ?? 0) : 0) || y.g.created - x.g.created)
  }, [all, wishes, profile, history, by])
  const basics = useMemo(() => (all && wishes && profile ? helpful(all, wishes, profile) : []), [all, wishes, profile])
  if (!all || !wishes || !profile || !history) return <Waiting title="Wardrobe" />
  return (
    <>
      {selecting ? (
        <SelectBar s={s} shown={rows.map(({ g }) => g.id)} />
      ) : (
        <Bar title="Wardrobe">
          <SettingsButton />
        </Bar>
      )}
      <main className="wishlist">
        {!selecting && (
          <>
            <Halves on="wishes" items={all.length} all={wishes} />
            <AddPhotos label="Add to Wishlist" busy={adding.busy ? 'Adding' : null} onPick={adding.add} />
            <DeletedNote from="wishes" />
          </>
        )}
        {rows.length > 1 && !selecting && (
          <div className="sort-by" role="group" aria-label="Sort by">
            <span>Sort by</span>
            {(Object.entries(SORTINGS) as [Sorting, string][]).map(([k, text]) => (
              <button key={k} aria-pressed={by === k} onClick={() => setSorting(k)}>
                {text}
              </button>
            ))}
          </div>
        )}
        {rows.length > 0 && (
          <div className="tools">
            <span>{rows.length === 1 ? '1 item' : `${rows.length} items`}</span>
            {!selecting && <SelectLink s={s} />}
          </div>
        )}
        {rows.length > 0 ? <Rows rows={rows} s={s} /> : <p>Nothing here yet. Things you are thinking of buying are kept here, apart from your own items.</p>}
        {basics.length > 0 && !selecting && (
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
      {selecting && <DeleteFoot s={s} from="wishes" nameOf={(id) => wishes.filter((g) => g.id === id && !g.found).map(title)[0]} />}
    </>
  )
}

function Rows({ rows, s }: { rows: { g: Garment; a: Advice | null }[]; s: Selection }) {
  const works = useAtWork()
  return (
    <ul className="wishes">
      {rows.map(({ g, a }) => (
        <li key={g.id} {...s.hold(g.id)}>
          <button aria-pressed={s.on ? s.has(g.id) : undefined} onClick={() => (s.on ? s.tap(g.id) : go(g.found ? `found/${g.id}` : `check/${g.id}`))}>
            {s.on && <Mark on={s.has(g.id)} />}
            <span className="wish-photo">
              <Photo thumb id={cover(g).thumb} alt="" />
            </span>
            <span>
              {(a || !isFilling(g)) && g.brand.trim() && <i className="brand-name">{g.brand}</i>}
              {(a || !isFilling(g)) && <b>{title(g)}</b>}
              <small>{g.found ? `${g.found.items.length} items found in this photo` : a ? inShort(a) : !isFilling(g) ? 'Details are missing' : works ? 'Looking at the photo' : 'The AI will look at it later'}</small>
            </span>
            {s.on ? null : g.found ? <em className="look">Look</em> : a ? <em className={a.level}>{BADGE[a.level]}</em> : isFilling(g) && works && <i className="spin" aria-hidden="true" />}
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
