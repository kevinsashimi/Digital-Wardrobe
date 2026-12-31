// When a photo was taken, so that a front and back photographed one after the other stay next to each other.

/** From the camera's own note inside a JPEG, in the owner's time. Null if there is none. */
export function cameraTime(bytes: ArrayBuffer): number | null {
  const v = new DataView(bytes)
  const inside = (at: number, size: number) => at >= 0 && at + size <= v.byteLength
  const text = (at: number, size: number) => (inside(at, size) ? String.fromCharCode(...new Uint8Array(bytes, at, size)) : '')
  if (!inside(0, 4) || v.getUint16(0) !== 0xffd8) return null
  for (let at = 2; inside(at, 4) && v.getUint8(at) === 0xff; at += 2 + v.getUint16(at + 2)) {
    if (v.getUint8(at + 1) === 0xda) return null // the picture itself begins
    if (v.getUint8(at + 1) !== 0xe1 || text(at + 4, 6) !== 'Exif\0\0') continue
    const start = at + 10
    const little = text(start, 2) === 'II'
    /** Looks up tags in one of the note's lists */
    const find = (list: number, tag: number): number | null => {
      if (!inside(start + list, 2)) return null
      for (let i = 0; i < v.getUint16(start + list, little); i++) {
        const entry = start + list + 2 + i * 12
        if (!inside(entry, 12)) return null
        if (v.getUint16(entry, little) === tag) return v.getUint32(entry + 8, little)
      }
      return null
    }
    if (!inside(start, 8)) return null
    const main = v.getUint32(start + 4, little)
    const more = find(main, 0x8769)
    const where = (more !== null && find(more, 0x9003)) || find(main, 0x0132)
    const m = where ? /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(text(start + where, 19)) : null
    const time = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : NaN
    return Number.isFinite(time) && +m![1] > 1990 ? time : null
  }
  return null
}

const number = new Intl.Collator('en', { numeric: true })
/** Oldest first. Photos of the same second go by their name, as cameras count up. Where no time is known they stay as they are. */
export async function inOrderTaken<T extends Blob>(files: T[]): Promise<T[]> {
  const known = await Promise.all(
    files.map(async (f) => {
      const camera = await f.slice(0, 262_144).arrayBuffer().then(cameraTime).catch(() => null)
      return { f, name: camera && f instanceof File ? f.name : '', time: camera ?? (f instanceof File ? f.lastModified : 0) }
    }),
  )
  return known.sort((a, b) => a.time - b.time || (a.name && b.name ? number.compare(a.name, b.name) : 0)).map(({ f }) => f)
}
