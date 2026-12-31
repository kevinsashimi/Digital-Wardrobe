// Checks what the profile does to suggestions, without a browser.  node tests/check_taste.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { planOutfits } from '../src/events.ts'
import { bold, dice, dress, is, others, slotOf, suggest } from '../src/match.ts'
import { COLOURS } from '../src/model.ts'
import { CLIMATES, FEELS, LIKES, NOBODY, STYLES, TYPE_NAMES, WORK, aboutText, guides, isStyle, readProfile, summary, tasteOf, told, tooStrict, typesOf } from '../src/taste.ts'
import { lineOf, wishText } from '../src/wish.ts'

const check = (name, work) => (work(), console.log(`OK    ${name}`))
const all = JSON.parse(execFileSync('unzip', ['-p', 'samples/sample-wardrobe.zip', 'items.json'], { encoding: 'utf8', maxBuffer: 1e7 })).map((g) => ({ ...g, brand: '', pictures: [], pending: [], edited: [], created: 1 }))
const me = (more) => ({ ...NOBODY, ...more })
const ideas = (p, more = {}, seeds = 12, from = all) => {
  const t = tasteOf(p, more)
  return Array.from({ length: seeds }, (_, seed) => suggest(from, { seed, occasion: more.occasion, tilt: t.rate, allow: t.allow })).flat()
}
const big = (o) => o.items.filter((g) => ['top', 'bottom', 'piece', 'outer'].includes(slotOf(g)))
const share = (list, test) => list.filter(test).length / list.length
const outer = (o) => o.items.some((g) => slotOf(g) === 'outer')
const level = (list) => list.reduce((n, o) => n + big(o).reduce((a, g) => a + dress(g), 0) / big(o).length, 0) / list.length

check('changes nothing without a profile, or with a name and a gender alone', () => {
  const plain = suggest(all, { seed: 3 }).map((o) => o.items.map((g) => g.id))
  for (const p of [null, NOBODY, me({ name: 'Kim', gender: 'female' })]) {
    const t = tasteOf(p)
    assert.deepEqual(suggest(all, { seed: 3, tilt: t.rate, allow: t.allow }).map((o) => o.items.map((g) => g.id)), plain)
  }
  assert(!guides(me({ name: 'Kim', gender: 'male', work: 'casual' })) && guides(me({ feel: 'warm' })))
})
check('never suggests what is left out, but leaves it to the owner', () => {
  const p = me({ never: ['shorts', 'belt', 'gilet'], avoid: ['black', 'pink'] })
  const list = ideas(p)
  assert(list.length > 50)
  assert(!list.some((o) => o.items.some((g) => ['shorts', 'belt', 'gilet'].includes(g.type) || g.colours.includes('black') || g.colours.includes('pink'))))
  const shorts = all.find((g) => g.type === 'shorts')
  const t = tasteOf(p)
  const with1 = suggest(all, { around: shorts, seed: 1, tilt: t.rate, allow: t.allow })
  assert(with1.length === 5 && with1.every((o) => o.items.includes(shorts)), 'an item the owner opens stays')
  const o = with1[0]
  const next = others(all, o.items, shorts, undefined, t)
  assert.equal(next.length, all.filter((g) => slotOf(g) === 'bottom').length - 1, 'everything can still be chosen')
  const first = next.findIndex((g) => !t.allow(g))
  assert(first > 5 && next.slice(first).every((g) => !t.allow(g)), 'what is left out comes last')
})
check('fits the climate, and whether someone is easily cold', () => {
  const hot = ideas(me({ climate: 'hot' }))
  assert(share(ideas(NOBODY), outer) > 0.3)
  assert.equal(share(hot, outer), 0)
  assert(!hot.some((o) => o.items.some((g) => is(g, 'sweater', 'hoodie', 'gloves'))))
  assert(!ideas(me({ climate: 'mild' })).some((o) => o.items.some((g) => is(g, 'coat'))))
  const layer = (o) => outer(o) || o.items.some((g) => is(g, 'sweater', 'hoodie'))
  const [cold, any, warm] = [me({ feel: 'cold' }), NOBODY, me({ feel: 'warm' })].map((p) => share(ideas(p), layer))
  assert(cold > any + 0.15 && warm < any - 0.15, `${cold} ${any} ${warm}`)
  const legs = (o) => o.items.some((g) => is(g, 'shorts', 'skirt', 'dress'))
  assert(share(ideas(me({ climate: 'hot', feel: 'cold' })), legs) < 0.1)
  assert(share(ideas(me({ climate: 'hot', occasion: 'formal' }), { occasion: 'formal' }), (o) => o.items.length > 1) === 1, 'still dressed for a formal day')
})
check('fits the style, and shows each of several', () => {
  const at = Object.fromEntries(['relaxed', 'classic', 'smart', 'sporty'].map((s) => [s, level(ideas(me({ styles: [s] })))]))
  assert(at.sporty < at.relaxed && at.relaxed < at.classic && at.classic < at.smart, JSON.stringify(at))
  for (const s of Object.keys(STYLES)) {
    const n = share(ideas(me({ styles: [s] })), (o) => isStyle(s, o.items))
    assert(n > (s === 'sporty' ? 0.6 : 0.85), `${s}: ${n}`)
  }
  const both = ideas(me({ styles: ['relaxed', 'smart'] }))
  const [r, s] = ['relaxed', 'smart'].map((x) => share(both, (o) => isStyle(x, o.items)))
  assert(r > 0.2 && s > 0.2 && r + s > 0.85, `${r} ${s}`)
  // Enough of a choice is left
  assert(new Set(ideas(me({ styles: ['minimal'], climate: 'hot' })).flatMap((o) => o.items.map((g) => g.id))).size > 40)
})
check('fits patterns, colours and the dress code at work', () => {
  const prints = (o) => big(o).some(bold)
  assert.equal(share(ideas(me({ patterns: 'plain' })), prints), 0)
  const [few, love] = ['few', 'love'].map((patterns) => share(ideas(me({ patterns })), prints))
  assert(few > 0.15 && few < 0.75 && love > 0.9, `${few} ${love}`)
  const green = (o) => big(o).some((g) => g.colours.includes('green'))
  const liked = share(ideas(me({ love: ['green'] })), green)
  assert(liked > share(ideas(NOBODY), green) + 0.15 && liked < 0.9, `more often, not always: ${liked}`)
  const work = Object.fromEntries(Object.keys(WORK).map((w) => [w, level(ideas(me({ work: w }), { occasion: 'work' }))]))
  assert(work.casual < work.smartcasual && work.smartcasual < work.business && work.business <= work.formal + 0.05, JSON.stringify(work))
  const office = (w) => level(Array.from({ length: 8 }, (_, seed) => planOutfits(all, { event: 'office', sky: 'warm', rain: false, inside: true, work: w }, { seed })).flat())
  assert(office('casual') < office('business') - 0.4, `${office('casual')} ${office('business')}`)
})
check('lets an event and the weather come first', () => {
  const p = me({ climate: 'hot', styles: ['relaxed'], never: ['tie'] })
  const t = tasteOf(p, { event: true })
  const plan = { event: 'wedding', sky: 'cold', rain: false, inside: false }
  const made = Array.from({ length: 8 }, (_, seed) => planOutfits(all, plan, { seed, tilt: t.rate, allow: t.allow })).flat()
  assert.equal(share(made, outer), 1, 'cold was chosen, so there is a coat')
  assert(level(made) > 2.2, `dressy enough: ${level(made)}`)
  assert(!made.some((o) => o.items.some((g) => g.type === 'tie')))
})
check('says when the profile leaves out too much', () => {
  const small = ['White Oxford Shirt', 'Beige Chinos', 'Brown Penny Loafers', 'Navy Polo'].map((n) => all.find((g) => g.name === n))
  const no = (never) => tasteOf(me({ never }))
  const run = (t) => suggest(small, { seed: 1, tilt: t.rate, allow: t.allow })
  const [o] = run(no(['loafers']))
  assert.deepEqual([o.items.length, o.missing, o.leftOut], [2, [], ['shoes']])
  assert(!tooStrict(small, no(['loafers'])) && tooStrict(small, no(['chinos'])) && !tooStrict(small.slice(0, 1), no(['chinos'])))
  assert.deepEqual(suggest(small.slice(0, 2), { seed: 1 })[0].missing, ['shoes'])
  assert(!('leftOut' in suggest(small, { seed: 1 })[0]))
})
check('says only what is true, whatever is chosen', () => {
  const random = dice(5)
  const one = (o) => (random() < 0.35 ? null : Object.keys(o)[Math.floor(random() * Object.keys(o).length)])
  const many = (o, p) => Object.keys(o).filter(() => random() < p)
  const seen = {}
  let count = 0
  for (let i = 0; i < 260; i++) {
    const love = many(COLOURS, 0.15)
    const p = me({ climate: one(CLIMATES), feel: one(FEELS), styles: many(STYLES, 0.35), patterns: one(LIKES), love, avoid: many(COLOURS, 0.1).filter((c) => !love.includes(c)), never: many(TYPE_NAMES, 0.12) })
    const t = tasteOf(p)
    for (const o of suggest(all, { seed: i, tilt: t.rate, allow: t.allow })) {
      count++
      const says = told(p, o.items)
      const has = (...types) => o.items.some((g) => is(g, ...types))
      for (const s of says) {
        seen[s.split(/[ ,]/)[0]] = (seen[s.split(/[ ,]/)[0]] ?? 0) + 1
        if (/^Light/.test(s)) assert(!outer(o) && !has('sweater', 'hoodie', 'gloves') && !big(o).some((g) => g.warmth > 2), s)
        if (/nothing short/.test(s)) assert(!has('shorts', 'skirt', 'dress', 'swimsuit', 'tanktop', 'sandals'))
        if (/^No heavy coat/.test(s)) assert(!has('coat'))
        if (/^A warm layer/.test(s)) assert(outer(o) || has('sweater', 'hoodie') || big(o).some((g) => g.warmth > 2))
        if (/^No extra layer/.test(s)) assert(!outer(o) && !has('sweater', 'hoodie'))
        if (/^With a pattern/.test(s)) assert(big(o).some(bold))
        if (/patterns$/.test(s)) assert(!big(o).some(bold))
        if (/which you like$/.test(s)) assert(p.love.some((c) => big(o).some((g) => g.colours.includes(c))))
        if (!/^Nothing/.test(s)) for (const [k, name] of Object.entries(STYLES)) if (s.includes(name)) assert(isStyle(k, o.items), s)
      }
      assert(!(says.some((s) => /^Light|^No extra/.test(s)) && says.some((s) => /^A warm/.test(s))), 'contradicts itself')
      assert(!o.items.some((g) => p.never.includes(g.type) || g.colours.some((c) => p.avoid.includes(c))))
    }
  }
  assert(count > 700, `${count}`)
  console.log(`      ${count} outfits:`, JSON.stringify(seen))
})
check('puts it into words', () => {
  assert.deepEqual(['dress', 'jeans', 'tshirt', 'watch', 'hat', 'dressshoes', 'casualpants', 'jewellery'].map(typesOf), ['dresses', 'jeans', 'T-shirts', 'watches', 'hats', 'dress shoes', 'casual pants', 'jewellery'])
  const o = [all.find((g) => g.name === 'White Oxford Shirt'), all.find((g) => g.name === 'Beige Chinos')]
  assert.deepEqual(told(me({ never: ['tie', 'belt', 'coat', 'hat'], avoid: ['pink'] }), o), ['Without pink, ties and 3 more'])
  assert.deepEqual(told(me({ never: ['tie', 'belt'] }), o), ['Without ties or belts'])
  assert.equal(summary(me({ climate: 'hot', styles: ['relaxed', 'classic'], love: ['green', 'navy'] })), 'Hot all year · Relaxed, Classic · likes green and navy')
  assert.equal(summary(NOBODY), '')
})
check('tells the AI the choices, but never the name', () => {
  const p = me({ name: 'Zebedee', gender: 'male', climate: 'hot', feel: 'cold', styles: ['smart'], patterns: 'plain', love: ['navy'], avoid: ['pink'], work: 'business' })
  const text = aboutText(p)
  for (const part of ['male', 'hot all year', 'feels cold', 'smart', 'plain', 'navy', 'avoids the colours pink', 'business']) assert(text.includes(part), part)
  const wish = wishText('Dinner', { sky: 'hot', rain: false, inside: false }, all.slice(0, 3), p)
  assert.equal(wish.about, text)
  assert(!JSON.stringify(wish).includes('Zebedee'))
  assert(!('about' in wishText('Dinner', { sky: 'hot', rain: false, inside: false }, all.slice(0, 3), NOBODY)) && lineOf(all[0]))
  const most = me({ gender: 'female', climate: 'seasons', feel: 'warm', styles: Object.keys(STYLES), patterns: 'love', love: Object.keys(COLOURS), avoid: Object.keys(COLOURS), work: 'smartcasual' })
  assert(aboutText(most).length <= 600)
})
check('reads a stored profile, and nothing it would not understand', () => {
  assert.equal(readProfile(null), null)
  assert.equal(readProfile('x'), null)
  const p = readProfile({ name: 'x'.repeat(99), gender: 'robot', climate: 'hot', styles: ['smart', 'smart', 'constructor'], love: ['navy'], avoid: ['navy', 'pink', 5], never: ['belt', 'other', 'toString'], updated: 'soon', more: 1 })
  assert.deepEqual(p, { ...NOBODY, name: 'x'.repeat(30), climate: 'hot', styles: ['smart'], love: ['navy'], avoid: ['pink'], never: ['belt'] })
  assert.equal(Object.keys(TYPE_NAMES).length, 45)
})
check('stays quick with a full wardrobe', () => {
  const many = Array.from({ length: 3 }, (_, i) => all.map((g) => ({ ...g, id: `${g.id}-${i}` }))).flat()
  const t = tasteOf(me({ climate: 'hot', styles: ['smart', 'minimal'], love: ['navy'], avoid: ['pink'], never: ['belt'] }))
  suggest(many, { seed: 0, tilt: t.rate, allow: t.allow })
  const began = performance.now()
  for (let seed = 1; seed < 4; seed++) suggest(many, { seed, tilt: t.rate, allow: t.allow })
  const ms = (performance.now() - began) / 3
  assert(ms < 400, `${ms} ms`)
  console.log(`      ${many.length} items: ${Math.round(ms)} ms`)
})
console.log('ALL OK')
