// What a garment is, and the fixed lists the app offers.

export const CATEGORIES = {
  tops: 'Tops',
  bottoms: 'Bottoms',
  onepieces: 'One-pieces',
  outerwear: 'Outerwear',
  shoes: 'Shoes',
  accessories: 'Accessories',
} as const
export type Category = keyof typeof CATEGORIES

export const COLOURS = {
  black: ['Black', '#1b1b1d'],
  white: ['White', '#ffffff'],
  grey: ['Grey', '#9a9da3'],
  beige: ['Beige', '#d9c7a7'],
  brown: ['Brown', '#74492c'],
  navy: ['Navy', '#1f2c4f'],
  blue: ['Blue', '#3d78c9'],
  green: ['Green', '#4c7d4a'],
  yellow: ['Yellow', '#efc93d'],
  orange: ['Orange', '#e67f2e'],
  red: ['Red', '#c4302f'],
  pink: ['Pink', '#eca3b8'],
  purple: ['Purple', '#7a539c'],
} as const
export type Colour = keyof typeof COLOURS

export const PATTERNS = {
  plain: 'Plain',
  stripes: 'Stripes',
  checks: 'Checks',
  graphic: 'Graphic or print',
  other: 'Other',
} as const
export type Pattern = keyof typeof PATTERNS

export const WARMTH = { 1: 'Light', 2: 'Medium', 3: 'Warm' } as const
export type Warmth = 1 | 2 | 3

export const OCCASIONS = { casual: 'Casual', work: 'Work', smart: 'Smart', sport: 'Sport' } as const
export type Occasion = keyof typeof OCCASIONS

export interface Garment {
  id: string
  name: string
  /** Entered by the owner. Empty when not known. */
  brand: string
  /** null until the owner has sorted it */
  category: Category | null
  colours: Colour[]
  pattern: Pattern | null
  warmth: Warmth | null
  occasions: Occasion[]
  rain: boolean
  /** The photo is always kept. Each picture is stored with a small copy for the grid. */
  original: Picture
  /** The accepted flat-lay, if there is one */
  flatlay: Picture | null
  /** An imported flat-lay waiting to be accepted or rejected */
  pending: Picture | null
  /** Work waiting for, or being done by, the AI */
  jobs: Record<JobKind, Job | null>
  /** What the owner has set. The AI never changes these. */
  edited: Detail[]
  /** Marked with a heart by the owner */
  favourite: boolean
  created: number
  updated: number
  /** Set when deleted. The record stays, so that a later merge can remove other copies too. */
  deleted: number | null
}

export type JobKind = 'details' | 'flatlay'
export interface Job {
  state: 'queued' | 'working' | 'failed'
  /** Why it failed, in words for the owner */
  note?: string
  /** The note is about the machinery, so it is shown only to those who look for it */
  technical?: boolean
  /** The id under which the PC knows this work. Set when it is given to the PC instead of OpenAI. */
  remote?: string
}

export const DETAILS = ['name', 'category', 'colours', 'pattern', 'warmth', 'occasions', 'rain'] as const
export type Detail = (typeof DETAILS)[number]

/** Ids of rows in the images table */
export interface Picture {
  full: string
  thumb: string
}

export interface StoredImage {
  id: string
  blob: Blob
}

/** The outfit picker will need these, so the app points out garments that lack them. */
export const needsDetails = (g: Garment) =>
  !g.category || !g.colours.length || !g.occasions.length || !g.warmth

/** New, and not about to be filled in by the AI. */
export const needsSorting = (g: Garment) =>
  !g.category && (!g.jobs.details || g.jobs.details.state === 'failed')

export interface Brand {
  /** How it is compared: capital letters do not matter */
  key: string
  name: string
  count: number
}
export const brandKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/** The brands in use, most used first. Each is shown as it was first written. */
export function brandsOf(garments: Garment[]): Brand[] {
  const found = new Map<string, Brand>()
  for (const g of [...garments].sort((a, b) => a.created - b.created)) {
    const key = brandKey(g.brand)
    if (!key) continue
    const b = found.get(key)
    if (b) b.count++
    else found.set(key, { key, name: g.brand.trim().replace(/\s+/g, ' '), count: 1 })
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

const SINGULAR: Record<Category, string> = {
  tops: 'top',
  bottoms: 'bottoms',
  onepieces: 'one-piece',
  outerwear: 'outerwear',
  shoes: 'shoes',
  accessories: 'accessory',
}

/** The name if there is one, else a plain description such as "Navy top". */
export function title(g: Garment): string {
  if (g.name.trim()) return g.name.trim()
  const kind = g.category ? SINGULAR[g.category] : 'garment'
  const words = g.colours.length ? `${COLOURS[g.colours[0]][0]} ${kind}` : g.category ? kind : 'new garment'
  return words[0].toUpperCase() + words.slice(1)
}
