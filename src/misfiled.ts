// Notices when the name of an item does not fit its category. Only clear words count, and only the owner moves anything.
import { CATEGORIES, type Category, type Garment } from './model.ts'

/** Where a word belongs, the likeliest first, and the type if there is no doubt about it */
type Belongs = [categories: Category[], type?: string]
const put = (categories: Category[], words: string): [string, Belongs][] =>
  words.split(' ').map((w) => {
    const [word, type] = w.split(':')
    return [word, [categories, type]]
  })
const WORDS = new Map<string, Belongs>([
  ...put(['tops'], 'shirt tshirt:tshirt tee:tshirt polo:polo blouse:blouse sweater:sweater pullover:sweater turtleneck:sweater hoodie:hoodie sweatshirt:hoodie tanktop:tanktop singlet:tanktop top'),
  ...put(['bottoms'], 'jeans:jeans trousers:trousers slacks:trousers pants chinos:chinos joggers:joggers sweatpants:joggers leggings:leggings skirt:skirt corduroys:casualpants'),
  ...put(['bottoms', 'onepieces'], 'shorts:shorts trunks:shorts'),
  ...put(['onepieces'], 'dress:dress sundress:dress gown:dress jumpsuit:jumpsuit romper:jumpsuit swimsuit:swimsuit bikini:swimsuit'),
  ...put(['outerwear'], 'jacket:jacket blazer:blazer coat:coat overcoat:coat raincoat parka:coat windbreaker:jacket bomber:jacket gilet:gilet'),
  // Worn either way
  ...put(['outerwear', 'tops'], 'cardigan:cardigan'),
  // Could be more than one thing, so there is nothing to suggest
  ...put([], 'vest overshirt fleece'),
  ...put(['shoes'], 'shoe shoes trainers:trainers sneakers:trainers loafers:loafers boots:boots heels:heels sandals:sandals slippers:slippers sliders:slippers hightops:trainers slipons brogues:dressshoes oxfords:dressshoes flipflops:sandals flats plimsolls:trainers'),
  ...put(['bags'], 'bag backpack:backpack rucksack:backpack tote:tote handbag:handbag briefcase:briefcase duffel:travelbag'),
  ...put(['accessories'], 'belt:belt hat:hat cap:hat beanie:hat scarf:scarf gloves:gloves tie:tie necktie:tie watch:watch sunglasses:sunglasses wallet:wallet necklace:jewellery bracelet:jewellery earrings:jewellery'),
])
/** Written apart or with a hyphen, but one thing */
const JOINED: [RegExp, string][] = [
  [/\bt[\s-]?shirts?\b/g, 'tshirt'],
  [/\btank[\s-]tops?\b/g, 'tanktop'],
  [/\bhigh[\s-]tops?\b/g, 'hightops'],
  [/\bslip[\s-]ons?\b/g, 'slipons'],
  [/\bflip[\s-]flops?\b/g, 'flipflops'],
]

/** What the name says the item is. The last clear word counts: a shirt dress is a dress, and dress shoes are shoes. */
function meant(name: string): Belongs | null {
  let text = name.toLocaleLowerCase()
  for (const [pattern, word] of JOINED) text = text.replace(pattern, word)
  // "Dress with belt" is about the dress.
  const words = text.split(/\b(?:with|and|for|from|in|of)\b|[&,(/]/)[0].split(/[^\p{L}]+/u)
  for (const w of words.reverse()) {
    const found = WORDS.get(w) ?? (w.endsWith('s') ? WORDS.get(w.slice(0, -1)) : undefined)
    if (found) return found
  }
  return null
}

/** Where the item seems to belong, or null when all is well, unclear, or the owner has said that it is right. */
export function misfiled(g: Garment): { category: Category; type?: string } | null {
  if (g.deleted || !g.category || g.rightly === g.category) return null
  const found = meant(g.name)
  return !found?.[0].length || found[0].includes(g.category) ? null : { category: found[0][0], type: found[1] }
}
export const misfiledText = (g: Garment) => `is under ${CATEGORIES[g.category!]}. Is that right?`
