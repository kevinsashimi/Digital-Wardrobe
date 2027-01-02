// One outfit of a day, in the diary and in a trip. It leads to the item or the saved outfit, or can be saved as one.
import { useRef, type ReactNode } from 'react'
import { Board, tint } from './Board'
import { addOutfit } from './db'
import { key, newName, sharedOccasions, slotOf } from './match'
import { isHere, title, type Garment, type Outfit } from './model'
import { present } from './Outfits'
import { go } from './router'

/** In the corner of a card. Asks before anything goes. */
export const Bin = ({ onClick }: { onClick: () => void }) => (
  <button className="bin" aria-label="Delete" onClick={onClick}>
    <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
      <path d="M5 7h14M10 7V4.800h4V7M7 7l.8 12.500h8.400L17 7M10.300 10.500v5.500M13.700 10.500v5.500" />
    </svg>
  </button>
)

/** Items of a day that are not in the wardrobe any more: by name as far as they are known, and how many others */
export function NotHere({ items, gone }: { items: Garment[]; gone: number }) {
  const names = items.filter((g) => !isHere(g)).map(title)
  const some = names.length > 3 ? `${names.length} of these items` : names.join(', ').replace(/, ([^,]*)$/, ' and $1')
  return (
    <>
      {names.length > 0 && <small>{some} {names.length === 1 ? 'is' : 'are'} no longer in your wardrobe.</small>}
      {gone > 0 && <small>{gone === 1 ? '1 item is' : `${gone} items are`} no longer in your wardrobe.</small>}
    </>
  )
}

export const Plus = () => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
)

/** Items that were or will be worn together: the saved outfit that they are, or how they become one */
export function useAsOutfit({ items, called = '', label, outfits, all }: { items: Garment[]; called?: string; label?: string | null; outfits: Outfit[]; all: Garment[] }) {
  const busy = useRef(false)
  const shown = items.filter(slotOf)
  // What was deleted since is still shown, but there is no page for it, and it does not become part of an outfit.
  const ids = shown.filter(isHere).map((g) => g.id)
  const lost = shown.filter((g) => !isHere(g)).map((g) => g.id)
  const saved = ids.length > 1 ? outfits.find((o) => key(present(o, all).map((g) => g.id)) === key(ids)) : undefined
  const one = items.length === 1 ? items[0] : undefined
  const to = one ? (isHere(one) ? `garment/${one.id}` : undefined) : saved && `outfit/${saved.id}`
  async function save() {
    if (busy.current) return
    busy.current = true
    const taken = outfits.map((o) => o.name)
    const occasions = label ? [label] : sharedOccasions(shown.filter(isHere))
    await addOutfit({ name: called && !taken.includes(called) ? called : newName(occasions, taken), items: ids, occasions }).finally(() => (busy.current = false))
  }
  return { shown, ids, lost, saved, one, to, name: saved?.name ?? called, save }
}

export function Entry({ items, gone, name: called = '', outfits, all, tag, label, photo, more, asked = false, onEdit, onAdd, onDelete }: {
  items: Garment[]
  /** How many were worn, or planned, that cannot be shown any more */
  gone: number
  /** What the outfit was called then */
  name?: string
  outfits: Outfit[]
  all: Garment[]
  /** Above the name: what it is for */
  tag?: ReactNode
  /** What it is marked for when it is saved, instead of what its items are good for */
  label?: string | null
  photo?: ReactNode
  /** Questions and news about the photo */
  more?: ReactNode
  /** Something has to be answered first */
  asked?: boolean
  onEdit: () => void
  /** Something else for the same day. Only its last card has this. */
  onAdd?: () => void
  onDelete: () => void
}) {
  const { shown, ids, lost, saved, one, to, name, save } = useAsOutfit({ items, called, label, outfits, all })
  const names = items.map(title).join(', ')
  const about = (
    <span className="worn-about">
      <span>
        {tag}
        {(one || name) && <b>{one ? title(one) : name}</b>}
        {!one && names && <small>{names}</small>}
        <NotHere items={items} gone={gone} />
        {!to && !photo && ids.length > 0 && <small>Tap a piece to see it</small>}
      </span>
      {to && (
        <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
          <path d="m9.500 5 7 7-7 7" />
        </svg>
      )}
    </span>
  )
  return (
    <div className={photo ? 'worn with-photo' : 'worn'} style={tint(items)}>
      {photo ? (
        <>
          <div className={shown.length ? 'day-pair' : 'day-pair alone'}>
            {photo}
            {shown.length > 0 && <Board items={shown} fixed={lost} onSee={(g) => go(`garment/${g.id}`)} />}
          </div>
          {to ? (
            <button className="opens" onClick={() => go(to)}>
              {about}
            </button>
          ) : (
            about
          )}
          {more}
        </>
      ) : to ? (
        <button className="opens" onClick={() => go(to)}>
          {shown.length > 0 && <Board items={shown} />}
          {about}
        </button>
      ) : (
        <>
          {shown.length > 0 && <Board items={shown} fixed={lost} onSee={(g) => go(`garment/${g.id}`)} />}
          {about}
        </>
      )}
      <div className="worn-acts">
        {ids.length > 1 && !saved && !asked && (
          <button className="btn main" onClick={save}>
            Save outfit
          </button>
        )}
        <button className="btn glass" onClick={onEdit}>
          Change
        </button>
        {onAdd && (
          <button className="btn glass" onClick={onAdd}>
            <Plus />
            Add
          </button>
        )}
      </div>
      <Bin onClick={onDelete} />
    </div>
  )
}
