// Checks events, weather and search without a browser.  node tests/check_events.mjs
import assert from 'node:assert/strict'
import { EVENTS, SKIES, guess, planOutfits } from '../src/events.ts'
import { slotOf } from '../src/match.ts'
import { finds, findsOutfit, wordsOf } from '../src/search.ts'
import { lineOf, readAnswer, wishText } from '../src/wish.ts'

let n = 0
const item = (category, type, colour, occasions, more = {}) => ({ id: `i${n++}`, name: '', brand: '', category, type, colours: [colour].flat(), pattern: 'plain', warmth: 1, occasions, condition: null, rain: false, tags: [], pictures: [], pending: [], edited: [], favourite: false, created: n, updated: n, deleted: null, ...more })
const all = ['casual', 'work', 'smart']
const w = {
  tee: item('tops', 'tshirt', 'navy', ['casual', 'sport']),
  print: item('tops', 'tshirt', 'black', ['casual'], { pattern: 'graphic' }),
  polo: item('tops', 'polo', 'olive', ['casual', 'work']),
  shirt: item('tops', 'shirt', 'lightblue', all),
  white: item('tops', 'shirt', 'white', [...all, 'formal']),
  redshirt: item('tops', 'shirt', 'red', ['smart', 'casual']),
  knit: item('tops', 'sweater', 'burgundy', ['casual', 'smart'], { warmth: 3 }),
  old: item('tops', 'shirt', 'white', all, { condition: 'worn' }),
  jeans: item('bottoms', 'jeans', 'grey', ['casual']),
  chinos: item('bottoms', 'chinos', 'beige', all),
  trousers: item('bottoms', 'trousers', 'navy', ['work', 'smart', 'formal']),
  blacktrousers: item('bottoms', 'trousers', 'black', ['work', 'smart', 'formal']),
  whitetrousers: item('bottoms', 'trousers', 'white', ['smart']),
  shorts: item('bottoms', 'shorts', 'olive', ['casual', 'beach']),
  swim: item('onepieces', 'swimsuit', 'black', ['beach']),
  whitedress: item('onepieces', 'dress', 'white', ['smart', 'formal']),
  greendress: item('onepieces', 'dress', 'green', ['smart', 'formal']),
  blazer: item('outerwear', 'blazer', 'navy', ['work', 'smart', 'formal'], { warmth: 2 }),
  coat: item('outerwear', 'coat', 'black', all, { warmth: 3 }),
  raincoat: item('outerwear', 'jacket', 'grey', ['casual', 'outdoor'], { warmth: 2, rain: true }),
  trainers: item('shoes', 'trainers', 'white', ['casual', 'sport']),
  loafers: item('shoes', 'loafers', 'brown', all),
  oxford: item('shoes', 'dressshoes', 'black', ['work', 'smart', 'formal']),
  sandals: item('shoes', 'sandals', 'brown', ['casual', 'beach']),
  slippers: item('shoes', 'slippers', 'black', ['home', 'beach']),
  belt: item('accessories', 'belt', 'brown', all),
  scarf: item('accessories', 'scarf', 'grey', all, { warmth: 3 }),
  beanie: item('accessories', 'hat', 'navy', ['casual', 'outdoor'], { warmth: 3 }),
  strawhat: item('accessories', 'hat', 'beige', ['casual', 'beach']),
  briefcase: item('bags', 'briefcase', 'brown', ['work', 'formal']),
  backpack: item('bags', 'backpack', 'black', ['casual', 'work']),
  redbag: item('bags', 'handbag', 'burgundy', ['smart', 'formal', 'casual']),
}
const wardrobe = Object.values(w)
const check = (name, work) => (work(), console.log(`OK    ${name}`))
/** Every idea of several shuffles */
const ideas = (event, sky, more = {}, from = wardrobe) => Array.from({ length: 12 }, (_, seed) => planOutfits(from, { event, sky, rain: false, inside: false, ...more }, { seed })).flat()
const has = (o, ...names) => names.some((x) => o.items.includes(w[x]))
const never = (list, what, ...names) => list.forEach((o) => assert(!has(o, ...names), `${what}: ${o.items.map((g) => `${g.colours[0]} ${g.type}`).join(', ')}`))

check('always has something, and says why', () => {
  for (const event of Object.keys(EVENTS)) for (const sky of Object.keys(SKIES)) {
    const list = ideas(event, sky)
    assert(list.length >= 12, `${event} ${sky}`)
    for (const o of list) assert(o.why.length > 15 && !/undefined|null/.test(o.why + (o.note ?? '')))
  }
})
check('dresses for the event', () => {
  never(ideas('wedding', 'warm'), 'wedding', 'tee', 'print', 'jeans', 'shorts', 'trainers', 'sandals', 'whitedress', 'old', 'swim', 'polo')
  assert(!ideas('wedding', 'warm').some((o) => has(o, 'white') && has(o, 'whitetrousers')), 'not all in white')
  never(ideas('interview', 'warm'), 'interview', 'tee', 'print', 'jeans', 'shorts', 'trainers', 'old', 'slippers')
  never(ideas('funeral', 'warm'), 'funeral', 'redbag', 'redshirt', 'knit', 'greendress', 'polo', 'shirt', 'whitetrousers')
  never(ideas('outdoors', 'warm'), 'outdoors', 'oxford', 'loafers', 'trousers', 'greendress', 'blazer', 'redbag', 'briefcase')
  never([...ideas('wedding', 'warm'), ...ideas('dinner', 'cool')], 'wedding and dinner', 'briefcase', 'backpack')
  never(ideas('dinner', 'warm'), 'dinner', 'tee', 'print', 'shorts', 'slippers', 'old')
  assert(ideas('beach', 'hot').some((o) => has(o, 'swim')) && ideas('festive', 'warm').some((o) => has(o, 'redshirt', 'greendress', 'knit')))
})
check('dresses for the weather', () => {
  for (const event of ['beach', 'outdoors', 'party']) never(ideas(event, 'hot'), `${event} in the heat`, 'beanie', 'scarf')
  for (const event of ['party', 'family', 'office', 'wedding']) {
    never(ideas(event, 'hot'), `${event} in the heat`, 'knit', 'coat', 'scarf', 'raincoat')
    const cold = ideas(event, 'cold')
    never(cold, `${event} in the cold`, 'shorts', 'sandals', 'swim')
    assert(cold.every((o) => o.items.some((g) => slotOf(g) === 'outer')), `${event}: a coat or jacket`)
  }
  const wet = ideas('family', 'cool', { rain: true })
  assert(wet.filter((o) => has(o, 'raincoat')).length > wet.length / 3)
  assert(wet.filter((o) => !has(o, 'raincoat')).every((o) => /umbrella/.test(o.note)))
})
check('knows what clothes are made of', () => {
  const two = (m) => ({ ...w.white, id: m, material: m })
  const from = [two('linen'), two('cotton'), two('wool'), w.trousers, w.chinos, w.loafers, w.oxford, w.coat]
  const first = (sky) => Array.from({ length: 20 }, (_, seed) => planOutfits(from, { event: 'office', sky, rain: false, inside: false }, { seed })[0].items.find((g) => g.material)?.material)
  assert(first('hot').filter((m) => m === 'linen').length > 12 && !first('hot').includes('wool'), first('hot').join())
  assert(first('cold').filter((m) => m === 'wool').length > 10 && !first('cold').includes('linen'), first('cold').join())
  assert(planOutfits(from, { event: 'office', sky: 'hot', rain: false, inside: false }).some((o) => /^Linen stays cool/.test(o.why)))
  assert(finds('linen', wordsOf(two('linen'))) && finds('cashmere', wordsOf(two('wool'))) && / linen; Light warmth/.test(lineOf(two('linen'))))
})
check('says what is missing', () => {
  const few = [w.tee, w.white, w.jeans, w.trousers, w.trainers]
  assert(ideas('wedding', 'warm', {}, few).every((o) => /no dressy shoes yet, so this uses trainers/.test(o.note)))
  assert(ideas('office', 'cold', {}, few).every((o) => /no coat or jacket/.test(o.note)))
  assert.deepEqual(planOutfits([], { event: 'party', sky: 'hot', rain: false, inside: false }), [])
})
check('guesses the event from a description', () => {
  for (const [t, e] of [['Beach wedding at 4 pm, batik theme', 'wedding'], ['Job interview at a bank', 'interview'], ['CNY dinner with the family', 'dinner'], ['Chinese New Year visiting', 'festive'], ['something', null]]) assert.equal(guess(t), e)
})
check('searches by any words, in any order', () => {
  const g = item('tops', 'shirt', ['navy', 'white'], ['work'], { name: 'Oxford Shirt', brand: 'Levi’s Café', pattern: 'stripes', tags: ['Needs ironing'], condition: 'worn' })
  for (const q of ['oxford', 'ox', 'navy work', 'work navy', 'levis', 'cafe', 'stripe', 'iron', 'worn', 'tops', ' SHIRT  navy ', '', 'blue']) assert(finds(q, wordsOf(g)), q)
  for (const q of ['red', 'navy sport', 'xford', 'trousers']) assert(!finds(q, wordsOf(g)), q)
  assert(finds('sneakers', wordsOf(w.trainers)) && finds('jumper', wordsOf(w.knit)) && finds('tee', wordsOf(w.tee)) && finds('t-shirt', wordsOf(w.tee)) && finds('tshirt', wordsOf(w.tee)))
  assert.deepEqual(wardrobe.filter((x) => finds('pants', wordsOf(x))).map((x) => x.type), ['jeans', 'chinos', 'trousers', 'trousers', 'trousers'])
  assert.deepEqual(wardrobe.filter((x) => finds('light blue', wordsOf(x))), [w.shirt])
  const o = { name: 'Client Lunch', occasions: ['work'], items: [w.blazer.id, w.shirt.id, 'gone'] }
  const map = new Map(wardrobe.map((x) => [x.id, x]))
  assert(findsOutfit('lunch blazer', o, map) && findsOutfit('work', o, map) && !findsOutfit('coat', o, map))
})
check('tells the AI only details, within what the PC accepts', () => {
  const g = item('tops', 'shirt', ['navy', 'white'], ['work'], { name: 'Batik\nShirt', tags: ['Bali', 'x'.repeat(400)], rain: true, condition: 'worn' })
  assert(/^Batik Shirt; Shirt; Navy and White; Light warmth; for Work; good in the rain; condition: Worn; tags: Bali/.test(lineOf(g)), lineOf(g))
  const wish = wishText('  Beach\n wedding ' + 'y'.repeat(900), { sky: 'hot', rain: true, inside: false }, [g, w.tee])
  assert(wish.items.every((l) => l.length <= 300) && wish.event.length <= 400 && wish.weather === 'Hot, 30 degrees Celsius or more, rain')
  assert(!JSON.stringify(wish).includes(g.id + '"'))
})
check('takes from the AI only outfits made of real items', () => {
  const list = [w.shirt, w.chinos, w.loafers, w.greendress, w.belt]
  const read = (outfits) => readAnswer({ outfits }, list)
  const [o] = read([{ items: [3, 1, 2, 2, 99, -1, 'x', null], why: '  Fits   the theme. ' }])
  assert.deepEqual(o.items, [w.shirt, w.chinos, w.loafers])
  assert.equal(o.why, 'Fits the theme.')
  assert.equal(read([{ items: [4, 3], why: 5 }]).length, 1)
  assert.equal(read([{ items: [1, 2] }, { items: [2, 1] }]).length, 1, 'the same outfit once')
  for (const bad of [null, 'text', {}, { outfits: 'x' }, { outfits: [null, 5, {}, { items: 'x' }, { items: [] }, { items: [5, 3] }, { items: [1, 3] }, { items: [77] }] }]) assert.deepEqual(readAnswer(bad, list), [])
})
check('is quick with a big wardrobe', () => {
  const many = Array.from({ length: 35 }, () => wardrobe.map((g) => ({ ...g, id: `m${n++}` }))).flat()
  const began = performance.now()
  planOutfits(many, { event: 'wedding', sky: 'cool', rain: true, inside: false }, { seed: 1 })
  const took = performance.now() - began
  console.log(`      ${many.length} items: ${Math.round(took)} ms`)
  assert(took < 1000)
})
for (const [event, sky] of [['wedding', 'hot'], ['party', 'warm'], ['interview', 'cool'], ['family', 'cold'], ['beach', 'hot']])
  console.log(`      ${event}, ${sky}: ` + planOutfits(wardrobe, { event, sky, rain: false, inside: false }, { seed: 3, count: 3 }).map((o) => `${o.items.map((g) => `${g.colours[0]} ${g.type}`).join(', ')}`).join(' | '))
console.log('ALL OK')
