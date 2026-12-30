// Checks what the app says about possible duplicates, without a browser.  node tests/check_alike.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { groupTitle, tell } from '../src/alike.ts'

let n = 0
const item = (category, type, colours, more = {}) => ({ id: `i${n++}`, name: '', brand: '', category, type, colours: [colours].flat(), pattern: 'plain', material: 'cotton', warmth: 1, occasions: ['casual'], condition: 'good', rain: false, tags: [], ...more })
const check = (name, work) => (work(), console.log(`OK    ${name}`))
const two = (...x) => groupTitle([item(...x), item(...x)])

check('names a group by what is in it, with capitals but not for "of"', () => {
  assert.equal(groupTitle([1, 2, 3].map(() => item('tops', 'polo', 'navy'))), '3 Navy Polos')
  for (const [is, ...x] of [
    ['2 Black T-Shirts', 'tops', 'tshirt', 'black'], ['2 Pairs of Grey Trousers', 'bottoms', 'trousers', 'grey'], ['2 Pairs of Brown Dress Shoes', 'shoes', 'dressshoes', 'brown'],
    ['2 Light Blue Shirts', 'tops', 'shirt', 'lightblue'], ['2 Navy & White Striped Tank Tops', 'tops', 'tanktop', ['white', 'navy'], { pattern: 'stripes' }], ['2 Red Dresses', 'onepieces', 'dress', 'red'],
    ['2 Pieces of Metallic Jewellery', 'accessories', 'jewellery', 'metallic'], ['2 Grey Checked Scarves', 'accessories', 'scarf', 'grey', { pattern: 'checks' }], ['2 Pairs of Black Shoes', 'shoes', null, 'black'],
    ['2 Pieces of Green Outerwear', 'outerwear', 'other', 'green'], ['2 Olive One-Pieces', 'onepieces', null, 'olive'], ['2 Brown Crossbody Bags', 'bags', 'crossbody', 'brown'], ['2 Items', null, null, []],
  ]) assert.equal(two(...x), is)
  assert.equal(groupTitle([item('tops', 'shirt', 'white'), item('tops', 'polo', 'navy')]), '2 Tops', 'only what they share')
})
const named = (name, more, type = 'polo') => item('tops', type, 'navy', { name, ...more })
check('says what matches and what does not', () => {
  const [a, b, c] = [named('Navy Polo'), named('Dark Polo'), named('Knitted Polo', { occasions: ['smart'], material: 'wool' })]
  let t = tell('details', [a, b, c])
  assert.equal(t.text, 'Navy Polo and Dark Polo match in every detail. Knitted Polo: different material and occasions.')
  assert.deepEqual([t.level, t.odd, t.marks.get(c.id)], ['match', [c.id], ['Material: Wool', 'Occasions: Smart']])
  t = tell('details', [a, b])
  assert.deepEqual([t.text, t.level, t.odd, t.marks.get(a.id)], ['Every detail matches.', 'match', [], []])
  t = tell('details', [a, { ...c, material: null }])
  assert.deepEqual([t.text, t.level, t.odd], ['Knitted Polo: no material set. Occasions differ.', 'differ', []])
  assert.deepEqual(t.marks.get(c.id), ['Material: Not set', 'Occasions: Smart'])
  assert.equal(tell('details', [a, { ...b, warmth: 3, occasions: ['work'] }]).text, 'Warmth and occasions differ.')
  assert.equal(tell('details', [a, { ...b, warmth: 3 }]).text, 'Warmth differs.')
  assert.equal(tell('details', [a, { ...b, brand: 'Uniqlo' }]).text, 'Navy Polo: no brand set.')
  assert.equal(tell('details', [{ ...a, brand: 'UNIQLO' }, { ...b, brand: 'Uniqlo ' }]).level, 'match')
})
check('two pairs, same names, same photo, and what the owner has said', () => {
  const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((x, i) => named(x, { warmth: i < 2 ? 1 : 2 }))
  let t = tell('details', [a, c, b, d])
  assert.equal(t.text, 'A and B match in every detail, and so do C and D.')
  assert.deepEqual(t.odd, [c.id, d.id])
  assert.equal(tell('details', [item('tops', 'polo', 'navy'), item('tops', 'polo', 'navy'), item('tops', 'polo', 'navy', { warmth: 3 })]).text, '2 of them match in every detail. The other one: different warmth.')
  assert.equal(tell('photo', [a, b]).text, 'Both have the same photo. Every detail matches.')
  t = tell('details', [a, b, { ...a, id: 'new', name: 'E' }], (x, y) => new Set([x.id, y.id, a.id, b.id]).size === 2)
  assert.equal(t.text, 'A and E match in every detail. B: the same details, but you marked it as different.')
})
const samples = JSON.parse(execFileSync('unzip', ['-p', 'samples/sample-wardrobe.zip', 'items.json'], { encoding: 'utf8', maxBuffer: 1e7 }))
const groups = Object.values(Object.groupBy(samples.filter((s) => s.type !== 'other'), (s) => [s.type, [...s.colours].sort(), s.pattern].join()))
for (const g of groups.filter((g) => g.length > 1)) {
  const t = tell('details', g.map((s) => ({ ...s, brand: '' })))
  assert(!/undefined|null|  /.test(t.title + t.text), t.text)
  console.log(`      ${t.level.padEnd(6)} ${t.title}: ${t.text}`)
}
console.log('ALL OK')
