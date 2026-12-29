import { setJob } from './db'
import { hasAi, useDevice } from './device'
import { front, needsDetails, type Garment, type Job } from './model'
import { usePcProblem } from './queue'
import { useOnline } from './ui'

// What is being done for an item, and what went wrong. Shown on its page and while editing it.

/** Says what happened in plain words. The technical reason is there for whoever wants it. */
const Why = ({ job, what }: { job: Job; what: string }) =>
  !job.technical ? (
    <p>{job.note ?? what}</p>
  ) : (
    <>
      <p>{what}</p>
      <details>
        <summary>Why</summary>
        <p>{job.note}</p>
      </details>
    </>
  )

export function FillIn({ g }: { g: Garment }) {
  const device = useDevice()
  const online = useOnline()
  const pcProblem = usePcProblem()
  const job = g.jobs.details
  const fill = () => setJob(g.id, 'details', { state: 'queued' })
  if (job && job.state !== 'failed')
    return (
      <div className="working" role="status">
        <p>
          {device?.paused.details
            ? 'The details are on hold until something is put right in Settings.'
            : job.remote && pcProblem
              ? 'The details will be filled in later, automatically.'
              : job.state === 'working'
                ? 'Filling in the details.'
                : online
                  ? 'Waiting to fill in the details.'
                  : 'The details fill in when there is internet.'}{' '}
          Anything you set yourself is kept.
        </p>
      </div>
    )
  // A name can be missing on its own, on an item that was filled in by hand.
  const missing = needsDetails(g)
  if (!hasAi(device) || (!job && !front(g)) || (!job && !missing && g.name.trim())) return null
  return (
    <div className="working">
      {job && <Why job={job} what="The details could not be filled in." />}
      <button className="btn" onClick={fill}>
        {job ? 'Try again' : missing ? 'Fill in the missing details' : 'Suggest a name'}
      </button>
    </div>
  )
}

/** Progress of the flat-lay, or nothing when there is nothing to say. */
export function FlatlayWork({ g }: { g: Garment }) {
  const device = useDevice()
  const online = useOnline()
  const pcProblem = usePcProblem()
  const job = g.jobs.flatlay
  if (!job) return null
  return (
    <>
      {job.state !== 'failed' && (
        <div className="working" role="status">
          <p>
            {device?.paused.flatlay
              ? 'Your flat-lay is on hold until something is put right in Settings.'
              : job.remote && pcProblem
                ? 'Your flat-lay will be made later, automatically.'
                : job.state === 'working'
                  ? job.remote
                    ? 'Making your flat-lay. This can take a few minutes. You can close the app.'
                    : 'Making your flat-lay. This can take a minute or two. Keep the app open.'
                  : online
                    ? 'Your flat-lay is waiting for its turn.'
                    : 'Your flat-lay will be made when there is internet.'}
          </p>
          {job.state === 'queued' && (
            <button className="link" onClick={() => setJob(g.id, 'flatlay', null)}>
              Cancel
            </button>
          )}
        </div>
      )}
      {job.state === 'failed' && (
        <div className="working">
          <Why job={job} what="This flat-lay could not be made." />
          <div className="row">
            <button className="btn" onClick={() => setJob(g.id, 'flatlay', { state: 'queued' })}>
              Try again
            </button>
            <button className="link" onClick={() => setJob(g.id, 'flatlay', null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}
    </>
  )
}
