// Starts to check something that is not owned yet, from a photo in a shop or a screenshot.
import { useRef, useState } from 'react'
import { ask, choose, type Option } from './ask'
import { addGarment } from './db'
import { newPhotoJob } from './device'
import { go } from './router'
import { canTakePhotos, explain } from './ui'

/** Stored at once, so that nothing is lost while the AI looks at it. Answers with its id. */
export async function startCheck(photo: Blob): Promise<string> {
  navigator.storage?.persist?.().catch(() => {})
  return addGarment(photo, (await newPhotoJob()) && 'details', 'checking')
}

/** For a button: `start` asks where the photo is, and `field` has to be on the page. */
export function useCheck() {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  async function start() {
    type From = 'camera' | 'gallery'
    const options: Option<From>[] = [
      { value: 'camera', label: 'Take photo', text: 'Of the item itself, in the shop' },
      { value: 'gallery', label: 'Choose from gallery', text: 'Such as a screenshot from an online store' },
    ]
    const from = canTakePhotos() ? await choose('Check before you buy', options) : 'gallery'
    if (!from || !input.current) return
    if (from === 'camera') input.current.setAttribute('capture', 'environment')
    else input.current.removeAttribute('capture')
    input.current.click()
  }
  const field = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      aria-label="Photo of something to check"
      hidden
      onChange={async (e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return
        setBusy(true)
        try {
          go(`check/${await startCheck(file)}`)
        } catch (x) {
          await ask({ title: 'The photo could not be added', text: explain(x), yes: 'OK', only: true })
        }
        setBusy(false)
      }}
    />
  )
  return { start, field, busy }
}
