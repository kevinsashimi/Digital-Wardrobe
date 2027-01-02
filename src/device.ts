// Settings that belong to this device and never go into a backup.
import { db } from './db'
import { anew, type Job, type JobKind } from './model'
import type { Pc } from './pc'
import { isSample } from './samples'
import { useStored } from './store'

export interface Spend {
  month: string
  details: number
  flatlays: number
  dollars: number
}

export interface Device {
  /** The PC that does the AI work. Used in place of OpenAI when there is one. */
  pc: Pc | null
  key: string | null
  /** Make a flat-lay of every new front and back view, and of what is only seen worn */
  autoFlatlay: boolean
  /** Why each kind of work is on hold, until the owner says to go on */
  paused: Record<JobKind, string | null>
  spend: Spend
}

const month = () => new Date().toISOString().slice(0, 7)

export async function readDevice(): Promise<Device> {
  const rows = new Map((await db.device.toArray()).map((r) => [r.id, r.value]))
  const spend = rows.get('spend') as Spend | undefined
  return {
    pc: (rows.get('pc') as Pc) ?? null,
    key: (rows.get('key') as string) ?? null,
    autoFlatlay: (rows.get('autoFlatlay') as boolean) ?? true,
    paused: {
      details: (rows.get('paused.details') as string) ?? null,
      flatlay: (rows.get('paused.flatlay') as string) ?? null,
    },
    spend: spend?.month === month() ? spend : { month: month(), details: 0, flatlays: 0, dollars: 0 },
  }
}

const put = (id: string, value: unknown) => db.device.put({ id, value })

export const saveKey = (key: string | null) =>
  db.transaction('rw', db.device, async () => {
    await (key ? put('key', key) : db.device.delete('key'))
    await resume()
  })
/** Work already with the old PC goes back in the queue. */
export const savePc = (pc: Pc | null) =>
  db.transaction('rw', db.device, db.garments, async () => {
    await (pc ? put('pc', pc) : db.device.delete('pc'))
    await db.garments.toCollection().modify((g) => {
      for (const p of g.pictures) if (p.job?.remote) p.job = anew(p.job)
    })
    await resume()
  })

export const hasAi = (d: Device | undefined) => !!d && !!(d.pc || d.key)

export const setAutoFlatlay = (on: boolean) => put('autoFlatlay', on)
export const pause = (kind: JobKind, why: string) => put(`paused.${kind}`, why)
export const resume = () => db.device.bulkDelete(['paused.details', 'paused.flatlay'])

export const countSpend = (kind: JobKind, dollars: number) =>
  db.transaction('rw', db.device, async () => {
    const { spend } = await readDevice()
    if (kind === 'details') spend.details++
    else spend.flatlays++
    spend.dollars += dollars
    await put('spend', spend)
  })

/** Outfits are only counted in money. */
export const countDollars = (dollars: number) =>
  db.transaction('rw', db.device, async () => {
    const { spend } = await readDevice()
    await put('spend', { ...spend, dollars: spend.dollars + dollars })
  })

/** What to ask of the AI for a new photo. Nothing until a PC or a key is set up. */
export async function newPhotoJob(): Promise<Job['kind'] | null> {
  const d = await readDevice()
  return !hasAi(d) ? null : d.autoFlatlay ? 'photo' : 'details'
}

export const useDevice = () => useStored(readDevice)

export const noteBackup = () => put('lastBackup', Date.now())

export async function countForBackup() {
  const last = ((await db.device.get('lastBackup'))?.value as number) ?? null
  const garments = await db.garments.filter((g) => !g.deleted && !g.wish && !isSample(g.id)).toArray()
  return { last, items: garments.length, added: garments.filter((g) => g.created > (last ?? 0)).length }
}
