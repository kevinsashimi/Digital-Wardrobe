// Updating to the newest version in one go.

import { isOnline } from './pretend'

const within = <T,>(work: Promise<T>, ms: number) => Promise.race([work, new Promise<void>((done) => setTimeout(done, ms))])

/**
 * An app that is left open may have downloaded a version while a newer one has come out since. This looks once more and
 * waits for it, so that the owner need not update twice. Offline or on a slow connection it stops waiting, and the
 * version that is there already is used.
 */
export async function fetchNewest(registration: ServiceWorkerRegistration | undefined): Promise<void> {
  if (!registration || !isOnline()) return
  try {
    await within(registration.update(), 8_000)
  } catch {
    // No connection after all
  }
  const coming = registration.installing
  if (!coming) return
  const settled = new Promise<void>((done) => {
    const look = () => coming.state !== 'installing' && done()
    coming.addEventListener('statechange', look)
    look()
  })
  await within(settled, 25_000)
}
