// Takes the white ground away from a flat-lay, so that the item can lie on any colour.

/** Things such as bags and glasses lie in larger shadows than clothes, and have openings that show the ground. */
export type Kind = 'clothes' | 'legs' | 'shoes' | 'trainers' | 'bags' | 'things'

/**
 * Works on the pixels themselves. The ground of a flat-lay is perfectly even, and white cloth is not: it is a little
 * darker, and has a weave. So only what is as even and as light as the ground goes, however white the item is.
 */
export function cutOutItem(data: Uint8ClampedArray, w: number, h: number, kind: Kind): void {
  const n = w * h
  const size = Math.max(1, Math.max(w, h) / 480)
  const raw = new Float32Array(n)
  const grey = new Uint8Array(n)
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const least = r < g ? (r < b ? r : b) : g < b ? g : b
    raw[p] = least
    grey[p] = (r > g ? (r > b ? r : b) : g > b ? g : b) - least
  }
  // Without the noise of a stored picture
  const low = size > 1.6 ? blur(blur(raw, w, h), w, h) : blur(raw, w, h)
  const edge: number[] = []
  for (let x = 0; x < w; x++) edge.push(x, n - w + x)
  for (let y = 0; y < h; y++) edge.push(y * w, y * w + w - 1)
  const level = edge.map((p) => low[p]).sort((a, b) => a - b)[edge.length >> 1]
  if (level < 236) return // not on a white ground
  const even = level - 3

  const stack = new Int32Array(n)
  /** What is reached from `from` by going only over what is allowed. `ok` is told where it comes from. */
  const flood = (from: Iterable<number>, ok: (p: number, before: number) => boolean, into: Uint8Array) => {
    let top = 0
    for (const p of from)
      if (!into[p] && ok(p, p)) {
        into[p] = 1
        stack[top++] = p
      }
    while (top) {
      const p = stack[--top]
      const x = p % w
      if (x > 0 && !into[p - 1] && ok(p - 1, p)) (into[p - 1] = 1), (stack[top++] = p - 1)
      if (x < w - 1 && !into[p + 1] && ok(p + 1, p)) (into[p + 1] = 1), (stack[top++] = p + 1)
      if (p >= w && !into[p - w] && ok(p - w, p)) (into[p - w] = 1), (stack[top++] = p - w)
      if (p < n - w && !into[p + w] && ok(p + w, p)) (into[p + w] = 1), (stack[top++] = p + w)
    }
    return into
  }
  const count = (m: Uint8Array) => {
    let sum = 0
    for (let p = 0; p < n; p++) sum += m[p]
    return sum
  }
  /** Connected parts of what is allowed and not seen yet */
  const parts = function* (ok: (p: number) => boolean, seen: Uint8Array) {
    for (let p = 0; p < n; p++) {
      if (seen[p] || !ok(p)) continue
      const one = [p]
      seen[p] = 1
      for (let k = 0; k < one.length; k++) {
        const q = one[k]
        const x = q % w
        for (const m of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w])
          if (m >= 0 && m < n && !seen[m] && ok(m)) {
            seen[m] = 1
            one.push(m)
          }
      }
      yield one
    }
  }

  const small: number[][] = []
  const out = flood(edge, (p) => low[p] >= even, new Uint8Array(n))
  // The same ground within the item: between legs and arms, in handles and belts. A white print is small, or not even.
  const least = n * { clothes: 0.0015, legs: 0.0003, shoes: 0.0003, trainers: 0.0006, bags: 0.0005, things: 0.0002 }[kind]
  for (const one of parts((p) => low[p] >= even, Uint8Array.from(out))) {
    if (one.length < least) continue
    let sum = 0
    for (const p of one) sum += low[p]
    if (sum / one.length < level - 1.2) continue
    if (one.length < n * 0.004) small.push(one)
    for (const p of one) out[p] = 1
  }
  const item = n - count(out)
  if (!item) return
  const pair = kind === 'shoes' || kind === 'trainers'
  let sum = 0
  let white = 0
  for (let p = 0; p < n; p++)
    if (!out[p]) {
      sum += low[p]
      if (low[p] >= 205 && grey[p] < 14) white++
    }
  const pale = sum / item > 222 || (pair && white > item * 0.42)

  // Between the two shoes of a pair the ground lies in their shadow: a tall gap, with a shoe on either side.
  if (!pale && pair) {
    const middle = (p: number) => Math.abs((p % w) / w - 0.5) < 0.08
    for (const one of parts((p) => low[p] >= (kind === 'shoes' ? 222 : 238) && grey[p] < 10 && middle(p), Uint8Array.from(out))) {
      if (one.length < n * 0.0006) continue
      const rows = new Set(one.map((p) => (p / w) | 0)).size
      const cols = new Set(one.map((p) => p % w)).size
      const open = new Set(one.filter((p) => !middle(p - 1) || !middle(p + 1)).map((p) => (p / w) | 0)).size
      if (rows > cols * 1.5 && open < rows * 0.3) for (const p of one) out[p] = 1
    }
  }

  // Glasses and chains are mostly lines. What is seen through them is ground with a little tint.
  const lens = new Uint8Array(n)
  let fine = false
  if (kind === 'things') {
    const solid = new Uint8Array(n)
    for (let p = 0; p < n; p++) solid[p] = out[p] || (low[p] >= 205 && grey[p] < 14) ? 0 : 1
    const r = Math.round(2 * size)
    fine = count(shrink(shrink(grow(solid, w, h, r), w, h, r), w, h, Math.round(4 * size))) < count(solid) * 0.35
    // A bright spot on a pearl is no opening.
    if (!fine)
      for (const one of small) {
        const spot = new Uint8Array(n)
        for (const p of one) spot[p] = 1
        const round = grow(spot, w, h, Math.round(4 * size))
        let dark = 0
        let all = 0
        for (let p = 0; p < n; p++) if (round[p] && !spot[p]) (dark += low[p] < 190 ? 1 : 0), all++
        if (dark < all * 0.15) for (const p of one) out[p] = 0
      }
    if (fine) for (const one of parts((p) => !out[p] && low[p] >= 205 && grey[p] < 14, new Uint8Array(n))) if (one.length > n * 0.0004) for (const p of one) lens[p] = 1
  }

  // The soft shadow beside the item gets darker little by little. Cloth begins with a step.
  if (!fine) {
    const rim = function* () {
      for (let p = 0; p < n; p++) if (out[p]) yield p
    }
    const lightPart = () => {
      const m = new Uint8Array(n)
      for (let p = 0; p < n; p++) m[p] = !out[p] && low[p] >= 212 && grey[p] < 14 ? 1 : 0
      return m
    }
    /** White that goes on inwards for more than `r`, so it is a part of the item and no shadow */
    const goesOn = (light: Uint8Array, r: number) => {
      const rimmed = grow(out, w, h, r)
      const deep = new Uint8Array(n)
      for (let p = 0; p < n; p++) deep[p] = light[p] && !rimmed[p] ? 1 : 0
      for (const one of parts((p) => deep[p] === 1, new Uint8Array(n))) if (one.length < 50 * size * size) for (const p of one) deep[p] = 0
      return grow(deep, w, h, r + 1)
    }
    const cloth = kind === 'clothes' || kind === 'legs' ? goesOn(lightPart(), Math.round(6 * size)) : null
    const far = { clothes: 5, legs: 5, shoes: 30, trainers: 12, bags: 22, things: 30 }[kind] * size
    const near = grow(out, w, h, Math.round(far))
    const wider = grow(out, w, h, Math.round(40 * size))
    const most = item * { clothes: 0.03, legs: 0.03, shoes: 0.2, trainers: 0.08, bags: 0.12, things: 0.2 }[kind]
    /** Takes away what gets darker by no more than `step`, down to `dark`, unless that is too much */
    const fade = (step: number, dark: number, limit: number, within: Uint8Array, colour = kind === 'things' || kind === 'trainers' ? 200 : 255) => {
      const more = new Uint8Array(n)
      flood(rim(), (p, before) => p === before || (within[p] === 1 && !cloth?.[p] && grey[p] < 10 && low[p] >= dark && (out[p] === 1 || low[before] - low[p] <= step)), more)
      let gone = 0
      let left = 0
      let rest = 0
      for (let p = 0; p < n; p++)
        if (!out[p]) {
          if (more[p]) gone++
          else (left += low[p]), rest++
        }
      if (gone > limit || left > colour * rest) return false
      out.set(more)
      return true
    }
    // Beside a white item its shadow cannot be told from the item, so there it stays.
    if (!pale) {
      const s = 5 / size
      const darkest = kind === 'shoes' ? 175 : kind === 'things' ? 190 : 120
      // A thin thing such as a ring has more shadow than it is large. That much may go only where it is light.
      const done =
        fade(s, darkest, most, near) ||
        (kind === 'things' && fade(s, 200, item * 0.9, near, 185)) ||
        (kind === 'shoes' && (fade(s, 190, item * 0.3, near) || fade(s, 215, item * 0.3, near))) ||
        fade(s * 0.7, darkest, most, near) ||
        fade(s * 0.44, darkest, most, near) ||
        (kind === 'bags' && fade(s, 205, item * 0.3, near)) ||
        fade(s * 0.24, darkest, most, near)
      // Beside shoes it is deeper, but it always begins softly.
      if (done && kind === 'shoes') fade(s * 0.4, 222, most, wider) || fade(s * 0.24, 222, most, wider)
    }
    // What is left of it is a thin light line along darker cloth. A white collar or sole is wider than that, and a stripe goes on inwards.
    if (!pale) {
      const light = lightPart()
      const r = Math.max(2, Math.round((size > 1.6 ? 1.4 : 2.6) * size))
      const wide = grow(shrink(light, w, h, r), w, h, r + 1)
      const reach = grow(out, w, h, 2 * r + 2)
      const inwards = goesOn(light, Math.round(4 * size))
      out.set(flood(rim(), (p, before) => p === before || (light[p] === 1 && !wide[p] && !inwards[p] && reach[p] === 1), new Uint8Array(n)))
    }
  }

  // Specks that are left over
  if (!fine) for (const one of parts((p) => !out[p], new Uint8Array(n))) if (one.length < n * 0.0004) for (const p of one) out[p] = 1

  // A soft edge, without the white that shines through it
  const inside = new Float32Array(n)
  for (let p = 0; p < n; p++) inside[p] = 1 - out[p]
  const a = size > 1.6 ? blur(blur(blur(inside, w, h), w, h), w, h) : blur(blur(inside, w, h), w, h)
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (lens[p]) {
      // Glass: nothing but its tint
      data[i] = data[i + 1] = data[i + 2] = 0
      data[i + 3] = Math.min(60, Math.max(0, level - low[p]))
      continue
    }
    let alpha = out[p] ? 0 : Math.min(1, Math.max(0, pale ? (a[p] - 0.35) * 1.8 : (a[p] - 0.5) * 2.4))
    // A line of one or two dots is all edge. There the colour tells how much of the dot it covers.
    if (fine && !out[p]) alpha = Math.min(1, Math.max(a[p] < 0.999 ? 0 : alpha, (246 - raw[p]) / 90))
    if (!pale && alpha > 0 && a[p] < 0.999) {
      const f = Math.max(0.3, alpha)
      for (let k = 0; k < 3; k++) data[i + k] = (data[i + k] - (1 - f) * 255) / f
    }
    data[i + 3] = alpha * 255
  }
}

/** Each only where all, or any, within `r` are */
function sweep(m: Uint8Array, w: number, h: number, r: number, all: boolean): Uint8Array {
  const pass = (from: Uint8Array, step: number, lines: number, length: number, line: number) => {
    const to = new Uint8Array(from.length)
    for (let l = 0; l < lines; l++) {
      let sum = 0
      const at = (i: number) => from[l * line + i * step]
      for (let i = -r; i < length; i++) {
        if (i + r < length) sum += at(i + r)
        if (i - r - 1 >= 0) sum -= at(i - r - 1)
        if (i >= 0) {
          const size = Math.min(length - 1, i + r) - Math.max(0, i - r) + 1
          to[l * line + i * step] = (all ? sum === size : sum > 0) ? 1 : 0
        }
      }
    }
    return to
  }
  return pass(pass(m, 1, h, w, w), w, w, h, 1)
}
const shrink = (m: Uint8Array, w: number, h: number, r: number) => sweep(m, w, h, r, true)
const grow = (m: Uint8Array, w: number, h: number, r: number) => sweep(m, w, h, r, false)

/** The mean of each and those next to it, first along and then down */
function blur(m: Float32Array, w: number, h: number): Float32Array {
  const pass = (from: Float32Array, step: number, lines: number, length: number, line: number) => {
    const to = new Float32Array(from.length)
    for (let l = 0; l < lines; l++)
      for (let i = 0, p = l * line; i < length; i++, p += step) to[p] = ((i ? from[p - step] : from[p]) + from[p] + (i < length - 1 ? from[p + step] : from[p])) / 3
    return to
  }
  return pass(pass(m, 1, h, w, w), w, w, h, 1)
}

/** The picture of an item without its ground, cut to the item itself, as a PNG. null if there is nothing to cut. */
export async function cutOf(blob: Blob, kind: Kind, canvasOf: (w: number, h: number) => OffscreenCanvas | HTMLCanvasElement, /** The longest side, if the picture is larger */ most = Infinity): Promise<Blob | null> {
  const picture = await createImageBitmap(blob)
  const k = Math.min(1, most / Math.max(picture.width, picture.height))
  const [w, h] = [Math.round(picture.width * k), Math.round(picture.height * k)]
  const c = canvasOf(w, h).getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D
  c.imageSmoothingQuality = 'high'
  c.drawImage(picture, 0, 0, w, h)
  picture.close()
  const pixels = c.getImageData(0, 0, w, h)
  cutOutItem(pixels.data, w, h, kind)
  const rows = new Uint16Array(h)
  const cols = new Uint16Array(w)
  for (let y = 0, i = 3; y < h; y++)
    for (let x = 0; x < w; x++, i += 4)
      if (pixels.data[i] > 90) {
        rows[y]++
        cols[x]++
      }
  // A few stray dots are not the item.
  const from = (n: Uint16Array) => n.findIndex((v) => v > 2)
  const to = (n: Uint16Array) => n.findLastIndex((v) => v > 2)
  const [left, right, top, bottom] = [from(cols), to(cols), from(rows), to(rows)]
  const [cw, ch] = [right - left + 1, bottom - top + 1]
  if (left < 0 || top < 0 || cw * ch < w * h * 0.03) return null
  const small = canvasOf(cw, ch)
  ;(small.getContext('2d') as OffscreenCanvasRenderingContext2D).putImageData(pixels, -left, -top)
  return 'convertToBlob' in small ? small.convertToBlob({ type: 'image/png' }) : new Promise((r) => small.toBlob(r, 'image/png'))
}
