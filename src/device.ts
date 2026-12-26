// Settings that belong to this device and never go into a backup.
import { db } from './db'
import type { JobKind } from './model'
import { useStored } from './store'

export interface Spend {
  month: string
  details: number
  flatlays: number
  dollars: number
}

export interface Device {
  key: string | null
  /** Make a flat-lay for every new item */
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

/** What to ask of the AI for a new item. Nothing without a key. */
export async function newItemJobs(): Promise<JobKind[]> {
  const d = await readDevice()
  return !d.key ? [] : d.autoFlatlay ? ['details', 'flatlay'] : ['details']
}

export const useDevice = () => useStored(readDevice)
