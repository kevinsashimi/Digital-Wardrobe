// What a garment is, and the fixed lists the app offers.

export const CATEGORIES = {
  tops: 'Tops',
  bottoms: 'Bottoms',
  onepieces: 'One-pieces',
  outerwear: 'Outerwear',
  shoes: 'Shoes',
  bags: 'Bags',
  accessories: 'Accessories',
} as const
export type Category = keyof typeof CATEGORIES

/** More exact than the category. The outfit picker needs these, so the owner's own words are tags instead. */
export const TYPES: Record<Category, Record<string, string>> = {
  tops: { tshirt: 'T-shirt', polo: 'Polo', shirt: 'Shirt', blouse: 'Blouse', sweater: 'Sweater', hoodie: 'Hoodie', tanktop: 'Tank top', other: 'Other' },
  bottoms: { jeans: 'Jeans', trousers: 'Trousers', chinos: 'Chinos', casualpants: 'Casual pants', joggers: 'Joggers', leggings: 'Leggings', shorts: 'Shorts', skirt: 'Skirt', other: 'Other' },
  onepieces: { dress: 'Dress', jumpsuit: 'Jumpsuit', swimsuit: 'Swimsuit', other: 'Other' },
  outerwear: { blazer: 'Blazer', jacket: 'Jacket', coat: 'Coat', cardigan: 'Cardigan', gilet: 'Gilet', other: 'Other' },
  shoes: { trainers: 'Trainers', dressshoes: 'Dress shoes', loafers: 'Loafers', boots: 'Boots', heels: 'Heels', sandals: 'Sandals', slippers: 'Slippers', other: 'Other' },
  bags: { backpack: 'Backpack', tote: 'Tote', handbag: 'Handbag', crossbody: 'Crossbody', briefcase: 'Briefcase', travelbag: 'Travel bag', other: 'Other' },
  accessories: { belt: 'Belt', hat: 'Hat', scarf: 'Scarf', gloves: 'Gloves', tie: 'Tie', watch: 'Watch', sunglasses: 'Sunglasses', jewellery: 'Jewellery', wallet: 'Wallet', other: 'Other' },
}
/** Written as in the lists above, or as the AI may put it: "T-shirt", "casual pants" */
export function typeIn(category: Category | null, found: unknown): string | null {
  const key = String(found ?? '').toLowerCase().replace(/[^a-z]/g, '')
  return category && Object.hasOwn(TYPES[category], key) ? key : null
}

export const COLOURS = {
  black: ['Black', '#1b1b1d'],
  white: ['White', '#ffffff'],
  cream: ['Cream', '#f4ead2'],
  grey: ['Grey', '#9a9da3'],
  beige: ['Beige', '#d9c7a7'],
  brown: ['Brown', '#74492c'],
  navy: ['Navy', '#1f2c4f'],
  blue: ['Blue', '#3d78c9'],
  lightblue: ['Light Blue', '#a9cdec'],
  green: ['Green', '#4c7d4a'],
  olive: ['Olive', '#737342'],
  yellow: ['Yellow', '#efc93d'],
  orange: ['Orange', '#e67f2e'],
  red: ['Red', '#c4302f'],
  burgundy: ['Burgundy', '#6d1f2f'],
  pink: ['Pink', '#eca3b8'],
  purple: ['Purple', '#7a539c'],
  metallic: ['Metallic', 'linear-gradient(135deg, #e3bf62 50%, #c3c8ce 50%)'],
} as const
export type Colour = keyof typeof COLOURS

export const PATTERNS = {
  plain: 'Plain',
  stripes: 'Stripes',
  checks: 'Checks',
  dots: 'Dots',
  floral: 'Floral',
  camouflage: 'Camouflage',
  colourblock: 'Colour block',
  textured: 'Textured',
  graphic: 'Graphic or print',
  other: 'Other',
} as const
export type Pattern = keyof typeof PATTERNS

/** What it is mostly made of. Tells apart what looks the same, such as a cotton and a linen shirt. */
export const MATERIALS = {
  cotton: 'Cotton',
  linen: 'Linen',
  wool: 'Wool',
  silk: 'Silk',
  denim: 'Denim',
  leather: 'Leather',
  suede: 'Suede',
  synthetic: 'Synthetic',
  other: 'Other',
} as const
export type Material = keyof typeof MATERIALS

export const WARMTH = { 1: 'Light', 2: 'Medium', 3: 'Warm' } as const
export type Warmth = 1 | 2 | 3

/** How worn it is. Only the owner can tell: a photo hardly shows it, and a flat-lay hides it. */
export const CONDITIONS = { new: 'New', good: 'Good', worn: 'Worn' } as const
export type Condition = keyof typeof CONDITIONS

export const OCCASIONS = {
  casual: 'Casual',
  work: 'Work',
  smart: 'Smart',
  formal: 'Formal',
  sport: 'Sport',
  outdoor: 'Outdoor',
  beach: 'Beach',
  home: 'Home',
} as const
export type Occasion = keyof typeof OCCASIONS

export interface Garment {
  id: string
  name: string
  /** Entered by the owner. Empty when not known. */
  brand: string
  /** null until the owner has sorted it */
  category: Category | null
  /** One of the TYPES of its category. Nice to have, so it never counts as missing. */
  type: string | null
  colours: Colour[]
  pattern: Pattern | null
  /** Nice to have, like the type, so it never counts as missing. */
  material: Material | null
  warmth: Warmth | null
  occasions: Occasion[]
  rain: boolean
  /** Set by the owner alone, so it is not one of the DETAILS. null when not set, which never counts as missing. */
  condition: Condition | null
  /** The owner's own words, as written. The AI never touches them. */
  tags: string[]
  /** In the order they are shown. The first stands for the item in the wardrobe. */
  pictures: ItemPicture[]
  /** New flat-lays waiting to be accepted or rejected */
  pending: Fresh[]
  /** Its photo shows several things, and the owner has yet to say which of them to add. Until then it is not really an item. */
  found?: Found
  /** The owner has arranged the pictures, so new ones no longer sort themselves */
  arranged: boolean
  /** The AI has had its turn at the details, or the owner did not want it. From then on only the owner asks for it. */
  asked?: boolean
  /** The category the owner has said is right, although the name suggests another */
  rightly?: Category
  /** What the owner has set. The AI never changes these. */
  edited: Detail[]
  /** Marked with a heart by the owner */
  favourite: boolean
  created: number
  updated: number
  /** Not the owner's yet, but on their wishlist. Kept apart from everything they have. */
  wish?: 'kept'
  /** Set when deleted. The record stays, so that a later merge can remove other copies too. */
  deleted: number | null
  /** Deleted, but all of it is still there and can be restored */
  bin?: true
  /** Gone for good, but it was worn: the one small picture that the diary shows, and whether it is a flat-lay */
  trace?: { id: string; flat: boolean }
}
/** Whether it is the owner's now, and not deleted or only wished for */
export const isHere = (g: Garment) => !g.deleted && !g.wish
/** For a record of the past: the item as far as it can still be shown, whatever became of it */
export function asWorn(g: Garment): Garment | null {
  if (!g.deleted || g.bin) return g.pictures.length + g.pending.length ? g : null
  return g.trace ? { ...g, pictures: [{ full: g.trace.id, thumb: g.trace.id, flat: g.trace.flat, view: 'front', of: null, mine: true, job: null }] } : null
}

export type JobKind = 'details' | 'flatlay'

/** Work the AI is to do with one photo */
export interface Job {
  /** photo: recognise it, and make a flat-lay if it shows the front or back, or if it is the only one and the item is worn there. The next two do one of these. items: find everything a photo shows, when it is more than one item. */
  kind: 'photo' | JobKind | 'items'
  state: 'queued' | 'working' | 'failed'
  /** Fill in the item from this photo, and not only find out what the photo shows */
  fill: boolean
  /** The item is filled in already. Look again at what is picked from lists, because the lists have grown. */
  renew?: boolean
  /** The owner gave up their earlier choices for this. Only changes what is said while it is being done. */
  everything?: boolean
  /** For items: what was to be done if it had been one. For details: photo if a flat-lay is wanted afterwards, because it was bought in the meantime. */
  then?: 'photo' | 'details'
  /** Why it failed, in words for the owner */
  note?: string
  /** The note is about the machinery, so it is shown only to those who look for it */
  technical?: boolean
  /** How often the app tried again by itself, and when it may do so next */
  tries?: number
  again?: number
  /** The id under which the PC knows this work. Set when it is given to the PC instead of OpenAI. */
  remote?: string
}

/** The same work once more, from the start */
export const anew = ({ kind, fill, renew, everything, then }: Job): Job => ({
  kind, fill, state: 'queued', ...(renew && { renew }), ...(everything && { everything }), ...(then && { then }),
})

export const DETAILS = ['name', 'category', 'type', 'colours', 'pattern', 'material', 'warmth', 'occasions', 'rain'] as const
export type Detail = (typeof DETAILS)[number]

/** Ids of rows in the images table */
export interface Picture {
  full: string
  thumb: string
}

/** What a photo shows. null until it is known. */
export type View = 'front' | 'back' | 'worn' | 'other'
export const VIEWS: Record<View, true> = { front: true, back: true, worn: true, other: true }

export interface ItemPicture extends Picture {
  /** A flat-lay, and not a photo of the owner's */
  flat: boolean
  view: View | null
  /** For a flat-lay: the photo it was made from */
  of: string | null
  /** For a photo: never sent anywhere */
  mine: boolean
  job: Job | null
  /** It was cut out of a photo of several things, and others may still be seen. This is the one that is meant. */
  only?: string
  /** The owner said that it shows one item, whatever the AI thinks */
  one?: true
  /** What the AI had found when the owner said so, in case that was a mistake */
  found?: Found
}

/** Something the AI found in a photo of several things */
export interface FoundItem {
  name: string
  category: Category
  type: string | null
  colour: Colour | null
  pattern: Pattern | null
  /** left, top, right and bottom in percent of the photo */
  box: [number, number, number, number]
  /** The place in the list of what it belongs to, and becomes one item with */
  on?: number
}
export interface Found {
  items: FoundItem[]
  /** Someone is wearing them together */
  worn: boolean
  /** What they suit together, if they are worn */
  occasions: Occasion[]
  then: 'photo' | 'details'
  /** All of it belongs together, so the app made it one item without asking. */
  auto?: true
}
export interface Fresh extends Picture {
  of: string | null
  view: View | null
}

export interface StoredImage {
  id: string
  blob: Blob
}

export const MAX_PHOTOS = 8
export const photosOf = (g: Garment) => g.pictures.filter((p) => !p.flat)
export const cover = (g: Garment): Picture => g.pictures[0] ?? g.pending[0]

/** The photo to describe the item from: its front, or else the first that may be sent */
export const mainPhoto = (g: Garment) => {
  const usable = photosOf(g).filter((p) => !p.mine)
  return usable.find((p) => p.view === 'front') ?? usable.find((p) => p.view === null) ?? usable[0]
}
export const flatOf = (g: Garment, photo: ItemPicture) => g.pictures.find((p) => p.flat && p.of === photo.full)
const isSide = (v: View | null): v is 'front' | 'back' => v === 'front' || v === 'back'
/** The flat-lay that a new one takes the place of: one from the same photo, or else one of the same side */
export const flatFor = (g: Garment, { of, view }: { of: string | null; view: View | null }) =>
  g.pictures.find((p) => p.flat && p.of === of) ?? (isSide(view) ? g.pictures.find((p) => p.flat && p.view === view) : undefined)
/** Another photo already has a flat-lay of this side, or is getting one. An item needs only one of each. */
export const hasSide = (g: Garment, photo: ItemPicture) => {
  const side = sideOf(photo)
  return !!flatFor(g, { of: photo.full, view: side }) || g.pictures.some((p) => p !== photo && !p.flat && (p.job?.kind === 'flatlay' || p.job?.kind === 'photo') && p.job.state !== 'failed' && sideOf(p) === side)
}

/** Flat-lays first, then photos, and in both the front before the back */
const RANK: (View | null)[] = ['front', null, 'back', 'worn', 'other']
export const inOrder = (list: ItemPicture[]) =>
  [...list].sort((a, b) => Number(!!b.flat) - Number(!!a.flat) || RANK.indexOf(a.view) - RANK.indexOf(b.view))

/** Puts a new flat-lay among the pictures, in place of the one from the same photo if there is one. */
export function withFlat(g: Garment, fresh: Fresh): { pictures: ItemPicture[]; gone?: ItemPicture } {
  const flat: ItemPicture = { ...fresh, flat: true, mine: false, job: null }
  const gone = flatFor(g, fresh)
  if (gone) return { pictures: g.pictures.map((p) => (p === gone ? flat : p)), gone }
  if (!g.arranged) return { pictures: inOrder([...g.pictures, flat]) }
  const source = g.pictures.findIndex((p) => p.full === fresh.of)
  return { pictures: g.pictures.toSpliced(source < 0 ? 0 : source, 0, flat) }
}
/** Only a flat-lay that would replace another waits for the owner. Any others, from when all of them did, are put in place. */
export function settle<G extends Garment>(g: G): G {
  for (const fresh of g.pending)
    if (!flatFor(g, fresh)) {
      g.pictures = withFlat(g, fresh).pictures
      g.pending = g.pending.filter((p) => p !== fresh)
    }
  return g
}

/** Items as they were stored before each photo could have its own flat-lay */
export function fromOlder(x: any): Pick<Garment, 'pictures' | 'pending' | 'arranged'> {
  const photos: any[] = x.photos ?? (x.original ? [{ ...x.original, kind: 'front' }] : [])
  const first = photos.find((p) => p.kind === 'front')
  const { details, flatlay } = x.jobs ?? {}
  const open = (j: any) => j?.state === 'queued' || j?.state === 'working'
  const kind = open(details) && open(flatlay) ? 'photo' : open(details) ? 'details' : open(flatlay) ? 'flatlay' : null
  const pictures: ItemPicture[] = photos.map((p) => ({
    full: p.full,
    thumb: p.thumb,
    flat: false,
    view: p.kind in VIEWS ? p.kind : null,
    of: null,
    mine: p.kind === 'worn',
    job: p === first && kind ? { kind, state: 'queued', fill: kind !== 'flatlay' } : null,
  }))
  if (x.flatlay)
    pictures.push({ full: x.flatlay.full, thumb: x.flatlay.thumb, flat: true, view: 'front', of: first?.full ?? null, mine: false, job: null })
  return {
    pictures: inOrder(pictures),
    pending: x.pending ? [{ full: x.pending.full, thumb: x.pending.thumb, of: first?.full ?? null, view: 'front' }] : [],
    arranged: false,
  }
}

/** The outfit picker will need these, so the app points out garments that lack them. */
export const needsDetails = (g: Garment) =>
  !g.category || !g.colours.length || !g.occasions.length || !g.warmth

/** Details are missing, and the owner has not set any */
const untouched = (g: Garment) => needsDetails(g) && !g.edited.length

/** It went wrong, but the app will try again by itself */
export const willRetry = (g: Garment, job: Job | null) => job?.state === 'failed' && !!job.again && job.fill && (!!job.renew || untouched(g))

/** The photo to fill the item in from now, without being asked: never tried yet, or due for another try */
export function toFillIn(g: Garment): ItemPicture | undefined {
  if (g.deleted || g.found || isFilling(g)) return
  const due = g.pictures.find((p) => willRetry(g, p.job) && p.job!.again! <= Date.now())
  const first = g.asked || !untouched(g) ? undefined : mainPhoto(g)
  return due ?? (first?.job ? undefined : first)
}

/** What is picked from a list, and so may have a better answer once a list has grown */
export const LISTED = ['category', 'type', 'colours', 'pattern', 'material', 'occasions'] as const
/** The photo to look at again, unless the owner has set all of it or something is still being done */
export const toRenew = (g: Garment): ItemPicture | undefined =>
  g.deleted || g.found || g.pictures.some((p) => p.job) || LISTED.every((d) => g.edited.includes(d)) ? undefined : mainPhoto(g)

/** What the AI is told about things that belong together: "Burgundy Tote Bag with Blue Ray Keyring" */
export function together([main, ...rest]: string[], most = 80): string {
  if (!rest.length) return main
  const all = `${main} with ${rest.length < 2 ? rest[0] : `${rest.slice(0, -1).join(', ')} and ${rest.at(-1)}`}`
  return all.length <= most ? all : `${main.slice(0, 48).trim()} with everything attached to it`
}

/** The photo with several things and what was found in it, whether the owner has yet to choose or has saved it as one item */
export const severalIn = (g: Garment): { photo: ItemPicture; found: Found } | null => {
  const photo = g.found ? g.pictures[0] : g.pictures.find((p) => p.found)
  const found = g.found ?? photo?.found
  return photo && found ? { photo, found } : null
}

/** A new photo, added by itself. If it shows several things, the owner is asked about them. */
export const maySeveral = (g: Garment, p: ItemPicture) =>
  !!p.job?.fill && !p.job.renew && !p.job.everything && !g.category && !g.edited.length && g.pictures.length === 1 && !p.only && !p.one
/**
 * A new photo that is not known yet: it may show one item or several. Until then it is not treated as an item, or what
 * the owner changes would be lost, or keep the rest from being found.
 */
export function lookingAt(g: Garment): 'one or several' | 'which' | null {
  const p = g.pictures[0]
  if (g.deleted || g.found || !p?.job || p.job.state === 'failed') return null
  return p.job.kind === 'items' ? 'which' : maySeveral(g, p) ? 'one or several' : null
}
/** What a photo is called until it is known, unless it was recognised while it was matched with others */
export const nameSoFar = (g: Garment): string => (g.found || (lookingAt(g) && !g.name.trim()) ? 'New Photo' : title(g))
/** The side a flat-lay of this photo shows. One that is worn is drawn from the front. */
export const sideOf = (p: ItemPicture, view = p.view): View | null => ((p.only || p.found) && view !== 'back' ? 'front' : view)
/**
 * What the AI is told to look for when a photo shows more than the item. If the owner has saved such a photo as one item,
 * that is its name, as soon as there is one. Without it, the AI would have to ask which thing is meant.
 */
export const meant = (g: Garment, p: ItemPicture, job: Job): string | undefined =>
  p.only ??
  (p.found && job.kind !== 'details' ? g.name.trim() || undefined : undefined) ??
  // A further photo may show more than this item, whoever asks for the flat-lay.
  (job.kind === 'flatlay' && photosOf(g).length > 1 ? inWords(g) : undefined)
/** The item in words that the AI understands, also when the owner has given it a name of their own: "Lucky One (white T-shirt)" */
export function inWords(g: Garment): string | undefined {
  const name = g.name.trim()
  const kind = g.category && g.type && g.type !== 'other' ? TYPES[g.category][g.type] : ''
  if (!kind || (name && !g.edited.includes('name')) || name.toLowerCase().includes(kind.toLowerCase())) return name || undefined
  const plain = [g.colours[0] && COLOURS[g.colours[0]][0].toLowerCase(), /^[A-Z]-/.test(kind) ? kind : kind.toLowerCase()].filter(Boolean).join(' ')
  return name ? `${name} (${plain})` : plain
}

/** The AI is about to fill in the item */
export const isFilling = (g: Garment) => g.pictures.some((p) => p.job?.fill && p.job.state !== 'failed')

/** New, and not about to be filled in by the AI. */
export const needsSorting = (g: Garment) =>
  !g.category && !g.found && !isFilling(g) && !g.pictures.some((p) => willRetry(g, p.job))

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

/** The owner's word that two items are not duplicates of each other, or that they may be after all */
export interface Apart {
  /** Both item ids, see pairId */
  id: string
  apart: boolean
  updated: number
}
export const pairId = (a: string, b: string) => [a, b].sort().join(' ')

export interface Outfit {
  id: string
  name: string
  /** Ids of garments. One that is no longer there leaves a gap. */
  items: string[]
  /** What it is for, see labels.ts. Not only the occasions of its items. */
  occasions: string[]
  favourite: boolean
  created: number
  updated: number
  /** Kept as a mark when deleted, so that merging a backup does not bring it back */
  deleted: number | null
  /** Deleted, but it can be restored */
  bin?: true
}

/** One entry of the diary: what was worn on a day. There can be several for a day. */
/** What the AI makes of a photo of the day. `n` is always a place in `items`. */
export interface Seen {
  /** First what is worn is found in the photo, then it is compared with the wardrobe. */
  state: 'finding' | 'comparing' | 'ready'
  /** The id of the request on the PC */
  remote?: string
  /** Why it did not work. Nothing goes on until the owner says so. */
  note?: string
  items: FoundItem[]
  /** What each is compared with */
  rows: { n: number; ids: string[] }[]
  /** Several of the owner's things look like it, so they are asked. */
  ask: { n: number; ids: string[] }[]
  /** Not in the wardrobe, as far as the AI can tell */
  news: number[]
  /** Left out by the owner. Can still be added. */
  left: number[]
}

export interface Worn {
  id: string
  /** 2026-12-31, where the owner was */
  day: string
  /** Ids of garments. One alone is all right. */
  items: string[]
  /** What the outfit was called then. Empty when it was not a saved one. */
  name: string
  /** The owner on that day */
  photo?: Picture
  seen?: Seen
  created: number
  updated: number
  deleted: number | null
}

/** One outfit that is planned for a day of a trip */
export interface Look {
  id: string
  day: string
  /** Ids of garments */
  items: string[]
  /** What it is for, a key of ACTS in trips.ts. Null when the owner has not said. */
  act: string | null
}
export interface Trip {
  id: string
  /** Empty only in trips from before it had to be given */
  name: string
  /** The first and the last day, as in the diary */
  from: string
  to: string
  /** A key of SKIES in events.ts */
  sky: string
  rain: boolean
  /** What the owner will do there, keys of ACTS */
  acts: string[]
  looks: Look[]
  /** Ids of garments that are in the bag */
  packed: string[]
  /** What else to take. Another trip starts with the same. */
  others: { name: string; packed: boolean }[]
  created: number
  updated: number
  deleted: number | null
}

export interface Tag {
  key: string
  name: string
  count: number
}
export const TAG_LENGTH = 30
export const cleanTag = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, TAG_LENGTH).trim()
/** Two spellings with the same key are the same tag. */
export const tagKey = (name: string) => cleanTag(name).toLocaleLowerCase()

/** All tags by name: those that were made, and any that only the clothes know of. */
export function tagsOf(garments: Garment[], made: { key: string; name: string }[]): Tag[] {
  const found = new Map<string, Tag>(made.map((t) => [t.key, { ...t, count: 0 }]))
  for (const name of garments.flatMap((g) => g.tags)) {
    const key = tagKey(name)
    const t = found.get(key)
    if (t) t.count++
    else found.set(key, { key, name, count: 1 })
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}

const SINGULAR: Record<Category, string> = {
  tops: 'top',
  bottoms: 'bottoms',
  onepieces: 'one-piece',
  outerwear: 'outerwear',
  shoes: 'shoes',
  bags: 'bag',
  accessories: 'accessory',
}

/** "Beige tailored blazer" becomes "Beige Tailored Blazer". Capitals that are there already stay as they are. */
export const nameCase = (name: string) =>
  name.replace(/(^|[\s\-/(&])(\p{Ll})(?!\p{Lu})/gu, (_, before: string, first: string) => before + first.toUpperCase())

/** The name if there is one, else a plain description such as "Navy Top". */
export function title(g: Garment): string {
  if (g.name.trim()) return g.name.trim()
  const type = g.type && g.type !== 'other' && g.category ? TYPES[g.category][g.type]?.toLowerCase() : null
  const kind = type ?? (g.category ? SINGULAR[g.category] : 'item')
  const words = g.colours.length ? `${COLOURS[g.colours[0]][0]} ${kind}` : g.category ? kind : 'new item'
  return nameCase(words)
}
