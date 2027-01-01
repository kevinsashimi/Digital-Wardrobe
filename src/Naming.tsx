// The name and the brand of something on the wishlist, as on its label in the shop
import { useEffect, useRef, useState } from 'react'
import { ask } from './ask'
import { BrandField } from './BrandField'
import { editGarment } from './db'
import { title, type Garment } from './model'
import { explain } from './ui'

/** The name as a button, with the window that changes it */
export function Naming({ g }: { g: Garment }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {g.brand.trim() && <p className="brand-name">{g.brand}</p>}
      <h2>
        <button className="renames" aria-label={`Change name and brand of ${title(g)}`} onClick={() => setOpen(true)}>
          {title(g)}
          <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
            <path d="m5 19 .8-3.600L16 5.200 18.800 8 8.600 18.200ZM14 7.200 16.800 10" />
          </svg>
        </button>
      </h2>
      {open && <NameWindow g={g} onClose={() => setOpen(false)} />}
    </>
  )
}

function NameWindow({ g, onClose }: { g: Garment; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(g.name)
  /** Kept here, as the field puts it in order only when it is left */
  const brand = useRef(g.brand)
  const busy = useRef(false)
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  async function save() {
    if (busy.current) return
    ;(document.activeElement as HTMLElement | null)?.blur()
    busy.current = true
    const now = { name: name.trim().replace(/\s+/g, ' '), brand: brand.current.trim() }
    try {
      // Only a name that was typed counts as the owner's. Any other may still get better.
      if (now.name !== g.name || now.brand !== g.brand) await editGarment(g.id, { ...(now.name !== g.name && { name: now.name }), ...(now.brand !== g.brand && { brand: now.brand }) })
      onClose()
    } catch (e) {
      busy.current = false
      ask({ title: 'The changes could not be saved', text: explain(e), yes: 'OK', only: true })
    }
  }
  return (
    <dialog ref={box} className="ask naming" aria-labelledby="naming-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <h2 id="naming-title">Name and Brand</h2>
        <label className="field">
          Name
          <input value={name} placeholder={title({ ...g, name: '' })} maxLength={80} autoComplete="off" enterKeyHint="done" onChange={(e) => setName(e.target.value)} />
        </label>
        <BrandField g={g} save={(text) => (brand.current = text)} />
        <div className="duo even">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn main">Save</button>
        </div>
      </form>
    </dialog>
  )
}
