// Just enough of the .zip format for backups: files stored as they are, since photos do not shrink.
// Pictures are read one at a time and never all held in memory, which matters on a phone.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const LOCAL = 0x04034b50
const CENTRAL = 0x02014b50
const END = 0x06054b50
const MAX = 0xffffffff

/** Lays out header fields: [size in bytes, value] */
function fields(...list: [2 | 4, number][]): Uint8Array<ArrayBuffer> {
  const out = new DataView(new ArrayBuffer(list.reduce((n, [size]) => n + size, 0)))
  let at = 0
  for (const [size, value] of list) {
    if (size === 2) out.setUint16(at, value, true)
    else out.setUint32(at, value, true)
    at += size
  }
  return new Uint8Array(out.buffer)
}

export async function makeZip(
  files: { name: string; read: () => Promise<Blob> }[],
  onProgress: (done: number) => void,
): Promise<Blob> {
  const now = new Date()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const parts: BlobPart[] = []
  const index: BlobPart[] = []
  let at = 0
  let indexSize = 0
  for (const [i, f] of files.entries()) {
    const blob = await f.read()
    const name = new TextEncoder().encode(f.name)
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()))
    // version, flags (names are UTF-8), stored, time, date, crc, size, size, name length, extra length
    const shared: [2 | 4, number][] = [
      [2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, crc], [4, blob.size], [4, blob.size], [2, name.length], [2, 0],
    ]
    const head = fields([4, LOCAL], ...shared)
    parts.push(head, name, blob)
    const entry = fields([4, CENTRAL], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, at])
    index.push(entry, name)
    indexSize += entry.length + name.length
    at += head.length + name.length + blob.size
    onProgress(i + 1)
  }
  if (at + indexSize > MAX || files.length > 65_000) throw new Error('This wardrobe is too large for one backup file.')
  const end = fields([4, END], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, indexSize], [4, at], [2, 0])
  return new Blob([...parts, ...index, end], { type: 'application/zip' })
}

export interface ZipFile {
  size: number
  /** Reads the file and checks that it is undamaged */
  read: () => Promise<Uint8Array<ArrayBuffer>>
}

const damaged = () => new Error('This file is damaged or incomplete.')

export async function openZip(file: Blob): Promise<Map<string, ZipFile>> {
  const view = async (from: number, to: number) => new DataView(await file.slice(from, to).arrayBuffer())
  // The index is found from the end, where a comment of up to 64 KB may follow it.
  const tailAt = Math.max(0, file.size - 65_557)
  const tail = await view(tailAt, file.size)
  let end = tail.byteLength - 22
  while (end >= 0 && tail.getUint32(end, true) !== END) end--
  if (end < 0) throw new Error('This is not a wardrobe backup.')
  const count = tail.getUint16(end + 10, true)
  const size = tail.getUint32(end + 12, true)
  const start = tail.getUint32(end + 16, true)
  if (start + size > file.size) throw damaged()
  const index = await view(start, start + size)
  const found = new Map<string, ZipFile>()
  try {
    for (let i = 0, at = 0; i < count; i++) {
      if (index.getUint32(at, true) !== CENTRAL) throw damaged()
      const method = index.getUint16(at + 10, true)
      const crc = index.getUint32(at + 16, true)
      const length = index.getUint32(at + 20, true)
      const nameLength = index.getUint16(at + 28, true)
      const local = index.getUint32(at + 42, true)
      const name = new TextDecoder().decode(new Uint8Array(index.buffer, at + 46, nameLength))
      at += 46 + nameLength + index.getUint16(at + 30, true) + index.getUint16(at + 32, true)
      found.set(name, {
        size: length,
        read: async () => {
          // Another program may have packed the file again, which compresses it.
          if (method !== 0) throw new Error('This backup was repacked by another program. Use the original file.')
          const head = await view(local, local + 30)
          if (head.byteLength < 30 || head.getUint32(0, true) !== LOCAL) throw damaged()
          const from = local + 30 + head.getUint16(26, true) + head.getUint16(28, true)
          const bytes = new Uint8Array(await file.slice(from, from + length).arrayBuffer())
          if (bytes.length !== length || crc32(bytes) !== crc) throw damaged()
          return bytes
        },
      })
    }
  } catch (e) {
    throw e instanceof RangeError ? damaged() : e
  }
  return found
}
