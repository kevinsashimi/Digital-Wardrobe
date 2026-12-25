// Pictures shared into the app from another app wait here until the owner says what they are.
// The service worker writes them; the Shared screen reads and clears them.

const CACHE = `wardrobe-inbox-${__CHANNEL__}`

export async function putInInbox(files: File[]) {
  const cache = await caches.open(CACHE)
  for (const f of files)
    await cache.put(`inbox/${crypto.randomUUID()}`, new Response(f, { headers: { 'content-type': f.type } }))
}

export async function readInbox(): Promise<{ key: string; blob: Blob }[]> {
  if (!('caches' in globalThis)) return []
  const cache = await caches.open(CACHE)
  const keys = await cache.keys()
  return Promise.all(keys.map(async (k) => ({ key: k.url, blob: await (await cache.match(k))!.blob() })))
}

export async function removeFromInbox(keys: string[]) {
  const cache = await caches.open(CACHE)
  await Promise.all(keys.map((k) => cache.delete(k)))
}
