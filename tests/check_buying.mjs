// Checks the advice on what to buy, without a browser.  node tests/check_buying.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { MANY, advise, basicName, goesWith, helpful, makes, oftenText } from '../src/buying.ts'
import { NOBODY } from '../src/taste.ts'
import { dateOf, dayOf, historyOf } from '../src/worn.ts'

const check = (name, work) => (work(), console.log(`OK    ${name}`))
const all = JSON.parse(execFileSync('unzip', ['-p', 'samples/sample-wardrobe.zip', 'items.json'], { encoding: 'utf8', maxBuffer: 1e7 })).map((g) => ({ ...g, brand: '', pictures: [], pending: [], edited: [], created: 1 }))
const by = (name) => all.find((g) => g.name === name) ?? assert.fail(name)
const own = ['White Oxford Shirt', 'Light Blue Oxford Shirt', 'Navy Tee', 'White Crew Tee', 'Navy Polo', 'Grey Marl Tee', 'Navy Crew Sweater', 'Indigo Jeans', 'Black Jeans', 'Beige Chinos', 'Navy Chinos', 'Khaki Shorts', 'White Leather Trainers', 'Brown Penny Loafers', 'Black Oxfords', 'Navy Blazer', 'Brown Leather Belt'].map(by)
const T = '2026-12-31'
const none = historyOf([], T)
const me = (more) => ({ ...NOBODY, ...more })
const about = (g, { from = own, h = none, p = NOBODY } = {}) => advise({ ...g, id: 'new' }, from, h, p)

check('welcomes what is new and goes with a lot', () => {
  const a = about(by('White Polo'))
  assert.deepEqual([a.level, a.like, a.monthly], ['yes', [], null])
  assert(a.goes.with >= 5 && a.goes.of === 8 && a.goes.kind === 'bottoms and shoes' && a.goes.outfits >= a.goes.with / 2, JSON.stringify(a.goes))
})
check('points at what is there already', () => {
  const a = about(by('Navy Tee'))
  assert.deepEqual([a.level, a.like.map((g) => g.name), a.why], ['no', ['Navy Tee'], 'You already have something very like it.'])
  // The same shirt in another cloth is close, but not the same.
  const linen = about(by('White Linen Shirt'))
  assert.deepEqual([linen.level, linen.like.map((g) => g.name)], ['maybe', ['White Oxford Shirt']])
  assert.equal(about(by('Breton Striped Tee')).like.length, 0, 'a striped one is something else')
  assert.equal(about({ ...by('Navy Tee'), colours: [] }).like.length, 0)
  assert.equal(about(by('Navy Tee'), { from: [...own, { ...by('Navy Tee'), id: 'twin' }] }).why, 'You already have 2 very like it.')
})
check('has doubts about what goes with little', () => {
  const a = about(by('Brown Brogues'), { from: ['Navy Tee', 'White Crew Tee', 'Grey Marl Tee', 'Black Hoodie', 'Grey Joggers', 'Khaki Shorts', 'Black Joggers', 'Indigo Jeans'].map(by) })
  assert.equal(a.level, 'maybe')
  assert(a.goes.with < 4)
})
check('does not judge from a few items, or what is no part of an outfit', () => {
  assert.equal(about(by('White Polo'), { from: own.slice(0, 3) }).level, 'early')
  const kind = (name, from = all) => about(by(name), { from }).goes.kind
  assert.deepEqual([kind('Indigo Jeans'), kind('Red Wrap Dress'), kind('Red High-tops'), kind('Camel Wool Coat', own)], ['tops and shoes', 'shoes', 'tops, bottoms and one-pieces', 'tops and bottoms'])
  assert.equal(about(by('White Polo'), { from: [] }).level, 'early')
  assert.equal(about(by('Navy Tee'), { from: own.slice(0, 3) }).level, 'no', 'a double can be told at once')
  const wallet = about(by('Brown Wallet'))
  assert.deepEqual([wallet.level, wallet.goes, wallet.why], ['yes', null, 'You have nothing like it yet.'])
})
check('listens to the profile', () => {
  const polo = by('White Polo')
  assert.deepEqual(about(polo, { p: me({ avoid: ['white'] }) }).mine, [{ good: false, text: 'You avoid white' }])
  assert.equal(about(polo, { p: me({ avoid: ['white'] }) }).level, 'no')
  assert.equal(about(polo, { p: me({ never: ['polo'] }) }).level, 'no')
  assert.deepEqual(about(polo, { p: me({ love: ['white'] }) }).mine, [{ good: true, text: 'In white, which you like' }])
  const coat = about(by('Camel Wool Coat'), { p: me({ climate: 'hot' }) })
  assert.deepEqual([coat.level, coat.why], ['maybe', 'You would rarely need something this warm.'])
  // What is never suggested does not count as something to wear it with.
  assert(about(polo, { p: me({ never: ['jeans', 'shorts'] }) }).goes.of < about(polo).goes.of)
})
check('does not count warm items where it is always hot', () => {
  const linen = { ...by('Beige Linen Trousers'), id: 'x', type: 'casualpants', colours: ['grey'] }
  const at = (climate) => about(linen, { from: all, p: me({ climate }) }).goes
  const [any, hot, mild] = [at(null), at('hot'), at('mild')]
  assert(hot.with < any.with && hot.outfits < any.outfits, `${hot.with} ${any.with}`)
  assert.deepEqual(mild, any)
  const cool = all.filter((g) => !(['tops', 'bottoms', 'onepieces'].includes(g.category) && (g.warmth === 3 || ['sweater', 'hoodie'].includes(g.type))))
  assert.deepEqual(hot, goesWith(linen, cool), 'shoes still count, whatever their warmth')
})
check('knows from the diary how often such things are worn', () => {
  const back = (n) => dayOf(new Date(dateOf(T).getTime() - n * 86_400_000))
  const wear = (ago, name) => ({ id: `${ago}${name}`, day: back(ago), items: [by(name).id], name: '', created: 1, updated: 1, deleted: null })
  const h = historyOf([wear(60, 'Navy Tee'), wear(40, 'Navy Tee'), wear(20, 'White Crew Tee'), wear(3, 'Navy Tee'), wear(2, 'Grey Marl Tee'), wear(1, 'White Crew Tee')], T)
  const a = about(by('Olive Pocket Tee'), { h })
  assert.equal(a.monthly, 1, 'six times in 60 days, by three T-shirts')
  assert.equal(about(by('Red High-tops'), { h }).monthly, 0)
  assert.equal(about(by('Straw Hat'), { h }).monthly, null, 'nothing to compare it with')
  assert.equal(about(by('Olive Pocket Tee'), { h: historyOf([wear(10, 'Navy Tee')], T) }).monthly, null, 'too early')
  assert.deepEqual(about(by('Navy Tee'), { h, from: [...own, { ...by('Navy Tee'), id: 'other' }] }).like.map((g) => g.id), [by('Navy Tee').id, 'other'])
})
check('says how many and how often in words', () => {
  assert.deepEqual([makes(1), makes(12), makes(MANY + 1)], ['1 new outfit', '12 new outfits', 'more than 50 new outfits'])
  assert.deepEqual([0.2, 1, 5.6].map(oftenText), ['less than once a month', 'once a month', '6 times a month'])
})
check('names basics that would help, and none that are there, wished for or avoided', () => {
  const list = helpful(own, [], NOBODY)
  console.log('      ' + list.map((x) => `${basicName(x.basic)} ${x.goes.with}/${x.goes.of}`).join(' | '))
  assert(list.length >= 2)
  assert.equal(new Set(list.map((x) => x.basic.category)).size, list.length, 'each for another place')
  const first = list[0].basic
  const wished = { ...by('White Polo'), id: 'w', category: first.category, type: first.type, colours: [first.colour], material: null }
  assert(!helpful(own, [wished], NOBODY).some((x) => basicName(x.basic) === basicName(first)))
  assert(!helpful(own, [], me({ avoid: [first.colour] })).some((x) => x.basic.colour === first.colour))
  assert(!helpful(own, [], me({ climate: 'hot' }), 9).some((x) => ['sweater', 'jacket', 'blazer'].includes(x.basic.type)))
  assert(!helpful(own, [], me({ gender: 'male' }), 9).some((x) => x.basic.type === 'skirt'))
  assert.deepEqual(helpful(own.slice(0, 3), [], NOBODY), [])
  assert.deepEqual(helpful([], [], NOBODY), [])
})
check('stays quick with a full wardrobe', () => {
  const many = [...all, ...all.map((g) => ({ ...g, id: `${g.id}b` }))]
  goesWith(by('Black Trainers'), many)
  let began = performance.now()
  const g = goesWith(by('Black Trainers'), many)
  const one = performance.now() - began
  began = performance.now()
  helpful(own.concat(all), [], NOBODY)
  const basics = performance.now() - began
  assert(one < 200 && basics < 900 && g.outfits > MANY, `${one} ${basics}`)
  console.log(`      ${many.length} items: ${Math.round(one)} ms, basics for ${own.length + all.length}: ${Math.round(basics)} ms`)
})
console.log('ALL OK')
