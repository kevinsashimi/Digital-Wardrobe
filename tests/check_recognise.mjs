// Checks what a photo of the day is compared with, and what follows from the answer.  node tests/check_recognise.mjs
import assert from 'node:assert/strict'
import { readOwned, readWorn, similar, toCompare } from '../src/recognise.ts'

const check = (name, work) => (work(), console.log(`OK    ${name}`))
const thing = (name, category, type, colour, more = {}) => ({ name, category, type, colour, pattern: 'plain', box: [0, 0, 50, 50], ...more })
const own = (id, category, type, colour, more = {}) => ({ id, category, type, colours: colour ? [colour] : [], pattern: 'plain', deleted: null, updated: 1, pictures: [], ...more })
const ids = (l) => l.map((g) => g.id)

check('the most similar come first, and never something of another category', () => {
  const wardrobe = [own('black', 'tops', 'polo', 'black'), own('tee', 'tops', 'tshirt', 'navy'), own('navy', 'tops', 'polo', 'navy'), own('chinos', 'bottoms', 'chinos', 'navy'), own('wish', 'tops', 'polo', 'navy', { wish: 'kept' }), own('gone', 'tops', 'polo', 'navy', { deleted: 1 }), own('red', 'tops', 'blouse', 'red')]
  assert.deepEqual(ids(similar(thing('Navy polo', 'tops', 'polo', 'navy'), wardrobe)), ['navy', 'black', 'tee', 'red'])
  assert.deepEqual(ids(similar(thing('Navy polo', 'tops', 'polo', 'navy'), wardrobe, 2)), ['navy', 'black'])
  assert.deepEqual(similar(thing('Cap', 'accessories', 'hat', 'grey'), wardrobe), [])
  // A cardigan may be filed as a top or as outerwear.
  assert.deepEqual(ids(similar(thing('Grey cardigan', 'outerwear', 'cardigan', 'grey'), [own('a', 'tops', 'sweater', 'grey'), own('b', 'outerwear', 'coat', 'black')])), ['b', 'a'])
})
check('what is attached goes along, and what has nothing like it is new', () => {
  const items = [thing('Tote', 'bags', 'tote', 'red'), thing('Charm', 'accessories', 'other', 'red', { on: 0 }), thing('Cap', 'accessories', 'hat', 'grey')]
  assert.deepEqual(toCompare(items, [own('t', 'bags', 'tote', 'red')]), { rows: [{ n: 0, ids: ['t'] }], news: [2], left: [] })
  const many = Array.from({ length: 13 }, () => thing('Tee', 'tops', 'tshirt', 'navy'))
  const all = toCompare(many, [own('t', 'tops', 'tshirt', 'navy')])
  assert.deepEqual([all.rows.length, all.left], [10, [10, 11, 12]])
})
const rows = [{ n: 0, ids: ['a', 'b', 'c', 'd'] }, { n: 2, ids: ['e'] }, { n: 3, ids: ['a', 'f'] }]
check('only what the AI is sure of counts as worn', () => {
  const say = (...r) => readWorn({ rows: r }, rows)
  assert.deepEqual(say({ n: 1, is: 'B', sure: true, also: [] }, { n: 2, is: null, sure: true, also: [] }, { n: 3, is: 'B', sure: false, also: ['A'] }), { worn: ['b'], ask: [{ n: 3, ids: ['f', 'a'] }], news: [2], left: [] })
  assert.deepEqual(say({ n: 1, is: 'A', sure: true, also: ['C'] }).ask, [{ n: 0, ids: ['a', 'c'] }], 'sure, but there are others')
  assert.deepEqual(say({ n: 1, is: null, sure: false, also: ['C'] }).ask, [{ n: 0, ids: ['c'] }])
  assert.deepEqual(say({ n: 1, is: 'A', sure: false, also: ['B', 'C', 'D', 'A'] }).ask[0].ids, ['a', 'b', 'c'], 'at most three')
})
check('one thing is not worn twice, and is not offered where it cannot be', () => {
  assert.deepEqual(readWorn({ rows: [{ n: 1, is: 'A', sure: true, also: [] }, { n: 3, is: 'A', sure: true, also: [] }] }, rows), { worn: ['a'], ask: [], news: [2], left: [3] })
  assert.deepEqual(readWorn({ rows: [{ n: 3, is: 'A', sure: false, also: [] }, { n: 1, is: 'A', sure: true, also: [] }] }, rows), { worn: ['a'], ask: [], news: [2, 3], left: [] })
})
check('nonsense adds nothing', () => {
  for (const bad of [null, 'x', {}, { rows: 'x' }]) assert.equal(readWorn(bad, rows), null)
  assert.deepEqual(readWorn({ rows: [null, { n: 1, is: 'Z', sure: true }, { n: 2, is: 5, also: 'B' }, { n: 9, is: 'A' }, { n: '3', is: 'AB', also: [null, 'E'] }] }, rows), { worn: [], ask: [], news: [0, 2, 3], left: [] })
})
{
  const rows = [{ m: 5, ids: ['a', 'b'] }, { m: 6, ids: ['c'] }, { m: 7, ids: ['a'] }]
  const say = (...r) => readOwned({ rows: r }, rows)?.map((x) => [x.m, x.id])
  assert.deepEqual(say({ n: 1, is: 'b', sure: true }, { n: 2, is: 'A', sure: false }, { n: 3, is: null, sure: true }), [[5, 'b']])
  assert.deepEqual(say({ n: 1, is: 'C', sure: true }, { n: 9, is: 'A', sure: true }, null, { n: 2, is: 'AB', sure: true }), [])
  assert.equal(readOwned({}, rows), null)
  console.log('OK    only what is surely owned already is said to be')
}
console.log('ALL OK')
