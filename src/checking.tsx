// Puts things that are not owned yet onto the wishlist, from photos in a shop or screenshots.
import { useState } from 'react'
import { ask } from './ask'
import { addGarment } from './db'
import { newPhotoJob } from './device'
import { explain } from './ui'

/** Stored at once, so that nothing is lost while the AI looks at it. Answers with its id. */
export async function addWish(photo: Blob): Promise<string> {
  navigator.storage?.persist?.().catch(() => {})
  return addGarment(photo, (await newPhotoJob()) && 'details', 'kept')
}

/** One thing for each photo. They are on the list at once, and the answers follow. */
export function useAddWishes() {
  const [busy, setBusy] = useState(false)
  async function add(files: File[]) {
    setBusy(true)
    const failed: string[] = []
    for (const file of files)
      try {
        await addWish(file)
      } catch (x) {
        failed.push(files.length > 1 ? `${file.name}: ${explain(x)}` : explain(x))
      }
    setBusy(false)
    if (failed.length) await ask({ title: failed.length > 1 ? `${failed.length} photos could not be added` : 'The photo could not be added', text: failed.join(' '), yes: 'OK', only: true })
  }
  return { add, busy }
}
