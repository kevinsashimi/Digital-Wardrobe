// What the owner is dressing for. Kept outside the screens, so that it is still there after a look elsewhere.
import { useSyncExternalStore } from 'react'
import { countDollars, readDevice } from './device'
import { myProfile } from './db'
import { tasteOf } from './taste'
import { EVENTS, PLAIN, SKIES, type EventName, type Plan, type PlainDay } from './events'
import { slotOf, type Idea } from './match'
import type { Garment } from './model'
import { dressMe } from './openai'
import { PcError, forget, sendWish, status, type Pc } from './pc'
import { explain } from './ui'
import { MOST_ITEMS, readAnswer, wishText } from './wish'

export interface Dress extends Plan {
  /** An ordinary day, or one for sport or at home. null when it is for the event. */
  plain: PlainDay | null
  /** The event in the owner's own words, for the AI */
  text: string
  /** Changes with every shuffle */
  seed: number
  ai: { is: 'off' } | { is: 'asking'; waiting: boolean } | { is: 'done'; text: string; ideas: Idea[] } | { is: 'failed'; text: string; why: string }
}

const KEY = `wardrobe-dress-${__CHANNEL__}`
function remembered(): Plan & Pick<Dress, 'plain'> {
  // Every day begins as an ordinary one. The weather is likely the same as yesterday.
  const plan: Plan & Pick<Dress, 'plain'> = { plain: 'everyday', event: 'dinner', sky: 'warm', rain: false, inside: false }
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (Object.hasOwn(EVENTS, p.event)) plan.event = p.event
    if (Object.hasOwn(SKIES, p.sky)) plan.sky = p.sky
    plan.rain = p.rain === true
    plan.inside = p.inside === true
  } catch {
    // Without storage it starts with the same every time.
  }
  return plan
}

let now: Dress = { ...remembered(), text: '', seed: Math.floor(Math.random() * 1e6), ai: { is: 'off' } }
const listeners = new Set<() => void>()
const set = (part: Partial<Dress>) => {
  now = { ...now, ...part }
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const useDress = () => useSyncExternalStore(subscribe, () => now)

export function choose(part: Partial<Omit<Dress, 'ai'>>) {
  // Another occasion takes the place of what was typed and of what the AI said to it.
  if (part.event || part.plain) {
    stop()
    part = { text: '', plain: null, ...part }
  }
  set(part)
  try {
    const { event, sky, rain, inside } = now
    localStorage.setItem(KEY, JSON.stringify({ event, sky, rain, inside }))
  } catch {
    // It is only a convenience.
  }
}

// --- Asking the AI ---------------------------------------------------------------------------------

/** In short, what it is for and in what weather: "Wedding, cool, rain" */
export const inShort = (d: Dress) =>
  [d.ai.is === 'done' || d.ai.is === 'failed' ? `“${d.ai.text.length > 22 ? `${d.ai.text.slice(0, 20).trim()}…` : d.ai.text}”` : d.plain ? PLAIN[d.plain].label : EVENTS[d.event as EventName].label, SKIES[d.sky].toLowerCase(), d.rain && 'rain', d.inside && 'indoors'].filter(Boolean).join(', ')

/** Counts the questions, so that an answer nobody waits for any more is dropped */
let turn = 0
let there: { pc: Pc; id: string } | null = null
export function stop() {
  turn++
  if (there) forget(there.pc, there.id)
  there = null
  if (now.ai.is !== 'off') set({ ai: { is: 'off' } })
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const PATIENCE = 5 * 60_000

export async function askAi(wardrobe: Garment[]) {
  stop()
  const mine = turn
  const text = now.text.trim()
  set({ ai: { is: 'asking', waiting: false } })
  try {
    const profile = await myProfile()
    // What the owner never wants suggested is not even offered.
    const items = wardrobe.filter((g) => slotOf(g) && tasteOf(profile).allow(g)).sort((a, b) => b.created - a.created).slice(0, MOST_ITEMS)
    if (!items.length) throw new Error(wardrobe.some(slotOf) ? 'Your profile leaves out all your items.' : 'There are no items to choose from yet.')
    const { pc, key } = await readDevice()
    const wish = wishText(text, now, items, profile)
    let answer: unknown
    if (pc) answer = await askPc(pc, wish, () => mine === turn)
    else if (key) {
      const got = await dressMe(wish, key)
      await countDollars(got.dollars)
      answer = got.answer
    } else throw new Error('AI is not set up on this device yet.')
    if (mine !== turn) return
    const ideas = readAnswer(answer, items)
    if (!ideas.length) throw new Error('The AI found no complete outfit for this.')
    set({ ai: { is: 'done', text, ideas } })
  } catch (e) {
    if (mine === turn) set({ ai: { is: 'failed', text, why: explain(e) } })
  }
}

async function askPc(pc: Pc, wish: ReturnType<typeof wishText>, wanted: () => boolean): Promise<unknown> {
  const id = crypto.randomUUID()
  there = { pc, id }
  try {
    await sendWish(pc, id, wish)
    const until = Date.now() + PATIENCE
    let silent = 0
    while (wanted() && Date.now() < until) {
      await wait(1200)
      if (!wanted()) return null
      let s
      try {
        s = await status(pc, id)
        silent = 0
      } catch (e) {
        // The connection of a phone can drop for a moment.
        if (e instanceof PcError && e.kind === 'away' && ++silent < 4) continue
        throw e
      }
      if (s.state === 'done') return s.result
      if (s.state === 'failed') throw new Error(s.note || 'The AI could not put an outfit together.')
      if (s.problem) throw new Error(s.problem)
      if (now.ai.is === 'asking' && now.ai.waiting !== (s.state === 'queued')) set({ ai: { is: 'asking', waiting: s.state === 'queued' } })
    }
    if (wanted()) throw new Error('The AI took too long.')
    return null
  } finally {
    // The question and the list do not stay on the PC.
    forget(pc, id)
    if (there?.id === id) there = null
  }
}
