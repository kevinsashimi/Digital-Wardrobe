// Checks that an item keeps its white parts when its ground is taken away. Run with: node tests/check_cutout.mjs
import assert from 'node:assert/strict'
import { cutOutItem } from '../src/cutout.ts'

const W = 400
const H = 480
/** A flat-lay on white, as the AI makes them: `at` answers with a colour, or null for the ground. White cloth has a weave. */
function draw(at) {
  const data = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = at(x, y) ?? [254, 254, 254]
      data.set([...c, 255], (y * W + x) * 4)
    }
  return data
}
const cut = (kind, at) => {
  const data = draw(at)
  cutOutItem(data, W, H, kind)
  return (x, y) => data[(y * W + x) * 4 + 3]
}
const inside = (x, y, l, t, r, b) => x >= l && x < r && y >= t && y < b
const far = (x, y, cx, cy) => Math.hypot(x - cx, y - cy)
const NAVY = [26, 34, 66]
const white = (x, y) => Array(3).fill(243 + ((x * 7 + y * 3) % 5))

const checks = {
  'a white panel that reaches the edge of a tee stays': () => {
    const a = cut('clothes', (x, y) => (inside(x, y, 80, 80, 320, 420) ? (inside(x, y, 80, 120, 320, 150) ? white(x, y) : NAVY) : null))
    for (const x of [84, 100, 200, 300, 315]) assert(a(x, 135) > 200, `white at ${x}`)
    for (const [x, y] of [[40, 135], [360, 135], [200, 40]]) assert.equal(a(x, y), 0)
  },
  'white stripes stay up to the seam, and so does a white collar': () => {
    const a = cut('clothes', (x, y) => (far(x, y, 200, 80) < 30 ? null : far(x, y, 200, 80) < 42 && y >= 80 ? white(x, y) : inside(x, y, 80, 80, 320, 420) ? (y % 16 < 7 ? white(x, y) : NAVY) : null))
    for (let y = 131; y < 400; y += 16) for (const x of [83, 316]) assert(a(x, y) > 150, `stripe at ${x}, ${y}: ${a(x, y)}`)
    assert(a(200, 116) > 200, 'collar')
    assert.equal(a(200, 90), 0, 'neck opening')
  },
  'a white tee stays whole': () => {
    const a = cut('clothes', (x, y) => (inside(x, y, 80, 80, 320, 420) ? white(x, y) : null))
    for (let y = 90; y < 410; y += 20) for (let x = 90; x < 310; x += 20) assert(a(x, y) > 200, `${x}, ${y}`)
  },
  'clear lenses show what is behind them': () => {
    const at = (x, y) => {
      for (const cx of [130, 270]) {
        const r = far(x, y, cx, 240)
        if (r < 52 && r > 47) return [120, 104, 80]
        if (r <= 47) return Array(3).fill(x - y > cx - 250 ? 246 : 241)
      }
      return inside(x, y, 182, 232, 218, 237) ? [120, 104, 80] : null
    }
    const a = cut('things', at)
    for (const [x, y] of [[130, 240], [150, 220], [110, 262], [270, 240], [250, 260]]) assert(a(x, y) < 40, `lens at ${x}, ${y}: ${a(x, y)}`)
    assert(a(130 + 49, 240) > 150 && a(200, 234) > 150, 'the frame stays')
  },
  'the shadow in a ring goes, and a bright spot on a pearl stays': () => {
    const a = cut('things', (x, y) => {
      const r = far(x, y, 200, 240)
      if (r < 120 && r > 104) return [190, 150, 80]
      const shade = far(x, y, 204, 246)
      const off = Math.abs(shade - 112) - 10
      return off < 16 ? Array(3).fill(Math.min(254, Math.round(232 + Math.max(0, off) * 1.4))) : null
    })
    assert(a(200, 240) === 0 && a(200, 240 - 112) > 200)
    for (const [x, y] of [[200, 330], [200, 368]]) assert(a(x, y) < 60, `shadow at ${x}, ${y}: ${a(x, y)}`)
    const pearl = cut('things', (x, y) => (far(x, y, 200, 240) < 70 ? (far(x, y, 180, 215) < 12 ? [254, 254, 254] : [226, 216, 204]) : null))
    assert(pearl(180, 215) > 200)
  },
  'between two shoes the ground shows, and a white sole stays': () => {
    const at = (x, y) => {
      for (const l of [90, 212]) if (inside(x, y, l, 100, l + 98, 380)) return y > 350 ? white(x, y) : [60, 40, 30]
      return inside(x, y, 188, 100, 212, 380) ? Array(3).fill(244) : null
    }
    const a = cut('trainers', at)
    assert(a(200, 240) < 30, `gap: ${a(200, 240)}`)
    assert(a(130, 365) > 200 && a(270, 365) > 200)
  },
}
for (const [name, check] of Object.entries(checks)) {
  check()
  console.log('OK  ', name)
}
console.log('ALL OK')
