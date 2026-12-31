// Puts things that are not owned yet onto the wishlist, from photos in a shop or screenshots.
import { useRef, useState } from 'react'
import type { From } from './AddMenu'
import { ask } from './ask'
import { addGarment } from './db'
import { newPhotoJob } from './device'
import { go } from './router'
import { explain } from './ui'

/** Stored at once, so that nothing is lost while the AI looks at it. Answers with its id. */
export async function addWish(photo: Blob): Promise<string> {
  navigator.storage?.persist?.().catch(() => {})
  return addGarment(photo, (await newPhotoJob()) && 'details', 'kept')
}

/** `start` opens the camera or the gallery, and `field` has to be on the page. */
export function useAddWish() {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  function start(from: From) {
    if (!input.current) return
    input.current.multiple = from === 'gallery'
    if (from === 'camera') input.current.setAttribute('capture', 'environment')
    else input.current.removeAttribute('capture')
    input.current.click()
  }
  const field = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      aria-label="Photos for your wishlist"
      hidden
      onChange={async (e) => {
        const files = [...(e.target.files ?? [])]
        e.target.value = ''
        if (!files.length) return
        setBusy(true)
        // They are listed there at once, one item for each photo. The answers follow.
        go('wishlist')
        const failed: string[] = []
        for (const file of files)
          try {
            await addWish(file)
          } catch (x) {
            failed.push(files.length > 1 ? `${file.name}: ${explain(x)}` : explain(x))
          }
        setBusy(false)
        if (failed.length) await ask({ title: failed.length > 1 ? `${failed.length} photos could not be added` : 'The photo could not be added', text: failed.join(' '), yes: 'OK', only: true })
      }}
    />
  )
  return { start, field, busy }
}
