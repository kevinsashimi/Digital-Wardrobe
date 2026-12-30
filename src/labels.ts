// What an outfit is for: the occasions that clothes have, events such as a wedding, and the owner's own words.
import type { EventName } from './events.ts'
import { OCCASIONS, nameCase, type Outfit } from './model.ts'

/** A known one is stored by its key, one of the owner's own as it is written. */
export const LABELS: Record<string, string> = {
  ...OCCASIONS,
  wedding: 'Wedding', party: 'Party', dinner: 'Dinner', date: 'Date', interview: 'Interview', family: 'Family', festive: 'Festive', funeral: 'Funeral', travel: 'Travel',
}
export const LABEL_LENGTH = 24
export const labelName = (label: string) => (Object.hasOwn(LABELS, label) ? LABELS[label] : label)
const plain = (text: string) => text.trim().replace(/\s+/g, ' ')
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()

/** Office and outdoors are what clothes already call work and outdoor. */
export const labelOfEvent = (event: EventName) => ({ office: 'work', outdoors: 'outdoor' })[event as string] ?? event

/** From what the owner typed: a known one or one used before, whatever the capitals, or else a new one */
export function toLabel(typed: string, before: string[] = []): string | null {
  const text = plain(typed).slice(0, LABEL_LENGTH).trim()
  if (!text) return null
  return Object.keys(LABELS).find((k) => same(LABELS[k], text)) ?? before.find((b) => same(b, text)) ?? nameCase(text)
}
/** Accepts what a backup holds. */
export const readLabels = (found: unknown): string[] =>
  Array.isArray(found) ? [...new Set(found.flatMap((x) => (typeof x !== 'string' ? [] : Object.hasOwn(LABELS, x) ? x : (toLabel(x) ?? []))))].slice(0, 30) : []

/** Those that outfits have, the most used first */
export function usedLabels(outfits: Outfit[]): [label: string, count: number][] {
  const count = new Map<string, number>()
  for (const l of outfits.flatMap((o) => o.occasions)) count.set(l, (count.get(l) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1] || labelName(a[0]).localeCompare(labelName(b[0])))
}
export const said = (labels: string[]) => labels.map(labelName).join(', ')
