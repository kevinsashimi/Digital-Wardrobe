import { useId, useState } from 'react'
import { liveGarments } from './db'
import { brandKey, brandsOf, type Garment } from './model'
import { useStored } from './store'

/** A text field that offers the brands already used on other items. */
export function BrandField({ g, save }: { g: Garment; save: (brand: string) => void }) {
  const all = useStored(liveGarments)
  const [text, setText] = useState(g.brand)
  const [open, setOpen] = useState(false)
  const [marked, setMarked] = useState(-1)
  const list = useId()

  // This item is left out, or its half-typed brand would be offered back.
  const known = brandsOf((all ?? []).filter((x) => x.id !== g.id))
  const typed = brandKey(text)
  const offers = known
    .filter((b) => b.key !== typed && b.key.includes(typed))
    .sort((a, b) => Number(b.key.startsWith(typed)) - Number(a.key.startsWith(typed)))
    .slice(0, 8)
  const shown = open && offers.length > 0

  const write = (value: string) => {
    setText(value)
    save(value)
  }
  const choose = (value: string) => {
    write(value)
    setOpen(false)
    setMarked(-1)
  }
  /** Tidies spaces, and uses the spelling of a brand that is already known. */
  const leave = () => {
    setOpen(false)
    setMarked(-1)
    const tidy = known.find((b) => b.key === typed)?.name ?? text.trim().replace(/\s+/g, ' ')
    if (tidy !== text) write(tidy)
  }

  return (
    <div className="field brand">
      <label htmlFor={`${list}-in`}>Brand</label>
      <input
        id={`${list}-in`}
        role="combobox"
        aria-expanded={shown}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={shown && marked >= 0 ? `${list}-${marked}` : undefined}
        value={text}
        maxLength={60}
        autoComplete="off"
        autoCapitalize="words"
        placeholder="Optional"
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={leave}
        onChange={(e) => {
          write(e.target.value)
          setOpen(true)
          setMarked(-1)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setOpen(true)
            if (offers.length) setMarked((marked + (e.key === 'ArrowDown' ? 1 : marked < 0 ? 0 : -1) + offers.length) % offers.length)
          } else if (e.key === 'Enter') {
            if (shown && marked >= 0) choose(offers[marked].name)
            else e.currentTarget.blur()
          } else if (e.key === 'Escape' && shown) {
            e.preventDefault() // only the list, not the window it is in
            setOpen(false)
          }
        }}
      />
      {shown && (
        <ul id={list} role="listbox" aria-label="Brands you have used">
          {offers.map((b, i) => (
            <li
              key={b.key}
              id={`${list}-${i}`}
              role="option"
              aria-selected={i === marked}
              // Keeps the field focused, so that leaving it does not undo the choice.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(b.name)}
            >
              {b.name}
              <span>{b.count === 1 ? '1 item' : `${b.count} items`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
