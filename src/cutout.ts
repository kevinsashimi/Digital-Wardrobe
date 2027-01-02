// Takes the white ground away from a flat-lay, so that the item can lie on any colour.

/**
 * Enclosed white is ground as well between the legs of trousers, however little there is, and in a handle or a belt if
 * there is a lot. Things and shoes lie in larger shadows than clothes. Trainers often have a white sole, so theirs is
 * left alone.
 */
export type Kind = 'clothes' | 'legs' | 'shoes' | 'trainers' | 'bags' | 'things'
/** Works on the pixels themselves. White that is part of the item stays. */
export function cutOutItem(data: Uint8ClampedArray, w: number, h: number, kind: Kind): void {
  const n = w * h
  const low = new Uint8Array(n)
  const grey = new Uint8Array(n)
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const least = r < g ? (r < b ? r : b) : g < b ? g : b
    low[p] = least
    grey[p] = (r > g ? (r > b ? r : b) : g > b ? g : b) - least
  }
  const stack = new Int32Array(n)
  /** What is reached from `from` by going only over what is allowed */
  const flood = (from: number[], ok: (p: number) => boolean, into: Uint8Array) => {
    let top = 0
    for (const p of from)
      if (!into[p] && ok(p)) {
        into[p] = 1
        stack[top++] = p
      }
    while (top) {
      const p = stack[--top]
      const x = p % w
      if (x > 0 && !into[p - 1] && ok(p - 1)) (into[p - 1] = 1), (stack[top++] = p - 1)
      if (x < w - 1 && !into[p + 1] && ok(p + 1)) (into[p + 1] = 1), (stack[top++] = p + 1)
      if (p >= w && !into[p - w] && ok(p - w)) (into[p - w] = 1), (stack[top++] = p - w)
      if (p < n - w && !into[p + w] && ok(p + w)) (into[p + w] = 1), (stack[top++] = p + w)
    }
    return into
  }
  const edge: number[] = []
  for (let x = 0; x < w; x++) edge.push(x, n - w + x)
  for (let y = 0; y < h; y++) edge.push(y * w, y * w + w - 1)
  const count = (m: Uint8Array) => {
    let sum = 0
    for (let p = 0; p < n; p++) sum += m[p]
    return sum
  }
  const near = (p: number) => low[p] >= 246

  let out = flood(edge, near, new Uint8Array(n))
  // White stripes that reach the seam would be washed out. Then it only goes where there is room.
  const white = new Uint8Array(n)
  for (let p = 0; p < n; p++) white[p] = low[p] >= 246 ? 1 : 0
  const wide = grow(shrink(white, w, h, 4), w, h, 4)
  const roomy = flood(edge, (p) => near(p) && wide[p] === 1, new Uint8Array(n))
  const item = n - count(roomy)
  if (count(out) - count(roomy) > item * 0.03) out = roomy

  // Glasses and chains are mostly lines. What they enclose is ground, however little it is, and light can lie on it.
  let fine = false
  if (kind === 'things') {
    const solid = new Uint8Array(n)
    for (let p = 0; p < n; p++) solid[p] = out[p] || low[p] >= 225 ? 0 : 1
    // The glints on a thick silver chain do not make it thin.
    fine = count(shrink(shrink(grow(solid, w, h, 2), w, h, 2), w, h, 3)) < count(solid) * 0.35
  }
  let [first, final] = [h, 0]
  for (let p = 0; p < n; p++)
    if (!out[p]) {
      const y = Math.floor(p / w)
      if (y < first) first = y
      final = y
    }
  const above = first + (final - first) * 0.25
  // Between two shoes lies their shadow more than white. It cannot be told from shoes that are grey themselves.
  let greys = 0
  for (let p = 0; p < n; p++) if (!out[p] && low[p] > 110 && low[p] < 174 && grey[p] < 9) greys++
  const dark = greys > item * 0.15 ? 205 : 174
  const ground = kind === 'shoes' ? (p: number) => low[p] >= dark && grey[p] < 9 : fine ? (p: number) => low[p] >= 225 && grey[p] < 9 : near
  const enclosed: number[] = []
  if (kind !== 'clothes') {
    const seen = Uint8Array.from(out)
    for (let p = 0; p < n; p++) {
      if (seen[p] || !ground(p)) continue
      const one = [p]
      seen[p] = 1
      for (let k = 0; k < one.length; k++) {
        const q = one[k]
        const x = q % w
        for (const m of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w])
          if (m >= 0 && m < n && !seen[m] && ground(m)) {
            seen[m] = 1
            one.push(m)
          }
      }
      // In the handle of a bag, which is at the top. Further down it may be a print.
      const handle = kind === 'bags' && one.length > n * 0.0005 && one.reduce((sum, q) => sum + Math.floor(q / w), 0) / one.length < above
      if (handle || one.length > n * (fine ? 0.0001 : { legs: 0.0003, shoes: 0.0003, trainers: 0.012, bags: 0.012, things: 0.012, clothes: 1 }[kind])) for (const q of one) enclosed.push(q)
    }
  }
  // How light the item itself is. A white shoe has white in it, and a necklace has white within it.
  let sum = 0
  let rest = 0
  const within = new Uint8Array(n)
  for (const p of enclosed) within[p] = 1
  for (let p = 0; p < n; p++)
    if (!out[p] && !within[p]) {
      sum += low[p]
      rest++
    }
  const pale = sum / Math.max(1, rest) > 226
  if (!pale) {
    for (const p of enclosed) out[p] = 1
    // The soft shadow under it goes as well, as far as it is one. Small things lie in larger shadows than clothes.
    const small = kind === 'things' || kind === 'bags' || kind === 'shoes'
    const rim: number[] = []
    for (let p = 0; p < n; p++) if (!out[p] && ((p % w > 0 && out[p - 1]) || (p % w < w - 1 && out[p + 1]) || (p >= w && out[p - w]) || (p < n - w && out[p + w]))) rim.push(p)
    for (const floor of kind === 'shoes' ? [174, 188, 200, 214, 228].filter((f) => f >= dark) : small ? [200, 214, 228] : [224, 234]) {
      const more = flood(rim, (p) => grey[p] < (small ? 12 : 9) && low[p] >= floor, Uint8Array.from(out))
      if (count(more) - count(out) >= item * (small ? 0.16 : 0.08)) continue
      out = more
      break
    }
  }

  // A soft edge, without the white that shines through it
  const inside = new Float32Array(n)
  for (let p = 0; p < n; p++) inside[p] = 1 - out[p]
  const a = blur(blur(inside, w, h), w, h)
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    let alpha = out[p] ? 0 : Math.min(1, Math.max(0, pale ? (a[p] - 0.35) * 1.8 : (a[p] - 0.5) * 2.4))
    // A line of one or two dots is all edge. There the colour tells how much of the dot it covers.
    if (fine && !out[p]) alpha = a[p] < 0.999 ? Math.min(1, Math.max(0, (240 - low[p]) / 80)) : 1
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
