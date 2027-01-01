// Something the owner might buy: what they have that is like it, what it goes with, and what to do about it.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ask } from './ask'
import { advise, makes, oftenText, type Advice, type Level } from './buying'
import { tint } from './Board'
import { db, deleteGarment, liveGarments, nowMine } from './db'
import { newPhotoJob } from './device'
import { Shot } from './Finding'
import { Reel } from './Idea'
import { ItemWork, useAtWork } from './ItemWork'
import { slotOf, suggest } from './match'
import { useProfile } from './mine'
import { COLOURS, OCCASIONS, TYPES, cover, isFilling, lookingAt, title, type Garment } from './model'
import { back, behind, go, goInstead } from './router'
import { useStored } from './store'
import { tasteOf, typesOf, type Profile } from './taste'
import { Waiting } from './Trouble'
import { Bar, Photo, Tick } from './ui'
import { Viewer } from './Viewer'
import { useHistory } from './Wearing'
import { FillInMyself } from './NewPhoto'
import type { History } from './worn'

/** Enough is known to compare it with the wardrobe */
export const isKnown = (g: Garment) => !!g.category && g.colours.length > 0

const TITLE = 'Wishlist'

export function CheckScreen({ id, view }: { id: string; view?: string }) {
  const g = useStored(async () => (await db.garments.get(id)) ?? null, [id])
  const all = useStored(liveGarments)
  const profile = useProfile()
  const history = useHistory()
  // Just moved here from the page it had as an item
  const leave = () => back(behind()?.startsWith(`garment/${id}`) ? 'wishlist' : (behind() ?? 'wishlist'))
  const mine = !!g && !g.deleted && !g.wish
  const several = !!g?.found && !g.deleted
  useEffect(() => {
    if (several) goInstead(`found/${id}`)
    else if (mine) goInstead(`garment/${id}`)
  }, [several, mine])
  useEffect(() => {
    scrollTo(0, 0)
  }, [id])
  if (g === undefined || !all || !profile || !history || several || mine) return <Waiting title={TITLE} onBack={leave} />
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
  async function notForMe() {
    if (!(await ask({ title: 'Not for you?', text: `“${known || g.name.trim() ? title(g) : 'New photo'}” and its photo are removed from your Wishlist.`, yes: 'Remove', danger: true }))) return
    await deleteGarment(g.id)
    onLeave()
  }
  return (
    <>
      <main className="checking">
        <div className="checking-side">
          <div className="candidate">
            <button aria-label="Enlarge the photo" onClick={() => go(`check/${g.id}/${picture.full}`)}>
              <Photo thumb id={picture.thumb} alt="" />
            </button>
            <div>
              {g.brand.trim() && <p className="brand-name">{g.brand}</p>}
              <h2>{!lookingAt(g) && (known || g.name.trim()) ? title(g) : 'New photo'}</h2>
              {about && <p>{about}</p>}
              {g.occasions.length > 0 && <p>{g.occasions.map((o) => OCCASIONS[o]).join(', ')}</p>}
              {known && (
                <button className="link" onClick={edit}>
                  Edit
                </button>
              )}
            </div>
          </div>
          {advice ? <Verdict g={g} a={advice} count={all.length} /> : <Unknown g={g} onEdit={edit} />}
        </div>
        {advice && <Outfits g={g} all={all} profile={profile} />}
      </main>
      <div className="match-foot">
        <div className="duo even">
          <button className="btn" onClick={notForMe}>
            Not for me
          </button>
          <button className="btn main" onClick={() => own(g)}>
            I bought it
          </button>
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
        {!lookingAt(g) ? (
          <button className="btn" onClick={onEdit}>
            Fill in the details yourself
          </button>
        ) : (
          !works && <FillInMyself g={g} label="Fill in the details yourself" />
        )}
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
            Goes with <b>{a.goes!.with || 'none'}</b> of your {a.goes!.kind}
          </Fact>
        )}
        {some && a.goes!.outfits > 0 && (
          <Fact is={well && !a.like.length ? 'yes' : 'so'}>
            You could make <b>{makes(a.goes!.outfits)}</b>
            {a.like.length > 0 && `, but ${a.like.length === 1 && a.like[0].name ? title(a.like[0]) : 'what you have'} already gives you most of them`}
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
