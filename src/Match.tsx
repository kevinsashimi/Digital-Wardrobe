import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useAdding } from './adding'
import { ask } from './ask'
import { db, liveGarments, type Batch } from './db'
import { best } from './Board'
import { hasAi, useDevice } from './device'
import { askAgain, canJoin, confirmMatch, countOf, createItems, deleteBatch, joinMatches, leaveOut, matchByHand, nothingIn, setOwn, splitMatch, takeBack, useHoldup } from './matching'
import { title, type Garment } from './model'
import { likeness, type Match } from './pairs'
import { back, go, goInstead } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Photo, explain } from './ui'
import { Viewer } from './Viewer'

const items = (n: number) => (n === 1 ? '1 item' : `${n} items`)
const photos = (n: number) => (n === 1 ? '1 photo' : `${n} photos`)
const nameOf = (b: Batch, m: Match) => b.photos[m.photos[0]].name
/** The front before the back */
const sides = (b: Batch, m: Match) => [...m.photos].sort((x, y) => Number(b.photos[x].view === 'back') - Number(b.photos[y].view === 'back'))

/** New photos that may show the same item from both sides. `view` is the id of an enlarged one. */
export function MatchScreen({ id, view }: { id: string; view?: string }) {
  const b = useStored(async () => (await db.batches.get(id)) ?? null, [id])
  const leave = () => back('')
  useLayoutEffect(() => {
    scrollTo(0, 0)
  }, [b?.state])
  // Nothing in a waiting photo was recognised: back to its page, which says so.
  const waiting = useRef<string>(undefined)
  if (b?.again) waiting.current = b.again
  const nothing = b === null && !!waiting.current && nothingIn(waiting.current)
  useEffect(() => {
    if (nothing) back(`found/${waiting.current}`)
  }, [nothing])
  if (b === undefined || nothing) return <Waiting title="Match photos" onBack={leave} />
  if (!b)
    return (
      <>
        <Bar title="Match photos" onBack={leave} />
        <main className="done">
          <p>These photos are in your wardrobe already, or were deleted.</p>
        </main>
      </>
    )
  return b.state === 'ready' ? <Check b={b} view={view} leave={leave} /> : <Looking b={b} leave={leave} />
}

/** Asks first. */
export async function removeUpload(b: Batch, before?: () => void) {
  if (!(await ask({ title: countOf(b) === 1 ? 'Delete this photo?' : `Delete these ${photos(countOf(b))}?`, text: countOf(b) === 1 ? 'It has not been added to your wardrobe yet. The photo on your device stays.' : 'They have not been added to your wardrobe yet. The photos on your device stay.', yes: 'Delete', danger: true }))) return
  before?.()
  await deleteBatch(b.id)
}

/** While photos are being added, and while the AI compares them */
function Looking({ b, leave }: { b: Batch; leave: () => void }) {
  const { problem } = useAdding()
  const holdup = useHoldup()
  const adding = b.state === 'adding'
  const looks = b.parts.length
  const done = b.parts.filter((p) => p.found).length
  const finding = b.state === 'finding'
  const owning = b.state === 'owning'
  const known = b.photos.filter((p) => p.seen).length
  const one = countOf(b) === 1
  return (
    <>
      <Bar title="Match photos" onBack={leave} />
      <main className="looking">
        <section role="status">
          <p>
            {adding ? (
              <>
                Adding photo <b>{Math.min(b.photos.length + 1, b.expected)}</b> of <b>{b.expected}</b>
              </>
            ) : b.note ? (
              <b>{one ? 'The photo could not be compared.' : 'The photos could not be compared.'}</b>
            ) : holdup ? (
              <b>Waiting</b>
            ) : finding ? (
              <>
                Looking for items in your <b>{b.photos.length}</b> {b.photos.length === 1 ? 'photo' : 'photos'}
              </>
            ) : owning ? (
              <>
                Comparing <b>{b.matches.length}</b> {b.matches.length === 1 ? 'item' : 'items'} with your wardrobe
              </>
            ) : b.photos.length !== countOf(b) ? (
              <>
                Comparing <b>{b.photos.length}</b> items in your photos{looks > 1 && `, part ${Math.min(done + 1, looks)} of ${looks}`}
              </>
            ) : (
              <>
                Looking at your <b>{b.photos.length}</b> photos{looks > 1 && `, part ${Math.min(done + 1, looks)} of ${looks}`}
              </>
            )}
          </p>
          <span className={adding || known || b.note || holdup ? 'along' : 'along moving'} aria-hidden="true">
            <i style={{ width: adding ? `${(b.photos.length / b.expected) * 100}%` : known ? `${(known / b.photos.length) * 100}%` : undefined }} />
          </span>
          <p className="saved">
            {b.note ?? (adding ? null : holdup) ?? (one ? 'The app finds each item, and whether you have it already.' : 'The app finds each item, and then the photos that show the same one, such as its front and back. You check the result before anything is created.')}
          </p>
          {problem && <p className="problem">{problem}</p>}
          {!adding && !b.single && !(b.again && !b.note) && (
            <div className="row">
              {b.note && (
                <button className="btn main" onClick={() => askAgain(b.id)}>
                  Try again
                </button>
              )}
              {!b.again && (
                <button className="btn" onClick={() => matchByHand(b.id)}>
                  {owning ? 'Skip this' : 'Match them yourself'}
                </button>
              )}
            </div>
          )}
        </section>
        <div className="looking-grid" aria-hidden="true">
          {b.photos.map((p) => (
            <Photo key={p.full} thumb id={p.thumb} alt="" />
          ))}
        </div>
        {!adding && !b.again && (
          <button className="btn danger" onClick={() => removeUpload(b, leave)}>
            {one ? 'Delete photo' : 'Delete photos'}
          </button>
        )}
      </main>
      <div className="match-foot">
        <button className="btn" onClick={leave}>
          Continue in the background
        </button>
      </div>
    </>
  )
}

function Check({ b, view, leave }: { b: Batch; view?: string; leave: () => void }) {
  const { problem } = useAdding()
  const ai = hasAi(useDevice())
  const all = useStored(liveGarments)
  const [finding, setFinding] = useState<number | null>(null)
  /** The one that was just changed, to find it again in its new place */
  const [fresh, setFresh] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    if (fresh !== null) main.current?.querySelector('.fresh')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [fresh, b.matches])

  // Without the wardrobe, what is owned would show up among the new things for a moment.
  if (!all) return <Waiting title="Match photos" onBack={leave} />

  const kept = b.matches.filter((m) => !m.out)
  const left = b.matches.length - kept.length
  const unsure = kept.filter((m) => m.ask)
  const ownerOf = (m: Match) => all?.find((g) => g.id === m.own?.id)
  const owned = kept.filter((m) => !m.ask && ownerOf(m))
  const pairs = kept.filter((m) => !m.ask && m.photos.length > 1 && !owned.includes(m))
  const singles = kept.filter((m) => m.photos.length === 1 && !owned.includes(m))
  const there = owned.filter((m) => m.own!.add)
  const found = b.matches.find((m) => m.id === finding)
  const split = async (m: Match) => {
    await splitMatch(b.id, m.id)
    setFresh(Math.max(...b.matches.map((x) => x.id)) + 1)
  }
  const pictures = (m: Match) => <Pictures b={b} m={m} onOpen={(full) => go(`match/${b.id}/${full}`)} />
  const shown = view ? b.matches.find((m) => m.photos.some((p) => b.photos[p].full === view)) : undefined
  const shots = shown && sides(b, shown).map((p) => ({ id: b.photos[p].full, thumb: b.photos[p].thumb }))

  return (
    <>
      {shots && <Viewer shots={shots} start={shots.findIndex((s) => s.id === view)} onClose={() => back(`match/${b.id}`)} />}
      <Bar title="Match photos" onBack={leave} />
      <main className="matching" ref={main}>
        <p className="saved">
          {photos(countOf(b))}, {items(kept.length)}
          {!ai && '. If two photos show the same item, join them with Find match.'}
          {left > 0 && (
            <>
              {' · '}
              {left} left out{' '}
              <button className="link" onClick={() => takeBack(b.id)}>
                Undo
              </button>
            </>
          )}
        </p>
        {problem && <p className="problem">{problem}</p>}
        {unsure.length > 0 && (
          <section aria-label="Please check">
            <h2>
              Please check <small>{unsure.length} left</small>
            </h2>
            <div className="unsure">
              {unsure.map((m) => (
                <div key={m.id}>
                  {pictures(m)}
                  <p>
                    <b>{nameOf(b, m)}</b>
                    There are other photos that look very similar. Is this the same item?
                  </p>
                  <div className="duo even">
                    <button className="btn" onClick={() => split(m)}>
                      No, separate
                    </button>
                    <button className="btn main" onClick={() => (confirmMatch(b.id, m.id), setFresh(null))}>
                      Yes, same item
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
        {owned.length > 0 && (
          <section aria-label="You have these already">
            <h2>
              {owned.length === 1 ? 'You have this already' : 'You have these already'} <small>{owned.length}</small>
            </h2>
            <div className="owned">
              {owned.map((m) => (
                <Owned key={m.id} b={b} m={m} g={ownerOf(m)!} pictures={pictures(m)} />
              ))}
            </div>
          </section>
        )}
        {pairs.length > 0 && (
          <section aria-label="Belong together">
            <h2>
              Belong together <small>{pairs.length}</small>
            </h2>
            <div className="match-grid">
              {pairs.map((m) => (
                <Card key={m.id} fresh={m.id === fresh} name={nameOf(b, m)} action="Split" onAct={() => split(m)} onOut={() => leaveOut(b.id, m.id)}>
                  {pictures(m)}
                </Card>
              ))}
            </div>
          </section>
        )}
        {singles.length > 0 && (
          <section aria-label="One photo each">
            <h2>
              One photo each <small>{singles.length}</small>
            </h2>
            <div className="match-grid ones">
              {singles.map((m) => (
                <Card key={m.id} fresh={m.id === fresh} name={nameOf(b, m)} action="Find match" onAct={() => setFinding(m.id)} onOut={() => leaveOut(b.id, m.id)}>
                  {pictures(m)}
                </Card>
              ))}
            </div>
          </section>
        )}
        <button className="btn danger" onClick={() => removeUpload(b, leave)}>
          {countOf(b) === 1 ? 'Delete photo' : 'Delete photos'}
        </button>
      </main>
      <div className="match-foot">
        <button
          className="btn main"
          disabled={!!unsure.length || !kept.length || busy}
          onClick={async () => {
            setBusy(true)
            try {
              if (await createItems(b.id)) leave()
              else goInstead('sort')
            } catch (e) {
              setBusy(false)
              ask({ title: 'The items could not be created', text: explain(e), yes: 'OK', only: true })
            }
          }}
        >
          {unsure.length ? `Check ${unsure.length === 1 ? '1 more' : `${unsure.length} more`} first` : kept.length ? whatNext(b, there, kept.length - there.length) : 'Everything is left out'}
        </button>
      </div>
      {found && (
        <Join
          b={b}
          m={found}
          onClose={() => setFinding(null)}
          onPick={async (into) => {
            setFinding(null)
            await joinMatches(b.id, found.id, into)
            setFresh(into)
          }}
        />
      )}
    </>
  )
}

/** What the main button does */
function whatNext(b: Batch, there: Match[], fresh: number) {
  if (!there.length) return `Create ${items(fresh)}`
  const from = new Set(there.flatMap((m) => m.photos.map((p) => b.photos[p].from ?? -1 - p)))
  const add = from.size === 1 ? 'Add photo' : 'Add photos'
  return fresh ? `${add}, create ${items(fresh)}` : `${add} to ${items(new Set(there.map((m) => m.own!.id)).size)}`
}

/** A new photo of something in the wardrobe, beside it */
function Owned({ b, m, g, pictures }: { b: Batch; m: Match; g: Garment; pictures: ReactNode }) {
  const view = m.photos.length === 1 && b.photos[m.photos[0]].view
  return (
    <div role="group" aria-label={title(g)}>
      <div className="next-to">
        <div>
          <Photo thumb id={best(g).picture.thumb} alt="" />
          <small>In your wardrobe</small>
        </div>
        <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        <div>
          {pictures}
          <small>{m.photos.length > 1 ? 'New photos' : view === 'front' || view === 'back' ? `New photo, ${view}` : 'New photo'}</small>
        </div>
      </div>
      <b>{title(g)}</b>
      <div className="either">
        <button aria-pressed={m.own!.add} onClick={() => setOwn(b.id, m.id, true)}>
          Add to this item
        </button>
        <button aria-pressed={!m.own!.add} onClick={() => setOwn(b.id, m.id, false)}>
          It is a new item
        </button>
      </div>
    </div>
  )
}

const Pictures = ({ b, m, onOpen }: { b: Batch; m: Match; onOpen?: (full: string) => void }) => (
  <span className={m.photos.some((p) => b.photos[p].only) ? 'sides parts' : 'sides'}>
    {sides(b, m).map((p, i) =>
      onOpen ? (
        <button key={p} aria-label={`Enlarge ${nameOf(b, m) || 'photo'}, picture ${i + 1}`} onClick={() => onOpen(b.photos[p].full)}>
          <Photo thumb id={b.photos[p].thumb} alt="" />
        </button>
      ) : (
        <span key={p}>
          <Photo thumb id={b.photos[p].thumb} alt="" />
        </span>
      ),
    )}
  </span>
)

const Card = ({ fresh, name, action, onAct, onOut, children }: { fresh: boolean; name: string; action: string; onAct: () => void; onOut: () => void; children: ReactNode }) => (
  <div className={fresh ? 'match-card fresh' : 'match-card'} role="group" aria-label={name || 'Photo'}>
    {children}
    <div>
      {name && <b>{name}</b>}
      <button className="link" onClick={onAct}>
        {action}
      </button>
    </div>
    <button className="leave-out" aria-label={`Leave out ${name || 'this photo'}`} onClick={onOut}>
      <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
        <path d="m7 7 10 10M17 7 7 17" />
      </svg>
    </button>
  </div>
)

/** Chooses what a single photo belongs to. */
function Join({ b, m, onPick, onClose }: { b: Batch; m: Match; onPick: (into: number) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  const others = b.matches
    .filter((x) => x !== m && !x.out && !x.own && canJoin(m, x))
    .map((x) => ({ x, like: likeness(m, x, b.photos) }))
    .sort((p, q) => q.like - p.like)
  return (
    <dialog ref={box} className="ask finder" aria-label="Which one belongs to it?" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <div className="finder-head">
          <h2>Which one belongs to it?</h2>
          <button className="icon" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
              <path d="m7 7 10 10M17 7 7 17" />
            </svg>
          </button>
        </div>
        <div className="join-this">
          <Pictures b={b} m={m} />
          <b>{nameOf(b, m)}</b>
        </div>
        <div className="finder-list">
          <p>Most alike first</p>
          <div className="match-grid">
            {others.map(({ x }) => (
              <button key={x.id} className="match-card" onClick={() => onPick(x.id)}>
                <Pictures b={b} m={x} />
                <b>{nameOf(b, x) || 'Photo'}</b>
              </button>
            ))}
          </div>
        </div>
      </div>
    </dialog>
  )
}
