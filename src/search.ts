// Finds items and outfits by any words that describe them.
import { said } from './labels.ts'
import { CATEGORIES, COLOURS, CONDITIONS, MATERIALS, OCCASIONS, PATTERNS, TYPES, WARMTH, title, type Garment, type Outfit } from './model.ts'

/** What people also call these types */
const ALSO: Record<string, string> = {
  tshirt: 'tee tshirt t-shirt', polo: 'polo shirt', shirt: 'button-down', sweater: 'jumper pullover knitwear knit', hoodie: 'sweatshirt hooded', tanktop: 'singlet vest sleeveless',
  jeans: 'denim pants', trousers: 'pants slacks', chinos: 'pants khakis', casualpants: 'trousers cargo', joggers: 'sweatpants trackpants pants', leggings: 'tights', shorts: 'bermudas',
  dress: 'gown', jumpsuit: 'romper overalls', swimsuit: 'swimwear bikini swimming',
  blazer: 'jacket suit', jacket: 'windbreaker bomber', coat: 'overcoat parka', cardigan: 'knitwear knit', gilet: 'vest bodywarmer',
  trainers: 'sneakers runners sports shoes', dressshoes: 'oxfords brogues formal', loafers: 'slip-ons moccasins', heels: 'pumps stilettos', sandals: 'flip-flops', slippers: 'flip-flops slides',
  backpack: 'rucksack', handbag: 'purse', crossbody: 'sling messenger', travelbag: 'luggage duffel weekender',
  hat: 'cap beanie', sunglasses: 'shades', jewellery: 'jewelry necklace ring bracelet earrings', wallet: 'purse', tie: 'necktie', watch: 'smartwatch timepiece',
}
const ALSO_COLOUR: Record<string, string> = { grey: 'gray charcoal', beige: 'tan sand khaki', cream: 'ivory off-white', navy: 'blue', burgundy: 'maroon wine red', olive: 'khaki green', metallic: 'gold silver', lightblue: 'light-blue sky' }

const ALSO_MATERIAL: Record<string, string> = { wool: 'woollen cashmere merino', synthetic: 'polyester nylon', silk: 'satin' }

/** Small letters without accents, as whole words and as the parts of joined ones */
export const words = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase()
    .replace(/[’']/g, '')
    .split(/[^\p{L}\p{N}-]+/u)
    .flatMap((w) => (w.includes('-') ? [w, w.replaceAll('-', ''), ...w.split('-')] : [w]))
    .filter(Boolean)

const known = new WeakMap<Garment, string[]>()
export function wordsOf(g: Garment): string[] {
  let all = known.get(g)
  if (!all) {
    all = words(
      [
        title(g), g.brand, g.category && CATEGORIES[g.category],
        g.category && g.type && `${TYPES[g.category][g.type] ?? ''} ${ALSO[g.type] ?? ''}`,
        ...g.colours.map((c) => `${COLOURS[c][0]} ${ALSO_COLOUR[c] ?? ''}`),
        g.pattern && g.pattern !== 'other' && PATTERNS[g.pattern],
        g.material && g.material !== 'other' && `${MATERIALS[g.material]} ${ALSO_MATERIAL[g.material] ?? ''}`,
        ...g.occasions.map((o) => OCCASIONS[o]),
        g.warmth && WARMTH[g.warmth], g.condition && CONDITIONS[g.condition], g.rain && 'rain rainproof',
        ...g.tags,
      ].filter(Boolean).join(' '),
    )
    known.set(g, all)
  }
  return all
}

/** Every word that was typed has to begin a word of the thing. The order does not matter. */
export function finds(typed: string, has: string[]): boolean {
  // Otherwise it would also find light clothes in other blues.
  const wanted = typed.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase().replace(/\blight blue\b/g, 'light-blue').replace(/[’']/g, '').split(/[^\p{L}\p{N}-]+/u).filter((w) => /[\p{L}\p{N}]/u.test(w))
  return wanted.every((w) => has.some((h) => h.startsWith(w)))
}

export const findsOutfit = (typed: string, o: Outfit, wardrobe: Map<string, Garment>) =>
  finds(typed, [...words(`${o.name} ${said(o.occasions)}`), ...o.items.flatMap((id) => (wardrobe.has(id) ? wordsOf(wardrobe.get(id)!) : []))])
