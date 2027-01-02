// Talks to the helper on the owner's PC, which passes work to the Hermes image agent there.
// See pc-helper/helper.py for the other side.
import type { Job } from './model'
import { isOnline, pretended } from './pretend'

export interface Pc {
  url: string
  code: string
}

/** Reads the text that "helper.py pair" shows, whether pasted as a code or as the whole link. */
export function readConnection(text: string): Pc | null {
  try {
    const code = text.trim().split('/').pop()!.replace(/-/g, '+').replace(/_/g, '/')
    const pc = JSON.parse(atob(code))
    if (!/^https:\/\/[a-z0-9.-]+\.ts\.net(:\d+)?$/.test(pc.url) || typeof pc.code !== 'string' || pc.code.length < 20) return null
    return { url: pc.url, code: pc.code }
  } catch {
    return null
  }
}

export class PcError extends Error {
  kind: 'away' | 'code' | 'gone' | 'other'
  constructor(kind: PcError['kind'], message: string) {
    super(message)
    this.kind = kind
  }
}

/** Chrome asks before a website may reach a private address such as the PC's, and remembers a no. */
async function whyNoAnswer(): Promise<string> {
  if (!isOnline()) return 'This device has no connection.'
  for (const name of ['local-network-access', 'local-network']) {
    try {
      const { state } = await navigator.permissions.query({ name: name as PermissionName })
      if (state === 'denied')
        return 'Your browser is blocking the way to the Host PC. In the browser’s site settings for this app, allow Local network access, then try again.'
    } catch {
      // This browser does not know the permission, so it does not block either.
    }
  }
  return 'The Host PC did not answer. Check that it is on, and that Tailscale is on here too.'
}

async function call(pc: Pc, path: string, init: RequestInit = {}, seconds = init.body ? 60 : 15): Promise<Response> {
  if (pretended() !== 'none') {
    await new Promise((r) => setTimeout(r, 1000))
    throw new PcError('away', await whyNoAnswer())
  }
  let res: Response
  try {
    res = await fetch(pc.url + path, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${pc.code}` },
      signal: AbortSignal.timeout(seconds * 1000),
    })
  } catch {
    throw new PcError('away', await whyNoAnswer())
  }
  if (res.ok) return res
  if (res.status === 401) throw new PcError('code', 'The Host PC did not accept the connection code. Connect it again in Settings.')
  if (res.status === 404) throw new PcError('gone', 'The Host PC no longer has this item.')
  if (res.status >= 500) throw new PcError('away', 'The Host PC is on, but its helper is not running.')
  throw new PcError('other', 'The Host PC did not accept this.')
}

export const OLD = 'The Host PC needs an update. On that PC, open the pc-helper folder and double-click update.cmd.'

/** What the helper says is written for its own log. Here it is said without the names of its parts. */
export const inPlainWords = (note: string) =>
  /did not accept the key/.test(note)
    ? 'The Host PC has to be set up again. On that PC, open the pc-helper folder and double-click update.cmd.'
    : note
        .replace(/(refused the request \(\d+\)):.*/s, '$1.')
        .replace('The helper on the PC', 'The Host PC')
        .replace(/ on the PC\b/g, '')
        .replace(/\bHermes\b/g, 'The AI on the Host PC')

/** Raise this, here and in helper.py, when the AI on the PC must know more categories, types, colours, patterns, materials or occasions. */
const LISTS = 4

/** Answers with what is wrong on the PC, or null when all is well. */
export async function hello(pc: Pc): Promise<string | null> {
  const { problem, kinds, lists } = await (await call(pc, '/hello')).json()
  return kinds?.includes('photo') && lists >= LISTS ? problem && inPlainWords(problem) : OLD
}

/** Whether the PC can find the items in a photo of several. Else it is asked as before. */
export const canFind = async (pc: Pc): Promise<boolean> => !!(await (await call(pc, '/hello')).json()).kinds?.includes('items')

/** What the helper accepts as a name: a few plain words */
const asName = (name: string) => name.replace(/[^\p{L}\p{N}_ '’&.,/()-]+/gu, ' ').replace(/^[^\p{L}\p{N}_]+/u, '').slice(0, 80).trim() || 'item'

/** Can be repeated: the PC does each id once. `only` is the thing that is meant, `several` asks to stop when there is more than one. */
export async function send(pc: Pc, id: string, kind: Job['kind'], photo: Blob, { only, several }: { only?: string; several?: boolean } = {}) {
  const query = new URLSearchParams({ kind, ...(only && { only: asName(only) }), ...(several && { several: '1' }) })
  try {
    await call(pc, `/jobs/${id}?${query}`, { method: 'PUT', body: photo })
  } catch (e) {
    // A helper from before photos could be recognised refuses them. They wait until it is updated.
    if (e instanceof PcError && e.kind === 'other' && (await hello(pc)) === OLD) throw new PcError('away', OLD)
    throw e
  }
}

/** Asks which photos of an overview show the same item. */
export async function sendOverview(pc: Pc, id: string, ordered: boolean, picture: Blob) {
  const { kinds } = await (await call(pc, '/hello')).json()
  if (!kinds?.includes('match')) throw new PcError('other', OLD)
  await call(pc, `/jobs/${id}?kind=${ordered ? 'match' : 'matchany'}`, { method: 'PUT', body: picture })
}

export const canTell = async (pc: Pc): Promise<boolean> => !!(await (await call(pc, '/hello')).json()).kinds?.includes('worn')
/** Whether the PC can tell which of the owner's things are worn. Throws if it has to be updated for that. */
export async function canRecognise(pc: Pc) {
  const { kinds } = await (await call(pc, '/hello')).json()
  if (!kinds?.includes('worn')) throw new PcError('away', OLD)
}
export const sendWorn = (pc: Pc, id: string, picture: Blob) => call(pc, `/jobs/${id}?kind=worn`, { method: 'PUT', body: picture })

/** Asks for outfits. A PC that has not been updated for that says so. */
export async function sendWish(pc: Pc, id: string, wish: { event: string; weather: string; items: string[]; about?: string }) {
  const { kinds, about } = await (await call(pc, '/hello')).json()
  if (!kinds?.includes('outfits')) throw new PcError('other', OLD)
  // A helper from before there were profiles would refuse it. The outfits then only follow what was left out of the list.
  if (!about) delete wish.about
  await call(pc, `/jobs/${id}?kind=outfits`, { method: 'PUT', body: new Blob([JSON.stringify(wish)]) })
}

export interface Status {
  state: 'queued' | 'working' | 'done' | 'failed'
  note?: string
  /** What the photo shows. There as soon as it is known, before the flat-lay is made. */
  result?: unknown
  /** There is a flat-lay to collect */
  picture?: boolean
  problem?: string
}
export async function status(pc: Pc, id: string): Promise<Status> {
  const now: Status = await (await call(pc, `/jobs/${id}`)).json()
  return { ...now, note: now.note && inPlainWords(now.note), problem: now.problem && inPlainWords(now.problem) }
}
export const picture = async (pc: Pc, id: string): Promise<Blob> => (await call(pc, `/jobs/${id}/picture`, {}, 60)).blob()
export const forget = (pc: Pc, id: string) => call(pc, `/jobs/${id}`, { method: 'DELETE' }).catch(() => {})
