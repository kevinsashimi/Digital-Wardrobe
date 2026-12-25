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
