// Checks the rules for planning a trip without a browser.  node tests/check_trips.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { slotOf } from '../src/match.ts'
import { NOBODY, tasteOf } from '../src/taste.ts'
import { ACTS, ACT_NAMES, actsOfDays, daysOfTrip, ideasFor, moveLooks, nextAct, packing, planAll, spanOf } from '../src/trips.ts'

const all = JSON.parse(execFileSync('unzip', ['-p', 'samples/sample-wardrobe.zip', 'items.json'], { encoding: 'utf8', maxBuffer: 1e7 })).map((g) => ({ ...g, brand: '', pictures: [], pending: [], edited: [], created: 1 }))
const by = new Map(all.map((g) => [g.id, g]))
const taste = tasteOf(NOBODY, { event: true })
const trip = (more) => ({ id: 't', name: '', from: '2027-01-07', to: '2027-01-11', sky: 'hot', rain: false, acts: ['sightseeing', 'beach', 'hiking', 'dinner'], looks: [], packed: [], others: [], created: 1, updated: 1, deleted: null, ...more })
const itemsOf = (l) => l.items.map((id) => by.get(id))
const types = (l) => itemsOf(l).map((g) => g.type)
let count = 0
const check = (name, work) => (work(), count++, console.log(`OK    ${name}`))

check('the first and last day are for the journey, and dinner comes on top of a day', () => {
  assert.deepEqual([...actsOfDays(trip()).entries()], [
    ['2027-01-07', ['travel']],
    ['2027-01-08', ['sightseeing', 'dinner']],
    ['2027-01-09', ['beach']],
    ['2027-01-10', ['hiking']],
    ['2027-01-11', ['travel']],
  ])
  assert.deepEqual([...actsOfDays(trip({ to: '2027-01-07', acts: ['dinner', 'work'] })).values()], [['work', 'dinner']])
  assert.deepEqual([...actsOfDays(trip({ to: '2027-01-08', acts: ['dinner'] })).values()], [['travel', 'dinner'], ['travel']])
  assert.deepEqual([...actsOfDays(trip({ acts: [] })).values()].flat(), ['travel', 'sightseeing', 'sightseeing', 'sightseeing', 'travel'])
  // Several evenings are on different days as long as there are enough.
  const evenings = [...actsOfDays(trip({ acts: ['dinner', 'nightout', 'celebration'] })).values()]
  assert.equal(Math.max(...evenings.map((a) => a.length)), 2)
})
check('knows what the next outfit of a day is for', () => {
  const t = trip()
  assert.equal(nextAct(t, '2027-01-08'), 'sightseeing')
  const look = (act) => ({ id: act ?? 'x', day: '2027-01-08', items: ['a', 'b'], act })
  assert.equal(nextAct({ ...t, looks: [look('sightseeing')] }, '2027-01-08'), 'dinner')
  assert.equal(nextAct({ ...t, looks: [look('sightseeing'), look('dinner')] }, '2027-01-08'), null)
})
check('writes dates as people do, also over months and years, and when the clocks change', () => {
  const span = (from, to, today = '2027-01-01') => spanOf({ from, to }, today)
  assert.equal(span('2027-01-07', '2027-01-11'), '7 to 11 January')
  assert.equal(span('2027-01-07', '2027-01-07'), '7 January')
  assert.equal(span('2027-01-30', '2027-02-03'), '30 Jan to 3 Feb')
  assert.equal(span('2026-12-30', '2027-01-03', '2026-12-01'), '30 Dec 2026 to 3 Jan 2027')
  assert.equal(span('2028-01-07', '2028-01-11'), '7 to 11 January 2028')
  assert.equal(daysOfTrip({ from: '2027-03-26', to: '2027-03-30' }).join(), '2027-03-26,2027-03-27,2027-03-28,2027-03-29,2027-03-30')
  assert.equal(daysOfTrip({ from: '2028-02-28', to: '2028-03-01' }).length, 3)
})
check('other dates: outfits keep their date where old and new overlap, and their place otherwise', () => {
  const t = trip({ looks: [{ id: 'a', day: '2027-01-07', items: [], act: null }, { id: 'b', day: '2027-01-10', items: [], act: null }] })
  const days = (from, to) => (({ looks, lost }) => [looks.map((l) => l.id + l.day.slice(5)).join(), lost])(moveLooks(t, from, to))
  assert.deepEqual(days('2027-01-06', '2027-01-12'), ['a01-07,b01-10', 0])
  assert.deepEqual(days('2027-01-08', '2027-01-11'), ['b01-10', 1])
  assert.deepEqual(days('2027-02-01', '2027-02-05'), ['a02-01,b02-04', 0])
  assert.deepEqual(days('2027-02-01', '2027-02-02'), ['a02-01', 1])
})
for (const [sky, acts] of [['hot', ['sightseeing', 'beach', 'hiking', 'dinner']], ['cold', ['work', 'sport', 'nightout']]])
  check(`plans all days of a ${sky} trip, with a small bag and nothing out of place`, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = trip({ sky, acts })
      const looks = planAll(t, all, taste, seed * 977)
      assert.equal(looks.length, [...actsOfDays(t).values()].flat().length)
      const tops = looks.flatMap((l) => itemsOf(l).filter((g) => ['top', 'piece'].includes(slotOf(g))).map((g) => g.id))
      assert.equal(new Set(tops).size, tops.length, 'a top is worn once')
      const worn = looks.flatMap((l) => l.items)
      assert(new Set(worn).size < worn.length * 0.8, `${new Set(worn).size} of ${worn.length}`)
      for (const l of looks) {
        const has = (...x) => types(l).some((y) => x.includes(y))
        if (l.act === 'beach') assert(!has('boots', 'belt', 'jeans', 'heels', 'dressshoes', 'trousers'), `beach: ${types(l)}`)
        if (l.act === 'sport') assert(!has('jeans', 'heels', 'belt', 'sandals', 'dressshoes', 'skirt', 'blazer'), `sport: ${types(l)}`)
        if (l.act === 'hiking') assert(!has('heels', 'dressshoes', 'skirt', 'dress', 'blazer', 'trousers'), `hiking: ${types(l)}`)
        if (sky === 'hot') assert(!has('coat', 'boots', 'gloves', 'sweater'), `hot: ${types(l)}`)
        if (sky === 'cold') assert(itemsOf(l).some((g) => slotOf(g) === 'outer') && !has('shorts', 'sandals'), `cold: ${types(l)}`)
      }
      // Days that are planned already stay as they are.
      const rest = planAll({ ...t, looks: looks.slice(0, 2).map((l, i) => ({ ...l, id: `${i}` })) }, all, taste, seed)
      assert(!rest.some((l) => looks.slice(0, 2).some((x) => x.day === l.day)))
    }
  })
check('has an idea for everything in any weather, and none for a place of worship shows too much', () => {
  for (const act of ACT_NAMES)
    for (const sky of ['hot', 'warm', 'cool', 'cold']) {
      const [idea] = ideasFor(trip({ sky }), act, all, taste, { seed: 5 })
      assert(idea, `${act} ${sky}`)
      assert(idea.why && !/undefined/.test(idea.why))
      if (act === 'worship') assert(!idea.items.some((g) => ['shorts', 'tanktop', 'swimsuit'].includes(g.type)))
      assert(ACTS[act].saved)
    }
})
check('packs each item once, with its days, and counts what is in the bag', () => {
  const [a, b, c] = [all.find((g) => slotOf(g) === 'top'), all.find((g) => slotOf(g) === 'bottom'), all.find((g) => slotOf(g) === 'shoes')].map((g) => g.id)
  const t = trip({
    looks: [{ id: '2', day: '2027-01-09', items: [a, c], act: null }, { id: '1', day: '2027-01-08', items: [a, b, 'gone'], act: null }, { id: '3', day: '2027-01-08', items: [b], act: null }],
    packed: [a, 'gone', 'no longer planned'],
    others: [{ name: 'Passport', packed: true }, { name: 'Charger', packed: false }],
  })
  const p = packing(t, all)
  assert.deepEqual(p.clothes.map(({ g, days }) => [g.id, days.map((d) => d.slice(8)).join()]), [[a, '08,09'], [b, '08'], [c, '09']])
  assert.deepEqual([p.inBag, p.done, p.of], [1, 2, 5])
})
console.log(`${count} checks\nALL OK`)
