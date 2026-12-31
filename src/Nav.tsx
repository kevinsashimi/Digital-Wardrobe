import { useRef } from 'react'
import { addPhotos, useAdding } from './adding'
import { choose, type Option } from './ask'
import { showToday } from './chosenday'
import { useCheck } from './checking'
import { go } from './router'
import { canTakePhotos } from './ui'

/** The way between the main screens, and the + that adds to them. At the bottom of a phone, at the top of anything wider. */
export function Nav({ on }: { on: 'wardrobe' | 'outfits' | 'diary' }) {
  const { progress } = useAdding()
  const input = useRef<HTMLInputElement>(null)
  const check = useCheck()

  async function plus() {
    type What = 'camera' | 'gallery' | 'check' | 'outfit'
    const options: Option<What>[] = [
      { value: 'gallery', label: canTakePhotos() ? 'Choose from gallery' : 'Choose photos' },
      { value: 'check', label: 'Check before you buy', text: 'Stays apart from your items', under: 'Something you might buy' },
      { value: 'outfit', label: 'Create your own outfit', under: 'An outfit' },
    ]
    if (canTakePhotos()) options.unshift({ value: 'camera', label: 'Take photo' })
    options[0].under = 'Something you have'
    const what = await choose('Add', options)
    if (what === 'outfit') return go('create')
    if (what === 'check') return check.start()
    if (!what || !input.current) return
    input.current.multiple = what === 'gallery'
    if (what === 'camera') input.current.setAttribute('capture', 'environment')
    else input.current.removeAttribute('capture')
    input.current.click()
  }

  return (
    <nav className="nav" aria-label="Main">
      <button aria-current={on === 'wardrobe' ? 'page' : undefined} onClick={() => go('')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 9.500V8.300c0-.7.4-1 1-1.400a2.100 2.100 0 1 0-3-2M12 9.500 3.300 15.700c-1 .8-.5 2.300.8 2.300h15.800c1.300 0 1.800-1.500.8-2.300Z" />
        </svg>
        Wardrobe
      </button>
      <button aria-current={on === 'outfits' ? 'page' : undefined} onClick={() => go('outfits')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3.500" y="4" width="7.500" height="9" rx="1.500" />
          <rect x="13.500" y="4" width="7" height="5.500" rx="1.500" />
          <rect x="13.500" y="12.500" width="7" height="7.500" rx="1.500" />
          <rect x="3.500" y="16" width="7.500" height="4" rx="1.500" />
        </svg>
        Outfits
      </button>
      <button aria-current={on === 'diary' ? 'page' : undefined} onClick={() => (showToday(), go('diary'))}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="5.500" width="16" height="14.500" rx="2.500" />
          <path d="M4 10h16M8.500 3v4M15.500 3v4M9 15l2.200 2.200L15.500 13" />
        </svg>
        Diary
      </button>
      <button className="plus" aria-label="Add" disabled={!!progress || check.busy} onClick={plus}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
      {check.field}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) addPhotos(files)
        }}
      />
    </nav>
  )
}
