// A new photo before it is known what it shows. It is no item yet, so there is nothing to change.
import { ask } from './ask'
import { deleteGarment, itIsOne } from './db'
import { useDevice } from './device'
import { useAtWork } from './ItemWork'
import { cover, lookingAt, type Garment } from './model'
import { go, leaveItem } from './router'
import { Bar, Photo, useOnline } from './ui'

/** For whoever does not want to wait until the AI can look at it */
export function FillInMyself({ g, label }: { g: Garment; label: string }) {
  return (
    <div className="by-myself">
      <button
        className="btn"
        onClick={async () => {
          await itIsOne(g.id)
          go(`garment/${g.id}/edit`)
        }}
      >
        {label}
      </button>
      <p>For a photo of one item. It is then no longer checked for several.</p>
    </div>
  )
}

export function NewPhoto({ g }: { g: Garment }) {
  const works = useAtWork()
  const online = useOnline()
  const device = useDevice()
  const held = device && (device.paused.details || device.paused.flatlay)
  const which = lookingAt(g) === 'which'
  async function remove() {
    if (!(await ask({ title: 'Delete this photo?', text: 'Nothing from it has been added yet. Your gallery stays as it is.', yes: 'Delete', danger: true }))) return
    leaveItem()
    await deleteGarment(g.id)
  }
  return (
    <>
      <Bar title="New Photo" onBack={() => leaveItem()} />
      <main className="new-photo">
        <Photo id={cover(g).full} alt="Your photo" />
        <div>
          <div className={works ? 'working at-work' : 'working'} role="status">
            {works && <span className="spin" aria-hidden="true" />}
            <div>
              <b>{!works ? 'Your photo is saved' : which ? 'Finding the items in this photo' : 'Looking at your photo'}</b>
              <p>
                {held
                  ? 'On hold until something is put right in Settings.'
                  : !online
                    ? 'The app looks at it as soon as there is internet.'
                    : !works
                      ? 'The app looks at it as soon as your Host PC is on.'
                      : which
                        ? 'You can then choose which to add.'
                        : 'The app checks whether it shows one item or several. This takes a few seconds.'}
              </p>
            </div>
          </div>
          {!works && <FillInMyself g={g} label="Fill it in myself" />}
          <button className="btn danger" onClick={remove}>
            Delete photo
          </button>
        </div>
      </main>
    </>
  )
}
