// At the top of a page: the button that adds what the page holds.
import { useRef } from 'react'
import { choose } from './ask'
import { canTakePhotos } from './ui'

const Plus = () => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
)

export const AddButton = ({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) => (
  <button className="btn main page-add" disabled={disabled} onClick={onClick}>
    <Plus />
    {label}
  </button>
)

/** Takes one photo, or several from the gallery. Without a camera, the window for files opens at once. */
export function AddPhotos({ label, busy, onPick }: { label: string; /** Said instead, while it is adding */ busy?: string | null; onPick: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  async function start() {
    const from = canTakePhotos()
      ? await choose<'camera' | 'gallery'>(
          label,
          [
            { value: 'camera', label: 'Take photo', main: true },
            { value: 'gallery', label: 'Choose from gallery' },
          ],
          'Cancel',
        )
      : 'gallery'
    if (!from || !input.current) return
    input.current.multiple = from === 'gallery'
    if (from === 'camera') input.current.setAttribute('capture', 'environment')
    else input.current.removeAttribute('capture')
    input.current.click()
  }
  return (
    <>
      <AddButton label={busy ?? label} disabled={!!busy} onClick={start} />
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label={`Photos: ${label}`}
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) onPick(files)
        }}
      />
    </>
  )
}
