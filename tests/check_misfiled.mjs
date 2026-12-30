// Checks which names do not fit their category, without a browser.  node tests/check_misfiled.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { misfiled } from '../src/misfiled.ts'
import { TYPES } from '../src/model.ts'

const at = (name, category, more = {}) => misfiled({ name, category, deleted: null, ...more })
for (const [name, category, to, type] of [
  ['Navy Sports Shirt', 'bottoms', 'tops'], ['navy t-shirt', 'bottoms', 'tops', 'tshirt'], ['Grey T Shirts', 'shoes', 'tops', 'tshirt'], ['Blue Jeans', 'tops', 'bottoms', 'jeans'],
  ['Denim Shirt Dress', 'tops', 'onepieces', 'dress'], ['Black Dress Shoes', 'onepieces', 'shoes'], ['Dress with Belt', 'accessories', 'onepieces', 'dress'], ['White High-Tops', 'tops', 'shoes', 'trainers'],
  ['Belt Bag', 'accessories', 'bags'], ['Leather Watch', 'bags', 'accessories', 'watch'], ['Wool Coat', 'tops', 'outerwear', 'coat'],
]) assert.deepEqual(at(name, category), { category: to, type }, name)
for (const [name, category] of [
  ['Navy Sports Shirt', 'tops'], ['', 'bottoms'], ['Gift from Mum', 'bottoms'], ['Uniqlo U', 'tops'], ['Dress Shirt', 'tops'], ['Grey Cardigan', 'tops'], ['Grey Cardigan', 'outerwear'], ['Down Vest', 'outerwear'],
  ['Swim Shorts', 'onepieces'], ['White High-tops', 'shoes'], ['Tank Top', 'tops'], ['Navy Shirt', null], ['Hatfield Special', 'shoes'], ['Tie Dye Tee', 'tops'],
]) assert.equal(at(name, category), null, `${name} in ${category}`)
assert.equal(at('Navy Shirt', 'bottoms', { rightly: 'bottoms' }), null, 'the owner said it is right')
assert(at('Navy Shirt', 'shoes', { rightly: 'bottoms' }), 'but not everywhere')
assert.equal(at('Navy Shirt', 'bottoms', { deleted: 5 }), null)
const samples = JSON.parse(execFileSync('unzip', ['-p', 'samples/sample-wardrobe.zip', 'items.json'], { encoding: 'utf8', maxBuffer: 1e7 }))
assert.deepEqual(samples.filter((g) => misfiled(g)).map((g) => g.name), [])
for (const g of samples) {
  const to = misfiled({ ...g, category: g.category === 'bags' ? 'shoes' : 'bags' })
  if (to) assert(to.category === g.category && (!to.type || TYPES[to.category][to.type]), g.name)
}
console.log('ALL OK')
