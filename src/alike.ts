// Says what a group of possible duplicates is, what matches and what does not. Only from details, never from pictures.
import { CATEGORIES, COLOURS, CONDITIONS, MATERIALS, OCCASIONS, PATTERNS, TYPES, WARMTH, title, type Category, type Colour, type Garment, type Pattern } from './model.ts'

/** Titles have a capital for each word, but not for "of". */
const capitals = (text: string) => text.replace(/(^|[\s-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toLocaleUpperCase()).replace(/\bOf\b/g, 'of')

const PAIRS = ['jeans', 'trousers', 'chinos', 'casualpants', 'joggers', 'leggings', 'shorts', 'gloves', 'sunglasses']
const MANY: Record<string, string> = { dress: 'dresses', scarf: 'scarves', watch: 'watches', jewellery: 'jewellery', crossbody: 'crossbody bags' }
const LOOKS: Partial<Record<Pattern, string>> = {
  stripes: 'striped', checks: 'checked', dots: 'dotted', floral: 'floral', camouflage: 'camouflage', colourblock: 'colour-block', textured: 'textured', graphic: 'printed',
}
const same = <T>(items: Garment[], of: (g: Garment) => T): T | null => (items.every((g) => String(of(g)) === String(of(items[0]))) ? of(items[0]) : null)
const colourNames = (g: Garment) => [...g.colours].sort().map((c: Colour) => COLOURS[c][0])

/** "3 Navy Polos", "2 Pairs of Grey Trousers" */
export function groupTitle(items: Garment[]): string {
  const category = same(items, (g) => g.category) as Category | null
  if (!category) return `${items.length} Items`
  const type = same(items, (g) => g.type)
  const known = type && type !== 'other' ? type : null
  const kind = known ? (MANY[known] ?? TYPES[category][known].replace(/s?$/, 's')) : category === 'onepieces' ? 'one-pieces' : CATEGORIES[category]
  const measure = category === 'shoes' || (known && PAIRS.includes(known)) ? 'pairs of' : known === 'jewellery' || (!known && category === 'outerwear') ? 'pieces of' : ''
  const colours = (same(items, colourNames) ?? []).join(' & ')
  const pattern = same(items, (g) => g.pattern)
  return capitals([items.length, measure, colours, pattern && LOOKS[pattern], kind].filter(Boolean).join(' '))
}

/** Every detail by its name, as the owner reads it. Empty when it is not set. */
const DETAILS: [string, (g: Garment) => string][] = [
  ['Category', (g) => (g.category ? CATEGORIES[g.category] : '')],
  ['Type', (g) => (g.category && g.type ? TYPES[g.category][g.type] : '')],
  ['Colours', (g) => colourNames(g).join(', ')],
  ['Pattern', (g) => (g.pattern ? PATTERNS[g.pattern] : '')],
  ['Material', (g) => (g.material ? MATERIALS[g.material] : '')],
  ['Brand', (g) => g.brand.trim()],
  ['Warmth', (g) => (g.warmth ? WARMTH[g.warmth] : '')],
  ['Occasions', (g) => Object.entries(OCCASIONS).filter(([o]) => (g.occasions as string[]).includes(o)).map(([, name]) => name).join(', ')],
  ['Condition', (g) => (g.condition ? CONDITIONS[g.condition] : '')],
  ['Good in the rain', (g) => (g.rain ? 'Yes' : 'No')],
]
const spoken = (name: string) => (name === 'Good in the rain' ? 'use in the rain' : name.toLowerCase())
const alikeText = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()
const differing = (a: Garment, b: Garment) => DETAILS.filter(([, of]) => !alikeText(of(a), of(b)))
const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)
const sentence = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1)

export interface Told {
  title: string
  /** photo: the same photo. match: some of them match in every detail. differ: none do. */
  level: 'photo' | 'match' | 'differ'
  text: string
  /** What sets each item apart, by its id */
  marks: Map<string, string[]>
  /** The odd ones out, suggested when the owner separates the group */
  odd: string[]
}

export function tell(kind: 'photo' | 'details', items: Garment[], isApart: (a: Garment, b: Garment) => boolean = () => false): Told {
  // Items that are the same in every detail, unless the owner has said they are different things
  const sets: Garment[][] = []
  for (const g of items) {
    const set = sets.find((s) => s.every((x) => !differing(x, g).length && !isApart(x, g)))
    if (set) set.push(g)
    else sets.push([g])
  }
  const twins = sets.filter((s) => s.length > 1)
  const singles = sets.filter((s) => s.length === 1).map(([g]) => g)
  const varied = DETAILS.filter(([, of]) => items.some((g) => !alikeText(of(g), of(items[0]))))
  const marks = new Map(items.map((g) => [g.id, varied.map(([name, of]) => `${name}: ${of(g) || 'Not set'}`)]))

  // Two items can have the same name. Then it does not say which one is meant.
  const clear = (g: Garment) => items.filter((x) => title(x) === title(g)).length === 1
  const names = (set: Garment[]) => (set.every(clear) ? list(set.map(title)) : null)
  const parts: string[] = []
  if (kind === 'photo') parts.push(items.length === 2 ? 'Both have the same photo.' : 'They have the same photo.')
  if (sets.length === 1) parts.push('Every detail matches.')
  else {
    const named = twins.map(names)
    if (twins.length && named.every(Boolean)) parts.push(`${named[0]} match in every detail${named.length > 1 ? `, and so do ${list(named.slice(1) as string[])}` : ''}.`)
    else if (twins.length) parts.push(twins.length > 1 ? `They form ${twins.length} sets that match in every detail.` : `${twins[0].length} of them match in every detail.`)
    if (twins.length === 1 && singles.length <= 2)
      for (const g of singles) {
        const other = differing(g, twins[0][0])
        const unset = other.filter(([, of]) => !of(g)).map(([n]) => spoken(n))
        const different = other.filter(([, of]) => of(g)).map(([n]) => spoken(n))
        const says = [different.length && `different ${list(different)}`, unset.length && `no ${list(unset)} set`].filter(Boolean).join(', ')
        parts.push(`${clear(g) ? title(g) : 'The other one'}: ${says || 'the same details, but you marked it as different'}.`)
      }
    else if (!twins.length) {
      const lacking = varied.filter(([, of]) => items.some((g) => !of(g)))
      for (const [n, of] of lacking.slice(0, 2)) {
        const without = items.filter((g) => !of(g))
        parts.push(without.length === 1 && clear(without[0]) ? `${title(without[0])}: no ${spoken(n)} set.` : `${n} is not set for all.`)
      }
      const differ = varied.filter(([, of]) => new Set(items.map((g) => of(g).toLocaleLowerCase()).filter(Boolean)).size > 1).map(([n]) => spoken(n))
      if (differ.length) parts.push(sentence(`${list(differ)} ${differ.length > 1 || differ[0].endsWith('s') ? 'differ' : 'differs'}.`))
    }
  }
  const main = twins[0]
  return { title: groupTitle(items), level: kind === 'photo' ? 'photo' : twins.length ? 'match' : 'differ', text: parts.join(' '), marks, odd: main ? items.filter((g) => !main.includes(g)).map((g) => g.id) : [] }
}
