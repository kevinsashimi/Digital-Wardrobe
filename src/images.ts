// Shrinks pictures before they are stored: one copy to look at closely, one for the grid.

const FULL = 1600
const THUMB = 480

export interface Rendered {
  full: Blob
  thumb: Blob
}

export async function makePicture(file: Blob): Promise<Rendered> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    if (/hei[cf]/i.test(file.type)) throw new Error('This is a HEIC photo, which this browser cannot read. Save it as JPEG first.')
    throw new Error('This picture could not be read. Try a JPEG or PNG.')
  }
  try {
    return { full: await render(bitmap, FULL, 0.86), thumb: await render(bitmap, THUMB, 0.82) }
  } finally {
    bitmap.close()
  }
}

async function render(source: ImageBitmap, longest: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, longest / Math.max(source.width, source.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width * scale))
  canvas.height = Math.max(1, Math.round(source.height * scale))
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This browser could not process the picture.')
  // JPEG has no transparency: a cut-out flat-lay would otherwise turn black.
  c.fillStyle = '#fff'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.imageSmoothingQuality = 'high'
  c.drawImage(source, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality))
  canvas.width = canvas.height = 0 // iPads release canvas memory only when it is emptied
  if (!blob) throw new Error('This picture could not be saved.')
  return blob
}

/** Cuts things out of a photo, each with a little around it. The boxes are left, top, right and bottom in percent. */
export async function cutOut(file: Blob, boxes: [number, number, number, number][], around = 4): Promise<Blob[]> {
  const source = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const canvas = document.createElement('canvas')
  try {
    const cuts: Blob[] = []
    for (const [l, t, r, b] of boxes) {
      // Whole pixels that are all within the photo: Safari draws nothing at all if a cut reaches beyond it.
      const at = (percent: number, size: number) => Math.round((Math.min(100, Math.max(0, percent)) * size) / 100)
      const [x, y] = [Math.min(at(l - around, source.width), source.width - 1), Math.min(at(t - around, source.height), source.height - 1)]
      canvas.width = Math.max(1, at(r + around, source.width) - x)
      canvas.height = Math.max(1, at(b + around, source.height) - y)
      canvas.getContext('2d')!.drawImage(source, x, y, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.94))
      if (!blob) throw new Error('This browser could not process the picture.')
      cuts.push(blob)
    }
    return cuts
  } finally {
    source.close()
    canvas.width = canvas.height = 0
  }
}

const MARGIN = 0.08

/**
 * Gives a flat-lay the same white margin on every side, whatever the AI made of it.
 * A picture that is not on a plain white background is left as it is.
 */
export async function evenMargins(file: Blob): Promise<Blob> {
  let source: ImageBitmap
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return file // makePicture explains what is wrong with it
  }
  try {
    const { width: w, height: h } = source
    // The garment is found on a small copy, which is quick and ignores specks.
    const scale = Math.min(1, 400 / Math.max(w, h))
    const sw = Math.max(1, Math.round(w * scale))
    const sh = Math.max(1, Math.round(h * scale))
    const small = Object.assign(document.createElement('canvas'), { width: sw, height: sh })
    const c = small.getContext('2d', { willReadFrequently: true })!
    c.fillStyle = '#fff'
    c.fillRect(0, 0, sw, sh)
    c.imageSmoothingQuality = 'high'
    c.drawImage(source, 0, 0, sw, sh)
    const px = c.getImageData(0, 0, sw, sh).data
    const light = (x: number, y: number) => {
      const i = (y * sw + x) * 4
      return Math.min(px[i], px[i + 1], px[i + 2])
    }
    // The two top corners are background even when the garment runs off the bottom.
    if (Math.min(light(0, 0), light(sw - 1, 0)) < 238) return file
    const rows = new Uint16Array(sh)
    const cols = new Uint16Array(sw)
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++)
        if (light(x, y) < 225) {
          rows[y]++
          cols[x]++
        }
    const first = (a: Uint16Array) => a.findIndex((n) => n > 1)
    const last = (a: Uint16Array) => a.findLastIndex((n) => n > 1)
    const [top, bottom, left, right] = [first(rows), last(rows), first(cols), last(cols)]
    if (top < 0 || left < 0) return file
    // Back to full size, with a little extra so that soft edges and shadows are kept.
    const soft = 3
    const x0 = Math.max(0, Math.floor((left - soft) / scale))
    const y0 = Math.max(0, Math.floor((top - soft) / scale))
    const x1 = Math.min(w, Math.ceil((right + 1 + soft) / scale))
    const y1 = Math.min(h, Math.ceil((bottom + 1 + soft) / scale))
    const margin = Math.round(Math.max(x1 - x0, y1 - y0) * MARGIN)
    const out = Object.assign(document.createElement('canvas'), { width: x1 - x0 + margin * 2, height: y1 - y0 + margin * 2 })
    const o = out.getContext('2d')!
    o.fillStyle = '#fff'
    o.fillRect(0, 0, out.width, out.height)
    o.drawImage(source, x0, y0, x1 - x0, y1 - y0, margin, margin, x1 - x0, y1 - y0)
    // The AI's white is often slightly grey or cream, which would show as a box inside the margin.
    // This brightens the picture just enough to make its background pure white: value * 255 / background.
    const corner = (n: number) => Math.min(px[n], px[(sw - 1) * 4 + n]) - 2
    o.globalCompositeOperation = 'color-dodge'
    o.fillStyle = `rgb(${255 - corner(0)} ${255 - corner(1)} ${255 - corner(2)})`
    o.fillRect(0, 0, out.width, out.height)
    const blob = await new Promise<Blob | null>((done) => out.toBlob(done, 'image/png'))
    small.width = small.height = out.width = out.height = 0
    return blob ?? file
  } finally {
    source.close()
  }
}
