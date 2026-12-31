// Something the owner might buy: what they have that is like it, what it goes with, and what to do about it.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ask } from './ask'
import { advise, oftenText, outfitsText, perWear, readPrice, type Advice, type Level } from './buying'
import { tint } from './Board'
import { db, deleteGarment, keepWish, liveGarments, nowMine, setPrice } from './db'
import { newPhotoJob } from './device'
import { Shot } from './Finding'
import { Reel } from './Idea'
import { ItemWork, useAtWork } from './ItemWork'
import { slotOf, suggest } from './match'
import { useProfile } from './mine'
import { COLOURS, OCCASIONS, TYPES, cover, isFilling, title, type Garment } from './model'
import { back, behind, go, goInstead } from './router'
import { useStored } from './store'
import { tasteOf, typesOf, type Profile } from './taste'
import { Waiting } from './Trouble'
import { Bar, Photo, Tick } from './ui'
import { Viewer } from './Viewer'
import { useHistory } from './Wearing'
import type { History } from './worn'

/** Enough is known to compare it with the wardrobe */
export const isKnown = (g: Garment) => !!g.category && g.colours.length > 0

const TITLE = 'Check before you buy'

export function CheckScreen({ id, view }: { id: string; view?: string }) {
  const g = useStored(async () => (await db.garments.get(id)) ?? null, [id])
  const all = useStored(liveGarments)
  const profile = useProfile()
  const history = useHistory()
  // Just moved here from the page it had as an item
  const leave = () => back(behind()?.startsWith(`garment/${id}`) ? 'wishlist' : (behind() ?? 'wishlist'))
  const mine = !!g && !g.deleted && !g.wish
  useEffect(() => {
    if (mine) goInstead(`garment/${id}`)
  }, [mine])
  useEffect(() => {
    scrollTo(0, 0)
  }, [id])
  if (g === undefined || !all || !profile || !history || mine) return <Waiting title={TITLE} onBack={leave} />
  if (!g || g.deleted)
    return (
      <>
        <Bar title="Not found" onBack={leave} />
        <main className="done">
          <p>This is no longer on your wishlist.</p>
        </main>
      </>
    )
  return (
    <>
      {view && <Viewer shots={g.pictures.map((p) => ({ id: p.full, thumb: p.thumb, flat: p.flat }))} start={Math.max(0, g.pictures.findIndex((p) => p.full === view))} onClose={() => back(`check/${id}`)} />}
      <Bar title={TITLE} onBack={leave} />
      <Checked g={g} all={all} profile={profile} history={history} onLeave={leave} />
    </>
  )
}

function Checked({ g, all, profile, history, onLeave }: { g: Garment; all: Garment[]; profile: Profile; history: History; onLeave: () => void }) {
  const known = isKnown(g)
  const advice = useMemo(() => (known ? advise(g, all, history, profile) : null), [g, all, history, profile])
  const picture = cover(g)
  const about = [g.category && g.type && g.type !== 'other' && TYPES[g.category][g.type], g.colours.map((c) => COLOURS[c][0]).join(' and ')].filter(Boolean).join(' · ')
  const edit = () => go(`garment/${g.id}/edit`)
  return (
    <>
      <main className="checking">
        <div className="checking-side">
          <div className="candidate">
            <button aria-label="Enlarge the photo" onClick={() => go(`check/${g.id}/${picture.full}`)}>
              <Photo thumb id={picture.thumb} alt="" />
            </button>
            <div>
              <h2>{known || g.name.trim() ? title(g) : 'New photo'}</h2>
              {about && <p>{about}</p>}
              {g.occasions.length > 0 && <p>{g.occasions.map((o) => OCCASIONS[o]).join(', ')}</p>}
              {known && (
                <button className="link" onClick={edit}>
                  Change details
                </button>
              )}
            </div>
          </div>
          {advice ? <Verdict g={g} a={advice} count={all.length} /> : <Unknown g={g} onEdit={edit} />}
          {advice && <Price key={g.id} g={g} a={advice} />}
          {g.wish === 'checking' && (
            <p className="yours">
              Is it yours already?{' '}
              <button className="link" onClick={() => own(g)}>
                Add to my items
              </button>
            </p>
          )}
        </div>
        {advice && <Outfits g={g} all={all} profile={profile} />}
      </main>
      <div className="match-foot">
        <div className="duo even">
          {g.wish === 'kept' ? (
            <>
              <button
                className="btn"
                onClick={async () => {
                  if (!(await ask({ title: `Remove “${title(g)}” from your wishlist?`, text: 'Its photo and details are deleted.', yes: 'Remove', danger: true }))) return
                  await deleteGarment(g.id)
                  onLeave()
                }}
              >
                Remove
              </button>
              <button className="btn main" onClick={() => own(g)}>
                I bought it
              </button>
            </>
          ) : (
            <>
              <button className="btn" onClick={async () => (await deleteGarment(g.id), onLeave())}>
                Not for me
              </button>
              <button className="btn main" onClick={async () => (await keepWish(g.id), behind() === 'wishlist' ? back('wishlist') : goInstead('wishlist'))}>
                Add to Wishlist
              </button>
            </>
          )}
        </div>
      </div>
    </>
  )
}

/** Goes to the page of the item, where a flat-lay is made if that is wanted. */
async function own(g: Garment) {
  await nowMine(g.id, (await newPhotoJob()) === 'photo')
  goInstead(`garment/${g.id}`)
}

function Unknown({ g, onEdit }: { g: Garment; onEdit: () => void }) {
  const works = useAtWork()
  if (isFilling(g))
    return (
      <>
        <div className={works ? 'working at-work' : 'working'} role="status">
          {works && <span className="spin" aria-hidden="true" />}
          <p>{works ? 'Looking at the photo. Then you see what it would add to your wardrobe.' : 'The photo is saved. The AI will look at it later, automatically.'}</p>
        </div>
        <button className="btn" onClick={onEdit}>
          Fill in the details yourself
        </button>
      </>
    )
  return (
    <>
      <ItemWork g={g} />
      <p>To compare it with your wardrobe, the app has to know at least its category and colour.</p>
      <button className="btn" onClick={onEdit}>
        Fill in the details
      </button>
    </>
  )
}

const MARK: Record<'yes' | 'no' | 'so', ReactNode> = {
  yes: <Tick />,
  no: <svg viewBox="0 0 24 24" className="line" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>,
  so: <svg viewBox="0 0 24 24" className="line" aria-hidden="true"><path d="M7 12h10" /></svg>,
}
const Fact = ({ is, children }: { is: keyof typeof MARK; children: ReactNode }) => (
  <li className={is}>
    {MARK[is]}
    <div>{children}</div>
  </li>
)

function Verdict({ g, a, count }: { g: Garment; a: Advice; count: number }) {
  const history = useHistory()
  const some = !!a.goes && a.goes.of > 0
  const well = some && a.goes!.with / a.goes!.of >= 0.4
  return (
    <>
      <section className={`verdict ${a.level}`} role="status">
        <h2>{a.title}</h2>
        <p>{a.why}</p>
      </section>
      <ul className="findings">
        {a.mine.map((m) => (
          <Fact key={m.text} is={m.good ? 'yes' : 'no'}>
            {m.text}
          </Fact>
        ))}
        {count > 0 &&
          (a.like.length ? (
            <Fact is="no">
              <b>{a.like.length === 1 ? '1 similar item' : `${a.like.length} similar items`}</b> in your wardrobe
              <div className="similar">
                {a.like.slice(0, 6).map((x) => {
                  const n = history?.item(x.id).count
                  return (
                    <button key={x.id} onClick={() => go(`garment/${x.id}`)}>
                      <Shot g={x} />
                      <span>
                        {title(x)}
                        {!!n && <small>Worn {n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`}</small>}
                      </span>
                    </button>
                  )
                })}
              </div>
            </Fact>
          ) : (
            <Fact is="yes">
              <b>Nothing similar</b> in your wardrobe
            </Fact>
          ))}
        {some && (
          <Fact is={well ? 'yes' : 'so'}>
            Goes with <b>{a.goes!.with === a.goes!.of ? `all ${a.goes!.of}` : `${a.goes!.with} of ${a.goes!.of}`}</b> {a.goes!.kind} you have
          </Fact>
        )}
        {some && a.goes!.outfits > 0 && (
          <Fact is={well && !a.like.length ? 'yes' : 'so'}>
            <b>{outfitsText(a.goes!.outfits)}</b>
            {a.like.length ? `, but ${a.like.length === 1 && a.like[0].name ? title(a.like[0]) : 'what you have'} already gives you most of them` : ' with what you have'}
          </Fact>
        )}
        {a.monthly !== null && (
          <Fact is="so">
            You wear your {a.like.length || g.type === 'other' ? '' : 'other '}
            {typesOf(g.type!)} about <b>{oftenText(a.monthly)}</b> each
          </Fact>
        )}
      </ul>
    </>
  )
}

function Price({ g, a }: { g: Garment; a: Advice }) {
  const [typed, setTyped] = useState(g.price ? String(g.price) : '')
  const price = readPrice(typed)
  return (
    <div className="price">
      <label>
        Price
        <input
          value={typed}
          inputMode="decimal"
          maxLength={14}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Optional"
          onChange={(e) => (setTyped(e.target.value), setPrice(g.id, readPrice(e.target.value)))}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </label>
      {a.monthly === null ? (
        price && <p>Once your diary covers a month with such items, you also see what it costs each time you wear it.</p>
      ) : (
        <p>{price ? `About ${perWear(price, a.monthly)} each time in the first year, if you wear it as often as your other ${typesOf(g.type!)}.` : 'See what it would cost each time you wear it.'}</p>
      )}
    </div>
  )
}

function Outfits({ g, all, profile }: { g: Garment; all: Garment[]; profile: Profile }) {
  const reel = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const ideas = useMemo(() => {
    if (!slotOf(g)) return []
    const { allow, rate } = tasteOf(profile)
    // Always the same ones, so that it can be looked at again.
    return suggest([...all, g], { around: g, seed: 7, count: 5, tilt: rate, allow }).filter((o) => o.score >= 60)
  }, [g, all, profile])
  const now = ideas[Math.min(at, ideas.length - 1)]
  if (!now) return null
  return (
    <section className="with" style={tint(now.items)} aria-label="With what you have">
      <h2>With what you have</h2>
      <Reel ref={reel} ideas={ideas} at={at} onAt={setAt} />
    </section>
  )
}

export const BADGE: Record<Level, string> = { yes: 'Good addition', maybe: 'Think it over', no: 'Maybe not', early: 'Too early to say' }
