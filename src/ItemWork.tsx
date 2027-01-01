import { choose } from './ask'
import { askAi, dismissJob, setJob } from './db'
import { hasAi, useDevice } from './device'
import { anew, mainPhoto, needsDetails, willRetry, type Garment } from './model'
import { inPlainWords } from './pc'
import { cancelFlatlay, usePcProblem } from './queue'
import { useOnline } from './ui'

/** Whether work can go on right now. If not, it waits, and nothing should look busy. */
export function useAtWork(): boolean {
  const device = useDevice()
  const online = useOnline()
  const pcProblem = usePcProblem()
  return online && !pcProblem && !(device?.paused.details || device?.paused.flatlay)
}

/** What is being done for an item, and what went wrong. Shown on its page and while editing it. */
export function ItemWork({ g, editing = false, onReplace }: { g: Garment; editing?: boolean; onReplace?: () => void }) {
  const device = useDevice()
  const online = useOnline()
  const pcProblem = usePcProblem()
  const busy = g.pictures.filter((p) => p.job && p.job.state !== 'failed')
  const failed = g.pictures.filter((p) => p.job?.state === 'failed')
  const filling = busy.some((p) => p.job!.fill)
  /** Only finding out what a further photo shows */
  const looking = busy.every((p) => p.job!.kind === 'details' && !p.job!.fill)
  /** Which things the photo shows, before the owner chooses between them */
  const finding = busy.some((p) => p.job!.kind === 'items')
  const drawing = busy.some((p) => p.job!.kind === 'flatlay' || p.job!.kind === 'photo' || (p.job!.kind === 'details' && p.job!.fill && p.job!.then === 'photo'))
  const turning = useAtWork() && busy.some((p) => p.job!.state === 'working')
  const held = device && (device.paused.details || device.paused.flatlay)
  const what = looking ? 'check of the new photo' : filling && drawing ? 'details and flat-lay' : filling ? 'details' : 'flat-lay'
  const missing = needsDetails(g)
  const source = mainPhoto(g)

  async function fillIn() {
    // Only choices of the owner's are worth a question.
    const own = g.edited.some((d) => d !== 'name')
    const what = !own
      ? 'rest'
      : await choose('What should the AI fill in?', [
          { value: 'everything', label: 'Everything', text: 'It replaces your own choices too. A name you typed, the brand and tags stay.' },
          { value: 'rest', label: 'Only what I have not set', text: 'Your own choices stay as they are.' },
        ])
    if (what === 'everything') onReplace?.()
    if (what && source) await askAi(g.id, source.full, what === 'everything')
  }

  return (
    <>
      {busy.length > 0 && (
        <div className={turning ? 'working at-work' : 'working'} role="status">
          {turning && <span className="spin" aria-hidden="true" />}
          <p>
            {held
              ? 'On hold until something is put right in Settings.'
              : !online
                ? `The ${what} will be made when there is internet.`
                : pcProblem
                  ? `The ${what} will be made later, automatically.`
                  : !busy.some((p) => p.job!.state === 'working')
                    ? 'Waiting for its turn.'
                    : looking
                      ? 'Looking at the new photo.'
                      : finding
                        ? 'Finding the items in this photo. You can then choose which to add.'
                        : filling && !drawing
                          ? 'Filling in the details.'
                          : `Making the ${what}. This can take a few minutes. ${device?.pc ? 'You can close the app.' : 'Keep the app open.'}`}
            {filling &&
              !finding &&
              (busy.some((p) => p.job!.everything)
                ? ' Anything you set yourself will be replaced.'
                : ' Anything you set yourself is kept.')}
          </p>
          {drawing && (
            <button className="btn" onClick={() => cancelFlatlay(g.id)}>
              {filling ? 'Cancel flat-lay' : 'Cancel'}
            </button>
          )}
        </div>
      )}
      {failed.map((p) => {
        const job = p.job!
        const again = willRetry(g, job)
        const said = again
          ? 'The details could not be filled in yet. The app will try again by itself.'
          : job.kind === 'flatlay'
            ? 'A flat-lay could not be made.'
            : 'A photo could not be recognised.'
        return (
          <div className="working" key={p.full}>
            <p>{job.technical || again ? said : (job.note ?? said)}</p>
            {/* The technical reason is there for whoever wants it */}
            {(job.technical || again) && (
              <details>
                <summary>Why</summary>
                {/* Notes from before were stored as the PC wrote them. */}
                <p>{job.note && inPlainWords(job.note)}</p>
              </details>
            )}
            <div className="row">
              <button className="btn" onClick={() => setJob(g.id, p.full, anew(job))}>
                {again ? 'Try now' : 'Try again'}
              </button>
              <button className="link" onClick={() => dismissJob(g.id, p.full)}>
                Dismiss
              </button>
            </div>
          </div>
        )
      })}
      {hasAi(device) && source && !source.job && (editing ? (
        <button className="btn ai" onClick={fillIn}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 4l1.900 5.100L17 11l-5.100 1.900L10 18l-1.900-5.100L3 11l5.100-1.900ZM18.500 14.500l.9 2.100 2.100.9-2.100.9-.9 2.100-.9-2.100-2.100-.9 2.100-.9Z" />
          </svg>
          Fill in details with AI
        </button>
      ) : (missing || !g.name.trim()) && (
        // A name can be missing on its own, on an item that was filled in by hand.
        <button className="btn" onClick={() => setJob(g.id, source.full, { kind: 'details', fill: true, state: 'queued' })}>
          {missing ? 'Fill in the missing details' : 'Suggest a name'}
        </button>
      ))}
    </>
  )
}
