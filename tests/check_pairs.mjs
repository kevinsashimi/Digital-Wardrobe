// Checks how new photos are ordered and matched, without a browser.  node tests/check_pairs.mjs
import assert from 'node:assert/strict'
import { MOST, alone, firstParts, likeness, matchesOf, moreParts, partsOf, readPairs, together } from '../src/pairs.ts'
import { cameraTime, inOrderTaken } from '../src/taken.ts'

const check = async (name, work) => (await work(), console.log(`OK    ${name}`))
const item = (ns, more = {}) => ({ photos: ns.map(([n, view]) => ({ n, view })), sure: true, category: 'tops', colour: 'navy', name: 'navy tee', ...more })

/** The start of a JPEG with a camera's note */
function jpeg(time, { little = true, other = false } = {}) {
  const b = Buffer.alloc(200)
  let at = 0
  const u16 = (v, p) => (little ? b.writeUInt16LE(v, p) : b.writeUInt16BE(v, p))
  const u32 = (v, p) => (little ? b.writeUInt32LE(v, p) : b.writeUInt32BE(v, p))
  b.writeUInt16BE(0xffd8, 0)
  at = 2
  if (other) { b.writeUInt16BE(0xffe0, at); b.writeUInt16BE(10, at + 2); at += 12 }
  b.writeUInt16BE(0xffe1, at); b.writeUInt16BE(120, at + 2); b.write('Exif\0\0', at + 4, 'latin1')
  const s = at + 10
  b.write(little ? 'II' : 'MM', s, 'latin1'); u16(42, s + 2); u32(8, s + 4)
  u16(1, s + 8); u16(0x8769, s + 10); u16(4, s + 12); u32(1, s + 14); u32(26, s + 18)
  u16(1, s + 26); u16(0x9003, s + 28); u16(2, s + 30); u32(20, s + 32); u32(44, s + 36)
  b.write(time, s + 44, 'latin1')
  return b
}
const bytes = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length)

await check('reads when the camera took a photo', () => {
  const t = new Date(2026, 11, 30, 14, 5, 9).getTime()
  for (const o of [{}, { little: false }, { other: true }]) assert.equal(cameraTime(bytes(jpeg('2026:12:30 14:05:09', o))), t)
  for (const bad of [Buffer.from('no'), Buffer.from('ffd8', 'hex'), jpeg('0000:00:00 00:00:00'), jpeg('garbage............'), jpeg('2026:12:30 14:05:09').subarray(0, 40)]) assert.equal(cameraTime(bytes(bad)), null)
  // Damaged in any place, it never fails
  for (let i = 0; i < 130; i++) { const b = jpeg('2026:12:30 14:05:09'); b[i] ^= 0xff; cameraTime(bytes(b)) }
})
await check('puts photos in the order they were taken', async () => {
  const f = (name, time, last = 5) => new File([time ? jpeg(time) : 'x'], name, { lastModified: last })
  const names = async (...files) => (await inOrderTaken(files)).map((x) => x.name)
  assert.deepEqual(await names(f('IMG_10.jpg', '2026:12:30 10:00:02'), f('IMG_9.jpg', '2026:12:30 10:00:02'), f('z.jpg', '2026:12:30 09:00:00')), ['z.jpg', 'IMG_9.jpg', 'IMG_10.jpg'])
  assert.deepEqual(await names(f('b.png'), f('a.png'), f('c.png', null, 3)), ['c.png', 'b.png', 'a.png'], 'without a time they stay as they are')
  assert.equal((await inOrderTaken([new Blob(['x']), new Blob(['y'])])).length, 2)
})
await check('asks about many photos in even parts', () => {
  assert.deepEqual(firstParts(5), [{ photos: [0, 1, 2, 3, 4], ordered: true }])
  for (const n of [2, 40, 41, 42, 79, 80, 81, 100, 137, 400]) {
    const parts = firstParts(n)
    assert.deepEqual(parts.flatMap((p) => p.photos), Array.from({ length: n }, (_, i) => i))
    assert(parts.every((p) => p.photos.length <= MOST) && parts.slice(0, -1).every((p) => p.photos.length % 2 === 0), `${n}`)
    assert(parts.at(-1).photos.length > 1 || n === 1, `${n}: nobody is left alone`)
  }
})
await check('keeps things of the same photo apart, and those of a kind in one overview', () => {
  // Places 0 and 1 are parts of photo 0, and 2 and 3 of photo 1.
  const from = [0, 0, 1, 1]
  const read = (...items) => readPairs({ items }, [0, 1, 2, 3], from).map((f) => [f.photos, f.sure])
  assert.deepEqual(read(item([[1, 'front'], [3, 'back']]), item([[2, 'front'], [4, 'back']], { category: 'bottoms', name: 'black shorts' })), [[[0, 2], true], [[1, 3], true]])
  assert.deepEqual(read(item([[1, 'front'], [2, 'back']]), item([[3, 'front']]), item([[4, 'front']])).map((x) => x[0]), [[0], [2], [3], [1]], 'two in one photo are two')
  assert.deepEqual(read(item([[1, 'front'], [3, 'back'], [4, 'back']]), item([[2, 'front']])), [[[0, 2], false], [[1], true], [[3], false]], 'which one it was, the owner is asked')
  // Next to each other means nothing here, and two navy tees are rivals.
  assert.equal(read(item([[2, 'front'], [3, 'back']]), item([[1, 'front']]))[0][1], false)
  const many = Array.from({ length: 90 }, (_, i) => ({ category: ['tops', 'bottoms', 'shoes'][i % 3], name: `Thing ${i % 2 ? 'Tee' : 'Shirt'}` }))
  const parts = partsOf(many)
  assert.deepEqual(parts.flatMap((p) => p.photos).sort((a, b) => a - b), many.map((_, i) => i))
  assert(parts.length > 2 && parts.every((p) => p.mixed && p.ordered && p.photos.length <= MOST))
  assert(new Set(parts[0].photos.map((i) => many[i].category)).size <= 2)
})
await check('puts every photo in exactly one item, whatever the answer', () => {
  const read = (items, photos = [10, 11, 12, 13]) => readPairs({ items }, photos)
  const good = read([item([[1, 'front'], [2, 'back']]), item([[3, 'front']], { name: 'red shoes', category: 'shoes' }), item([[4, 'other']], { sure: false })])
  assert.deepEqual(good.map((f) => [f.photos, f.sure, f.category, f.name]), [[[10, 11], true, 'tops', 'Navy Tee'], [[12], true, 'shoes', 'Red Shoes'], [[13], false, 'tops', 'Navy Tee']])
  assert.deepEqual(matchesOf(good).map((m) => m.ask), [false, false, false], 'one photo needs no question')
  const all = (list) => list.flatMap((f) => f.photos).sort()
  for (const odd of [[item([[1, 'front'], [9, 'back'], ['x', 'back'], [0, 'front']])], [item([[1, 'front'], [2, 'back']]), item([[2, 'back'], [3, 'front']])], [{ photos: [1, 2] }], [null, 5, item([[4, 'up']])]]) assert.deepEqual(all(read(odd)), [10, 11, 12, 13])
  assert(!read([item([[1, 'front'], [2, 'front']])])[0].sure, 'two fronts are doubtful')
  assert(read([item([[1, 'front'], [2, 'back']]), item([[2, 'back'], [3, 'front']])]).slice(0, 2).every((f) => !f.sure), 'so is one that was given away twice')
  for (const bad of [null, {}, { items: 'x' }, { items: [] }, { items: [{ photos: [99] }] }]) assert.equal(readPairs(bad, [1, 2]), null)
})
await check('asks where another item looks alike, unless the photos were taken one after the other', () => {
  const tee = (ns, colour, name) => item(ns, { colour, name })
  const sure = (...items) => readPairs({ items }, [0, 1, 2, 3, 4, 5]).slice(0, items.length).map((f) => f.sure)
  const far = [[1, 'front'], [4, 'back']]
  assert.deepEqual(sure(tee(far, 'black', 'Black tee'), tee([[2, 'front'], [3, 'back']], 'navy', 'Wave print T-shirt')), [false, true])
  assert.deepEqual(sure(tee(far, 'black', 'Black tee'), tee([[2, 'front'], [3, 'back']], 'white', 'White tee')), [true, true], 'nothing resembles it')
  assert.deepEqual(sure(tee(far, 'black', 'Black tee'), tee([[2, 'front']], 'black', 'Black hoodie')), [true, true])
  assert.deepEqual(sure(tee(far, undefined, 'Black tee')), [false], 'an answer without a colour')
  // The AI is careful, but the back was taken right after the front
  const careful = (ns) => ({ ...tee(ns, 'black', 'Black tee'), sure: false })
  assert.deepEqual(sure(careful([[1, 'front'], [2, 'back']]), careful([[3, 'front'], [4, 'back']])), [true, true])
  assert.deepEqual(sure(careful([[1, 'back'], [2, 'front']]), careful([[3, 'front'], [6, 'back']])), [false, false], 'not the other way round, nor further apart')
})
await check('looks once more at those without a partner, by kind', () => {
  const parts = firstParts(80)
  // All fronts first, then all backs: no part has a pair
  const kind = (i) => ['tops', 'shoes'][i % 2]
  for (const p of parts) p.found = readPairs({ items: p.photos.map((n, i) => item([[i + 1, n < 40 ? 'front' : 'back']], { category: kind(n), name: `${n % 40}` })) }, p.photos)
  const more = moreParts(parts)
  assert.deepEqual(more.map((p) => [p.photos.length, p.ordered]), [[40, false], [40, false]])
  for (const p of more) assert.equal(new Set(p.photos.map(kind)).size, 1, 'front and back of a kind are asked about together')
  for (const p of more) p.found = readPairs({ items: p.photos.filter((n) => n < 40).map((n) => item([[p.photos.indexOf(n) + 1, 'front'], [p.photos.indexOf(n + 40) + 1, 'back']])) }, p.photos)
  const all = together([...parts, ...more])
  assert.equal(all.length, 40)
  assert.deepEqual(all[0].photos, [0, 40])
  assert.deepEqual(moreParts([...parts, ...more]), [], 'only once')
  const one = firstParts(4)
  one[0].found = readPairs({ items: [item([[1, 'front']])] }, one[0].photos)
  assert.deepEqual(moreParts(one), [], 'not when all were seen together')
})
await check('offers the likeliest partner first', () => {
  const photos = [['front', 'tops', 'White Oxford Shirt'], ['back', 'tops', 'White Shirt'], ['back', 'bottoms', 'White Jeans'], ['front', 'tops', 'Navy Polo'], ['back', 'tops', 'Navy Polo']].map(([view, category, name]) => ({ view, category, name }))
  const [a, b, c] = alone(3)
  const pair = { id: 9, photos: [3, 4], ask: false }
  assert.deepEqual([c, pair, b].sort((x, y) => likeness(a, y, photos) - likeness(a, x, photos)).map((m) => m.id), [1, 9, 2])
})
console.log('ALL OK')
