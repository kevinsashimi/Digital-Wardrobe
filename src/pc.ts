// Talks to the helper on the owner's PC, which passes work to the Hermes image agent there.
// See pc-helper/helper.py for the other side.
import type { Job } from './model'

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
  if (!navigator.onLine) return 'This device has no connection.'
  for (const name of ['local-network-access', 'local-network']) {
    try {
      const { state } = await navigator.permissions.query({ name: name as PermissionName })
      if (state === 'denied')
        return 'Your browser is blocking the way to your PC. In the browser’s site settings for this app, allow Local network access, then try again.'
    } catch {
      // This browser does not know the permission, so it does not block either.
    }
  }
  return 'Your PC did not answer. Check that it is on, and that Tailscale is on here too.'
}

async function call(pc: Pc, path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response
  try {
    res = await fetch(pc.url + path, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${pc.code}` },
      signal: AbortSignal.timeout(init.body ? 60_000 : 15_000),
    })
  } catch {
    throw new PcError('away', await whyNoAnswer())
  }
  if (res.ok) return res
  if (res.status === 401) throw new PcError('code', 'Your PC did not accept the connection code. Connect it again in Settings.')
  if (res.status === 404) throw new PcError('gone', 'Your PC no longer has this item.')
  if (res.status >= 500) throw new PcError('away', 'The helper on your PC is not running.')
  throw new PcError('other', 'Your PC did not accept this photo.')
}

const OLD = 'The helper on your PC needs an update. On the PC, open its pc-helper folder and double-click update.cmd.'

/** Raise this, here and in helper.py, when the AI on the PC must know more categories, types, colours, patterns or occasions. */
const LISTS = 3

/** Answers with what is wrong on the PC, or null when all is well. */
export async function hello(pc: Pc): Promise<string | null> {
  const { problem, kinds, lists } = await (await call(pc, '/hello')).json()
  return kinds?.includes('photo') && lists >= LISTS ? problem : OLD
}

/** Can be repeated: the PC does each id once. */
export async function send(pc: Pc, id: string, kind: Job['kind'], photo: Blob) {
  try {
    await call(pc, `/jobs/${id}?kind=${kind}`, { method: 'PUT', body: photo })
  } catch (e) {
    // A helper from before photos could be recognised refuses them. They wait until it is updated.
    if (e instanceof PcError && e.kind === 'other' && (await hello(pc)) === OLD) throw new PcError('away', OLD)
    throw e
  }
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
export const status = async (pc: Pc, id: string): Promise<Status> => (await call(pc, `/jobs/${id}`)).json()
export const picture = async (pc: Pc, id: string): Promise<Blob> => (await call(pc, `/jobs/${id}/picture`)).blob()
export const forget = (pc: Pc, id: string) => call(pc, `/jobs/${id}`, { method: 'DELETE' }).catch(() => {})
