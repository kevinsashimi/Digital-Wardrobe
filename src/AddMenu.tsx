// The menu behind the +: everything that can be added, each a tap away.
import { useEffect, useRef, type ReactNode } from 'react'
import { canTakePhotos } from './ui'

export type From = 'camera' | 'gallery'

const Line = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    {children}
  </svg>
)
const ICON = {
  hanger: <path d="M12 9.500V8.300c0-.7.4-1 1-1.400a2.100 2.100 0 1 0-3-2M12 9.500 3.300 15.700c-1 .8-.5 2.300.8 2.300h15.800c1.300 0 1.800-1.500.8-2.300Z" />,
  shop: <path d="M5.500 8.500h13l1 11.500h-15ZM8.700 11V7.300a3.300 3.300 0 0 1 6.600 0V11" />,
  outfit: <><rect x="3.500" y="4" width="7.500" height="9" rx="1.500" /><rect x="13.500" y="4" width="7" height="5.500" rx="1.500" /><rect x="13.500" y="12.500" width="7" height="7.500" rx="1.500" /><rect x="3.500" y="16" width="7.500" height="4" rx="1.500" /></>,
  camera: <><path d="M4 8.500h3.500L9 6h6l1.500 2.500H20V19H4Z" /><circle cx="12" cy="13.300" r="3.300" /></>,
  photos: <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="m4 16 4.500-4.500 3.500 3.500 2.500-2.500L20 17" /><circle cx="15" cy="9.300" r="1.200" /></>,
}

/** `onItem`, `onWish` and `onOutfit` are called straight from the tap, as a phone only then opens its camera or gallery. */
export function AddMenu({ onItem, onWish, onOutfit, onClose }: { onItem: (from: From) => void; onWish: (from: From) => void; onOutfit: () => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
    // Else Safari marks the first button, which is the one to close it.
    box.current?.focus()
  }, [])
  /** Closed first, as the page behind it cannot be used while it is open. */
  const leave = (then: () => void) => {
    box.current?.close()
    onClose()
    then()
  }
  const group = (look: string, icon: ReactNode, title: string, text: string, on: (from: From) => void) => (
    <section className={`add-group ${look}`} aria-label={title}>
      <header>
        <i>
          <Line>{icon}</Line>
        </i>
        <div>
          <b>{title}</b>
          <small>{text}</small>
        </div>
      </header>
      <div className="add-ways">
        {canTakePhotos() && (
          <button onClick={() => leave(() => on('camera'))}>
            <Line>{ICON.camera}</Line>
            Take photo
          </button>
        )}
        <button onClick={() => leave(() => on('gallery'))}>
          <Line>{ICON.photos}</Line>
          {canTakePhotos() ? 'Choose from gallery' : 'Choose photos'}
        </button>
      </div>
    </section>
  )
  return (
    // The phone's Back button and Escape close it too.
    <dialog ref={box} tabIndex={-1} className="ask add-menu" aria-labelledby="add-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <div className="add-head">
          <h2 id="add-title">Add</h2>
          <button className="icon" aria-label="Close" onClick={onClose}>
            <Line>
              <path d="m7 7 10 10M17 7 7 17" />
            </Line>
          </button>
        </div>
        {group('to-items', ICON.hanger, 'My items', 'Something you own', onItem)}
        {group('to-wishes', ICON.shop, 'Wishlist', 'Something you might buy', onWish)}
        <button className="add-group to-outfits" onClick={() => leave(onOutfit)}>
          <i>
            <Line>{ICON.outfit}</Line>
          </i>
          <span>
            <b>Create your own outfit</b>
            <small>From the items you have</small>
          </span>
          <Line>
            <path d="m9.500 5 7 7-7 7" />
          </Line>
        </button>
      </div>
    </dialog>
  )
}
