// Checks the rules for what goes together, without a browser.  node tests/check_match.mjs
import assert from 'node:assert/strict'
import { freshIdeas, judge, key, newName, others, slotOf, suggest } from '../src/match.ts'

let n = 0
const item = (category, type, colour, occasions, more = {}) => ({ id: `i${n++}`, name: '', brand: '', category, type, colours: [colour].flat(), pattern: 'plain', warmth: 1, occasions, condition: null, rain: false, tags: [], pictures: [], pending: [], edited: [], favourite: false, created: n, updated: n, deleted: null, ...more })
const all = ['casual', 'work', 'smart']
const w = {
  tee: item('tops', 'tshirt', 'navy', ['casual', 'sport']),
  shirt: item('tops', 'shirt', 'lightblue', all),
  white: item('tops', 'shirt', 'white', [...all, 'formal']),
  hoodie: item('tops', 'hoodie', 'grey', ['casual', 'home']),
  striped: item('tops', 'tshirt', ['navy', 'white'], ['casual'], { pattern: 'stripes' }),
  knit: item('tops', 'sweater', 'burgundy', ['casual', 'smart'], { warmth: 2 }),
  old: item('tops', 'shirt', 'white', all, { condition: 'worn' }),
  jeans: item('bottoms', 'jeans', 'grey', ['casual']),
  chinos: item('bottoms', 'chinos', 'beige', all),
  trousers: item('bottoms', 'trousers', 'navy', ['work', 'smart', 'formal']),
  checked: item('bottoms', 'trousers', 'grey', ['work'], { pattern: 'checks' }),
  joggers: item('bottoms', 'joggers', 'black', ['sport', 'home']),
  blazer: item('outerwear', 'blazer', 'beige', ['work', 'smart', 'formal'], { warmth: 2 }),
  coat: item('outerwear', 'coat', 'black', all, { warmth: 3 }),
  dress: item('onepieces', 'dress', 'green', ['casual', 'smart']),
  trainers: item('shoes', 'trainers', 'white', ['casual', 'sport']),
  loafers: item('shoes', 'loafers', 'brown', all),
  oxford: item('shoes', 'dressshoes', 'black', ['work', 'smart', 'formal']),
  slippers: item('shoes', 'slippers', 'black', ['home', 'beach', 'casual']),
  belt: item('accessories', 'belt', 'brown', all),
  tie: item('accessories', 'tie', 'burgundy', ['work', 'formal']),
  watch: item('accessories', 'watch', 'metallic', all),
  watch2: item('accessories', 'watch', 'black', all),
  tote: item('bags', 'tote', 'brown', all),
}
const wardrobe = Object.values(w)
const score = (...k) => judge(k.map((x) => w[x])).score
const better = (a, b) => assert(score(...a) > score(...b) + 10, `${a} (${score(...a)}) should beat ${b} (${score(...b)})`)
const check = (name, work) => (work(), console.log(`OK    ${name}`))

check('prefers what people would', () => {
  better(['shirt', 'chinos', 'loafers'], ['shirt', 'joggers', 'loafers'])
  better(['blazer', 'white', 'trousers', 'oxford'], ['blazer', 'hoodie', 'trousers', 'oxford'])
  better(['white', 'trousers', 'oxford', 'tie'], ['tee', 'trousers', 'oxford', 'tie'])
  better(['striped', 'jeans', 'trainers'], ['striped', 'checked', 'trainers'])
  better(['tee', 'jeans', 'trainers'], ['tee', 'jeans', 'oxford'])
  better(['shirt', 'chinos', 'loafers'], ['shirt', 'chinos', 'slippers'])
  better(['shirt', 'trousers', 'loafers', 'belt'], ['shirt', 'trousers', 'slippers', 'belt'])
  assert(score('blazer', 'shirt', 'trousers', 'loafers') > 75 && score('tee', 'chinos', 'trainers') > 75)
})
check('says why', () => {
  assert.match(judge([w.blazer, w.hoodie, w.chinos, w.loafers]).why, /hoodie/)
  assert.match(judge([w.knit, w.jeans, w.trainers]).why, /Burgundy stands out/)
  assert.match(judge([w.striped, w.jeans, w.trainers]).why, /stripes stand out/)
})
check('suggests whole and different outfits around an item', () => {
  for (const g of wardrobe) {
    const ideas = suggest(wardrobe, { around: g, seed: 7 })
    assert(ideas.length, `nothing for ${g.type}`)
    const keys = ideas.map((o) => o.items.map((x) => x.id).sort().join())
    assert.equal(new Set(keys).size, keys.length, 'no idea twice')
    for (const o of ideas) {
      assert(o.items.includes(g))
      const slots = o.items.map(slotOf)
      const extras = slots.filter((x) => x === 'extra').length
      assert(new Set(slots).size === slots.length - Math.max(0, extras - 1) && extras <= 2, 'one of each, or two accessories')
      assert(new Set(o.items.filter((x) => slotOf(x) === 'extra').map((x) => x.type)).size === extras, 'of different kinds')
      assert(slots.includes('shoes') && (slots.includes('piece') || (slots.includes('top') && slots.includes('bottom'))) && !(slots.includes('piece') && slots.includes('top')))
      assert.deepEqual(o.missing, [])
    }
  }
})
check('knows layers from doubles', () => {
  const why = (...k) => judge(k.map((x) => w[x])).why
  better(['shirt', 'knit', 'chinos', 'loafers'], ['shirt', 'white', 'chinos', 'loafers'])
  assert.match(why('shirt', 'white', 'chinos', 'loafers'), /similar tops/)
  assert.match(why('shirt', 'chinos', 'loafers', 'oxford'), /Two pairs of shoes/)
  assert.match(why('shirt', 'chinos', 'loafers', 'watch', 'watch2'), /same kind/)
  assert(score('shirt', 'chinos', 'loafers', 'watch', 'belt') >= score('shirt', 'chinos', 'loafers') - 4)
  let both = 0
  for (let seed = 0; seed < 30; seed++) for (const o of suggest(wardrobe, { occasion: 'work', seed })) both += o.items.filter((x) => slotOf(x) === 'extra').length === 2
  assert(both > 0, 'sometimes suggests two accessories')
})
check('keeps to the occasion, and leaves worn things out of dressy ones', () => {
  for (let seed = 0; seed < 25; seed++)
    for (const occasion of ['work', 'smart', 'formal'])
      for (const o of suggest(wardrobe, { occasion, seed })) {
        assert(o.occasions.includes(occasion))
        assert(!o.items.includes(w.old), `${occasion} with a worn shirt`)
      }
  assert(suggest(wardrobe, { around: w.old, seed: 3 }).every((o) => !o.occasions.includes('work')))
})
check('makes do with a small wardrobe, and says what is missing', () => {
  const [o] = suggest([w.shirt, w.chinos], { around: w.shirt })
  assert.deepEqual([o.items.length, o.missing], [2, ['shoes']])
  assert.deepEqual(suggest([w.shirt], { around: w.shirt }), [])
  assert.deepEqual(suggest([], {}), [])
  assert.deepEqual(suggest([{ ...w.shirt, category: null }], {}), [])
  assert.equal(suggest([w.shirt, w.chinos, w.loafers], { around: w.shirt }).length, 1)
  assert.equal(suggest([w.shirt, w.chinos, w.loafers], { around: w.shirt, skip: [[w.shirt.id, w.chinos.id, w.loafers.id].sort().join()] }).length, 0, 'saved ones are not new ideas')
})
check('offers others for one place, best first', () => {
  const list = others(wardrobe, [w.shirt, w.joggers, w.loafers], w.joggers)
  assert(list.every((g) => slotOf(g) === 'bottom' && g !== w.joggers) && [w.chinos, w.trousers, w.checked].includes(list[0]))
})
check('shuffles, and is quick in a big wardrobe', () => {
  const many = Array.from({ length: 40 }, () => wardrobe.map((g) => ({ ...g, id: `m${n++}` }))).flat()
  const began = performance.now()
  const a = suggest(many, { seed: 1 }), b = suggest(many, { seed: 2 })
  const ms = (performance.now() - began) / 2
  assert.equal(a.length, 5)
  assert.notDeepEqual(a.map((o) => o.items.map((g) => g.id)), b.map((o) => o.items.map((g) => g.id)))
  assert(ms < 400, `${ms} ms`)
  console.log(`      ${many.length} items: ${Math.round(ms)} ms`)
})
check('gives names that are free', () => {
  const taken = []
  for (let i = 0; i < 12; i++) taken.push(newName(['work'], taken))
  assert.equal(new Set(taken).size, 12)
})
for (const [t, o] of [['blazer', null], ['knit', null], [null, 'work'], [null, 'casual']]) {
  const l = suggest(wardrobe, { around: t && w[t], occasion: o, seed: 11, count: 3 })
  console.log(`      ${t ?? o}: ` + l.map((x) => `${x.items.map((g) => `${g.colours[0]} ${g.type}`).join(', ')} (${x.score})`).join(' | '))
}
check('shows others before it repeats an idea, and the oldest first', () => {
  const few = [w.hoodie, w.striped, w.knit, w.chinos, w.jeans, w.loafers, w.trainers]
  const idOf = (o) => key(o.items.map((g) => g.id))
  let shown = []
  const firsts = []
  for (let seed = 0; seed < 40; seed++) {
    const [first] = freshIdeas(few, { seed, shown })
    firsts.push(idOf(first))
    shown = [...shown.filter((k) => k !== idOf(first)), idOf(first)].slice(-20)
  }
  const kinds = new Set(firsts).size
  assert(kinds >= 6, `${kinds} different ones`)
  firsts.forEach((k, i) => assert(!firsts.slice(Math.max(0, i - Math.min(kinds, 20) + 2), i).includes(k), `repeats too soon at ${i} of ${kinds}`))
  const again = (o) => freshIdeas(few, { seed: 4, shown, ...o }).map(idOf)
  assert.deepEqual(again(), again(), 'the same for the same visit')
  assert(!again({ skip: [firsts[0]] }).includes(firsts[0]), 'saved ones never come')
})
console.log('ALL OK')
