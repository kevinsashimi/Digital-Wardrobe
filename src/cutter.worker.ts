// Cuts items out beside the page, so that it can go on scrolling.
import { cutOf, type Kind } from './cutout'

self.onmessage = async (e: MessageEvent<{ n: number; blob: Blob; kind: Kind }>) => {
  const { n, blob, kind } = e.data
  const cut = await cutOf(blob, kind, (w, h) => new OffscreenCanvas(w, h)).catch(() => undefined)
  postMessage({ n, cut })
}
