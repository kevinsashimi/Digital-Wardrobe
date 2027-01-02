// Cuts items out beside the page, so that it can go on scrolling.
import { cutOf, type Kind } from './cutout'

self.onmessage = async (e: MessageEvent<{ n: number; blob: Blob; kind: Kind; most?: number }>) => {
  const { n, blob, kind, most } = e.data
  const cut = await cutOf(blob, kind, (w, h) => new OffscreenCanvas(w, h), most).catch(() => undefined)
  postMessage({ n, cut })
}
