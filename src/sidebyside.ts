// One picture for the AI: a row for each new thing, and beside it what it could be.
import { db } from './db'
import { mainPhoto, type Garment } from './model'
import { LETTERS } from './recognise'

const TILE = [244, 280] as const
const GAP = 12
const HEAD = 72

/** How an item is shown to the AI: by its flat-lay, or a photo that may be sent. null if the owner keeps them all to themselves. */
export function toSend(g: Garment) {
  const flats = g.pictures.filter((p) => p.flat)
  return flats.find((p) => p.view === 'front') ?? flats[0] ?? mainPhoto(g) ?? null
}

/** Each row with the name of the thing, its picture, and the ids of the items it could be */
export async function sideBySide(rows: { name: string; cut: Blob; ids: string[] }[]): Promise<Blob> {
  const canvas = Object.assign(document.createElement('canvas'), {
    width: (LETTERS.length + 1) * (TILE[0] + GAP) + GAP * 4,
    height: rows.length * (TILE[1] + HEAD + GAP),
  })
  const c = canvas.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.imageSmoothingQuality = 'high'
  const draw = async (blob: Blob, x: number, y: number) => {
    const picture = await createImageBitmap(blob)
    const scale = Math.min(TILE[0] / picture.width, TILE[1] / picture.height)
    c.drawImage(picture, x, y, picture.width * scale, picture.height * scale)
    picture.close()
  }
  const garments = new Map((await db.garments.bulkGet([...new Set(rows.flatMap((r) => r.ids))])).flatMap((g) => (g && !g.deleted ? [[g.id, g] as [string, Garment]] : [])))
  for (const [i, { name, cut, ids }] of rows.entries()) {
    const y = i * (TILE[1] + HEAD + GAP)
    c.fillStyle = '#000'
    c.fillRect(0, y, canvas.width, 2)
    c.font = 'bold 26px Arial, sans-serif'
    c.fillText(`${i + 1}: ${name}`, GAP, y + 30)
    await draw(cut, GAP, y + HEAD)
    for (const [m, id] of ids.entries()) {
      const g = garments.get(id)
      const picture = g && toSend(g)
      const row = picture && (await db.images.get(picture.thumb))
      if (!row) continue
      const x = GAP * 4 + (m + 1) * (TILE[0] + GAP)
      c.fillText(`${i + 1}${LETTERS[m]}`, x, y + 62)
      await draw(row.blob, x, y + HEAD)
    }
  }
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
  canvas.width = canvas.height = 0
  if (!blob) throw new Error('This browser could not process the pictures.')
  return blob
}
