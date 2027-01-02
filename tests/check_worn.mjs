// Checks the diary's rules and the occasions of outfits, without a browser.  node tests/check_worn.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { labelName, labelOfEvent, readLabels, toLabel, usedLabels } from '../src/labels.ts'
import { freshIdeas, key, newName, slotOf } from '../src/match.ts'
import { findsWorn } from '../src/search.ts'
import { byWear, dateOf, dayName, dayOf, daysBetween, historyOf, inMonth, isDay, likely, longAgo, notWornLately, onDay, reminder, tale, whileFor, wornMost } from '../src/worn.ts'
import { addedAt } from '../src/worn.ts'

const check = (name, work) => (work(), console.log(`OK    ${name}`))
const T = '2026-12-31'
const back = (n, from = T) => dayOf(new Date(dateOf(from).getTime() - n * 86_400_000))
let n = 0
const wear = (ago, items, more = {}) => ({ id: `w${n++}`, day: back(ago), items, name: '', created: n, updated: n, deleted: null, ...more })

check('knows its days, also around summer time and the new year', () => {
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2)
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1)
  assert(isDay('2028-02-29') && !isDay('2026-02-29') && !isDay('2026-1-1') && !isDay(5) && !isDay('2026-13-01'))
  assert.deepEqual([0, 1, 3].map((x) => dayName(back(x), T)), ['Today', 'Yesterday', 'Monday 28 December'])
  assert.equal(dayName('2025-12-30', T), 'Tuesday 30 December 2025')
  assert.deepEqual([0, 1, 95].map((x) => onDay(back(x), T)), ['today', 'yesterday', 'on 27 September'])
})
check('counts days, not entries, and leaves out what was deleted', () => {
  const h = historyOf([wear(0, ['a', 'b']), wear(0, ['a', 'c']), wear(5, ['b', 'a']), wear(9, ['a'], { deleted: 1 }), wear(2, ['c'])], T)
  assert.deepEqual([h.item('a'), h.item('c'), h.item('x')], [{ count: 2, last: T }, { count: 2, last: T }, { count: 0, last: null }])
  assert.deepEqual(h.outfit(['b', 'a']), { count: 2, last: T })
  assert.equal(h.outfit(['c']).count, 0, 'one item is not an outfit')
  assert.equal(h.kept, 5)
  assert.deepEqual([tale(h.item('a'), T), tale(h.item('x'), T), tale({ count: 1, last: back(1) }, T), tale({ count: 8, last: '2026-12-12' }, T)], ['Worn twice, last today', 'Not worn yet', 'Worn once, last yesterday', 'Worn 8 times, last on 12 December'])
})
const old = Date.now() - 400 * 86_400_000
const all = JSON.parse(execFileSync('unzip', ['-p', 'samples/sample-wardrobe.zip', 'items.json'], { encoding: 'utf8', maxBuffer: 1e7 })).map((g) => ({ ...g, brand: '', pictures: [], pending: [], edited: [], created: old }))
const by = (name) => all.find((g) => g.name === name)
const idOf = (o) => key(o.items.map((g) => g.id))
check('suggests other outfits than those worn lately, and rests what may be in the wash', () => {
  const none = freshIdeas(all, { seed: 7, shown: [] })
  const h = historyOf(none.map((o, i) => wear(i, o.items.map((g) => g.id))), T)
  const next = Array.from({ length: 25 }, (_, seed) => freshIdeas(all, { seed, shown: [], tilt: byWear(h) })).flat()
  const worn = new Set(none.map(idOf))
  assert(!next.some((o) => worn.has(idOf(o))), 'not the same outfit')
  const tops = none.slice(0, 3).flatMap((o) => o.items.filter((g) => ['top', 'piece'].includes(slotOf(g)))).map((g) => g.id)
  const often = (list) => list.filter((o) => o.items.some((g) => tops.includes(g.id))).length
  const before = Array.from({ length: 25 }, (_, seed) => freshIdeas(all, { seed, shown: [] })).flat()
  assert(often(next) < often(before) / 2, `${often(next)} instead of ${often(before)}`)
  // In a small wardrobe there is still something every day.
  const few = ['Navy Tee', 'White Oxford Shirt', 'Beige Chinos', 'White Leather Trainers'].map(by)
  const h2 = historyOf([wear(0, few.filter((g) => g.name !== 'Navy Tee').map((g) => g.id)), wear(1, few.filter((g) => g.name !== 'White Oxford Shirt').map((g) => g.id))], T)
  assert(freshIdeas(few, { seed: 1, shown: [], tilt: byWear(h2) }).length > 0)
})
check('brings back what was left for long, once it can know', () => {
  const g = by('Burgundy Cable Knit')
  const kept = (days) => historyOf([wear(days, ['other', 'x']), wear(Math.min(days, 70), [g.id, 'y'])], T)
  const more = byWear(kept(70))([g]) - byWear(historyOf([], T))([g])
  assert(more > 0)
  assert.equal(byWear(historyOf([wear(20, ['z'])], T))([g]), 0, 'not after 20 days of keeping it')
  assert.match(reminder([g], kept(70)), /^You last wore the Burgundy Cable Knit on 22 October\.$/)
  assert.equal(reminder([g], historyOf([wear(3, [g.id])], T)), null)
})
check('says what is worn most and not for a while, but only once the diary goes back far enough', () => {
  const [a, b, c] = [by('Navy Tee'), by('Beige Chinos'), by('Navy Polo')]
  const list = [wear(100, [a.id, b.id]), wear(3, [a.id, b.id]), wear(1, [b.id])]
  const h = historyOf(list, T)
  assert.deepEqual(wornMost(all, h).map((g) => g.name), ['Beige Chinos', 'Navy Tee'])
  assert(notWornLately(c, h, 90) && !notWornLately(a, h, 90) && !notWornLately({ ...c, created: Date.now() }, h, 90), 'something new is not forgotten')
  assert.equal(longAgo(all, historyOf(list.slice(1), T)).length, 0)
  assert.equal(longAgo(all, h).length, 12)
  assert.equal(inMonth(all, h), 2)
})
check('takes fewer days for a while when there are fewer clothes', () => {
  const clothes = all.filter((g) => g.category !== 'accessories')
  const many = (n) => clothes.slice(0, n)
  assert.deepEqual([0, 10, 30, 60, 100, 150].map((n) => whileFor(many(n))), [30, 30, 30, 45, 65, 90])
  assert.equal(whileFor(all), 90)
  assert.equal(whileFor([...many(60), ...all.filter((g) => g.category === 'accessories')]), 45, 'accessories do not count')
  // The same diary of 50 days is enough for 60 items, but not for all of them.
  const few = many(60)
  const h = historyOf([wear(50, [few[0].id]), wear(46, [few[1].id]), wear(44, [few[2].id])], T)
  assert.equal(longAgo(all, h).length, 0)
  assert(longAgo(few, h, 99).some((g) => g.id === few[1].id) && !longAgo(few, h, 99).some((g) => g.id === few[2].id))
})
check('gives clothes of every kind another go, the longest unworn of each first', () => {
  const slot = (g) => g.category
  const worn = historyOf([wear(200, [by('Navy Tee').id, by('Beige Chinos').id])], T)
  const first = longAgo(all, worn, 7)
  assert.equal(new Set(first.map(slot)).size, 7, first.map((g) => g.name).join(', '))
  assert.equal(longAgo(all, worn, 999).length, all.length, 'none is missing or there twice')
  assert.equal(new Set(longAgo(all, worn, 999)).size, all.length)
  // Among tops that were all worn, the one left alone for longest leads, whatever else there is.
  const [a, b, c] = [by('Navy Tee'), by('Navy Polo'), by('Black Trainers')]
  const few = [a, b, c]
  assert.deepEqual(longAgo(few, historyOf([wear(80, [a.id]), wear(120, [b.id]), wear(60, [c.id])], T)).map((g) => g.name), ['Navy Polo', 'Black Trainers', 'Navy Tee'])
  // Another day, another choice among those never worn
  const names = (ago) => longAgo(all, historyOf([wear(200, [a.id])], back(ago)), 7).map((g) => g.id).join()
  assert.notEqual(names(0), names(1))
})
check('offers for a past day what was probably worn then', () => {
  const made = (id, items, ago, favourite = false) => ({ id, items, favourite, created: dateOf(back(ago)).getTime() })
  const outfits = [made('late', ['l', 'm'], 2, true), made('new', ['n', 'm'], 40), made('old', ['o', 'm'], 50), made('loved', ['v', 'm'], 60, true), made('often', ['a', 'b'], 90), made('near', ['c', 'd'], 90)]
  const worn = [wear(30, ['b', 'a']), wear(50, ['a', 'b']), wear(25, ['n', 'm'], { deleted: 1 }), wear(13, ['c', 'd']), wear(40, ['c', 'd']), wear(60, ['c', 'd'])]
  const on = (ago) => likely(outfits, worn, back(ago)).map((o) => o.id)
  assert.deepEqual(on(10), ['often', 'loved', 'new', 'old', 'late', 'near'], 'worn three days before it')
  assert.deepEqual(on(16).at(-1), 'near', 'and three days after it')
  assert.equal(on(9)[0], 'near', 'four days are far enough')
  assert.deepEqual(on(1).slice(0, 4), ['near', 'often', 'late', 'loved'], 'recent days count from the chosen day, not from today')
  assert.deepEqual(likely([], worn, T), [])
})
check('finds the days with an item, an outfit, or several items together', () => {
  const byId = new Map(all.map((g) => [g.id, g]))
  const ids = (...names) => names.map((n) => by(n).id)
  const worn = [wear(1, ids('Navy Polo', 'Beige Chinos'), { name: 'Monday Meeting' }), wear(2, ids('Navy Tee', 'Indigo Jeans')), wear(3, ['gone', ...ids('Navy Polo')]), wear(4, ids('White Oxford Shirt', 'Beige Chinos'))]
  const find = (typed, only) => findsWorn(typed, worn, byId, only)
  const days = (typed, only) => find(typed, only).days.map((w) => daysBetween(w.day, T))
  assert.deepEqual(days('navy polo'), [1, 3], 'one item has to be both')
  assert.deepEqual(days('meeting'), [1], 'by the name of the outfit')
  assert.deepEqual(days('polo chinos'), [1], 'two items together')
  assert.deepEqual([...find('polo chinos').marked].sort(), ids('Navy Polo', 'Beige Chinos').sort())
  assert.deepEqual(days('navy', by('Navy Tee').id), [2], 'narrowed down to one')
  assert.deepEqual(days('polo', by('Navy Tee').id), [1, 3], 'but only to one that was found')
  assert.deepEqual([find('xylophone').items.length, days('xylophone')], [0, []])
  assert(find('gloves').items.length && !days('gloves').length, 'there, but not worn yet')
})
check('knows occasions, whatever the capitals', () => {
  assert.deepEqual(['party', ' PARTY ', 'work', 'church', 'date with  mum', '', '花园'].map((t) => toLabel(t)), ['party', 'party', 'work', 'Church', 'Date With Mum', null, '花园'])
  assert.equal(toLabel('CHURCH', ['Church']), 'Church')
  assert.deepEqual(['party', 'Church', 'work'].map(labelName), ['Party', 'Church', 'Work'])
  assert.deepEqual([labelOfEvent('office'), labelOfEvent('outdoors'), labelOfEvent('wedding'), labelOfEvent('beach')], ['work', 'outdoor', 'wedding', 'beach'])
  assert.deepEqual(readLabels(['work', 'Church', 5, null, 'church', 'Church', '']), ['work', 'Church'])
  assert.deepEqual(readLabels('x'), [])
  assert.deepEqual(usedLabels([{ occasions: ['work', 'Church'] }, { occasions: ['work'] }, { occasions: ['casual'] }]), [['work', 2], ['casual', 1], ['Church', 1]])
  assert(newName(['party'], [], () => 0) === 'Party People' && /^Outfit 1$/.test(newName(['Church'], [])))
})
{
  const at = (...d) => new Date(...d).getTime()
  const now = at(2027, 0, 2, 11, 57)
  assert.deepEqual([at(2027, 0, 2, 10, 53), at(2027, 0, 1, 18, 5), at(2026, 11, 28, 9, 5)].map((t) => addedAt(t, now)), ['Today, 10:53', 'Yesterday, 18:05', '28 December 2026, 9:05'])
  console.log('OK    says when photos were added')
}
console.log('ALL OK')
