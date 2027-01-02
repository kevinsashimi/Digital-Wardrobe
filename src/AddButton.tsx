// At the top of a page: the button that adds what the page holds.
import { useRef, useState } from 'react'
import { ground } from './Board'
import { Sheet } from './Sheet'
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
  const [asking, setAsking] = useState(false)
  function open(camera: boolean) {
    setAsking(false)
    if (!input.current) return
    input.current.multiple = !camera
    if (camera) input.current.setAttribute('capture', 'environment')
    else input.current.removeAttribute('capture')
    input.current.click()
  }
  return (
    <>
      <AddButton label={busy ?? label} disabled={!!busy} onClick={() => (canTakePhotos() ? setAsking(true) : open(false))} />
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
      {asking && (
        <Sheet label={label} className="add-sheet" onClose={() => setAsking(false)}>
          <h2>{label}</h2>
          <p>One item or many in a photo, from the front or the back. The app sorts it out.</p>
          <button className="add-way" style={ground('sky')} onClick={() => open(true)}>
            <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
              <path d="M4 8h3l2-3h6l2 3h3v11H4Z" />
              <circle cx="12" cy="13" r="3.500" />
            </svg>
            <b>Take a photo</b>
            <small>Lay it flat, or hang it up</small>
          </button>
          <button className="add-way" style={ground('rose')} onClick={() => open(false)}>
            <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
              <rect x="4" y="5" width="16" height="14" rx="3" />
              <path d="m5 17 5-5 4 4 2.500-2.500L20 17" />
              <circle cx="15.500" cy="9" r="1.300" />
            </svg>
            <b>Choose photos</b>
            <small>Several at once is fine</small>
          </button>
        </Sheet>
      )}
    </>
  )
}
